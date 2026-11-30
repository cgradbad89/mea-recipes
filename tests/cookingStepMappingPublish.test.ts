import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const firestore = vi.hoisted(() => ({ getDoc: vi.fn() }))
vi.mock('firebase/firestore', async importOriginal => {
  const actual = await importOriginal<typeof import('firebase/firestore')>()
  return {
    ...actual,
    doc: vi.fn(() => ({ path: 'recipes/test-recipe' })),
    getDoc: firestore.getDoc,
  }
})
vi.mock('@/lib/firebase', () => ({ db: {} }))

import {
  getRecipeById,
  prepareCookingStepIngredientMap,
} from '@/lib/recipes'
import { buildRecipeContent, type QueuedRecipe } from '@/lib/queue'
import { parseRecipeContent } from '@/lib/recipeContent'
import { computeCookingMappingSourceHash } from '@/lib/cookingStepMapping'
import type { CookingStepIngredientMap } from '@/types/recipe'

const deterministicContent = `INGREDIENTS
1 tsp salt

INSTRUCTIONS
Step 1
Add the salt and stir well.`

const ambiguousContent = `INGREDIENTS
For the sauce:
1 tbsp olive oil

INSTRUCTIONS
Step 1
Add the oil to the marinade.`

function apiResponse(mapping: CookingStepIngredientMap): Response {
  return new Response(JSON.stringify({
    mapping,
    ai: {
      attempted: true,
      status: 'completed',
      resolvedIngredientReferences: 1,
      resolvedPreparedComponents: 0,
    },
  }), { status: 200, headers: { 'Content-Type': 'application/json' } })
}

async function hybridApiMap(content: string): Promise<CookingStepIngredientMap> {
  const parsed = parseRecipeContent(content)
  return {
    schemaVersion: 1,
    parserVersion: 'recipe-content-v1',
    engineVersion: 'hybrid-v4',
    sourceHash: await computeCookingMappingSourceHash(parsed.ingredients, parsed.instructions),
    steps: [{
      instructionIndex: 0,
      ingredients: [{ ingredientIndex: 1, confidence: 'high', provenance: 'ai' }],
    }],
  }
}

describe('publish-time cooking-step map helper', () => {
  beforeEach(() => {
    vi.stubGlobal('fetch', vi.fn())
    firestore.getDoc.mockReset()
  })

  afterEach(() => vi.unstubAllGlobals())

  it('skips the API when deterministic mapping fully resolves the recipe', async () => {
    const mapping = await prepareCookingStepIngredientMap(deterministicContent, 'token')
    expect(mapping!.engineVersion).toBe('deterministic-v5')
    expect(mapping!.steps[0].ingredients[0].ingredientIndex).toBe(0)
    expect(fetch).not.toHaveBeenCalled()
  })

  it('uses a structurally valid API map with the matching source hash', async () => {
    const remote = await hybridApiMap(ambiguousContent)
    vi.mocked(fetch).mockResolvedValueOnce(apiResponse(remote))
    await expect(prepareCookingStepIngredientMap(ambiguousContent, 'token')).resolves.toEqual(remote)
    expect(fetch).toHaveBeenCalledWith('/api/cooking-step-map', expect.objectContaining({
      method: 'POST',
      headers: expect.objectContaining({ Authorization: 'Bearer token' }),
      body: JSON.stringify({ content: ambiguousContent }),
    }))
  })

  it('rejects a valid-looking API map whose source hash does not match', async () => {
    const remote = { ...await hybridApiMap(ambiguousContent), sourceHash: 'b'.repeat(64) }
    vi.mocked(fetch).mockResolvedValueOnce(apiResponse(remote))
    const mapping = await prepareCookingStepIngredientMap(ambiguousContent, 'token')
    expect(mapping!.engineVersion).toBe('deterministic-v5')
    expect(mapping!.sourceHash).not.toBe(remote.sourceHash)
  })

  it('rejects structurally invalid API references and falls back deterministically', async () => {
    const remote = await hybridApiMap(ambiguousContent)
    remote.steps[0].ingredients[0].ingredientIndex = 0 // header index
    vi.mocked(fetch).mockResolvedValueOnce(apiResponse(remote))
    const mapping = await prepareCookingStepIngredientMap(ambiguousContent, 'token')
    expect(mapping!.engineVersion).toBe('deterministic-v5')
    expect(mapping!.steps[0].unresolvedReason).toBe('prepared-component')
  })

  it('falls back deterministically on network failure', async () => {
    vi.mocked(fetch).mockRejectedValueOnce(new Error('offline'))
    const mapping = await prepareCookingStepIngredientMap(ambiguousContent, 'token')
    expect(mapping!.engineVersion).toBe('deterministic-v5')
    expect(mapping!.steps[0].ingredients).toEqual([])
  })

  it('falls back deterministically when the optional request times out', async () => {
    vi.mocked(fetch).mockRejectedValueOnce(new DOMException('Timed out', 'AbortError'))
    const mapping = await prepareCookingStepIngredientMap(ambiguousContent, 'token', 1)
    expect(mapping!.engineVersion).toBe('deterministic-v5')
    expect(mapping!.steps[0].unresolvedReason).toBe('prepared-component')
  })

  it('falls back deterministically when the API returns a failure response', async () => {
    vi.mocked(fetch).mockResolvedValueOnce(new Response('unavailable', { status: 503 }))
    const mapping = await prepareCookingStepIngredientMap(ambiguousContent, 'token', 1)
    expect(mapping!.engineVersion).toBe('deterministic-v5')
  })
})

function queued(overrides: Partial<QueuedRecipe> = {}): QueuedRecipe {
  return {
    title: 'Round Trip',
    cuisine: 'test',
    category: 'Other',
    ingredients: ['1 cup flour', '1 tsp salt'],
    instructions: ['Whisk the flour and salt together.', 'Bake until golden and cooked through.'],
    imageURL: '',
    sourceURL: 'https://recipes.example/round-trip',
    description: 'A representative recipe used for mapping round trips.',
    servings: '4',
    prepTime: '10 min',
    cookTime: '20 min',
    status: 'pending',
    ...overrides,
  }
}

describe('publish content mapping-source round trip', () => {
  it('round-trips normal reviewed ingredients and instructions', () => {
    const recipe = queued()
    const parsed = parseRecipeContent(buildRecipeContent(recipe))
    expect(parsed.ingredients).toEqual(recipe.ingredients)
    expect(parsed.instructions).toEqual(recipe.instructions)
  })

  it('round-trips ingredient subheaders and parenthetical notes', () => {
    const recipe = queued({
      ingredients: ['For the sauce:', '1 cup yogurt (plain)', 'For the salad:', '2 cucumbers'],
    })
    const parsed = parseRecipeContent(buildRecipeContent(recipe))
    expect(parsed.ingredients).toEqual(recipe.ingredients)
  })

  it('round-trips multiple explicit Step N serialized instructions', () => {
    const recipe = queued({
      instructions: [
        'Combine the ingredients until completely smooth.',
        'Cook over medium heat for ten minutes.',
        'Rest the finished dish for five minutes.',
      ],
    })
    const content = buildRecipeContent(recipe)
    expect(content).toContain('Step 1\n')
    expect(content).toContain('Step 3\n')
    expect(parseRecipeContent(content).instructions).toEqual(recipe.instructions)
  })

  it('round-trips repeated ingredient rows and produces the same source hash', async () => {
    const recipe = queued({
      ingredients: ['For the marinade:', '1 tbsp olive oil', 'For the sauce:', '1 tbsp olive oil'],
    })
    const parsed = parseRecipeContent(buildRecipeContent(recipe))
    expect(parsed.ingredients).toEqual(recipe.ingredients)
    const first = await computeCookingMappingSourceHash(recipe.ingredients, recipe.instructions)
    const second = await computeCookingMappingSourceHash(parsed.ingredients, parsed.instructions)
    expect(second).toBe(first)
  })
})

describe('recipe read whitelist', () => {
  it('preserves the persisted cooking-step map through docToRecipe', async () => {
    const mapping = await hybridApiMap(ambiguousContent)
    firestore.getDoc.mockResolvedValueOnce({
      exists: () => true,
      id: 'test-recipe',
      data: () => ({
        recipeID: 'test-recipe',
        title: 'Test Recipe',
        content: ambiguousContent,
        cookingStepIngredientMap: mapping,
      }),
    })
    await expect(getRecipeById('test-recipe')).resolves.toMatchObject({
      cookingStepIngredientMap: mapping,
    })
  })
})


import { nachosQueue } from './helpers/bookmarkletFixture'
it('round-trips all 13/7 bookmarklet rows through publication serialization and recipe readback', async () => {
  const content = buildRecipeContent(nachosQueue)
  const parsed = parseRecipeContent(content)
  expect(parsed.ingredients).toEqual(nachosQueue.ingredients)
  expect(parsed.instructions).toEqual(nachosQueue.instructions)
  expect(parsed.ingredients).toHaveLength(13)
  expect(parsed.instructions).toHaveLength(7)
  firestore.getDoc.mockResolvedValueOnce({ exists: () => true, id: 'synthetic-nachos', data: () => ({ title: nachosQueue.title, content }) })
  const read = await getRecipeById('synthetic-nachos')
  expect(parseRecipeContent(read!.content).ingredients).toEqual(nachosQueue.ingredients)
  expect(parseRecipeContent(read!.content).instructions).toEqual(nachosQueue.instructions)
})

import * as mappingEngine from '@/lib/cookingStepMapping'
describe('optional preparation failure boundary', () => {
  afterEach(() => vi.restoreAllMocks())
  it('omits an unavailable local map and emits only sanitized diagnostics', async () => {
    const warning = vi.spyOn(console, 'warn').mockImplementation(() => {})
    vi.spyOn(mappingEngine, 'buildHashedDeterministicCookingStepMap').mockRejectedValueOnce(new Error('private source/token must not be logged'))
    const fetcher = vi.fn(); vi.stubGlobal('fetch', fetcher)
    await expect(prepareCookingStepIngredientMap(deterministicContent, 'private-token')).resolves.toBeUndefined()
    expect(fetcher).not.toHaveBeenCalled()
    expect(warning).toHaveBeenCalledWith('[cooking-step-map-preparation]', { code: 'local_preparation_unavailable' })
    expect(JSON.stringify(warning.mock.calls)).not.toContain('private')
    vi.unstubAllGlobals()
  })
  it.each([422, 429])('does not inspect or retry optional filtered/limited HTTP %i output', async status => {
    const warning = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const json = vi.fn()
    const fetcher = vi.fn().mockResolvedValue({ ok: false, status, json })
    vi.stubGlobal('fetch', fetcher)
    const map = await prepareCookingStepIngredientMap(ambiguousContent, 'token')
    expect(map!.engineVersion).toBe('deterministic-v5')
    expect(json).not.toHaveBeenCalled()
    expect(fetcher).toHaveBeenCalledOnce()
    expect(warning).toHaveBeenCalledWith('[cooking-step-map-preparation]', { code: 'http_failure', status })
    vi.unstubAllGlobals()
  })
})
