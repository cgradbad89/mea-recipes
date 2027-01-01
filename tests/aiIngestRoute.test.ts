import { beforeEach, describe, expect, it, vi } from 'vitest'
import { NextRequest } from 'next/server'

const mocks = vi.hoisted(() => ({
  verifyAuthToken: vi.fn(),
  generateAIObject: vi.fn(),
  getComplementaryIngredients: vi.fn(),
  safeFetchText: vi.fn(),
  suggestCookingMethods: vi.fn(),
}))

vi.mock('@/lib/firebaseAdmin', () => ({ verifyAuthToken: mocks.verifyAuthToken }))
vi.mock('@/lib/ai', async importOriginal => ({
  ...await importOriginal<typeof import('@/lib/ai')>(),
  generateAIObject: mocks.generateAIObject,
}))
vi.mock('@/lib/cookingMethods', async importOriginal => ({
  ...await importOriginal<typeof import('@/lib/cookingMethods')>(),
  suggestCookingMethods: mocks.suggestCookingMethods,
}))
vi.mock('@/lib/flavorPairings', () => ({
  getComplementaryIngredients: mocks.getComplementaryIngredients,
}))
vi.mock('@/lib/safeFetch', () => ({ safeFetchText: mocks.safeFetchText }))

import { POST } from '@/app/api/ai-ingest/route'
import { RECIPE_SCHEMA, SYSTEM_PROMPT, IMPORT_SYSTEM_PROMPT, MAX_IMPORT_EVIDENCE_LENGTH } from '@/lib/aiIngestContract'
import { AIAbuseControlError } from '@/lib/aiAbuseControl'
import { AIContentFilteredError } from '@/lib/ai'
import { NoOutputGeneratedError } from 'ai'
import { suggestCookingMethods } from '@/lib/cookingMethods'
import { RECIPE_CATEGORIES } from '@/lib/recipeCategories'
import { MAX_COOK_NOTES_LENGTH } from '@/lib/cookNotes'

const parsedRecipe = {
  title: 'Cacio e Pepe',
  cuisine: 'italian',
  category: 'Pasta, Noodles & Rice',
  ingredients: ['8 oz spaghetti', '1 cup pecorino'],
  instructions: ['Boil pasta.', 'Toss with cheese and pepper.'],
  imageURL: 'https://images.example/parsed.jpg',
  description: 'A Roman pasta.',
  servings: '2',
  prepTime: '5 min',
  cookTime: '15 min',
}

const parsedEvidence = ['Cacio e Pepe', 'Ingredients', ...parsedRecipe.ingredients, 'Instructions', ...parsedRecipe.instructions].join('\n')

function request(body: BodyInit = JSON.stringify({ text: 'Recipe text' })) {
  return new NextRequest('http://localhost/api/ai-ingest', {
    method: 'POST',
    headers: { Authorization: 'Bearer test-token', 'Content-Type': 'application/json' },
    body,
  })
}

function jsonRequest(body: unknown) {
  return request(JSON.stringify(body))
}

function recipeHtml(recipe: Record<string, unknown>) {
  return `<script type="application/ld+json">${JSON.stringify(recipe)}</script><article>${parsedEvidence}</article>`
}

describe('POST /api/ai-ingest', () => {
  beforeEach(async () => {
    mocks.verifyAuthToken.mockResolvedValue('user-123')
    mocks.getComplementaryIngredients.mockReturnValue([])
    const actual = await vi.importActual<typeof import('@/lib/cookingMethods')>('@/lib/cookingMethods')
    mocks.suggestCookingMethods.mockImplementation(actual.suggestCookingMethods)
  })

  it('uses the exact canonical category vocabulary in the prompt', () => {
    RECIPE_CATEGORIES.forEach(category => expect(SYSTEM_PROMPT).toContain(category))
    expect(SYSTEM_PROMPT).not.toContain('Pasta Noodles & Rice')
    expect(SYSTEM_PROMPT).not.toContain('Breakfast Snacks & Sides')
  })

  it.each([
    { mode: 'generate', body: { generate: 'Cheese pasta' }, model: 'Makes 2 dozen', expected: '24' },
    { mode: 'text', body: { text: parsedEvidence }, model: '1 1/2 servings', expected: '1.5' },
    { mode: 'text with an unknown yield', body: { text: parsedEvidence }, model: 'a crowd', expected: '' },
    { mode: 'html', body: { html: recipeHtml({ '@type': 'Recipe', recipeYield: ['a crowd', '8–10', '12'] }) }, model: '12', expected: '8' },
    { mode: 'html with an unknown publisher yield', body: { html: recipeHtml({ '@type': 'Recipe', recipeYield: ['a crowd', ''] }) }, model: '12', expected: '' },
    { mode: 'url', body: { url: 'https://recipes.example/pasta' }, model: '4 servings', expected: '4' },
  ])('normalizes servings in $mode without blocking import', async ({ body, model, expected }) => {
    mocks.generateAIObject.mockResolvedValueOnce({ ...parsedRecipe, servings: model })
    if (body.url) mocks.safeFetchText.mockResolvedValueOnce({ ok: true, text: recipeHtml({ '@type': 'Recipe' }) })
    const response = await POST(jsonRequest(body))
    expect(response.status).toBe(200)
    expect((await response.json()).servings).toBe(expected)
  })

  it.each([
    { html: '<main>Recipe</main>', sourceURL: 'https://recipes.example/one', cookNotes: 'x'.repeat(MAX_COOK_NOTES_LENGTH + 1) },
    { html: '<main>Recipe</main>', sourceURL: 'https://recipes.example/one', cookNotes: '\u000cInvalid text' },
    { html: '<main>Recipe</main>', sourceURL: 'https://recipes.example/one', cookNotes: { html: '<p>Note</p>' } },
    { text: 'Recipe text', sourceURL: 'https://recipes.example/one', cookNotes: 'A note' },
    { html: '<main>Recipe</main>', cookNotes: 'A note' },
  ])('rejects Cook Notes outside their size, shape or attributed HTML boundary %#', async body => {
    expect((await POST(jsonRequest(body))).status).toBe(400)
    expect(mocks.generateAIObject).not.toHaveBeenCalled()
    expect(mocks.safeFetchText).not.toHaveBeenCalled()
  })

  it('suggests methods from complete structured instructions rather than replaced AI rows', async () => {
    const instructions = ['Prepare the beans.', 'Pressure cook the beans for 25 minutes.']
    mocks.generateAIObject.mockResolvedValueOnce({ ...parsedRecipe, instructions: ['Air fry for 5 minutes.'] })
    const response = await POST(jsonRequest({
      html: recipeHtml({ '@type': 'Recipe', name: 'Beans', recipeIngredient: ['1 cup beans'], recipeInstructions: instructions }),
      sourceURL: 'https://recipes.example/beans',
    }))
    expect(response.status).toBe(200)
    await expect(response.json()).resolves.toMatchObject({
      instructions, suggestedCookingMethods: [{ method: 'pressure_cooker', stepIndex: 1 }],
    })
    expect(mocks.generateAIObject).toHaveBeenCalledOnce()
    expect(mocks.safeFetchText).not.toHaveBeenCalled()
  })

  it('suggests from generated instructions in the existing model call', async () => {
    mocks.generateAIObject.mockResolvedValueOnce({ ...parsedRecipe, instructions: ['Grill the vegetables until tender.'] })
    const response = await POST(jsonRequest({ generate: 'Grilled vegetables' }))
    const data = await response.json()
    expect(data.suggestedCookingMethods).toEqual([{ method: 'grill', stepIndex: 0 }])
    expect(data).not.toHaveProperty('cookingMethods')
    expect(mocks.generateAIObject).toHaveBeenCalledOnce()
  })

  it('uses the restored slow cooker evidence index from final source instructions', async () => {
    const instructions = [
      'Put the meat in a slow cooker.',
      'Lay sliced onions around the meat.',
      'Cover and cook for 6 hours on low.',
    ]
    mocks.generateAIObject.mockResolvedValueOnce({ ...parsedRecipe, instructions: ['Air fry for 5 minutes.'] })
    const response = await POST(jsonRequest({
      html: recipeHtml({ '@type': 'Recipe', name: 'Braised meat', recipeIngredient: ['1 lb meat'], recipeInstructions: instructions }),
      sourceURL: 'https://recipes.example/braised-meat',
    }))

    expect(response.status).toBe(200)
    await expect(response.json()).resolves.toMatchObject({
      instructions, suggestedCookingMethods: [{ method: 'slow_cooker', stepIndex: 2 }],
    })
    expect(mocks.generateAIObject).toHaveBeenCalledOnce()
    expect(mocks.safeFetchText).not.toHaveBeenCalled()
  })

  it('suggests from grounded pasted instructions with no extra model call', async () => {
    const instructions = ['Transfer the beans to the slow cooker.', 'Cover and cook on low for 8 hours.']
    mocks.generateAIObject.mockResolvedValueOnce({ ...parsedRecipe, instructions })
    const response = await POST(jsonRequest({ text: [...parsedRecipe.ingredients, ...instructions].join('\n') }))
    expect(response.status).toBe(200)
    await expect(response.json()).resolves.toMatchObject({
      suggestedCookingMethods: [{ method: 'slow_cooker', stepIndex: 1 }],
    })
    expect(mocks.generateAIObject).toHaveBeenCalledOnce()
  })

  it('accepts canonical punctuated/Sides output and rejects legacy AI categories', () => {
    expect(RECIPE_SCHEMA.safeParse({ ...parsedRecipe, category: 'Sides' }).success).toBe(true)
    expect(RECIPE_SCHEMA.safeParse({ ...parsedRecipe, category: 'Sauces & Condiments' }).success).toBe(true)
    expect(RECIPE_SCHEMA.safeParse({ ...parsedRecipe, category: 'Pasta, Noodles & Rice' }).success).toBe(true)
    expect(RECIPE_SCHEMA.safeParse({ ...parsedRecipe, category: 'Pasta Noodles & Rice' }).success).toBe(false)
    expect(RECIPE_SCHEMA.safeParse({ ...parsedRecipe, category: 'Breakfast, Snacks & Sides' }).success).toBe(false)
    expect(RECIPE_SCHEMA.safeParse({
      ...parsedRecipe,
      ingredients: Array.from({ length: 201 }, () => 'ingredient'),
    }).success).toBe(false)
  })

  it('preserves the auth guard', async () => {
    mocks.verifyAuthToken.mockResolvedValueOnce(null)

    const response = await POST(request())

    expect(response.status).toBe(401)
    await expect(response.json()).resolves.toEqual({ error: 'Unauthorized' })
    expect(mocks.generateAIObject).not.toHaveBeenCalled()
    expect(mocks.safeFetchText).not.toHaveBeenCalled()
  })

  it('accepts dish generation and preserves FlavorGraph-informed generation output', async () => {
    mocks.getComplementaryIngredients.mockReturnValueOnce(['black pepper'])
    mocks.generateAIObject.mockResolvedValueOnce({ ...parsedRecipe, title: '' })

    const response = await POST(jsonRequest({ generate: 'Cacio e Pepe' }))
    const data = await response.json()

    expect(response.status).toBe(200)
    expect(data).toEqual({ ...parsedRecipe, title: 'Cacio e Pepe', sourceURL: '', suggestedCookingMethods: [] })
    expect(mocks.getComplementaryIngredients).toHaveBeenCalled()
    expect(mocks.generateAIObject).toHaveBeenCalledWith(expect.objectContaining({
      feature: 'recipe-generation',
      userId: 'user-123',
      schema: expect.anything(),
    }))
    expect(mocks.generateAIObject.mock.calls[0][0].prompt).toContain('black pepper')
  })

  it('routes URL import through the SSRF-safe fetcher and preserves metadata precedence', async () => {
    mocks.safeFetchText.mockResolvedValueOnce({
      ok: true,
      text: `<html><title>Fetched Recipe | Site</title><script>ignore()</script><body>${parsedEvidence}</body></html>`,
    })
    mocks.generateAIObject.mockResolvedValueOnce({ ...parsedRecipe, title: '' })
    const body = {
      url: 'https://recipes.example/cacio',
      imageURL: 'https://images.example/provided.jpg',
      prepTime: '10 min',
      cookTime: '20 min',
    }

    const response = await POST(jsonRequest(body))
    const data = await response.json()

    expect(response.status).toBe(200)
    expect(mocks.safeFetchText).toHaveBeenCalledWith(body.url, expect.objectContaining({
      headers: expect.objectContaining({ Accept: 'text/html' }),
    }))
    expect(mocks.generateAIObject.mock.calls[0][0].prompt).not.toContain('ignore()')
    expect(data).toEqual({
      ...parsedRecipe,
      title: 'Fetched Recipe',
      suggestedCookingMethods: [],
      sourceURL: body.url,
      imageURL: body.imageURL,
      prepTime: body.prepTime,
      cookTime: body.cookTime,
    })
  })

  it('uses publisher yield and structured image before AI guesses', async () => {
    mocks.safeFetchText.mockResolvedValueOnce({
      ok: true,
      text: `<script type="application/ld+json">${JSON.stringify({
        '@type': 'Recipe', image: { url: 'https://images.example/source.jpg' }, recipeYield: '4 servings',
        nutrition: {
          calories: '420 calories', proteinContent: '28 g', carbohydrateContent: '36 g',
          fatContent: '18 g', fiberContent: '6 g', sugarContent: '7 g',
        },
      })}</script><title>Publisher Recipe | Site</title><body>${parsedEvidence}</body>`,
    })
    mocks.generateAIObject.mockResolvedValueOnce(parsedRecipe)

    const response = await POST(jsonRequest({ url: 'https://recipes.example/publisher' }))
    const data = await response.json()

    expect(data.imageURL).toBe('https://images.example/source.jpg')
    expect(data.servings).toBe('4')
    expect(data).not.toHaveProperty('sourceNutrition')
  })

  it('prefers valid bookmarklet facts over AI image guesses when the source fetch has none', async () => {
    mocks.safeFetchText.mockResolvedValueOnce({ ok: true, text: `<title>Recipe | Site</title><body>${parsedEvidence}</body>` })
    mocks.generateAIObject.mockResolvedValueOnce(parsedRecipe)

    const response = await POST(jsonRequest({
      url: 'https://recipes.example/bookmarklet',
      imageURL: 'https://images.example/bookmarklet.jpg',
      sourceNutrition: {
        calories: 420, proteinContent: '28 grams', carbohydrateContent: '36 g', fatContent: '18 g',
        fiberContent: '6 g', sugarContent: '7 g', recipeYield: 4,
      },
    }))
    const data = await response.json()

    expect(data.imageURL).toBe('https://images.example/bookmarklet.jpg')
    expect(data).not.toHaveProperty('sourceNutrition')
  })

  it('accepts and ignores an installed bookmarklet’s old sourceNutrition field', async () => {
    mocks.generateAIObject.mockResolvedValueOnce(parsedRecipe)
    const response = await POST(jsonRequest({
      html: '<body>' + parsedEvidence + '</body>',
      sourceURL: 'https://recipes.example/old',
      sourceNutrition: { calories: 4321, recipeYield: 99, servingSize: 'legacy marker' },
    }))
    expect(response.status).toBe(200)
    const data = await response.json()
    expect(data.servings).toBe(parsedRecipe.servings)
    expect(data).not.toHaveProperty('sourceNutrition')
    expect(JSON.stringify(mocks.generateAIObject.mock.calls.at(-1))).not.toContain('legacy marker')
  })

  it('accepts direct HTML import', async () => {
    mocks.generateAIObject.mockResolvedValueOnce(parsedRecipe)

    const response = await POST(jsonRequest({ html: `<article>${parsedEvidence}</article>` }))

    expect(response.status).toBe(200)
    expect(mocks.safeFetchText).not.toHaveBeenCalled()
    expect(mocks.generateAIObject).toHaveBeenCalledWith(expect.objectContaining({
      feature: 'recipe-ingest',
      prompt: expect.stringContaining('Cacio e Pepe'),
    }))
  })

  it('extracts complete publisher facts from direct HTML imports too', async () => {
    mocks.generateAIObject.mockResolvedValueOnce(parsedRecipe)
    const html = recipeHtml({
      '@type': 'Recipe', image: '/direct-html.jpg', recipeYield: '2 servings',
      nutrition: {
        calories: '300 calories', proteinContent: '15 g', carbohydrateContent: '20 g',
        fatContent: '10 g', fiberContent: '4 g', sugarContent: '2 g',
      },
    })

    const response = await POST(jsonRequest({ html }))
    const data = await response.json()

    // No page URL was supplied, so a relative source image is not usable.
    expect(data.imageURL).toBe(parsedRecipe.imageURL)
    expect(data.servings).toBe('2')
    expect(data).not.toHaveProperty('sourceNutrition')
  })

  it('accepts pasted text import', async () => {
    mocks.generateAIObject.mockResolvedValueOnce(parsedRecipe)

    const response = await POST(jsonRequest({ text: parsedEvidence }))

    expect(response.status).toBe(200)
    await expect(response.json()).resolves.toEqual({
      ...parsedRecipe,
      sourceURL: '',
      suggestedCookingMethods: [],
    })
    expect(mocks.safeFetchText).not.toHaveBeenCalled()
  })

  it('rejects invalid top-level, missing, and wrong-type request shapes', async () => {
    const invalidBodies = [null, [], {}, { text: 42 }, { text: 'Recipe', prepTime: false }]

    for (const body of invalidBodies) {
      const response = await POST(jsonRequest(body))
      expect(response.status).toBe(400)
    }
    expect(mocks.safeFetchText).not.toHaveBeenCalled()
    expect(mocks.generateAIObject).not.toHaveBeenCalled()
  })

  it('rejects conflicting ingestion modes before fetch or AI work', async () => {
    const response = await POST(jsonRequest({
      url: 'https://recipes.example/cacio',
      text: 'Recipe text',
    }))

    expect(response.status).toBe(400)
    await expect(response.json()).resolves.toEqual({ error: 'Invalid request.' })
    expect(mocks.safeFetchText).not.toHaveBeenCalled()
    expect(mocks.generateAIObject).not.toHaveBeenCalled()
  })

  it('rejects oversized mode and metadata strings before fetch or AI work', async () => {
    const invalidBodies = [
      { url: `https://example.test/${'x'.repeat(2_030)}` },
      { generate: 'x'.repeat(501) },
      { text: 'x'.repeat(250_001) },
      { html: 'x'.repeat(1_500_001) },
      { text: 'Recipe', imageURL: 'x'.repeat(2_049) },
    ]

    for (const body of invalidBodies) {
      const response = await POST(jsonRequest(body))
      expect(response.status).toBe(400)
    }
    expect(mocks.safeFetchText).not.toHaveBeenCalled()
    expect(mocks.generateAIObject).not.toHaveBeenCalled()
  })

  it('returns 413 for a raw body over 2,000,000 bytes', async () => {
    const response = await POST(request(JSON.stringify({ padding: 'x'.repeat(2_000_000) })))

    expect(response.status).toBe(413)
    await expect(response.json()).resolves.toEqual({ error: 'Request payload is too large.' })
    expect(mocks.safeFetchText).not.toHaveBeenCalled()
    expect(mocks.generateAIObject).not.toHaveBeenCalled()
  })

  it('rejects malformed JSON before fetch or AI work', async () => {
    const response = await POST(request('{'))

    expect(response.status).toBe(400)
    await expect(response.json()).resolves.toEqual({ error: 'Invalid request.' })
    expect(mocks.safeFetchText).not.toHaveBeenCalled()
    expect(mocks.generateAIObject).not.toHaveBeenCalled()
  })

  it('sanitizes generation and parsing provider failures', async () => {
    const internalError = new Error('gateway response exposed secret-detail')
    mocks.generateAIObject.mockRejectedValueOnce(internalError)

    const generationResponse = await POST(jsonRequest({ generate: 'Cacio e Pepe' }))
    const generationData = await generationResponse.json()

    expect(generationResponse.status).toBe(500)
    expect(generationData).toEqual({ error: 'AI generation failed or could not parse response' })
    expect(JSON.stringify(generationData)).not.toContain('secret-detail')

    mocks.generateAIObject.mockRejectedValueOnce(internalError)
    const parsingResponse = await POST(jsonRequest({ text: 'Recipe text' }))
    const parsingData = await parsingResponse.json()

    expect(parsingResponse.status).toBe(500)
    expect(parsingData).toEqual({ error: 'AI parsing failed or could not parse response' })
    expect(JSON.stringify(parsingData)).not.toContain('secret-detail')
  })

  it.each([
    ['text', { text: parsedEvidence }],
    ['html', { html: `<article>${parsedEvidence}</article>` }],
    ['bookmarklet', { html: `<article>${parsedEvidence}</article>`, sourceURL: 'https://recipes.example/captured' }],
    ['url', { url: 'https://recipes.example/source' }],
    ['generate', { generate: 'Synthetic bean soup' }],
  ])('returns only the fixed 422 error for filtered %s without a draft or downstream suggestions', async (mode, body) => {
    if (mode === 'url') mocks.safeFetchText.mockResolvedValueOnce({ ok: true, text: `<article>${parsedEvidence}</article>` })
    mocks.generateAIObject.mockRejectedValueOnce(new AIContentFilteredError())
    const response = await POST(jsonRequest(body))
    expect(response.status).toBe(422)
    await expect(response.json()).resolves.toEqual({ error: mode === 'generate'
      ? 'The AI provider blocked this recipe generation request. No recipe was generated.'
      : 'The AI provider blocked processing of this recipe. No recipe was imported.' })
    expect(mocks.generateAIObject).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({
      userId: 'user-123', feature: mode === 'generate' ? 'recipe-generation' : 'recipe-ingest',
    }))
    expect(suggestCookingMethods).not.toHaveBeenCalled()
    expect(mocks.safeFetchText).toHaveBeenCalledTimes(mode === 'url' ? 1 : 0)
  })

  it('does not substitute complete publisher rows for a filtered completion', async () => {
    mocks.generateAIObject.mockRejectedValueOnce(new AIContentFilteredError())
    const response = await POST(jsonRequest({ html: recipeHtml({
      '@type': 'Recipe', recipeIngredient: parsedRecipe.ingredients, recipeInstructions: parsedRecipe.instructions,
    }) }))
    expect(response.status).toBe(422)
    await expect(response.json()).resolves.toEqual({
      error: 'The AI provider blocked processing of this recipe. No recipe was imported.',
    })
    expect(suggestCookingMethods).not.toHaveBeenCalled()
    expect(mocks.generateAIObject).toHaveBeenCalledOnce()
  })

  it.each(['text', 'generate'])('preserves generic structured-output HTTP 500 behavior in %s mode', async mode => {
    mocks.generateAIObject.mockRejectedValueOnce(new NoOutputGeneratedError())
    const response = await POST(jsonRequest({ [mode]: 'Synthetic bean soup' }))
    expect(response.status).toBe(500)
    await expect(response.json()).resolves.toEqual({ error: mode === 'generate'
      ? 'AI generation failed or could not parse response'
      : 'AI parsing failed or could not parse response' })
    expect(suggestCookingMethods).not.toHaveBeenCalled()
    expect(mocks.generateAIObject).toHaveBeenCalledOnce()
  })

  it.each(['text', 'generate'])('identifies filtering by type rather than error name or message in %s mode', async mode => {
    mocks.generateAIObject.mockRejectedValueOnce(Object.assign(new Error('content-filter private provider detail'), {
      name: 'AIContentFilteredError',
    }))
    const response = await POST(jsonRequest({ [mode]: 'Synthetic bean soup' }))
    expect(response.status).toBe(500)
    expect(JSON.stringify(await response.json())).not.toContain('private provider detail')
  })

  it('preserves import concurrency-denial precedence without a second AI call', async () => {
    mocks.generateAIObject.mockRejectedValueOnce(new AIAbuseControlError('concurrency', 90))
    const response = await POST(jsonRequest({ text: parsedEvidence }))
    expect(response.status).toBe(429)
    expect(response.headers.get('Retry-After')).toBe('90')
    await expect(response.json()).resolves.toEqual({
      error: 'AI request limit reached. Try again later.', code: 'ai-request-limited',
    })
    expect(suggestCookingMethods).not.toHaveBeenCalled()
    expect(mocks.generateAIObject).toHaveBeenCalledOnce()
  })

  it('returns the stable sanitized limiter response', async () => {
    mocks.generateAIObject.mockRejectedValueOnce(new AIAbuseControlError('daily', 3_600))

    const response = await POST(jsonRequest({ generate: 'Cacio e Pepe' }))

    expect(response.status).toBe(429)
    expect(response.headers.get('Retry-After')).toBe('3600')
    await expect(response.json()).resolves.toEqual({
      error: 'AI request limit reached. Try again later.',
      code: 'ai-request-limited',
    })
  })

  it('distinguishes post-output source grounding rejection from a structured-output exception', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => undefined)
    try {
      mocks.generateAIObject.mockResolvedValueOnce(parsedRecipe)
      const response = await POST(jsonRequest({ text: 'Unrelated incomplete source evidence' }))
      expect(response.status).toBe(422)
      await expect(response.json()).resolves.toEqual({
        error: 'Could not establish a complete recipe from the supplied source. Open the full recipe or paste its ingredients and instructions.',
      })
      expect(mocks.generateAIObject).toHaveBeenCalledOnce()
      expect(log).not.toHaveBeenCalled()
    } finally { log.mockRestore() }
  })

  it('preserves the stable URL-fetch failure response without exposing internals', async () => {
    mocks.safeFetchText.mockRejectedValueOnce(new Error('DNS credential secret-detail'))

    const response = await POST(jsonRequest({ url: 'https://recipes.example/cacio' }))
    const data = await response.json()

    expect(response.status).toBe(422)
    expect(data).toEqual({
      error: 'Could not fetch URL. Try the bookmarklet or paste text instead.',
    })
    expect(JSON.stringify(data)).not.toContain('secret-detail')
    expect(mocks.generateAIObject).not.toHaveBeenCalled()
  })
})


import { nachosHtml, nachosSource, nachosIngredients, nachosInstructions } from './helpers/bookmarkletFixture'
const nachosAI = { ...parsedRecipe, ingredients: nachosIngredients, instructions: nachosInstructions }

describe('complete browser and public URL ingestion', () => {
  beforeEach(() => {
    mocks.verifyAuthToken.mockResolvedValue('user-123')
    mocks.getComplementaryIngredients.mockReturnValue([])
  })

  it.each([
    ['omitted/reordered', { ...parsedRecipe, ingredients: nachosIngredients.slice(0, 4).reverse(), instructions: nachosInstructions.slice(0, 2).reverse() }],
    ['plausible different dish', parsedRecipe],
  ])('preserves captured 13/7 rows despite %s AI output and never fetches sourceURL', async (_name, ai) => {
    mocks.generateAIObject.mockResolvedValueOnce(ai)
    const response = await POST(jsonRequest({ html: nachosHtml, sourceURL: 'https://recipes.example/authenticated/nachos' }))
    const data = await response.json()
    expect(response.status).toBe(200)
    expect(data.ingredients).toEqual(nachosIngredients)
    expect(data.instructions).toEqual(nachosInstructions)
    expect(data.sourceURL).toBe('https://recipes.example/authenticated/nachos')
    expect(data.imageURL).toBe(nachosSource.image)
    expect(data.prepTime).toBe('PT20M')
    expect(data.cookTime).toBe('PT40M')
    expect(mocks.safeFetchText).not.toHaveBeenCalled()
    expect(mocks.generateAIObject.mock.calls[0][0].system).toBe(IMPORT_SYSTEM_PROMPT)
  })

  it('preserves JSON-LD-only URL recipe facts before removing scripts', async () => {
    mocks.safeFetchText.mockResolvedValueOnce({ ok: true, text: recipeHtml(nachosSource).replace(/<article>[\s\S]*?<\/article>/, '') })
    mocks.generateAIObject.mockResolvedValueOnce({ ...parsedRecipe, ingredients: [], instructions: [] })
    const response = await POST(jsonRequest({ url: 'https://recipes.example/nachos' }))
    const data = await response.json()
    expect(response.status).toBe(200)
    expect(data.ingredients).toEqual(nachosIngredients)
    expect(data.instructions).toEqual(nachosInstructions)
    expect(mocks.safeFetchText).toHaveBeenCalledTimes(1)
    expect(mocks.generateAIObject.mock.calls[0][0].prompt).toContain('scallions')
  })

  it('passes the complete long visible URL source including tail beyond 15,000 characters', async () => {
    const visible = nachosHtml.replace(/<script[\s\S]*?<\/script>/, '')
    mocks.safeFetchText.mockResolvedValueOnce({ ok: true, text: `<body><p>${'Introduction '.repeat(2000)}</p>${visible}</body>` })
    mocks.generateAIObject.mockResolvedValueOnce(nachosAI)
    const response = await POST(jsonRequest({ url: 'https://recipes.example/long' }))
    const data = await response.json()
    expect(response.status).toBe(200)
    expect(data.ingredients).toEqual(nachosIngredients)
    expect(data.instructions).toEqual(nachosInstructions)
    const prompt = mocks.generateAIObject.mock.calls[0][0].prompt
    expect(prompt.indexOf(nachosInstructions[6])).toBeGreaterThan(15_000)
  })

  it('reduces oversized page chrome only when a complete structured recipe remains', async () => {
    mocks.safeFetchText.mockResolvedValueOnce({ ok: true, text: `<p>${'x'.repeat(100_000)}</p>${nachosHtml}` })
    mocks.generateAIObject.mockResolvedValueOnce(parsedRecipe)
    const response = await POST(jsonRequest({ url: 'https://recipes.example/chrome' }))
    expect(response.status).toBe(200)
    expect((await response.json()).instructions).toEqual(nachosInstructions)
    expect(mocks.generateAIObject.mock.calls[0][0].prompt.length).toBeLessThan(MAX_IMPORT_EVIDENCE_LENGTH)
  })

  it('rejects model-capacity and structured-row overflows explicitly instead of returning truncated success', async () => {
    for (const html of [
      `<main>${'x'.repeat(MAX_IMPORT_EVIDENCE_LENGTH + 1)}scallions</main>`,
      recipeHtml({ ...nachosSource, recipeIngredient: Array.from({ length: 201 }, () => 'salt') }),
      recipeHtml({ ...nachosSource, recipeInstructions: [{ '@type': 'HowToStep', text: 'x'.repeat(4001) }] }),
    ]) {
      mocks.safeFetchText.mockResolvedValueOnce({ ok: true, text: html })
      const response = await POST(jsonRequest({ url: 'https://recipes.example/oversized' }))
      expect(response.status).toBe(413)
      expect((await response.json()).error).toContain('No content was trimmed')
    }
    expect(mocks.generateAIObject).not.toHaveBeenCalled()
  })

  it('rejects insufficient source evidence and ungrounded replacements in capture mode without URL fallback', async () => {
    mocks.generateAIObject.mockResolvedValueOnce(parsedRecipe)
    const response = await POST(jsonRequest({ html: '<main>Sign in to read the recipe.</main>', sourceURL: 'https://recipes.example/blocked' }))
    expect(response.status).toBe(422)
    expect((await response.json()).error).toContain('complete recipe')
    expect(mocks.safeFetchText).not.toHaveBeenCalled()
  })

  it('uses complete visible fallback for malformed/ambiguous structured evidence', async () => {
    const html = nachosHtml.replace('</head>', `<script type="application/ld+json">${JSON.stringify({ '@type': 'Recipe', recipeIngredient: ['beans'], recipeInstructions: null })}</script></head>`)
    mocks.generateAIObject.mockResolvedValueOnce(nachosAI)
    const response = await POST(jsonRequest({ html, sourceURL: 'https://recipes.example/nachos' }))
    expect(response.status).toBe(200)
    expect((await response.json()).ingredients).toEqual(nachosIngredients)
    expect(mocks.generateAIObject.mock.calls[0][0].prompt).not.toContain('beans')
  })

  it('preserves client image/time precedence over captured source and AI', async () => {
    mocks.generateAIObject.mockResolvedValueOnce(parsedRecipe)
    const response = await POST(jsonRequest({ html: nachosHtml, sourceURL: 'https://recipes.example/nachos', imageURL: '/client.jpg', prepTime: '10 min', cookTime: '50 min', sourceNutrition: {
      calories: 420, proteinContent: 28, carbohydrateContent: 36, fatContent: 18, fiberContent: 6, sugarContent: 7, recipeYield: 4,
    } }))
    const data = await response.json()
    expect(data.imageURL).toBe('https://recipes.example/client.jpg')
    expect(data.prepTime).toBe('10 min')
    expect(data.cookTime).toBe('50 min')
    expect(data).not.toHaveProperty('sourceNutrition')
  })

  it('rejects invalid attribution and url + html ambiguity before fetch or model work', async () => {
    for (const body of [
      { html: nachosHtml, sourceURL: 'javascript:bad' },
      { html: nachosHtml, sourceURL: 'https://user:secret@recipes.example/x' },
      { url: 'https://recipes.example/x', html: nachosHtml },
      { generate: 'nachos', sourceURL: 'https://recipes.example/x' },
    ]) expect((await POST(jsonRequest(body))).status).toBe(400)
    expect(mocks.safeFetchText).not.toHaveBeenCalled()
    expect(mocks.generateAIObject).not.toHaveBeenCalled()
  })
})
