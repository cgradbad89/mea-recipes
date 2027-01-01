import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { z } from 'zod'
import type { AIUsageClass, AIUsageProfile } from '@/lib/aiAbuseControl'

const mocks = vi.hoisted(() => ({
  generateText: vi.fn(),
  generateImage: vi.fn(),
  imageModel: vi.fn((model: string) => ({ model })),
  gateway: vi.fn((model: string) => ({ model })),
  object: vi.fn((value: unknown) => ({ kind: 'object', ...value as object })),
  array: vi.fn((value: unknown) => ({ kind: 'array', ...value as object })),
  withAIAbuseControl: vi.fn((
    _feature: string,
    _uid: string | undefined,
    operation: (profile: AIUsageProfile) => Promise<unknown>,
    _usageClass?: AIUsageClass,
  ) => operation({
    windowMs: 600_000,
    windowLimit: 20,
    dailyLimit: 60,
    concurrencyLimit: 2,
    deadlineMs: 45_000,
    maxOutputTokens: 2_500,
  })),
}))

vi.mock('server-only', () => ({}))
vi.mock('@ai-sdk/gateway', () => ({
  gateway: Object.assign(mocks.gateway, { imageModel: mocks.imageModel }),
}))
vi.mock('ai', async importOriginal => ({
  ...await importOriginal<typeof import('ai')>(),
  generateText: mocks.generateText,
  generateImage: mocks.generateImage,
  Output: { object: mocks.object, array: mocks.array },
}))
vi.mock('@/lib/aiAbuseControl', () => ({
  withAIAbuseControl: mocks.withAIAbuseControl,
}))
vi.mock('@/lib/firebaseAdmin', () => ({ getAdminDb: () => usageDb }))

// Exercise the real lease boundary with an isolated transaction fixture.
const usageDocuments = new Map<string, Record<string, unknown>>()
const usageDb = {
  collection: (name: string) => ({ doc: (id: string) => ({ path: `${name}/${id}` }) }),
  runTransaction: async <T>(operation: (transaction: {
    get: (ref: { path: string }) => Promise<{ exists: boolean; data: () => unknown }>
    set: (ref: { path: string }, data: Record<string, unknown>) => void
  }) => Promise<T>) => operation({
    get: async ref => ({ exists: usageDocuments.has(ref.path), data: () => usageDocuments.get(ref.path) }),
    set: (ref, data) => { usageDocuments.set(ref.path, structuredClone(data)) },
  }),
}

import { AIContentFilteredError, generateAIArray, generateAIImage, generateAIObject, generateAIText } from '@/lib/ai'
import { AI_IMAGE_MODEL, AI_IMAGE_PROMPT_VERSION, aiGatewayProviderOptions } from '@/lib/aiConfig'
import { APICallError, JSONParseError, NoObjectGeneratedError, NoOutputGeneratedError, TypeValidationError, type LanguageModelUsage } from 'ai'
import { MockLanguageModelV3 } from 'ai/test'

const usage = { inputTokens: 10, outputTokens: 4, totalTokens: 14 }
const image = { base64: 'private-image-bytes', mediaType: 'image/png', extra: 'private-response' }

describe('central AI helpers', () => {
  beforeEach(() => {
    vi.spyOn(console, 'info').mockImplementation(() => undefined)
  })

  afterEach(() => {
    vi.useRealTimers()
    vi.restoreAllMocks()
  })

  it('generates exactly one configured image through the admin-batch boundary with safe metadata', async () => {
    mocks.generateImage.mockResolvedValueOnce({ images: [image], response: 'private-response' })
    await expect(generateAIImage({ feature: 'recipe-photo-generation', prompt: 'private-prompt' }))
      .resolves.toEqual({ base64: image.base64, mediaType: image.mediaType })
    expect(mocks.imageModel).toHaveBeenCalledExactlyOnceWith(AI_IMAGE_MODEL)
    expect(AI_IMAGE_MODEL).toBe('openai/gpt-image-2')
    expect(mocks.generateImage).toHaveBeenCalledTimes(1)
    expect(mocks.generateImage.mock.calls[0][0]).toMatchObject({
      model: { model: AI_IMAGE_MODEL },
      n: 1,
      size: '1024x1024',
      maxRetries: 1,
      abortSignal: expect.any(AbortSignal),
      providerOptions: aiGatewayProviderOptions('recipe-photo-generation', undefined, AI_IMAGE_PROMPT_VERSION),
    })
    expect(mocks.withAIAbuseControl).toHaveBeenCalledWith(
      'recipe-photo-generation', undefined, expect.any(Function), 'admin-batch',
    )
    expect(console.info).toHaveBeenCalledExactlyOnceWith('[ai-image-usage]', {
      provider: 'vercel-ai-gateway', model: AI_IMAGE_MODEL,
      promptVersion: AI_IMAGE_PROMPT_VERSION, feature: 'recipe-photo-generation',
      size: '1024x1024', imageCount: 1,
    })
    const logs = JSON.stringify(vi.mocked(console.info).mock.calls)
    for (const secret of ['private-prompt', image.base64, image.extra]) expect(logs).not.toContain(secret)
  })

  it('clamps retries, forwards verified identity/class and bounds logged metadata', async () => {
    for (const [requested, expected] of [[99, 1], [-1, 0], [0, 0], [0.5, 0], [NaN, 1], [Infinity, 1], [-Infinity, 0]]) {
      mocks.generateImage.mockResolvedValueOnce({ images: [image] })
      await generateAIImage({
        feature: 'x'.repeat(200), prompt: 'private-prompt', userId: 'private-uid',
        promptVersion: 'v'.repeat(200), usageClass: 'interactive', maxRetries: requested,
      })
      expect(mocks.generateImage.mock.calls.at(-1)?.[0].maxRetries).toBe(expected)
    }
    expect(mocks.withAIAbuseControl.mock.calls.at(-1)).toEqual([
      'x'.repeat(200), 'private-uid', expect.any(Function), 'interactive',
    ])
    expect(mocks.generateImage.mock.calls.at(-1)?.[0].providerOptions)
      .toEqual(aiGatewayProviderOptions('x'.repeat(200), 'private-uid', 'v'.repeat(200)))
    expect(vi.mocked(console.info).mock.calls.at(-1)?.[1]).toMatchObject({
      feature: 'x'.repeat(120), promptVersion: 'v'.repeat(120),
    })
    expect(JSON.stringify(vi.mocked(console.info).mock.calls)).not.toContain('private-uid')
  })

  it('cancels pending provider work at the finite profile deadline, including invalid timeout inputs', async () => {
    vi.useFakeTimers()
    for (const [timeout, deadline] of [[undefined, 45_000], [999_999, 45_000], [NaN, 45_000], [Infinity, 45_000], [10, 10], [-1, 1]] as const) {
      mocks.generateImage.mockImplementationOnce(({ abortSignal }: { abortSignal: AbortSignal }) =>
        new Promise((_resolve, reject) => {
          abortSignal.addEventListener('abort', () => reject(abortSignal.reason), { once: true })
        }),
      )
      const pending = generateAIImage({ feature: 'image-test', prompt: 'private-prompt', timeout })
      const rejected = expect(pending).rejects.toMatchObject({ name: 'AbortError' })
      const signal = mocks.generateImage.mock.calls.at(-1)?.[0].abortSignal as AbortSignal
      await vi.advanceTimersByTimeAsync(deadline - 1)
      expect(signal.aborted).toBe(false)
      await vi.advanceTimersByTimeAsync(1)
      await rejected
      expect(signal.aborted).toBe(true)
      expect(vi.getTimerCount()).toBe(0)
    }
    expect(console.info).not.toHaveBeenCalled()
  })

  it('clears the deadline after success or provider failure and rejects missing images without logging payloads', async () => {
    vi.useFakeTimers()
    mocks.generateImage.mockResolvedValueOnce({ images: [image] })
    await generateAIImage({ feature: 'image-test', prompt: 'private-prompt' })
    expect(vi.getTimerCount()).toBe(0)
    mocks.generateImage.mockRejectedValueOnce(new Error('provider-failed'))
    await expect(generateAIImage({ feature: 'image-test', prompt: 'private-prompt' }))
      .rejects.toThrow('provider-failed')
    mocks.generateImage.mockResolvedValueOnce({ images: [] })
    await expect(generateAIImage({ feature: 'image-test', prompt: 'private-prompt' }))
      .rejects.toThrow('AI image generation returned no image')
    expect(vi.getTimerCount()).toBe(0)
    expect(console.info).toHaveBeenCalledTimes(1)
  })

  it('routes text generation through the single configured model without fallbacks', async () => {
    mocks.generateText.mockResolvedValueOnce({ text: 'done', usage })

    await expect(generateAIText({
      feature: 'assistant-test',
      userId: 'user-123',
      prompt: 'hello',
    })).resolves.toBe('done')

    expect(mocks.gateway).toHaveBeenCalledWith('openai/gpt-5.6-luna')
    const request = mocks.generateText.mock.calls[0][0]
    expect(request.providerOptions.gateway.user).toBe('user-123')
    expect(request.providerOptions.gateway).not.toHaveProperty('models')
    expect(request.providerOptions.gateway).not.toHaveProperty('order')
    expect(request).toMatchObject({ timeout: 45_000, maxRetries: 1, maxOutputTokens: 2_500 })
  })

  it('uses schema-constrained object and array outputs', async () => {
    const objectValue = { title: 'Soup' }
    const arrayValue = [{ title: 'Soup' }]
    const schema = z.object({ title: z.string() })
    mocks.generateText
      .mockResolvedValueOnce({ output: objectValue, usage })
      .mockResolvedValueOnce({ output: arrayValue, usage })

    await expect(generateAIObject({
      feature: 'object-test',
      prompt: 'object',
      schema,
    })).resolves.toEqual(objectValue)
    await expect(generateAIArray({
      feature: 'array-test',
      prompt: 'array',
      element: schema,
    })).resolves.toEqual(arrayValue)

    expect(mocks.object).toHaveBeenCalledWith({ schema })
    expect(mocks.array).toHaveBeenCalledWith({ element: schema })
  })

  it('clamps caller options and forwards an explicit usage class', async () => {
    mocks.generateText.mockResolvedValueOnce({ text: 'done', usage })

    await generateAIText({
      feature: 'structured-test',
      userId: 'user-123',
      usageClass: 'admin-batch',
      prompt: 'hello',
      timeout: 999_999,
      maxRetries: 99,
      maxOutputTokens: 99_999,
    })

    expect(mocks.generateText.mock.calls.at(-1)?.[0]).toMatchObject({
      timeout: 45_000,
      maxRetries: 1,
      maxOutputTokens: 2_500,
    })
    expect(mocks.withAIAbuseControl.mock.calls.at(-1)?.[3]).toBe('admin-batch')
  })
})

describe('safe structured output diagnostics', () => {
  const schema = z.object({ title: z.string() })
  const secret = 'PRIVATE recipe prompt response credentials user@example.test'
  const request = { feature: 'recipe-ingest', userId: 'private-uid', prompt: secret, system: secret }
  const invoke = (kind: 'object' | 'array', options = {}) => kind === 'object'
    ? generateAIObject({ ...request, schema, ...options })
    : generateAIArray({ ...request, element: schema, ...options })
  const diagnostic = () => vi.mocked(console.error).mock.calls[0]?.[1] as Record<string, unknown>
  const failedResult = (error: unknown, metadata: object = {}) => ({
    usage, text: secret, finishReason: 'length', rawFinishReason: 'length',
    ...metadata,
    get output(): never { throw error },
  })
  beforeEach(() => {
    vi.spyOn(console, 'info').mockImplementation(() => undefined)
    vi.spyOn(console, 'error').mockImplementation(() => undefined)
  })
  afterEach(() => vi.restoreAllMocks())

  it.each(['object', 'array'] as const)('%s returns the original valid output with one usage log and one provider call', async kind => {
    const output = kind === 'object' ? { title: 'Soup' } : [{ title: 'Soup' }]
    mocks.generateText.mockResolvedValueOnce({ output, usage })
    await expect(invoke(kind)).resolves.toBe(output)
    expect(mocks.generateText).toHaveBeenCalledTimes(1)
    expect(console.info).toHaveBeenCalledExactlyOnceWith('[ai-usage]', expect.objectContaining(usage))
    expect(console.error).not.toHaveBeenCalled()
    expect(mocks.withAIAbuseControl).toHaveBeenCalledExactlyOnceWith('recipe-ingest', 'private-uid', expect.any(Function), undefined)
  })

  it.each(['object', 'array'] as const)('%s preserves getter errors with safe metadata and unchanged limits', async kind => {
    const error = new NoOutputGeneratedError({ message: secret })
    mocks.generateText.mockResolvedValueOnce(failedResult(error, { response: { id: secret }, providerMetadata: { secret } }))
    await expect(invoke(kind, { timeout: 999999, maxRetries: 99, maxOutputTokens: 999999 })).rejects.toBe(error)
    expect(diagnostic()).toMatchObject({
      provider: 'vercel-ai-gateway', model: 'openai/gpt-5.6-luna', feature: 'recipe-ingest', promptVersion: 'v2',
      stage: 'structured_output', finishReason: 'length', rawFinishReasonCategory: 'length',
      ...usage, outputTextLength: secret.length, errorCategory: 'no_output_generated',
      maxOutputTokens: 2500, timeoutMs: 45000, maxRetries: 1, elapsedMs: expect.any(Number),
      correlationId: expect.stringMatching(/^[a-f0-9-]{36}$/), responseIdHash: expect.stringMatching(/^[a-f0-9]{64}$/),
    })
    expect(console.info).toHaveBeenCalledTimes(1)
    expect(console.error).toHaveBeenCalledTimes(1)
    expect(mocks.generateText).toHaveBeenCalledTimes(1)
    expect(mocks.generateText.mock.calls[0][0]).toMatchObject({ timeout: 45000, maxRetries: 1, maxOutputTokens: 2500 })
    expect(JSON.stringify([vi.mocked(console.error).mock.calls, vi.mocked(console.info).mock.calls])).not.toContain(secret)
    expect(JSON.stringify(diagnostic())).not.toContain('private-uid')
  })

  it.each(['object', 'array'] as const)('%s identifies generation failure without assuming a result', async kind => {
    const error = new APICallError({ message: secret, url: 'https://private.test/?key=secret', requestBodyValues: { secret }, statusCode: 503, responseBody: secret })
    mocks.generateText.mockRejectedValueOnce(error)
    await expect(invoke(kind)).rejects.toBe(error)
    expect(diagnostic()).toMatchObject({ stage: 'generation', errorCategory: 'provider_api_error', finishReason: 'missing', rawFinishReasonCategory: 'missing' })
    expect(diagnostic().outputTextLength).toBeUndefined()
    expect(console.info).not.toHaveBeenCalled()
    expect(mocks.generateText).toHaveBeenCalledTimes(1)
    expect(JSON.stringify(diagnostic())).not.toContain(secret)
    expect(JSON.stringify(diagnostic())).not.toContain('private.test')
  })

  it.each([
    [undefined, 'missing'], [null, 'missing'], ['stop', 'stop'], ['content-filter', 'content-filter'],
    ['tool-calls', 'tool-calls'], ['error', 'error'], ['other', 'other'], [secret, 'unknown'],
  ])('categorizes finish reason %s without copying unexpected values', async (finishReason, expected) => {
    mocks.generateText.mockResolvedValueOnce(failedResult(new NoOutputGeneratedError(), { finishReason, rawFinishReason: finishReason }))
    await expect(invoke('object')).rejects.toBeInstanceOf(finishReason === 'content-filter' ? AIContentFilteredError : NoOutputGeneratedError)
    expect(diagnostic()).toMatchObject({
      finishReason: expected, rawFinishReasonCategory: expected,
      errorCategory: finishReason === 'content-filter' ? 'content_filtered' : 'no_output_generated',
    })
    expect(JSON.stringify(diagnostic())).not.toContain(secret)
  })

  it.each([
    [new JSONParseError({ text: secret, cause: new Error(secret) }), 'invalid_json'],
    [new TypeValidationError({ value: { secret }, cause: new Error(secret) }), 'schema_validation'],
  ])('uses SDK error identification for parsing failures with safe error-carried metadata', async (cause, expected) => {
    const error = new NoObjectGeneratedError({ cause, text: secret, response: { id: secret, modelId: secret, timestamp: new Date() }, usage: usage as LanguageModelUsage, finishReason: 'stop' })
    mocks.generateText.mockRejectedValueOnce(error)
    await expect(invoke('object')).rejects.toBe(error)
    expect(diagnostic()).toMatchObject({ stage: 'generation', errorCategory: expected, finishReason: 'stop', ...usage, outputTextLength: secret.length })
    expect(console.info).not.toHaveBeenCalled()
    expect(JSON.stringify(diagnostic())).not.toContain(secret)
  })

  it.each([undefined, { inputTokens: NaN, outputTokens: -1, totalTokens: secret }])('tolerates missing or invalid usage %s', async metadata => {
    const error = new NoOutputGeneratedError()
    mocks.generateText.mockResolvedValueOnce(failedResult(error, { usage: metadata }))
    await expect(invoke('object')).rejects.toBe(error)
    for (const field of ['inputTokens', 'outputTokens', 'totalTokens']) expect(diagnostic()[field]).toBeUndefined()
    expect(console.info).toHaveBeenCalledTimes(1)
  })

  it('tolerates throwing metadata getters without masking the output failure', async () => {
    const error = new NoOutputGeneratedError()
    const result = failedResult(error)
    for (const field of ['usage', 'text', 'finishReason', 'rawFinishReason', 'response']) {
      Object.defineProperty(result, field, { get() { throw new Error(secret) } })
    }
    mocks.generateText.mockResolvedValueOnce(result)
    await expect(invoke('array')).rejects.toBe(error)
    expect(diagnostic()).toMatchObject({ errorCategory: 'no_output_generated', finishReason: 'missing' })
  })

  it('preserves the original exception when diagnostic logging fails', async () => {
    const error = new NoOutputGeneratedError()
    vi.mocked(console.error).mockImplementation(() => { throw new Error('log sink failed') })
    mocks.generateText.mockResolvedValueOnce(failedResult(error))
    await expect(invoke('object')).rejects.toBe(error)
  })

  it.each(['object', 'array'] as const)('%s rejects filtering before accessing output, with one usage event and safe diagnostics', async kind => {
    const output = vi.fn(() => { throw new NoOutputGeneratedError({ message: secret }) })
    const result = failedResult(undefined, {
      finishReason: 'content-filter', rawFinishReason: secret,
      response: { id: secret, body: secret }, providerMetadata: { secret },
    })
    Object.defineProperty(result, 'output', { get: output })
    mocks.generateText.mockResolvedValueOnce(result)
    const error = await invoke(kind).catch(error => error)
    expect(error).toBeInstanceOf(AIContentFilteredError)
    expect(error).toMatchObject({ name: 'AIContentFilteredError', message: 'The AI provider filtered this response.' })
    expect(Object.keys(error)).toEqual(['name'])
    expect(error.cause).toBeUndefined()
    expect(output).not.toHaveBeenCalled()
    expect(mocks.generateText).toHaveBeenCalledOnce()
    expect(console.info).toHaveBeenCalledExactlyOnceWith('[ai-usage]', expect.objectContaining(usage))
    expect(console.error).toHaveBeenCalledOnce()
    expect(diagnostic()).toMatchObject({
      stage: 'structured_output', finishReason: 'content-filter', rawFinishReasonCategory: 'unknown',
      errorCategory: 'content_filtered', ...usage, outputTextLength: secret.length,
      correlationId: expect.stringMatching(/^[a-f0-9-]{36}$/), responseIdHash: expect.stringMatching(/^[a-f0-9]{64}$/),
      maxOutputTokens: 2500, timeoutMs: 45000, maxRetries: 1, elapsedMs: expect.any(Number),
    })
    expect(vi.mocked(console.info).mock.invocationCallOrder[0]).toBeLessThan(vi.mocked(console.error).mock.invocationCallOrder[0])
    const serialized = JSON.stringify([error, vi.mocked(console.info).mock.calls, vi.mocked(console.error).mock.calls])
    expect(serialized).not.toContain(secret)
    expect(serialized).not.toContain('private-uid')
  })

  it.each(['object', 'array'] as const)('%s rejects filtered output even when it appears valid', async kind => {
    mocks.generateText.mockResolvedValueOnce({
      output: kind === 'object' ? { title: 'Soup' } : [{ title: 'Soup' }],
      usage, finishReason: 'content-filter',
    })
    await expect(invoke(kind)).rejects.toBeInstanceOf(AIContentFilteredError)
    expect(mocks.generateText).toHaveBeenCalledOnce()
    expect(console.info).toHaveBeenCalledOnce()
  })

  it.each(['info', 'error'] as const)('preserves typed rejection when the %s diagnostic sink fails', async sink => {
    vi.mocked(console[sink]).mockImplementation(() => { throw new Error(secret) })
    mocks.generateText.mockResolvedValueOnce(failedResult(new Error(secret), { finishReason: 'content-filter' }))
    await expect(invoke('object')).rejects.toBeInstanceOf(AIContentFilteredError)
    expect(console.info).toHaveBeenCalledOnce()
    expect(console.error).toHaveBeenCalledOnce()
    expect(mocks.generateText).toHaveBeenCalledOnce()
  })

  it('keeps typed rejection when safe diagnostic metadata getters throw', async () => {
    const result = failedResult(undefined, { finishReason: 'content-filter' })
    for (const field of ['usage', 'text', 'rawFinishReason', 'response']) {
      Object.defineProperty(result, field, { get() { throw new Error(secret) } })
    }
    mocks.generateText.mockResolvedValueOnce(result)
    await expect(invoke('array')).rejects.toBeInstanceOf(AIContentFilteredError)
    expect(diagnostic()).toMatchObject({ finishReason: 'content-filter', errorCategory: 'content_filtered' })
    expect(JSON.stringify(diagnostic())).not.toContain(secret)
  })

  it.each([undefined, null, 'other', 'unknown', 'CONTENT-FILTER'])('does not infer filtering from raw metadata or error text when normalized reason is %s', async finishReason => {
    const error = new NoOutputGeneratedError({ message: 'content-filter provider message' })
    mocks.generateText.mockResolvedValueOnce(failedResult(error, {
      finishReason, rawFinishReason: 'content-filter', providerMetadata: { finishReason: 'content-filter' },
    }))
    await expect(invoke('object')).rejects.toBe(error)
    expect(diagnostic().errorCategory).toBe('no_output_generated')
  })

  it('accepts valid output when only the raw finish reason claims filtering', async () => {
    const output = { title: 'Soup' }
    mocks.generateText.mockResolvedValueOnce({ output, usage, finishReason: 'stop', rawFinishReason: 'content-filter' })
    await expect(invoke('object')).resolves.toBe(output)
    expect(console.error).not.toHaveBeenCalled()
  })

  it('preserves a usage logging exception for an unrelated completion', async () => {
    const error = new Error('usage sink failed')
    vi.mocked(console.info).mockImplementation(() => { throw error })
    mocks.generateText.mockResolvedValueOnce({ output: { title: 'Soup' }, usage, finishReason: 'stop' })
    await expect(invoke('object')).rejects.toBe(error)
    expect(console.error).not.toHaveBeenCalled()
  })

  it.each(['object', 'array'] as const)('%s rejects an installed-SDK filtered completion without parsing or retrying', async kind => {
    const sdk = await vi.importActual<typeof import('ai')>('ai')
    const text = kind === 'object' ? '{"title":"Soup"}' : '[{"title":"Soup"}]'
    const model = new MockLanguageModelV3({ doGenerate: {
      content: [{ type: 'text', text }],
      finishReason: { unified: 'content-filter', raw: secret },
      usage: { inputTokens: { total: 10, noCache: 10, cacheRead: 0, cacheWrite: 0 }, outputTokens: { total: 4, text: 4, reasoning: 0 } },
      warnings: [],
    } })
    mocks.generateText.mockImplementationOnce(options => sdk.generateText({
      ...options, model, output: kind === 'object' ? sdk.Output.object({ schema }) : sdk.Output.array({ element: schema }),
    }))
    await expect(invoke(kind)).rejects.toBeInstanceOf(AIContentFilteredError)
    expect(model.doGenerateCalls).toHaveLength(1)
    expect(console.info).toHaveBeenCalledOnce()
    expect(diagnostic()).toMatchObject({ finishReason: 'content-filter', errorCategory: 'content_filtered', ...usage })
    expect(JSON.stringify(diagnostic())).not.toContain(secret)
    expect(JSON.stringify(diagnostic())).not.toContain(text)
  })

  it.each(['object', 'array'] as const)('%s releases real abuse-control leases after each filtered response', async kind => {
    const actual = await vi.importActual<typeof import('@/lib/aiAbuseControl')>('@/lib/aiAbuseControl')
    usageDocuments.clear()
    // Three sequential rejections exceed the generation concurrency ceiling if
    // any of the previous two leases remain active.
    for (let index = 0; index < 3; index++) {
      mocks.withAIAbuseControl.mockImplementationOnce(actual.withAIAbuseControl)
      mocks.generateText.mockResolvedValueOnce({ usage, finishReason: 'content-filter', output: { title: secret } })
      await expect(invoke(kind)).rejects.toBeInstanceOf(AIContentFilteredError)
      expect(usageDocuments.size).toBe(1)
      const [path, state] = [...usageDocuments][0]
      expect(path).toMatch(/^_internalAiUsage\/[a-f0-9]{64}$/)
      expect(state.leases).toEqual({})
      expect(state.totalDailyCount).toBe(index + 1)
      expect(state.classes).toMatchObject({ generation: { dailyCount: index + 1, windowCount: index + 1 } })
      expect(JSON.stringify(state)).not.toContain(secret)
    }
    expect(mocks.generateText).toHaveBeenCalledTimes(3)
    expect(console.info).toHaveBeenCalledTimes(3)
    expect(mocks.generateText.mock.calls[0][0]).toMatchObject({ timeout: 90000, maxOutputTokens: 5000, maxRetries: 1 })
  })

  it.each([['TimeoutError', 'timeout'], ['AbortError', 'cancelled'], [secret, 'unknown_error']])('allowlists error name %s', async (name, expected) => {
    const error = Object.assign(new Error(secret), { name })
    mocks.generateText.mockRejectedValueOnce(error)
    await expect(invoke('object')).rejects.toBe(error)
    expect(diagnostic().errorCategory).toBe(expected)
    expect(JSON.stringify(diagnostic())).not.toContain(secret)
  })

  it.each([
    ['stop', '{"title":"Soup"}', undefined],
    ['length', '{"title":"Soup"}', 'no_output_generated'],
    [undefined, '{"title":"Soup"}', 'no_output_generated'],
    ['stop', '{private invalid json', 'invalid_json'],
    ['stop', '{"title":42}', 'schema_validation'],
  ] as const)('verifies installed SDK boundary for %s / %s', async (finishReason, text, expected) => {
    const sdk = await vi.importActual<typeof import('ai')>('ai')
    const model = new MockLanguageModelV3({ doGenerate: {
      content: [{ type: 'text', text }],
      // Deliberately omit unified metadata to exercise the historical hypothesis
      // against this installed SDK, without a live provider call.
      finishReason: { unified: finishReason as 'stop' | 'length', raw: finishReason },
      usage: { inputTokens: { total: 10, noCache: 10, cacheRead: 0, cacheWrite: 0 }, outputTokens: { total: 4, text: 4, reasoning: 0 } },
      warnings: [],
    } })
    mocks.generateText.mockImplementationOnce(options => sdk.generateText({ ...options, model, output: sdk.Output.object({ schema }) }))
    if (!expected) {
      await expect(invoke('object')).resolves.toEqual({ title: 'Soup' })
      expect(console.error).not.toHaveBeenCalled()
    } else {
      await expect(invoke('object')).rejects.toBeInstanceOf(expected === 'no_output_generated' ? NoOutputGeneratedError : NoObjectGeneratedError)
      expect(diagnostic()).toMatchObject({
        stage: expected === 'no_output_generated' ? 'structured_output' : 'generation',
        errorCategory: expected, finishReason: finishReason ?? 'missing', outputTextLength: text.length,
      })
    }
    expect(model.doGenerateCalls).toHaveLength(1)
    expect(console.info).toHaveBeenCalledTimes(expected === 'invalid_json' || expected === 'schema_validation' ? 0 : 1)
  })
})
