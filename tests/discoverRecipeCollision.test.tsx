// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  createRecipe: vi.fn(),
  prepareCookingStepIngredientMap: vi.fn(),
  computeAndStoreNutrition: vi.fn(),
  triggerCookingModeMappingGeneration: vi.fn(),
  invalidateRecipeCache: vi.fn(),
  getIdToken: vi.fn(),
  refetchRecipes: vi.fn(),
  refetchCookingHistory: vi.fn(),
  addToQueue: vi.fn(),
  getWeekPlan: vi.fn(),
  recipes: [] as unknown[],
  metas: {},
  favorites: new Set<string>(),
  cookingHistory: [] as unknown[],
  user: { uid: 'user-1', getIdToken: vi.fn() },
}))

vi.mock('@/lib/AuthContext', () => ({
  useAuth: () => ({ user: mocks.user }),
}))

vi.mock('@/components/AppDataProvider', () => ({
  useAppData: () => ({
    recipes: mocks.recipes,
    metas: mocks.metas,
    favorites: mocks.favorites,
    cookingHistory: mocks.cookingHistory,
    refetchRecipes: mocks.refetchRecipes,
    refetchCookingHistory: mocks.refetchCookingHistory,
  }),
}))

vi.mock('@/lib/recipes', () => ({
  createRecipe: mocks.createRecipe,
  invalidateRecipeCache: mocks.invalidateRecipeCache,
  computeAndStoreNutrition: mocks.computeAndStoreNutrition,
  prepareCookingStepIngredientMap: mocks.prepareCookingStepIngredientMap,
  triggerCookingModeMappingGeneration: mocks.triggerCookingModeMappingGeneration,
  getTotalTime: () => ({ minutes: 0, display: '' }),
}))

vi.mock('@/lib/queue', () => ({
  addToQueue: mocks.addToQueue,
  buildRecipeContent: (recipe: { ingredients?: string[]; instructions?: string[] }) =>
    `INGREDIENTS\n${(recipe.ingredients || []).join('\n')}\n\nINSTRUCTIONS\n${(recipe.instructions || []).join('\n')}`,
}))

vi.mock('@/lib/userdata', () => ({
  weekIDFromDate: (date: Date) => date.toISOString().slice(0, 10),
  getWeekPlan: mocks.getWeekPlan,
  addRecipeToWeekPlan: vi.fn(),
  resolveRecipeRole: () => 'main',
  plannedRecipeIDList: (ids: string[] | undefined) => ids ?? [],
}))

vi.mock('@/components/RecipeCard', () => ({ default: () => null }))
vi.mock('@/components/RecipeImage', () => ({ default: () => null }))

import DiscoverPage from '@/app/discover/page'

describe('Discover recipe title collision', () => {
  beforeEach(() => {
    const values = new Map<string, string>()
    vi.stubGlobal('localStorage', {
      getItem: (key: string) => values.get(key) ?? null,
      setItem: (key: string, value: string) => values.set(key, value),
      removeItem: (key: string) => values.delete(key),
      clear: () => values.clear(),
    })
    mocks.createRecipe.mockReset().mockRejectedValue(new Error(
      'A recipe with this title already exists. Change the title, or open the existing recipe to edit it intentionally.',
    ))
    mocks.prepareCookingStepIngredientMap.mockReset().mockResolvedValue({
      schemaVersion: 1,
      parserVersion: 'recipe-content-v1',
      engineVersion: 'deterministic-v5',
      sourceHash: 'a'.repeat(64),
      steps: [],
    })
    mocks.computeAndStoreNutrition.mockReset()
    mocks.triggerCookingModeMappingGeneration.mockReset()
    mocks.invalidateRecipeCache.mockReset()
    mocks.getIdToken.mockReset().mockResolvedValue('token')
    mocks.user.getIdToken = mocks.getIdToken
    mocks.refetchRecipes.mockReset()
    mocks.refetchCookingHistory.mockReset()
    mocks.addToQueue.mockReset().mockResolvedValue('synthetic-queue')
    mocks.getWeekPlan.mockReset().mockResolvedValue(null)
    mocks.recipes = []
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(JSON.stringify({
      title: 'Existing Title',
      cuisine: 'Italian',
      category: 'Pasta, Noodles & Rice',
      ingredients: ['1 cup pasta'],
      instructions: ['Cook the pasta.'],
    }), { status: 200, headers: { 'Content-Type': 'application/json' } })))
  })

  afterEach(() => {
    cleanup()
    vi.unstubAllGlobals()
  })

  it('preserves the generated draft, shows the conflict, and never enriches the existing recipe', async () => {
    render(<DiscoverPage />)
    fireEvent.change(screen.getByPlaceholderText(/classic vegetable stir fry/i), {
      target: { value: 'Existing Title' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Generate Recipe' }))

    expect(await screen.findByRole('heading', { name: 'Existing Title' })).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Save to My Recipes' }))

    await waitFor(() => expect(screen.getByText(/already exists/i)).toBeTruthy())
    expect(screen.getByRole('heading', { name: 'Existing Title' })).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Save to My Recipes' })).toBeTruthy()
    expect(mocks.computeAndStoreNutrition).not.toHaveBeenCalled()
    expect(mocks.triggerCookingModeMappingGeneration).not.toHaveBeenCalled()
    expect(mocks.refetchRecipes).not.toHaveBeenCalled()
  })

  it('publishes reviewed direct-generation methods and refreshes once even if readback fails', async () => {
    mocks.createRecipe.mockResolvedValueOnce('synthetic-cooked-beans')
    mocks.refetchRecipes.mockRejectedValueOnce(new Error('Readback unavailable'))
    vi.mocked(fetch).mockResolvedValueOnce(new Response(JSON.stringify({
      title: 'Cooked Beans', cuisine: 'Mexican', category: 'Sides', ingredients: ['1 cup beans'],
      instructions: ['Pressure cook for 25 minutes.'],
      suggestedCookingMethods: [{ method: 'pressure_cooker', stepIndex: 0 }],
    })))
    render(<DiscoverPage />)
    fireEvent.change(screen.getByPlaceholderText(/classic vegetable stir fry/i), { target: { value: 'Cooked Beans' } })
    fireEvent.click(screen.getByRole('button', { name: 'Generate Recipe' }))
    const pressure = await screen.findByRole<HTMLInputElement>('checkbox', { name: 'Instant Pot / Pressure Cooker' })
    expect(pressure.checked).toBe(true)
    fireEvent.click(pressure)
    fireEvent.click(screen.getByRole('checkbox', { name: 'Grill' }))
    fireEvent.click(screen.getByRole('button', { name: 'Save to My Recipes' }))
    expect(await screen.findByText('Saved!')).toBeTruthy()
    expect(mocks.createRecipe.mock.calls[0][0].cookingMethods).toEqual(['grill'])
    expect(mocks.createRecipe.mock.calls[0][0]).not.toHaveProperty('suggestedCookingMethods')
    expect(mocks.refetchRecipes).toHaveBeenCalledOnce()
  })

  it('stages suggestions but no confirmed methods from a new Discover suggestion', async () => {
    mocks.recipes = [{ id: 'existing', title: 'Existing dish', content: 'Cook it.', category: 'Sides', cuisine: 'American' }]
    vi.mocked(fetch).mockResolvedValueOnce(Response.json([{ title: 'Slow Beans', category: 'Sides', cuisine: 'American' }]))
      .mockResolvedValueOnce(Response.json({
        title: 'Slow Beans', category: 'Sides', cuisine: 'American', ingredients: ['1 cup beans'],
        instructions: ['Cook in a slow cooker for 6 hours.'],
        suggestedCookingMethods: [{ method: 'slow_cooker', stepIndex: 0 }],
      }))
    render(<DiscoverPage />)
    fireEvent.click(screen.getByRole('button', { name: 'Suggest new recipes to try' }))
    fireEvent.click(await screen.findByRole('button', { name: 'Add to queue' }))
    await waitFor(() => expect(mocks.addToQueue).toHaveBeenCalledOnce())
    expect(mocks.addToQueue.mock.calls[0][1].suggestedCookingMethods).toEqual([{ method: 'slow_cooker', stepIndex: 0 }])
    expect(mocks.addToQueue.mock.calls[0][1]).not.toHaveProperty('cookingMethods')
    expect(mocks.createRecipe).not.toHaveBeenCalled()
  })

  it('reviews and saves an explicit empty set for a generated plan suggestion', async () => {
    mocks.recipes = [{ id: 'planned', title: 'Planned dish', content: 'Cook it.', category: 'Sides', cuisine: 'American' }]
    mocks.getWeekPlan.mockResolvedValue({ plannedRecipeIDs: ['planned'] })
    mocks.createRecipe.mockResolvedValueOnce('synthetic-plan-dish')
    mocks.refetchRecipes.mockResolvedValueOnce(undefined)
    vi.mocked(fetch).mockResolvedValueOnce(Response.json({ existing: [], new: [
      { title: 'Air Fryer Side', category: 'Sides', cuisine: 'American', reason: 'Complements the planned dish' },
    ] })).mockResolvedValueOnce(Response.json({
      title: 'Air Fryer Side', category: 'Sides', cuisine: 'American', ingredients: ['1 potato'],
      instructions: ['Air fry for 12 minutes.'], suggestedCookingMethods: [{ method: 'air_fryer', stepIndex: 0 }],
    }))
    render(<DiscoverPage />)
    const suggest = screen.getByRole('button', { name: 'Suggest recipes' }) as HTMLButtonElement
    await waitFor(() => expect(suggest.disabled).toBe(false))
    fireEvent.click(suggest)
    fireEvent.click(await screen.findByRole('button', { name: 'Generate full recipe' }))
    fireEvent.click(await screen.findByRole('checkbox', { name: 'Air Fryer' }))
    fireEvent.click(screen.getByRole('button', { name: 'Save to my recipes' }))
    await waitFor(() => expect(mocks.createRecipe.mock.calls[0][0].cookingMethods).toEqual([]))
    expect(mocks.refetchRecipes).toHaveBeenCalledOnce()
  })
})
