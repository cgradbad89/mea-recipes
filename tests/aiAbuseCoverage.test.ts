import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'

const root = process.cwd()

const AI_ROUTE_BOUNDARIES = [
  'app/api/ai-ingest/route.ts',
  'app/api/grocery-cleanup/route.ts',
  'app/api/new-recipe-suggestions/route.ts',
  'app/api/plan-suggestions/route.ts',
  'app/api/recommendations/route.ts',
  'app/api/recipe-assistant/route.ts',
  'app/api/cooking-step-map/route.ts',
  'app/api/mapping/generate/route.ts',
] as const

function source(path: string): string {
  return readFileSync(join(root, path), 'utf8')
}

describe('AI abuse-control coverage inventory', () => {
  it.each(AI_ROUTE_BOUNDARIES)('%s authenticates and preserves limiter denials', path => {
    const contents = source(path)
    expect(contents).toMatch(/verify(?:Admin|Auth)Token\(req\)/)
    expect(contents).toContain('aiAbuseControlResponse')
  })

  it('keeps the paid Gateway import behind the centralized helper', () => {
    expect(source('lib/ai.ts')).toContain("from '@ai-sdk/gateway'")
    for (const path of AI_ROUTE_BOUNDARIES) {
      expect(source(path)).not.toContain("from '@ai-sdk/gateway'")
    }
  })

  it('does not let optional mapping layers swallow limiter denial', () => {
    expect(source('lib/cookingModeMappingReviewer.ts')).toContain(
      'if (isAIAbuseControlError(error)) throw error',
    )
    expect(source('lib/cookingModeMappingIngestion.ts')).toContain(
      'if (isAIAbuseControlError(error)) throw error',
    )
  })
})
