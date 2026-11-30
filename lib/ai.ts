import 'server-only'

import { createHash, randomUUID } from 'node:crypto'
import {
  APICallError, JSONParseError, NoObjectGeneratedError, NoOutputGeneratedError,
  RetryError, TypeValidationError, generateImage, generateText, Output,
  type LanguageModelUsage, type ModelMessage,
} from 'ai'
import { gateway } from '@ai-sdk/gateway'
import type { ZodType } from 'zod'
import {
  AI_IMAGE_MODEL,
  AI_IMAGE_PROMPT_VERSION,
  AI_MODEL,
  AI_PROMPT_VERSION,
  AI_PROVIDER,
  aiGatewayProviderOptions,
} from './aiConfig'
import { withAIAbuseControl, type AIUsageClass, type AIUsageProfile } from './aiAbuseControl'

interface AIRequestBase {
  feature: string
  userId?: string
  system?: string
  promptVersion?: string
  temperature?: number
  timeout?: number
  maxRetries?: number
  maxOutputTokens?: number
  usageClass?: AIUsageClass
}

interface AIPromptRequest extends AIRequestBase {
  prompt: string
  messages?: never
}

interface AIMessageRequest extends AIRequestBase {
  prompt?: never
  messages: ModelMessage[]
}

type AIRequest = AIPromptRequest | AIMessageRequest

export interface AIImageRequest {
  feature: string
  userId?: string
  prompt: string
  promptVersion?: string
  size?: '1024x1024'
  timeout?: number
  maxRetries?: number
  usageClass?: AIUsageClass
}

export interface AIImageResult {
  base64: string
  mediaType: string
}

export class AIContentFilteredError extends Error {
  constructor() {
    super('The AI provider filtered this response.')
    this.name = 'AIContentFilteredError'
  }
}

function requestInput(request: AIRequest): { prompt: string } | { messages: ModelMessage[] } {
  return request.prompt !== undefined
    ? { prompt: request.prompt }
    : { messages: request.messages }
}

function recordUsage(feature: string, usage: LanguageModelUsage, promptVersion: string = AI_PROMPT_VERSION): void {
  console.info('[ai-usage]', {
    provider: AI_PROVIDER,
    model: AI_MODEL,
    promptVersion,
    feature,
    inputTokens: safeCount(readDiagnosticField(usage, 'inputTokens')),
    outputTokens: safeCount(readDiagnosticField(usage, 'outputTokens')),
    totalTokens: safeCount(readDiagnosticField(usage, 'totalTokens')),
  })
}

// Read only selected scalar metadata. SDK/provider getters and log sinks must
// never replace the original exception. Never inspect messages, bodies or metadata.
function readDiagnosticField(value: unknown, key: string): unknown {
  try {
    return value !== null && typeof value === 'object'
      ? (value as Record<string, unknown>)[key]
      : undefined
  } catch { return undefined }
}

function safeCount(value: unknown): number | undefined {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0 ? value : undefined
}

const FINISH_REASONS = ['stop', 'length', 'content-filter', 'tool-calls', 'error', 'other'] as const
function finishCategory(value: unknown): string {
  if (value === undefined || value === null) return 'missing'
  return typeof value === 'string' && (FINISH_REASONS as readonly string[]).includes(value) ? value : 'unknown'
}

function structuredErrorCategory(error: unknown): string {
  if (error instanceof AIContentFilteredError) return 'content_filtered'
  if (NoObjectGeneratedError.isInstance(error)) {
    const cause = readDiagnosticField(error, 'cause')
    if (JSONParseError.isInstance(cause)) return 'invalid_json'
    if (TypeValidationError.isInstance(cause)) return 'schema_validation'
    return 'no_object_generated'
  }
  if (NoOutputGeneratedError.isInstance(error)) return 'no_output_generated'
  if (APICallError.isInstance(error)) return 'provider_api_error'
  if (RetryError.isInstance(error)) return 'retry_error'
  if (JSONParseError.isInstance(error)) return 'invalid_json'
  if (TypeValidationError.isInstance(error)) return 'schema_validation'
  const name = readDiagnosticField(error, 'name')
  if (name === 'TimeoutError') return 'timeout'
  if (name === 'AbortError') return 'cancelled'
  return 'unknown_error'
}

function logStructuredFailure(
  request: AIRequestBase,
  options: ReturnType<typeof controlledOptions>,
  stage: 'generation' | 'structured_output',
  error: unknown,
  result: unknown,
  startedAt: number,
  correlationId: string,
): void {
  try {
    // Only the SDK's identified parse error carries safe response/usage fields
    // when generateText rejects before returning a result.
    const source = result ?? (NoObjectGeneratedError.isInstance(error) ? error : undefined)
    const usage = readDiagnosticField(source, 'usage')
    const text = readDiagnosticField(source, 'text')
    const responseId = readDiagnosticField(readDiagnosticField(source, 'response'), 'id')
    console.error('[ai-structured-output-failure]', {
      feature: request.feature,
      provider: AI_PROVIDER,
      model: AI_MODEL,
      promptVersion: request.promptVersion ?? AI_PROMPT_VERSION,
      stage,
      finishReason: finishCategory(readDiagnosticField(source, 'finishReason')),
      rawFinishReasonCategory: finishCategory(readDiagnosticField(source, 'rawFinishReason')),
      inputTokens: safeCount(readDiagnosticField(usage, 'inputTokens')),
      outputTokens: safeCount(readDiagnosticField(usage, 'outputTokens')),
      totalTokens: safeCount(readDiagnosticField(usage, 'totalTokens')),
      outputTextLength: typeof text === 'string' ? text.length : undefined,
      errorCategory: structuredErrorCategory(error),
      elapsedMs: Math.max(0, Date.now() - startedAt),
      maxOutputTokens: options.maxOutputTokens,
      timeoutMs: options.timeout,
      maxRetries: options.maxRetries,
      correlationId,
      // Provider IDs are untrusted strings; retain only a bounded opaque digest.
      responseIdHash: typeof responseId === 'string' && responseId.length <= 512
        ? createHash('sha256').update(responseId).digest('hex') : undefined,
    })
  } catch { /* Diagnostics are best effort; preserve the original failure. */ }
}

async function structuredOutput<T>(
  request: AIRequestBase,
  profile: AIUsageProfile,
  generate: (options: ReturnType<typeof controlledOptions>) => Promise<{ usage: LanguageModelUsage; output: T }>,
): Promise<T> {
  const options = controlledOptions(request, profile)
  const startedAt = Date.now()
  const correlationId = randomUUID()
  let result: { usage: LanguageModelUsage; output: T }
  try {
    result = await generate(options)
  } catch (error) {
    logStructuredFailure(request, options, 'generation', error, undefined, startedAt, correlationId)
    throw error
  }
  // Attempt usage accounting once before classification. A failed log sink must
  // not mask a confirmed filtered response; preserve other failures unchanged.
  let usageFailure: { error: unknown } | undefined
  try {
    recordUsage(request.feature, readDiagnosticField(result, 'usage') as LanguageModelUsage, request.promptVersion)
  } catch (error) { usageFailure = { error } }
  const filtered = readDiagnosticField(result, 'finishReason') === 'content-filter'
  if (usageFailure && !filtered) throw usageFailure.error
  try {
    if (filtered) throw new AIContentFilteredError()
    return result.output
  } catch (error) {
    logStructuredFailure(request, options, 'structured_output', error, result, startedAt, correlationId)
    throw error
  }
}

function controlledOptions(request: AIRequestBase, profile: AIUsageProfile) {
  return {
    timeout: Math.max(1, Math.min(request.timeout ?? profile.deadlineMs, profile.deadlineMs)),
    maxRetries: Math.max(0, Math.min(request.maxRetries ?? 1, 1)),
    maxOutputTokens: Math.max(1, Math.min(request.maxOutputTokens ?? profile.maxOutputTokens, profile.maxOutputTokens)),
  }
}

export async function generateAIText(request: AIRequest): Promise<string> {
  return withAIAbuseControl(request.feature, request.userId, async profile => {
    const result = await generateText({
      model: gateway(AI_MODEL),
      system: request.system,
      ...(request.temperature === undefined ? {} : { temperature: request.temperature }),
      ...controlledOptions(request, profile),
      ...requestInput(request),
      providerOptions: aiGatewayProviderOptions(request.feature, request.userId, request.promptVersion),
    })
    recordUsage(request.feature, result.usage, request.promptVersion)
    return result.text
  }, request.usageClass)
}

export async function generateAIObject<T>(
  request: AIRequest & { schema: ZodType<T> },
): Promise<T> {
  return withAIAbuseControl(request.feature, request.userId, profile =>
    structuredOutput(request, profile, options => generateText({
      model: gateway(AI_MODEL),
      system: request.system,
      ...(request.temperature === undefined ? {} : { temperature: request.temperature }),
      ...options,
      ...requestInput(request),
      output: Output.object({ schema: request.schema }),
      providerOptions: aiGatewayProviderOptions(request.feature, request.userId, request.promptVersion),
    })), request.usageClass)
}

export async function generateAIArray<T>(
  request: AIRequest & { element: ZodType<T> },
): Promise<T[]> {
  return withAIAbuseControl(request.feature, request.userId, profile =>
    structuredOutput(request, profile, options => generateText({
      model: gateway(AI_MODEL),
      system: request.system,
      ...(request.temperature === undefined ? {} : { temperature: request.temperature }),
      ...options,
      ...requestInput(request),
      output: Output.array({ element: request.element }),
      providerOptions: aiGatewayProviderOptions(request.feature, request.userId, request.promptVersion),
    })), request.usageClass)
}

export async function generateAIImage(request: AIImageRequest): Promise<AIImageResult> {
  return withAIAbuseControl(request.feature, request.userId, async profile => {
    const promptVersion = request.promptVersion ?? AI_IMAGE_PROMPT_VERSION
    const size = request.size ?? '1024x1024'
    const requestedTimeout = request.timeout ?? profile.deadlineMs
    const requestedRetries = request.maxRetries ?? 1
    const deadlineMs = Math.max(1, Math.min(
      Number.isNaN(requestedTimeout) ? profile.deadlineMs : Math.floor(requestedTimeout),
      profile.deadlineMs,
    ))
    const maxRetries = Math.max(0, Math.min(
      Number.isNaN(requestedRetries) ? 1 : Math.floor(requestedRetries),
      1,
    ))
    const controller = new AbortController()
    const timer = setTimeout(() => controller.abort(), deadlineMs)
    try {
      const result = await generateImage({
        model: gateway.imageModel(AI_IMAGE_MODEL),
        prompt: request.prompt,
        n: 1,
        size,
        maxRetries,
        abortSignal: controller.signal,
        providerOptions: aiGatewayProviderOptions(request.feature, request.userId, promptVersion),
      })
      const image = result.images[0]
      if (!image) throw new Error('AI image generation returned no image')
      console.info('[ai-image-usage]', {
        provider: AI_PROVIDER,
        model: AI_IMAGE_MODEL,
        promptVersion: promptVersion.slice(0, 120),
        feature: request.feature.slice(0, 120),
        size,
        imageCount: 1,
      })
      return { base64: image.base64, mediaType: image.mediaType }
    } finally {
      clearTimeout(timer)
    }
  }, request.usageClass ?? 'admin-batch')
}
