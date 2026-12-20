// @vitest-environment jsdom

import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { StrictMode } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import * as aiConfig from '@/lib/aiConfig'
import type { PlanSuggestionsRequest, PlanSuggestionsResponse } from '@/lib/planSuggestionsSchema'
import type { RecipeMeta } from '@/lib/userdata'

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
  subscribeWeekPlan: vi.fn(),
  addRecipeToWeekPlan: vi.fn(),
  authLoading: false,
  signedOut: false,
  recipesLoading: false,
  metasLoading: false,
  recipesError: null as string | null,
  metasError: null as string | null,
  recipes: [] as unknown[],
  metas: {} as Record<string, RecipeMeta>,
  favorites: new Set<string>(),
  cookingHistory: [] as unknown[],
  user: { uid: 'user-1', getIdToken: vi.fn() },
}))

vi.mock('@/lib/AuthContext', () => ({
  useAuth: () => ({ user: mocks.signedOut ? null : mocks.user, loading: mocks.authLoading }),
}))

vi.mock('@/components/AppDataProvider', () => ({
  useAppData: () => ({
    recipes: mocks.recipes,
    recipesLoading: mocks.recipesLoading,
    recipesError: mocks.recipesError,
    metas: mocks.metas,
    metasLoading: mocks.metasLoading,
    metasError: mocks.metasError,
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
  subscribeWeekPlan: mocks.subscribeWeekPlan,
  addRecipeToWeekPlan: mocks.addRecipeToWeekPlan,
  resolveRecipeRole: () => 'main',
  plannedRecipeIDList: (ids: string[] | undefined) => ids ?? [],
}))

vi.mock('@/components/RecipeCard', () => ({
  default: ({ recipe }: { recipe: { id: string; title: string } }) => <a href={`/recipes/${recipe.id}`}>{recipe.title}</a>,
}))
vi.mock('@/components/RecipeImage', () => ({ default: () => null }))

import DiscoverPage from '@/app/discover/page'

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
  mocks.subscribeWeekPlan.mockReset().mockImplementation((_uid, _week, onData) => {
    onData(null)
    return vi.fn()
  })
  mocks.addRecipeToWeekPlan.mockReset().mockResolvedValue(undefined)
  mocks.user.uid = 'user-1'
  mocks.authLoading = false
  mocks.signedOut = false
  mocks.recipesLoading = false
  mocks.metasLoading = false
  mocks.recipesError = null
  mocks.metasError = null
  mocks.recipes = []
  mocks.metas = {}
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

describe('Discover recipe title collision', () => {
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
    usePlan(['planned'])
    mocks.createRecipe.mockResolvedValueOnce('synthetic-plan-dish')
    mocks.refetchRecipes.mockResolvedValueOnce(undefined)
    vi.mocked(fetch).mockResolvedValueOnce(planResponse({ existing: [], new: [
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
    expect(await screen.findByText('Generated recipe draft — ingredient overlap not verified.')).toBeTruthy()
    expect(screen.getByText('1 ingredient · 1 step')).toBeTruthy()
    fireEvent.click(await screen.findByRole('checkbox', { name: 'Air Fryer' }))
    fireEvent.click(screen.getByRole('button', { name: 'Save to my recipes' }))
    await waitFor(() => expect(mocks.createRecipe.mock.calls[0][0].cookingMethods).toEqual([]))
    expect(mocks.refetchRecipes).toHaveBeenCalledOnce()
  })
})

function recipe(id: string, title: string, ingredient = '1 avocado') {
  return {
    id, title, category: 'Sides', cuisine: 'Mexican',
    content: `PRIVATE DESCRIPTION\nINGREDIENTS\n${ingredient}\n\nINSTRUCTIONS\nPRIVATE METHOD\n\nhttps://example.com/private-source`,
    sourceURL: 'https://example.com/private-source',
  }
}

const ANY_EVIDENCE_LIST = /^(?:Priority ingredient matches|Other shared ingredients)$/

function planResponse(data: PlanSuggestionsResponse) {
  return Response.json(data, { headers: { 'X-Plan-Suggestions-Version': '2' } })
}

function usePlan(ids: string[]) {
  let publish: (ids: string[]) => void
  mocks.subscribeWeekPlan.mockImplementation((_uid, _week, onData) => {
    publish = next => onData({ plannedRecipeIDs: next })
    publish(ids)
    return vi.fn()
  })
  return (next: string[]) => publish(next)
}

function planRequest(call = 0): PlanSuggestionsRequest {
  const [path, init] = vi.mocked(fetch).mock.calls.filter(args => args[0] === '/api/plan-suggestions')[call]
  expect(path).toBe('/api/plan-suggestions')
  return JSON.parse(String(init?.body))
}

function suggestButton() {
  return screen.getByRole<HTMLButtonElement>('button', { name: 'Suggest recipes' })
}

async function suggest() {
  await waitFor(() => expect(suggestButton().disabled).toBe(false))
  fireEvent.click(suggestButton())
}

function deferredResponse() {
  let resolve!: (response: Response) => void
  let reject!: (error: Error) => void
  const promise = new Promise<Response>((yes, no) => { resolve = yes; reject = no })
  return { promise, resolve, reject }
}

const pick = (recipeId: string, reason = 'A bright side') => ({ recipeId, reason })
const newIdea = (title: string) => ({ title, category: 'Sides' as const, cuisine: 'Greek', reason: 'Adds variety.' })

function observeWeekSubscriptions() {
  const attempts: Array<{
    owner: string
    week: string
    publish: (ids: string[]) => void
    fail: () => void
    unsubscribe: ReturnType<typeof vi.fn>
  }> = []
  mocks.subscribeWeekPlan.mockImplementation((owner, week, onData, onError) => {
    expect(attempts.every(attempt => attempt.unsubscribe.mock.calls.length === 1)).toBe(true)
    const unsubscribe = vi.fn()
    attempts.push({
      owner, week, unsubscribe,
      publish: ids => onData({ plannedRecipeIDs: ids }),
      fail: () => onError(new Error('SYNTHETIC_SUBSCRIPTION_SENTINEL')),
    })
    return unsubscribe
  })
  return attempts
}

describe('Discover weekly recovery and announcements', () => {
  beforeEach(() => {
    mocks.recipes = [recipe('planned', 'Planned Dish'), recipe('candidate', 'Candidate Dish'), recipe('other', 'Other Dish')]
    usePlan(['planned'])
  })

  it('retires failed attempts, retries the same week once per action, and reconciles recovered snapshots', async () => {
    const attempts = observeWeekSubscriptions()
    vi.mocked(fetch).mockResolvedValueOnce(planResponse({ existing: [pick('candidate')], new: [] }))
      .mockResolvedValueOnce(planResponse({ existing: [pick('planned')], new: [] }))
    const { unmount } = render(<DiscoverPage />)
    const status = screen.getByRole('status')
    const selector = screen.getByRole('combobox', { name: 'Week for plan suggestions' })
    expect(status.textContent).toBe('Loading this week’s plan.')
    expect(suggestButton().disabled).toBe(true)
    expect(fetch).not.toHaveBeenCalled()
    act(() => attempts[0].publish(['planned']))
    await suggest()
    await screen.findByRole('list', { name: 'Priority ingredient matches' })

    act(() => attempts[0].fail())
    expect(attempts[0].unsubscribe).toHaveBeenCalledOnce()
    expect(status.textContent).toBe('Could not load this week’s plan. Retry is available.')
    expect(screen.getByText('Could not load this week’s plan. Try again.')).toBeTruthy()
    expect(screen.queryByRole('list', { name: ANY_EVIDENCE_LIST })).toBeNull()
    const retry = screen.getByRole('button', { name: 'Retry' })
    retry.focus()
    act(() => { retry.click(); retry.click() })
    expect(document.activeElement).toBe(selector)
    expect(screen.queryByRole('button', { name: 'Retry' })).toBeNull()
    expect(status.textContent).toBe('Retrying this week’s plan.')
    expect(suggestButton().disabled).toBe(true)
    expect(attempts).toHaveLength(2)
    expect(attempts[1]).toMatchObject({ owner: attempts[0].owner, week: attempts[0].week })
    act(() => { attempts[0].publish(['planned']); attempts[0].fail() })
    expect(status.textContent).toBe('Retrying this week’s plan.')
    expect(suggestButton().disabled).toBe(true)

    act(() => attempts[1].fail())
    expect(status.textContent).toBe('Could not load this week’s plan. Retry is available.')
    fireEvent.click(screen.getByRole('button', { name: 'Retry' }))
    act(() => attempts[2].publish(['other']))
    expect(screen.getByRole('status')).toBe(status)
    expect(screen.queryByRole('alert')).toBeNull()
    expect(status.textContent).toBe('This week’s plan is ready.')
    expect(screen.queryByRole('list', { name: ANY_EVIDENCE_LIST })).toBeNull()
    expect(screen.getByText('Other Dish')).toBeTruthy()
    expect(fetch).toHaveBeenCalledOnce()

    await suggest()
    await screen.findByRole('link', { name: 'Planned Dish' })
    fireEvent.click(screen.getByRole('button', { name: 'Add to plan' }))
    await waitFor(() => expect(screen.queryByRole('link', { name: 'Planned Dish' })).toBeNull())
    expect(mocks.addRecipeToWeekPlan).toHaveBeenCalledExactlyOnceWith(attempts[2].owner, attempts[2].week, 'planned', 'main')
    act(() => attempts[2].publish(['other', 'planned', 'planned']))
    expect(screen.getByText('Other Dish, Planned Dish')).toBeTruthy()
    expect(fetch).toHaveBeenCalledTimes(2)
    unmount()
    expect(attempts.every(attempt => attempt.unsubscribe.mock.calls.length === 1)).toBe(true)
    act(() => { attempts[2].publish(['candidate']); attempts[2].fail() })
    expect(fetch).toHaveBeenCalledTimes(2)
  })

  it.each(['week', 'owner', 'sign-out', 'auth loading'])('retires a pending retry on %s change', context => {
    const attempts = observeWeekSubscriptions()
    const { rerender, unmount } = render(<DiscoverPage />)
    act(() => attempts[0].fail())
    fireEvent.click(screen.getByRole('button', { name: 'Retry' }))
    expect(screen.getByRole('status').textContent).toBe('Retrying this week’s plan.')
    const selector = screen.getByRole<HTMLSelectElement>('combobox', { name: 'Week for plan suggestions' })
    if (context === 'week') fireEvent.change(selector, { target: { value: selector.options[1].value } })
    else if (context === 'owner') mocks.user = { ...mocks.user, uid: 'user-2' }
    else if (context === 'sign-out') mocks.signedOut = true
    else mocks.authLoading = true
    rerender(<DiscoverPage />)

    expect(attempts[1].unsubscribe).toHaveBeenCalledOnce()
    act(() => { attempts[1].publish(['planned']); attempts[1].fail() })
    expect(screen.queryByText('Planned Dish')).toBeNull()
    expect(screen.queryByRole('button', { name: 'Retry' })).toBeNull()
    expect(screen.queryByText('Retrying this week’s plan.')).toBeNull()
    if (context === 'week' || context === 'owner') {
      expect(attempts).toHaveLength(3)
      expect(screen.getByRole('status').textContent).toBe('Loading this week’s plan.')
      act(() => attempts[2].publish(['other']))
      expect(screen.getByText('Other Dish')).toBeTruthy()
    } else {
      expect(attempts).toHaveLength(2)
    }
    expect(fetch).not.toHaveBeenCalled()
    unmount()
    expect(attempts.every(attempt => attempt.unsubscribe.mock.calls.length === 1)).toBe(true)
  })

  it('keeps a single current listener across Strict Mode setup and cleanup', () => {
    const attempts = observeWeekSubscriptions()
    const { unmount } = render(<StrictMode><DiscoverPage /></StrictMode>)
    expect(attempts).toHaveLength(2)
    expect(attempts[0].unsubscribe).toHaveBeenCalledOnce()
    act(() => { attempts[0].publish(['planned']); attempts[0].fail() })
    expect(screen.getByRole('status').textContent).toBe('Loading this week’s plan.')
    act(() => attempts[1].publish(['other']))
    expect(screen.getByText('Other Dish')).toBeTruthy()
    unmount()
    expect(attempts[1].unsubscribe).toHaveBeenCalledOnce()
    expect(fetch).not.toHaveBeenCalled()
  })

  it('retires a synchronously failing listener before the user retries', () => {
    const attempts = observeWeekSubscriptions()
    const unsubscribe = vi.fn()
    mocks.subscribeWeekPlan.mockImplementationOnce((_owner, _week, _onData, onError) => {
      onError(new Error('SYNTHETIC_SUBSCRIPTION_SENTINEL'))
      return unsubscribe
    })
    render(<DiscoverPage />)
    expect(unsubscribe).toHaveBeenCalledOnce()
    fireEvent.click(screen.getByRole('button', { name: 'Retry' }))
    act(() => attempts[0].publish(['planned']))
    expect(suggestButton().disabled).toBe(false)
    expect(screen.getByRole('status').textContent).toBe('This week’s plan is ready.')
    expect(fetch).not.toHaveBeenCalled()
  })

  it('aborts an in-flight request on subscription failure and restores only prior completed results after exact recovery', async () => {
    const attempts = observeWeekSubscriptions()
    const pending = deferredResponse()
    vi.mocked(fetch).mockResolvedValueOnce(planResponse({ existing: [pick('candidate')], new: [] }))
      .mockReturnValueOnce(pending.promise)
    render(<DiscoverPage />)
    act(() => attempts[0].publish(['planned']))
    await suggest()
    await screen.findByRole('link', { name: 'Candidate Dish' })
    await suggest()
    await waitFor(() => expect(fetch).toHaveBeenCalledTimes(2))
    const [, init] = vi.mocked(fetch).mock.calls[1]
    await act(async () => {
      attempts[0].fail()
      pending.resolve(planResponse({ existing: [], new: [newIdea('Late result')] }))
    })
    expect(init?.signal?.aborted).toBe(true)
    expect(screen.queryByRole('link', { name: 'Candidate Dish' })).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Retry' }))
    act(() => attempts[1].publish(['planned']))
    expect(screen.getByRole('link', { name: 'Candidate Dish' })).toBeTruthy()
    expect(screen.queryByText('Late result')).toBeNull()
    expect(screen.getByRole('status').textContent).toBe('This week’s plan is ready.')
    expect(fetch).toHaveBeenCalledTimes(2)
  })

  it('reconciles a successful plan addition that finishes after the same week recovers', async () => {
    const attempts = observeWeekSubscriptions()
    let finishAddition!: () => void
    mocks.addRecipeToWeekPlan.mockReturnValueOnce(new Promise<void>(resolve => { finishAddition = resolve }))
    vi.mocked(fetch).mockResolvedValueOnce(planResponse({ existing: [pick('candidate')], new: [] }))
    render(<DiscoverPage />)
    act(() => attempts[0].publish(['planned']))
    await suggest()
    await screen.findByRole('link', { name: 'Candidate Dish' })
    fireEvent.click(screen.getByRole('button', { name: 'Add to plan' }))
    act(() => attempts[0].fail())
    fireEvent.click(screen.getByRole('button', { name: 'Retry' }))
    act(() => attempts[1].publish(['planned']))
    expect(screen.getByRole('link', { name: 'Candidate Dish' })).toBeTruthy()

    await act(async () => finishAddition())
    expect(screen.queryByRole('link', { name: 'Candidate Dish' })).toBeNull()
    expect(screen.getByText('Planned Dish, Candidate Dish')).toBeTruthy()
    act(() => attempts[1].publish(['planned', 'candidate']))
    expect(screen.getByText('Planned Dish, Candidate Dish')).toBeTruthy()
    expect(mocks.addRecipeToWeekPlan).toHaveBeenCalledOnce()
    expect(fetch).toHaveBeenCalledOnce()
  })

  it('announces displayed results once and preserves focus during explicit generation', async () => {
    const pending = deferredResponse()
    vi.mocked(fetch).mockReturnValueOnce(pending.promise)
    render(<DiscoverPage />)
    const status = screen.getByRole('status')
    expect(status.getAttribute('aria-atomic')).toBe('true')
    expect(status.textContent).toBe('')
    expect(fetch).not.toHaveBeenCalled()
    const button = suggestButton()
    button.focus()
    await suggest()
    expect(status.textContent).toBe('Finding recipe suggestions.')
    expect(button.getAttribute('aria-disabled')).toBe('true')
    expect(document.activeElement).toBe(button)
    fireEvent.click(button)
    expect(fetch).toHaveBeenCalledOnce()
    await act(async () => pending.resolve(planResponse({
      existing: [pick('candidate'), pick('candidate'), pick('planned')],
      new: [newIdea('Candidate Dish'), newIdea('New side')],
    })))
    expect(document.activeElement).toBe(button)
    expect(button.hasAttribute('aria-disabled')).toBe(false)
    expect(screen.getByRole('status')).toBe(status)
    expect(status.textContent).toBe('2 recipe suggestions found.')
    fireEvent.click(screen.getByRole('button', { name: 'New recipes' }))
    expect(status.textContent).toBe('')
    fireEvent.click(screen.getByRole('button', { name: 'Both' }))
    expect(screen.getByRole('link', { name: 'Candidate Dish' })).toBeTruthy()
    expect(status.textContent).toBe('')
    expect(fetch).toHaveBeenCalledOnce()
  })

  it.each([
    ['one', '1 recipe suggestion found.'],
    ['empty', 'No recipe suggestions found for this week.'],
    ['error', 'Could not get recipe suggestions. Try again.'],
  ])('announces the %s outcome in the same region', async (outcome, message) => {
    const pending = deferredResponse()
    vi.mocked(fetch).mockReturnValueOnce(pending.promise)
    render(<DiscoverPage />)
    const status = screen.getByRole('status')
    fireEvent.click(screen.getByRole('button', { name: 'New recipes' }))
    await suggest()
    expect(status.textContent).toBe('Finding recipe suggestions.')
    await act(async () => {
      if (outcome === 'error') pending.reject(new Error('SYNTHETIC_PROVIDER_SENTINEL'))
      else pending.resolve(planResponse({ existing: [pick('candidate')], new: outcome === 'one' ? [newIdea('New side')] : [] }))
    })
    expect(screen.getByRole('status')).toBe(status)
    expect(status.textContent).toBe(message)
    expect(screen.queryByRole('alert')).toBeNull()
    expect(fetch).toHaveBeenCalledOnce()
  })

  it.each(['success', 'error'])('discards a retired %s even after the exact context returns', async outcome => {
    const pending = deferredResponse()
    vi.mocked(fetch).mockReturnValueOnce(pending.promise)
    render(<DiscoverPage />)
    const status = screen.getByRole('status')
    await suggest()
    expect(status.textContent).toBe('Finding recipe suggestions.')
    fireEvent.click(screen.getByRole('button', { name: 'New recipes' }))
    expect(status.textContent).toBe('')
    fireEvent.click(screen.getByRole('button', { name: 'Both' }))
    await act(async () => {
      if (outcome === 'success') pending.resolve(planResponse({ existing: [], new: [newIdea('Retired idea')] }))
      else pending.reject(new Error('Retired provider failure'))
    })
    expect(status.textContent).toBe('')
    expect(screen.queryByText(/retired idea|retired provider failure/i)).toBeNull()
    expect(screen.getByText(/click .suggest recipes. to get ideas/i)).toBeTruthy()
    expect(fetch).toHaveBeenCalledOnce()
  })
})

describe('Discover weekly cache retention', () => {
  beforeEach(() => {
    mocks.recipes = [recipe('planned', 'Planned Dish'), recipe('candidate', 'Candidate Dish')]
    usePlan(['planned'])
    vi.mocked(fetch).mockImplementation(async () => planResponse({ existing: [pick('candidate')], new: [] }))
  })

  it('retains a recently restored exact context and requires explicit generation after LRU eviction', async () => {
    const { rerender } = render(<DiscoverPage />)
    const selectContext = (i: number) => {
      mocks.metas = { planned: { overrides: { content: recipe('planned', 'Planned Dish').content + `\nContext ${i}` } } }
      rerender(<DiscoverPage />)
    }
    for (let i = 0; i < 10; i++) {
      selectContext(i)
      expect(screen.queryByRole('link', { name: 'Candidate Dish' })).toBeNull()
      await suggest()
      await screen.findByRole('link', { name: 'Candidate Dish' })
    }
    selectContext(0)
    expect(screen.getByRole('link', { name: 'Candidate Dish' })).toBeTruthy()
    expect(screen.getByRole('status').textContent).toBe('')
    selectContext(10)
    await suggest()
    await screen.findByRole('link', { name: 'Candidate Dish' })
    selectContext(0)
    expect(screen.getByRole('link', { name: 'Candidate Dish' })).toBeTruthy()
    selectContext(1)
    expect(screen.queryByRole('list', { name: ANY_EVIDENCE_LIST })).toBeNull()
    expect(screen.getByText(/click .suggest recipes. to get ideas/i)).toBeTruthy()
    expect(fetch).toHaveBeenCalledTimes(11)
    await suggest()
    await screen.findByRole('link', { name: 'Candidate Dish' })
    expect(fetch).toHaveBeenCalledTimes(12)
    expect(mocks.subscribeWeekPlan).toHaveBeenCalledOnce()
    expect(mocks.refetchRecipes).not.toHaveBeenCalled()
  })

  it('clears retained results and ignores late responses when the same owner signs back in', async () => {
    const pending = deferredResponse()
    vi.mocked(fetch).mockResolvedValueOnce(planResponse({ existing: [pick('candidate')], new: [] }))
      .mockReturnValueOnce(pending.promise)
    const { rerender } = render(<DiscoverPage />)
    await suggest()
    await screen.findByRole('link', { name: 'Candidate Dish' })
    await suggest()
    mocks.signedOut = true
    rerender(<DiscoverPage />)
    expect(screen.queryByRole('link', { name: 'Candidate Dish' })).toBeNull()
    mocks.signedOut = false
    rerender(<DiscoverPage />)
    await act(async () => pending.resolve(planResponse({ existing: [], new: [newIdea('Signed-out response')] })))
    expect(screen.queryByRole('link', { name: 'Candidate Dish' })).toBeNull()
    expect(screen.queryByText('Signed-out response')).toBeNull()
    expect(screen.getByRole('status').textContent).toBe('')
    expect(fetch).toHaveBeenCalledTimes(2)
  })
})

describe('Discover weekly plan suggestions', () => {
  beforeEach(() => {
    mocks.recipes = [recipe('planned', 'Planned Dish'), recipe('candidate', 'Candidate Dish')]
    usePlan(['planned'])
    vi.mocked(fetch).mockResolvedValue(planResponse({ existing: [], new: [] }))
  })

  it('sends real evidence from both personal content overrides and excludes instructions, descriptions and URLs', async () => {
    mocks.recipes = [recipe('planned', 'Planned Dish', '1 cup rice'),
      recipe('shared-match', 'Rice Match', '1 cup rice'), recipe('personal-match', 'Personal Match', '1 cup beans')]
    mocks.metas = {
      planned: { overrides: { content: recipe('p', 'p', '1 lime').content } },
      'personal-match': { overrides: { content: recipe('c', 'c', '1 lime').content } },
    }
    render(<DiscoverPage />)
    await suggest()
    await waitFor(() => expect(fetch).toHaveBeenCalledOnce())
    const payload = planRequest()
    expect(payload.plannedRecipes[0]).toMatchObject({ ingredientNames: ['lime'], ingredientCount: 1 })
    expect(payload.candidates.map(({ recipeId, weightedOverlapScore }) => [recipeId, weightedOverlapScore]))
      .toEqual([['personal-match', 1], ['shared-match', 0]])
    expect(payload.candidates[0].sharedIngredientNames).toEqual(['lime'])
    expect(JSON.stringify(payload)).not.toMatch(/PRIVATE|example\.com/)
  })

  it('includes the top match past the old 200-title cutoff in the browser payload', async () => {
    mocks.recipes = [recipe('planned', 'Planned'),
      ...Array.from({ length: 230 }, (_, i) => recipe(`ordinary-${i}`, `Dish ${i}`, '1 cup rice')),
      recipe('late-high-overlap', 'Late Lime') ]
    render(<DiscoverPage />)
    await suggest()
    await waitFor(() => expect(fetch).toHaveBeenCalledOnce())
    expect(planRequest().candidates).toHaveLength(40)
    expect(planRequest().candidates[0]).toMatchObject({ recipeId: 'late-high-overlap', weightedOverlapScore: 3 })
  })

  it('prefers positive higher-weight names and omits an overlong identity whole', async () => {
    const low = Array.from({ length: 42 }, (_, i) => `1 tsp spice ${String.fromCharCode(97 + Math.floor(i / 26), 97 + (i % 26))}`)
    const ingredients = [...low, '1 lime', '1 tsp olive oil', `1 ${'overlong'.repeat(30)}`].join('\n')
    mocks.recipes = [recipe('planned', 'Planned Dish', ingredients), recipe('candidate', 'Candidate Dish', ingredients)]
    render(<DiscoverPage />)
    await suggest()
    await waitFor(() => expect(fetch).toHaveBeenCalledOnce())
    const data = planRequest()
    expect(data.plannedRecipes[0].ingredientCount).toBeGreaterThan(40)
    expect(data.plannedRecipes[0].ingredientNames).toHaveLength(40)
    expect(data.plannedRecipes[0].ingredientNames[0]).toBe('lime')
    expect(data.candidates[0].sharedIngredientNames).toHaveLength(20)
    expect(data.candidates[0].sharedIngredientNames[0]).toBe('lime')
    expect(JSON.stringify(data)).not.toMatch(/overlong|olive oil/)
  })

  it('resolves exact IDs when titles coincide and keeps the existing Add to Week write', async () => {
    mocks.recipes = [recipe('planned', 'Planned Dish'), recipe('a', 'Same Dish'), recipe('b', 'Same Dish')]
    vi.mocked(fetch).mockResolvedValueOnce(planResponse({ existing: [pick('b')], new: [] }))
    render(<DiscoverPage />)
    await suggest()
    const card = await screen.findByRole('link', { name: 'Same Dish' })
    expect(card.getAttribute('href')).toBe('/recipes/b')
    fireEvent.click(screen.getByRole('button', { name: 'Add to plan' }))
    await waitFor(() => expect(mocks.addRecipeToWeekPlan).toHaveBeenCalledWith('user-1', expect.any(String), 'b', 'main'))
    await waitFor(() => expect(screen.queryByRole('link', { name: 'Same Dish' })).toBeNull())
    await suggest()
    await waitFor(() => expect(fetch).toHaveBeenCalledTimes(2))
    expect(planRequest(1).plannedRecipes.map(item => item.recipeId)).toContain('b')
    expect(planRequest(1).candidates.map(item => item.recipeId)).not.toContain('b')
    expect(mocks.refetchCookingHistory).toHaveBeenCalledOnce()
  })

  it('invalidates cached results for effective metadata edits without automatically asking AI', async () => {
    vi.mocked(fetch).mockResolvedValueOnce(planResponse({ existing: [pick('candidate')], new: [] }))
    const { rerender } = render(<DiscoverPage />)
    await suggest()
    await screen.findByRole('link', { name: 'Candidate Dish' })
    mocks.metas = {
      planned: { overrides: { title: 'Personal Plan', cuisine: 'Greek', category: 'Pasta Noodles & Rice' } },
      candidate: { overrides: { title: 'Personal Candidate', cuisine: 'Thai', category: 'Seafood' } },
    }
    rerender(<DiscoverPage />)
    expect(screen.queryByRole('link', { name: 'Candidate Dish' })).toBeNull()
    expect(fetch).toHaveBeenCalledOnce()
    await suggest()
    await waitFor(() => expect(fetch).toHaveBeenCalledTimes(2))
    expect(planRequest(1).plannedRecipes[0]).toMatchObject({ title: 'Personal Plan', cuisine: 'Greek', category: 'Pasta, Noodles & Rice' })
    expect(planRequest(1).candidates[0]).toMatchObject({ title: 'Personal Candidate', cuisine: 'Thai', category: 'Seafood' })
  })

  it('invalidates same-size catalog edits to planned ingredients and candidate additional identities', async () => {
    mocks.recipes = [recipe('planned', 'Planned Dish'), recipe('candidate', 'Candidate Dish', '1 lime\n1 cup rice')]
    vi.mocked(fetch).mockImplementation(async () => planResponse({ existing: [pick('candidate')], new: [] }))
    const { rerender } = render(<DiscoverPage />)
    await suggest()
    await screen.findByRole('link', { name: 'Candidate Dish' })
    mocks.recipes = [recipe('planned', 'Planned Dish'), recipe('candidate', 'Candidate Dish', '1 lime\n1 cup beans')]
    rerender(<DiscoverPage />)
    expect(screen.queryByRole('link', { name: 'Candidate Dish' })).toBeNull()
    await suggest()
    await screen.findByRole('link', { name: 'Candidate Dish' })
    expect(planRequest(1)).toEqual(planRequest(0)) // Additional identities are retained only in browser evidence.
    mocks.recipes = [recipe('planned', 'Planned Dish', '1 cup beans'), mocks.recipes[1]]
    rerender(<DiscoverPage />)
    expect(screen.queryByRole('link', { name: 'Candidate Dish' })).toBeNull()
    expect(fetch).toHaveBeenCalledTimes(2)
    await suggest()
    await waitFor(() => expect(fetch).toHaveBeenCalledTimes(3))
    expect(planRequest(2).candidates[0].sharedIngredientNames).toEqual(['bean'])
  })

  it('reacts to live removals and keeps recommendation calls button-triggered', async () => {
    const publish = usePlan(['planned', 'candidate'])
    vi.mocked(fetch).mockResolvedValueOnce(planResponse({ existing: [], new: [newIdea('New side')] }))
    render(<DiscoverPage />)
    await suggest()
    await screen.findByText('New side')
    act(() => publish(['planned']))
    expect(screen.queryByText('New side')).toBeNull()
    expect(fetch).toHaveBeenCalledOnce()
    await suggest()
    await waitFor(() => expect(fetch).toHaveBeenCalledTimes(2))
    expect(planRequest(1).candidates.map(item => item.recipeId)).toEqual(['candidate'])
  })

  it('isolates week data and ignores late success and cleanup from the previous week', async () => {
    const callbacks: Array<(value: unknown) => void> = []
    mocks.subscribeWeekPlan.mockImplementation((_uid, _week, onData) => {
      callbacks.push(onData)
      return vi.fn()
    })
    const old = deferredResponse()
    const next = deferredResponse()
    vi.mocked(fetch).mockReturnValueOnce(old.promise).mockReturnValueOnce(next.promise)
    render(<DiscoverPage />)
    act(() => callbacks[0]({ plannedRecipeIDs: ['planned'] }))
    await suggest()
    await waitFor(() => expect(fetch).toHaveBeenCalledOnce())
    const week = screen.getByRole<HTMLSelectElement>('combobox', { name: 'Week for plan suggestions' })
    fireEvent.change(week, { target: { value: week.options[1].value } })
    expect(suggestButton().disabled).toBe(true)
    expect(screen.queryByText('Planned Dish', { exact: true })).toBeNull()
    act(() => callbacks[0]({ plannedRecipeIDs: ['planned'] }))
    expect(suggestButton().disabled).toBe(true)
    act(() => callbacks[1]({ plannedRecipeIDs: ['candidate'] }))
    await suggest()
    await waitFor(() => expect(fetch).toHaveBeenCalledTimes(2))
    await act(async () => old.resolve(planResponse({ existing: [], new: [newIdea('Old week')] })))
    expect(screen.queryByText('Old week')).toBeNull()
    expect(screen.getByRole('button', { name: 'Suggesting...' })).toBeTruthy()
    expect(planRequest(1).plannedRecipes[0].recipeId).toBe('candidate')
    await act(async () => next.resolve(planResponse({ existing: [], new: [newIdea('New week')] })))
    expect(await screen.findByText('New week')).toBeTruthy()
  })

  it('isolates mode, restores its cache and ignores stale errors', async () => {
    const old = deferredResponse()
    vi.mocked(fetch)
      .mockResolvedValueOnce(planResponse({ existing: [pick('candidate')], new: [] }))
      .mockReturnValueOnce(old.promise)
      .mockResolvedValueOnce(planResponse({ existing: [], new: [newIdea('New mode idea')] }))
    render(<DiscoverPage />)
    await suggest()
    await screen.findByRole('link', { name: 'Candidate Dish' })
    await suggest()
    await waitFor(() => expect(fetch).toHaveBeenCalledTimes(2))
    fireEvent.click(screen.getByRole('button', { name: 'New recipes' }))
    expect(screen.queryByRole('link', { name: 'Candidate Dish' })).toBeNull()
    await suggest()
    expect(await screen.findByText('New mode idea')).toBeTruthy()
    expect(planRequest(2)).toMatchObject({ mode: 'new', candidates: [] })
    await act(async () => old.reject(new Error('Stale provider failure')))
    expect(screen.queryByText('Stale provider failure')).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Both' }))
    expect(await screen.findByRole('link', { name: 'Candidate Dish' })).toBeTruthy()
    expect(fetch).toHaveBeenCalledTimes(3)
  })

  it('retires an in-flight token request when effective recipe content changes', async () => {
    let resumeToken!: (token: string) => void
    mocks.getIdToken.mockReturnValueOnce(new Promise<string>(resolve => { resumeToken = resolve }))
    const { rerender } = render(<DiscoverPage />)
    await suggest()
    expect(mocks.getIdToken).toHaveBeenCalledOnce()
    mocks.metas = { planned: { overrides: { content: recipe('p', 'p', '1 cup beans').content } } }
    rerender(<DiscoverPage />)
    expect(suggestButton().disabled).toBe(false)
    await act(async () => resumeToken('retired-token'))
    expect(fetch).not.toHaveBeenCalled()
    await suggest()
    await waitFor(() => expect(fetch).toHaveBeenCalledOnce())
    expect(planRequest().plannedRecipes[0].ingredientNames).toEqual(['bean'])
  })

  it('hides the previous user’s cached result and discards their pending response', async () => {
    const old = deferredResponse()
    vi.mocked(fetch)
      .mockResolvedValueOnce(planResponse({ existing: [], new: [newIdea('First account cached')] }))
      .mockReturnValueOnce(old.promise)
    const { rerender } = render(<DiscoverPage />)
    await suggest()
    await screen.findByText('First account cached')
    await suggest()
    await waitFor(() => expect(fetch).toHaveBeenCalledTimes(2))
    mocks.user = { ...mocks.user, uid: 'user-2' }
    rerender(<DiscoverPage />)
    expect(screen.queryByText('First account cached')).toBeNull()
    await act(async () => old.resolve(planResponse({ existing: [], new: [newIdea('First account late')] })))
    expect(screen.queryByText('First account late')).toBeNull()
    expect(mocks.subscribeWeekPlan).toHaveBeenLastCalledWith('user-2', expect.any(String), expect.any(Function), expect.any(Function))
    mocks.user = { ...mocks.user, uid: 'user-1' }
    rerender(<DiscoverPage />)
    expect(screen.queryByText('First account cached')).toBeNull()
    expect(screen.queryByText('First account late')).toBeNull()
    expect(fetch).toHaveBeenCalledTimes(2)
  })

  it('blocks requests while catalog or metadata is unavailable and for incomplete planned IDs', () => {
    mocks.metasLoading = true
    const { rerender } = render(<DiscoverPage />)
    expect(suggestButton().disabled).toBe(true)
    mocks.metasLoading = false
    mocks.recipesError = 'PRIVATE catalog error'
    rerender(<DiscoverPage />)
    expect(screen.getByText(/could not load your recipe collection/i)).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Retry' })).toBeNull()
    expect(screen.queryByText('PRIVATE catalog error')).toBeNull()
    mocks.recipesError = null
    mocks.recipes = [recipe('candidate', 'Candidate Dish')]
    rerender(<DiscoverPage />)
    expect(screen.getByText(/a planned recipe is missing/i)).toBeTruthy()
    expect(suggestButton().disabled).toBe(true)
    expect(fetch).not.toHaveBeenCalled()
  })

  it('checks shared and effective titles outside the 500-title index, including for a cached response', async () => {
    mocks.recipes = [recipe('planned', 'Planned Dish'),
      ...Array.from({ length: 510 }, (_, i) => recipe(`catalog-${i}`, `A catalog title ${i}`)),
      recipe('archived', 'ZZ Shared Dish')]
    mocks.metas = { archived: { overrides: { title: 'ZZ Effective Dish' } } }
    vi.mocked(fetch).mockResolvedValueOnce(planResponse({ existing: [], new: [
      newIdea('ZZ SHARED dish'), newIdea('zz   Effective Dish'), newIdea('ZZ initially visible idea'),
    ] }))
    const { rerender } = render(<DiscoverPage />)
    fireEvent.click(screen.getByRole('button', { name: 'New recipes' }))
    await suggest()
    expect(await screen.findByText('ZZ initially visible idea')).toBeTruthy()
    expect(planRequest().existingRecipeTitles).toHaveLength(500)
    expect(planRequest().existingRecipeTitles).not.toContain('ZZ Shared Dish')
    expect(planRequest().existingRecipeTitles).not.toContain('ZZ Effective Dish')
    expect(screen.queryByText('ZZ SHARED dish')).toBeNull()
    expect(screen.queryByText('zz Effective Dish')).toBeNull()
    mocks.recipes = [...mocks.recipes, recipe('recent', 'ZZ initially visible idea')]
    rerender(<DiscoverPage />)
    fireEvent.click(screen.getByRole('button', { name: 'Both' }))
    fireEvent.click(screen.getByRole('button', { name: 'New recipes' }))
    expect(screen.queryByText('ZZ initially visible idea')).toBeNull()
    expect(screen.getByText('No recipe suggestions found for this week.')).toBeTruthy()
    expect(screen.getByRole('status').textContent).toBe('')
    expect(fetch).toHaveBeenCalledOnce()
  })

  it('shows an empty collection result without AI in existing mode', async () => {
    mocks.recipes = [recipe('planned', 'Planned Dish')]
    render(<DiscoverPage />)
    fireEvent.click(screen.getByRole('button', { name: 'From my recipes' }))
    await suggest()
    expect(await screen.findByText(/no other recipes in your collection/i)).toBeTruthy()
    expect(fetch).not.toHaveBeenCalled()
    expect(mocks.getIdToken).not.toHaveBeenCalled()
  })

  it('shows a refresh error for an unversioned response', async () => {
    vi.mocked(fetch).mockResolvedValueOnce(Response.json({ existing: [], new: [newIdea('Old contract idea')] }))
    render(<DiscoverPage />)
    await suggest()
    expect(await screen.findByText('Refresh Discover to use the current recipe suggestions.')).toBeTruthy()
    expect(screen.queryByText('Old contract idea')).toBeNull()
  })

  it('reports an irreducibly oversized payload without sending it', async () => {
    const controls = '\u0001'.repeat(299)
    const overrides = { cuisine: '\u0001'.repeat(100) }
    const synthetic = Array.from({ length: 61 }, (_, i) => ({
      ...recipe(String.fromCharCode(65 + i) + controls, 'R' + controls), ...overrides,
    }))
    mocks.recipes = synthetic
    usePlan(synthetic.slice(0, 21).map(item => item.id))
    render(<DiscoverPage />)
    await suggest()
    expect(await screen.findByText(/this plan is too large/i)).toBeTruthy()
    expect(fetch).not.toHaveBeenCalled()
  })
})

const comparisonNote = 'Ingredient matches compare recipe lists. Common staples are excluded. Preparation and packaging differences can affect matches.'
const priorityNote = 'Recommendations prioritize reusing fresh and substantial ingredients, such as meat, vegetables, fresh herbs and dairy, based on ingredient type, not your actual pantry stock. Seasonings and pantry products are shown as other shared ingredients.'
const partialNote = 'Some planned recipes have no matchable non-staple ingredients. Matches use the available ingredient evidence.'
const newIdeaLabel = 'AI idea — ingredient overlap not yet verified.'
const generatedLabel = 'Generated recipe draft — ingredient overlap not verified.'

describe('Discover plan ingredient evidence presentation', () => {
  beforeEach(() => {
    usePlan(['planned'])
    mocks.recipes = [recipe('planned', 'Planned Dish'), recipe('candidate', 'Candidate Dish')]
    vi.mocked(fetch).mockImplementation(async () => planResponse({ existing: [pick('candidate')], new: [] }))
  })

  it('uses effective canned evidence in version 2 requests and the matching exact-ID cards', async () => {
    mocks.recipes = [
      recipe('planned', 'Planned Dish', '2 tomatoes'),
      recipe('fresh', 'Tomato side', '2 tomatoes'),
      recipe('canned', 'Tomato side', '2 tomatoes'),
    ]
    mocks.metas = {
      planned: { overrides: { content: recipe('p', 'p', '1 can tomatoes').content } },
      canned: { overrides: { content: recipe('c', 'c', '1 (14 oz) can tomatoes\n2 cans tomatoes').content } },
    }
    vi.mocked(fetch).mockResolvedValueOnce(planResponse({ existing: [pick('fresh'), pick('canned')], new: [] }))
    render(<DiscoverPage />)
    await suggest()
    const cards = await screen.findAllByRole('link', { name: 'Tomato side' })
    expect(cards.map(card => card.getAttribute('href'))).toEqual(['/recipes/fresh', '/recipes/canned'])
    expect(within(cards[0].parentElement!).getByText('No shared non-staple ingredients found.')).toBeTruthy()
    // Canned tomatoes are a supporting (shelf-stable) match in v4.
    expect(within(cards[1].parentElement!).getByText('No priority ingredient matches.')).toBeTruthy()
    expect(within(cards[1].parentElement!).getByRole('list', { name: 'Other shared ingredients' }).textContent).toBe('canned tomatoes')
    expect(planRequest()).toMatchObject({
      schemaVersion: 2,
      plannedRecipes: [{ ingredientNames: ['canned tomato'], ingredientCount: 1 }],
      candidates: [
        { recipeId: 'canned', sharedIngredientNames: ['canned tomato'], sharedIngredientCount: 1, weightedOverlapScore: 1 },
        { recipeId: 'fresh', sharedIngredientNames: [], sharedIngredientCount: 0, weightedOverlapScore: 0 },
      ],
    })
    expect(fetch).toHaveBeenCalledOnce()
  })

  it('keys canned results by the updated policy and refreshes evidence only on request after a form edit', async () => {
    const cacheKey = vi.spyOn(aiConfig, 'aiCacheKey')
    try {
      mocks.recipes = [
        recipe('planned', 'Planned Dish', '1 can tomatoes'),
        recipe('candidate', 'Candidate Dish', 'canned tomatoes'),
      ]
      const { rerender } = render(<DiscoverPage />)
      await suggest()
      expect((await screen.findByRole('list', { name: 'Other shared ingredients' })).textContent).toBe('canned tomatoes')
      const initialContext = cacheKey.mock.calls.find(([service]) => service === 'plan-suggestions')?.[1]
      expect(initialContext).toContain('"ingredient-overlap-v5"')
      expect(initialContext).toContain('"identity":"canned tomato"')

      fireEvent.click(screen.getByRole('button', { name: 'New recipes' }))
      fireEvent.click(screen.getByRole('button', { name: 'Both' }))
      expect(screen.getByRole('list', { name: 'Other shared ingredients' }).textContent).toBe('canned tomatoes')
      expect(fetch).toHaveBeenCalledOnce()

      mocks.metas = { planned: { overrides: { content: recipe('p', 'p', '2 tomatoes').content } } }
      rerender(<DiscoverPage />)
      expect(screen.queryByRole('list', { name: ANY_EVIDENCE_LIST })).toBeNull()
      expect(fetch).toHaveBeenCalledOnce()
      await suggest()
      const summary = await screen.findByText('1 unmatched ingredient', { selector: 'summary' })
      fireEvent.click(summary)
      expect(screen.getByRole('list', { name: 'Unmatched ingredients' }).textContent).toBe('canned tomatoes')
      expect(planRequest(1).plannedRecipes[0].ingredientNames).toEqual(['tomato'])
      expect(fetch).toHaveBeenCalledTimes(2)
      expect(mocks.subscribeWeekPlan).toHaveBeenCalledOnce()
      expect(mocks.refetchRecipes).not.toHaveBeenCalled()
      expect(mocks.refetchCookingHistory).not.toHaveBeenCalled()
    } finally {
      cacheKey.mockRestore()
    }
  })

  it('attaches the correct deterministic evidence to each exact ID with duplicate display titles', async () => {
    mocks.recipes = [recipe('planned', 'Planned Dish', '1 lime\n1 avocado'),
      recipe('a', 'Duplicate dish', '1 avocado'), recipe('b', 'Duplicate dish', '1 lime')]
    vi.mocked(fetch).mockResolvedValueOnce(planResponse({ existing: [pick('b'), pick('a')], new: [] }))
    render(<DiscoverPage />)
    await suggest()
    const cards = await screen.findAllByRole('link', { name: 'Duplicate dish' })
    expect(cards.map(card => card.getAttribute('href'))).toEqual(['/recipes/b', '/recipes/a'])
    expect(within(cards[0].parentElement!).getByRole('list', { name: 'Other shared ingredients' }).textContent).toBe('lime')
    expect(within(cards[1].parentElement!).getByRole('list', { name: 'Priority ingredient matches' }).textContent).toBe('avocado')
    expect(cards[0].querySelector('summary, ul')).toBeNull()
  })

  it('shows evidence from personal content overrides and the effective recipe title', async () => {
    mocks.recipes = [recipe('planned', 'Planned Dish', '1 cup rice'), recipe('candidate', 'Shared title', '1 cup beans')]
    mocks.metas = {
      planned: { overrides: { content: recipe('p', 'p', '1 lime').content } },
      candidate: { overrides: { title: 'My personal recipe', content: recipe('c', 'c', '1 lime\n1 avocado').content } },
    }
    render(<DiscoverPage />)
    await suggest()
    expect((await screen.findByRole('link', { name: 'My personal recipe' })).getAttribute('href')).toBe('/recipes/candidate')
    expect(screen.getByRole('list', { name: 'Other shared ingredients' }).textContent).toBe('lime')
    const additional = screen.getByText('1 unmatched ingredient', { selector: 'summary' })
    fireEvent.click(additional)
    expect(screen.getByRole('list', { name: 'Unmatched ingredients' }).textContent).toBe('avocado')
  })

  it('keeps the AI explanation after deterministic evidence and avoids deriving tags from AI text', async () => {
    const reason = 'Use the leftover saffron already in your pantry.'
    vi.mocked(fetch).mockResolvedValueOnce(planResponse({ existing: [pick('candidate', reason)], new: [] }))
    render(<DiscoverPage />)
    await suggest()
    const card = await screen.findByRole('link', { name: 'Candidate Dish' })
    const evidence = screen.getByRole('list', { name: 'Priority ingredient matches' })
    const aiReason = screen.getByText(reason)
    expect(evidence.textContent).toBe('avocado')
    expect(aiReason.previousElementSibling?.textContent).toBe('AI suggestion')
    expect(evidence.parentElement?.previousElementSibling).toBe(card)
    expect(evidence.parentElement?.nextElementSibling).toBe(aiReason.parentElement)
    expect(within(card.parentElement!).getByRole('button', { name: 'Add to plan' })).toBeTruthy()
  })

  it('shows a single comparison note and a single partial-plan note for multiple results', async () => {
    usePlan(['planned', 'staples'])
    mocks.recipes = [...mocks.recipes, recipe('another', 'Another dish'), recipe('staples', 'Staples only', '1 tsp sea salt')]
    vi.mocked(fetch).mockResolvedValueOnce(planResponse({ existing: [pick('candidate'), pick('another')], new: [] }))
    render(<DiscoverPage />)
    await suggest()
    expect(await screen.findAllByText('1 priority ingredient match')).toHaveLength(2)
    expect(screen.getAllByText(comparisonNote)).toHaveLength(1)
    expect(screen.getAllByText(priorityNote)).toHaveLength(1)
    expect(screen.getAllByText(partialNote)).toHaveLength(1)
  })

  it('uses plan-unavailable copy when the selected plan contains only staples', async () => {
    mocks.recipes = [recipe('planned', 'Planned Dish', '1 tsp sea salt\n1 cup water'), recipe('candidate', 'Candidate Dish')]
    render(<DiscoverPage />)
    await suggest()
    expect(await screen.findByText('Ingredient comparison unavailable for this week’s plan.')).toBeTruthy()
    expect(screen.queryByText(/unmatched ingredient|no shared non-staple/i)).toBeNull()
    expect(screen.queryByText(partialNote)).toBeNull()
  })

  it.each([
    { control: 'From my recipes', hasExisting: true, hasNew: false },
    { control: 'New recipes', hasExisting: false, hasNew: true },
    { control: 'Both', hasExisting: true, hasNew: true },
  ])('presents only the $control mode buckets and relevant evidence', async ({ control, hasExisting, hasNew }) => {
    vi.mocked(fetch).mockResolvedValueOnce(planResponse({
      existing: hasExisting ? [pick('candidate')] : [],
      new: hasNew ? [newIdea('Ginger soup')] : [],
    }))
    render(<DiscoverPage />)
    fireEvent.click(screen.getByRole('button', { name: control }))
    await suggest()
    if (hasExisting) expect(await screen.findByRole('list', { name: 'Priority ingredient matches' })).toBeTruthy()
    if (hasNew) expect(await screen.findByText(newIdeaLabel)).toBeTruthy()
    expect(!!screen.queryByText(comparisonNote)).toBe(hasExisting)
    expect(!!screen.queryByText(priorityNote)).toBe(hasExisting)
    expect(!!screen.queryByText('1 priority ingredient match')).toBe(hasExisting)
    expect(!!screen.queryByText(newIdeaLabel)).toBe(hasNew)
    expect(screen.queryByText(partialNote)).toBeNull()
  })

  it('labels generated drafts unverified and retains the ingredient and step counts', async () => {
    vi.mocked(fetch).mockResolvedValueOnce(planResponse({ existing: [], new: [newIdea('Ginger soup')] }))
      .mockResolvedValueOnce(Response.json({
        title: 'Ginger soup', category: 'Sides', cuisine: 'Greek', ingredients: ['1 lime', '1 carrot', '1 cup broth'],
        instructions: ['Simmer until tender.', 'Blend until smooth.'],
      }))
    render(<DiscoverPage />)
    await suggest()
    expect(await screen.findByText(newIdeaLabel)).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Generate full recipe' }))
    expect(await screen.findByText(generatedLabel)).toBeTruthy()
    expect(screen.getByText('3 ingredients · 2 steps')).toBeTruthy()
    expect(screen.queryByText(newIdeaLabel)).toBeNull()
    expect(screen.queryByRole('list', { name: ANY_EVIDENCE_LIST })).toBeNull()
    expect(screen.getByRole('button', { name: 'Save to my recipes' })).toBeTruthy()
    expect(fetch).toHaveBeenCalledTimes(2)
    expect(mocks.createRecipe).not.toHaveBeenCalled()
  })

  it('does not request AI, subscribe again, or refresh data when opening disclosures', async () => {
    mocks.recipes = [recipe('planned', 'Planned Dish'), recipe('candidate', 'Candidate Dish', '1 avocado\n1 cup beans')]
    render(<DiscoverPage />)
    expect(fetch).not.toHaveBeenCalled()
    expect(mocks.subscribeWeekPlan).toHaveBeenCalledOnce()
    await suggest()
    const summary = await screen.findByText('1 unmatched ingredient', { selector: 'summary' })
    fireEvent.click(summary)
    expect(screen.getByRole('list', { name: 'Unmatched ingredients' })).toBeTruthy()
    fireEvent.click(summary)
    expect(fetch).toHaveBeenCalledOnce()
    expect(mocks.subscribeWeekPlan).toHaveBeenCalledOnce()
    expect(mocks.refetchRecipes).not.toHaveBeenCalled()
    expect(mocks.refetchCookingHistory).not.toHaveBeenCalled()
  })

  it('restores exact ingredient evidence on a same-context cache hit', async () => {
    render(<DiscoverPage />)
    await suggest()
    expect((await screen.findByRole('list', { name: 'Priority ingredient matches' })).textContent).toBe('avocado')
    fireEvent.click(screen.getByRole('button', { name: 'New recipes' }))
    expect(screen.queryByRole('list', { name: ANY_EVIDENCE_LIST })).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Both' }))
    expect(screen.getByRole('list', { name: 'Priority ingredient matches' }).textContent).toBe('avocado')
    expect(fetch).toHaveBeenCalledOnce()
  })

  it('hides retired evidence after the selected plan’s membership changes', async () => {
    const publish = usePlan(['planned', 'extra'])
    mocks.recipes = [recipe('planned', 'Planned Dish', '1 lime'), recipe('candidate', 'Candidate Dish', '1 lime\n1 avocado'),
      recipe('extra', 'Extra Dish', '1 avocado')]
    render(<DiscoverPage />)
    await suggest()
    expect(await screen.findByText('1 priority ingredient match')).toBeTruthy()
    expect(screen.getByText('1 other shared ingredient', { selector: 'summary' })).toBeTruthy()
    act(() => publish(['planned']))
    expect(screen.queryByText('1 priority ingredient match')).toBeNull()
    expect(fetch).toHaveBeenCalledOnce()
    await suggest()
    expect(await screen.findByText('No priority ingredient matches.')).toBeTruthy()
    expect(screen.getByRole('list', { name: 'Other shared ingredients' }).textContent).toBe('lime')
  })

  it.each(['user', 'week'])('retires rendered evidence while switching the %s', async scope => {
    const { rerender } = render(<DiscoverPage />)
    await suggest()
    expect(await screen.findByText('1 priority ingredient match')).toBeTruthy()
    if (scope === 'user') {
      mocks.user = { ...mocks.user, uid: 'another-fixture-user' }
      rerender(<DiscoverPage />)
    } else {
      const week = screen.getByRole<HTMLSelectElement>('combobox', { name: 'Week for plan suggestions' })
      fireEvent.change(week, { target: { value: week.options[1].value } })
    }
    expect(screen.queryByText('1 priority ingredient match')).toBeNull()
    expect(fetch).toHaveBeenCalledOnce()
  })
})

describe('Discover v4 meaningful ingredient reuse', () => {
  const porkPlan = '2 lb pork shoulder\n1/2 head green cabbage\n3 cloves garlic\n2 tbsp soy sauce\n1 tbsp rice vinegar\n1 tbsp sesame oil\n1 tsp honey\n1 tbsp sesame seeds'
  const seasoningHeavy = '1 garlic clove, grated\n2 tbsp soy sauce\n1 tbsp rice vinegar\n1 tbsp sesame oil\n1 tsp honey\n1 tbsp sesame seeds\n2 Persian cucumbers'
  const porkCabbage = '1 lb pork shoulder\n1/2 head green cabbage\n2 tbsp soy sauce\n1 tsp honey\n8 corn tortillas'

  beforeEach(() => {
    usePlan(['planned'])
    mocks.recipes = [recipe('planned', 'Spicy Pork Shoulder', porkPlan),
      recipe('a-bowl', 'Smashed Cucumber Rice Bowl', seasoningHeavy), recipe('b-tacos', 'Pork and Cabbage Tacos', porkCabbage)]
  })

  it('submits the priority match first with priority names first and unchanged schema-2 fields', async () => {
    vi.mocked(fetch).mockResolvedValueOnce(planResponse({ existing: [], new: [] }))
    render(<DiscoverPage />)
    await suggest()
    await waitFor(() => expect(fetch).toHaveBeenCalledOnce())
    const { candidates } = planRequest()
    expect(candidates.map(c => c.recipeId)).toEqual(['b-tacos', 'a-bowl'])
    expect(candidates[0]).toEqual({
      recipeId: 'b-tacos', title: 'Pork and Cabbage Tacos', cuisine: 'Mexican', category: 'Sides',
      sharedIngredientNames: ['green cabbage', 'pork shoulder', 'honey', 'soy sauce'],
      sharedIngredientCount: 4, additionalIngredientCount: 1, weightedOverlapScore: 8, weightedCoverage: 8 / 11,
    })
    expect(candidates[1]).toMatchObject({ sharedIngredientCount: 6, weightedOverlapScore: 6 })
  })

  it('renders mixed and supporting-only evidence beside unchanged AI attribution with one request', async () => {
    vi.mocked(fetch).mockResolvedValueOnce(planResponse({
      existing: [pick('b-tacos', 'Reuses the pork shoulder and cabbage.'), pick('a-bowl', 'A cool, crunchy side.')], new: [],
    }))
    render(<DiscoverPage />)
    await suggest()
    const [tacos, bowl] = await Promise.all([
      screen.findByRole('link', { name: 'Pork and Cabbage Tacos' }), screen.findByRole('link', { name: 'Smashed Cucumber Rice Bowl' }),
    ])
    const tacosPanel = within(tacos.parentElement!)
    expect(tacosPanel.getByText('2 priority ingredient matches')).toBeTruthy()
    expect(tacosPanel.getByRole('list', { name: 'Priority ingredient matches' }).textContent).toBe('pork shouldergreen cabbage')
    fireEvent.click(tacosPanel.getByText('2 other shared ingredients', { selector: 'summary' }))
    expect(tacosPanel.getByRole('list', { name: 'Other shared ingredients' }).textContent).toBe('soy saucehoney')
    const bowlPanel = within(bowl.parentElement!)
    expect(bowlPanel.getByText('No priority ingredient matches.')).toBeTruthy()
    expect(bowlPanel.getByText('6 other shared ingredients')).toBeTruthy()
    expect(bowlPanel.getByRole('list', { name: 'Other shared ingredients' }).children).toHaveLength(6)
    expect(screen.getAllByText('AI suggestion')).toHaveLength(2)
    expect(screen.getAllByRole('button', { name: 'Add to plan' })).toHaveLength(2)
    expect(fetch).toHaveBeenCalledOnce()
  })
})

describe('Discover Prompt 4B normalized evidence', () => {
  it('uses effective preparation aliases in v2 payloads and cards with one explicit request', async () => {
    usePlan(['planned'])
    mocks.recipes = [recipe('planned', 'Planned', 'rice'), recipe('candidate', 'Candidate', 'rice')]
    mocks.metas = {
      planned: { overrides: { content: recipe('p', 'p', '2 cloves garlic\nParmesan').content } },
      candidate: { overrides: { content: recipe('c', 'c', '2 garlic cloves, minced\ngrated Parmesan\n1 can black beans').content } },
    }
    vi.mocked(fetch).mockResolvedValueOnce(planResponse({ existing: [pick('candidate')], new: [] }))
    render(<DiscoverPage />)
    expect(fetch).not.toHaveBeenCalled()
    await suggest()
    expect((await screen.findByRole('list', { name: 'Priority ingredient matches' })).textContent).toBe('grated Parmesan')
    expect(screen.getByRole('list', { name: 'Other shared ingredients' }).textContent).toBe('garlic cloves, minced')
    // v4: Parmesan is priority (3); garlic and canned black beans are supporting (1).
    expect(planRequest()).toMatchObject({
      schemaVersion: 2,
      plannedRecipes: [{ ingredientNames: ['parmesan', 'garlic'], ingredientCount: 2 }],
      candidates: [{ recipeId: 'candidate', sharedIngredientNames: ['parmesan', 'garlic'], sharedIngredientCount: 2,
        additionalIngredientCount: 1, weightedOverlapScore: 4, weightedCoverage: 4 / 5 }],
    })
    fireEvent.click(screen.getByText('1 unmatched ingredient', { selector: 'summary' }))
    expect(screen.getByRole('list', { name: 'Unmatched ingredients' }).textContent).toBe('canned black beans')
    expect(screen.getByText('No matching ingredient was identified in your planned recipes.')).toBeTruthy()
    expect(fetch).toHaveBeenCalledOnce()
    expect(mocks.subscribeWeekPlan).toHaveBeenCalledOnce()
    expect(mocks.refetchRecipes).not.toHaveBeenCalled()
  })

  it('gives unavailable plan evidence precedence after contradictory ingredients abstain', async () => {
    usePlan(['planned'])
    mocks.recipes = [recipe('planned', 'Planned', '1 can fresh sweet corn'), recipe('candidate', 'Candidate', 'fresh sweet corn')]
    vi.mocked(fetch).mockResolvedValueOnce(planResponse({ existing: [pick('candidate')], new: [] }))
    render(<DiscoverPage />)
    await suggest()
    expect(await screen.findByText('Ingredient comparison unavailable for this week’s plan.')).toBeTruthy()
    expect(screen.queryByRole('list', { name: ANY_EVIDENCE_LIST })).toBeNull()
    expect(planRequest().plannedRecipes[0]).toMatchObject({ ingredientNames: [], ingredientCount: 0 })
    expect(fetch).toHaveBeenCalledOnce()
  })
})

describe('Discover additional ingredient matches', () => {
  const empty = 'No additional ingredient matches found.'
  const end = 'All ingredient matches shown.'
  const heading = 'More ingredient matches'
  const matchesButton = () => screen.getByRole('button', { name: 'Show more matches' })
  const reveal = () => fireEvent.click(matchesButton())
  const section = () => screen.getByRole('region', { name: heading })
  const additionalLinks = () => within(section()).getAllByRole('link').map(link => link.getAttribute('href'))
  const aiResults = ['ai-1', 'ai-2', 'ai-3']
  const catalog = () => [
    recipe('planned', 'Planned dish', '1 avocado\n1 tbsp soy sauce'),
    ...aiResults.map(id => recipe(id, id)),
    ...['a', 'b', 'c', 'd'].map(id => recipe(id, 'Avocado dish ' + id)),
    recipe('e', 'Soy noodles', '1 tbsp soy sauce\n8 oz noodles'),
    recipe('zero', 'Unrelated dish', '1 mango'),
  ]

  beforeEach(() => {
    mocks.recipes = catalog()
    usePlan(['planned'])
    vi.mocked(fetch).mockImplementation(async () => planResponse({ existing: aiResults.map(id => pick(id)), new: [] }))
  })

  async function showOriginalPicks() {
    await suggest()
    await screen.findByRole('heading', { name: 'From your collection' })
  }

  it('ranks and displays corrected priority evidence from effective content without extra requests', async () => {
    const planned = '5 pounds boneless pork shoulder, cut into two or three pieces\n2 Persian cucumbers, smashed and torn into rough pieces\n1 tbsp soy sauce'
    const effective = '1 Persian cucumber, thinly sliced\n1 tbsp soy sauce'
    mocks.recipes = [
      recipe('planned', 'Planned dish', planned),
      recipe('ai-1', 'AI pork', '1 lb boneless pork shoulder, cut into chunks'),
      recipe('more-pork', 'Pork dish', '1 lb boneless pork shoulder, cubed'),
      recipe('more-cucumber', 'Cucumber dish', '1 English cucumber'),
      recipe('support', 'Soy noodles', '1 tbsp soy sauce\n8 oz noodles'),
      recipe('zero', 'Unrelated dish', '1 mango'),
    ]
    mocks.metas = { 'more-cucumber': { overrides: { content: recipe('more-cucumber', 'Cucumber dish', effective).content } } }
    vi.mocked(fetch).mockResolvedValueOnce(planResponse({ existing: [pick('ai-1')], new: [] }))
    render(<DiscoverPage />)
    await showOriginalPicks()
    expect(planRequest().candidates.find(candidate => candidate.recipeId === 'more-cucumber')).toMatchObject({
      sharedIngredientNames: ['persian cucumber', 'soy sauce'],
      weightedOverlapScore: 4,
    })
    expect(screen.getByText('boneless pork shoulder, cut into chunks')).toBeTruthy()

    reveal()
    expect(additionalLinks()).toEqual(['/recipes/more-cucumber', '/recipes/more-pork', '/recipes/support'])
    expect(within(section()).getByText('Persian cucumber, thinly sliced')).toBeTruthy()
    expect(within(section()).getByText('boneless pork shoulder, cubed')).toBeTruthy()
    const disclosure = within(section()).getByText('1 other shared ingredient', { selector: 'summary' })
    fireEvent.click(disclosure)
    expect(disclosure.parentElement?.textContent).toContain('soy sauce')
    expect(fetch).toHaveBeenCalledOnce()
    expect(mocks.getIdToken).toHaveBeenCalledOnce()
    expect(mocks.subscribeWeekPlan).toHaveBeenCalledOnce()
    expect(mocks.refetchRecipes).not.toHaveBeenCalled()
    expect(mocks.refetchCookingHistory).not.toHaveBeenCalled()
    expect(mocks.addRecipeToWeekPlan).not.toHaveBeenCalled()
  })

  it('starts with three original AI cards and reveals the first three priority-first matches', async () => {
    render(<DiscoverPage />)
    await showOriginalPicks()
    expect(screen.queryByRole('region', { name: heading })).toBeNull()
    expect(screen.getAllByRole('link').map(link => link.textContent)).toEqual(aiResults)
    expect(screen.getAllByText('AI suggestion')).toHaveLength(3)
    expect(screen.getByRole('heading', { name: 'From your collection' }).compareDocumentPosition(matchesButton()) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    reveal()
    expect(additionalLinks()).toEqual(['/recipes/a', '/recipes/b', '/recipes/c'])
    expect(screen.getAllByText('AI suggestion')).toHaveLength(3)
    expect(screen.getByRole('status').textContent).toBe('3 more ingredient matches shown.')
  })

  it('appends a partial final batch with no planned, zero-overlap, or duplicate displayed IDs', async () => {
    mocks.recipes = [...catalog(), recipe('b', 'Duplicate ID')]
    render(<DiscoverPage />)
    await showOriginalPicks()
    reveal()
    const first = within(section()).getByRole('link', { name: 'Avocado dish a' })
    reveal()
    expect(additionalLinks()).toEqual(['/recipes/a', '/recipes/b', '/recipes/c', '/recipes/d', '/recipes/e'])
    expect(within(section()).getByRole('link', { name: 'Avocado dish a' })).toBe(first)
    const links = screen.getAllByRole('link').map(link => link.getAttribute('href'))
    expect(new Set(links).size).toBe(8)
    expect(links).not.toContain('/recipes/planned')
    expect(links).not.toContain('/recipes/zero')
    expect(within(section()).getByText(end)).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Show more matches' })).toBeNull()
    expect(screen.getByRole('status').textContent).toBe('2 more ingredient matches shown. 5 shown so far. ' + end)
    expect(fetch).toHaveBeenCalledOnce()
    expect(mocks.getIdToken).toHaveBeenCalledOnce()
    expect(mocks.subscribeWeekPlan).toHaveBeenCalledOnce()
    expect(mocks.refetchRecipes).not.toHaveBeenCalled()
    expect(mocks.refetchCookingHistory).not.toHaveBeenCalled()
    expect(mocks.addRecipeToWeekPlan).not.toHaveBeenCalled()
  })

  it('reveals fewer than three matches when that is the entire pool', () => {
    mocks.recipes = catalog().filter(item => ['planned', 'a'].includes(item.id))
    render(<DiscoverPage />)
    reveal()
    expect(additionalLinks()).toEqual(['/recipes/a'])
    expect(screen.getByRole('status').textContent).toBe('1 more ingredient match shown. ' + end)
    expect(fetch).not.toHaveBeenCalled()
    expect(mocks.getIdToken).not.toHaveBeenCalled()
  })

  it('reaches candidates outside the 30 + 10 AI shortlist without sending a wider request', async () => {
    const candidates = Array.from({ length: 43 }, (_, i) => recipe('rank-' + String(i + 1).padStart(2, '0'), 'Dish ' + (i + 1)))
    mocks.recipes = [catalog()[0], ...candidates]
    vi.mocked(fetch).mockImplementation(async () => planResponse({ existing: [pick('rank-01')], new: [] }))
    render(<DiscoverPage />)
    await showOriginalPicks()
    const sent = planRequest().candidates.map(candidate => candidate.recipeId)
    expect(sent).toHaveLength(40)
    expect(sent).not.toContain('rank-43')
    for (let i = 0; i < 14; i++) reveal()
    expect(additionalLinks()).toHaveLength(42)
    expect(additionalLinks().slice(-3)).toEqual(['/recipes/rank-41', '/recipes/rank-42', '/recipes/rank-43'])
    expect(fetch).toHaveBeenCalledOnce()
  })

  it('browses after an empty AI existing response while leaving new ideas visible', async () => {
    vi.mocked(fetch).mockResolvedValueOnce(planResponse({ existing: [], new: [newIdea('A new pie')] }))
    render(<DiscoverPage />)
    await suggest()
    await screen.findByRole('heading', { name: 'New recipe ideas' })
    expect(screen.queryByRole('heading', { name: 'From your collection' })).toBeNull()
    reveal()
    expect(additionalLinks()).toEqual(['/recipes/a', '/recipes/ai-1', '/recipes/ai-2'])
    expect(screen.getByRole('heading', { name: 'A new pie' })).toBeTruthy()
  })

  it('keeps a failed AI generation error visible while browsing', async () => {
    vi.mocked(fetch).mockResolvedValueOnce(Response.json({ error: 'Synthetic request failure' }, { status: 500 }))
    render(<DiscoverPage />)
    await suggest()
    await screen.findByText('Synthetic request failure')
    reveal()
    expect(additionalLinks()).toHaveLength(3)
    expect(screen.getByText('Synthetic request failure')).toBeTruthy()
    expect(screen.getByRole('status').textContent).toBe('3 more ingredient matches shown.')
    expect(fetch).toHaveBeenCalledOnce()
  })

  it('shows the empty state for valid comparisons and still includes zero overlap in AI requests', async () => {
    mocks.recipes = catalog().filter(item => ['planned', 'zero'].includes(item.id))
    vi.mocked(fetch).mockResolvedValueOnce(planResponse({ existing: [pick('zero')], new: [] }))
    render(<DiscoverPage />)
    expect(screen.getByText(empty)).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Show more matches' })).toBeNull()
    await showOriginalPicks()
    expect(planRequest().candidates).toMatchObject([{ recipeId: 'zero', sharedIngredientCount: 0 }])
    expect(screen.getByRole('link', { name: 'Unrelated dish' })).toBeTruthy()
    expect(screen.getByText(empty)).toBeTruthy()
  })

  it.each(['catalog loading', 'metadata error', 'missing plan recipe', 'plan without comparable ingredients'])(
    'withholds both browsing and the empty comparison claim with %s', issue => {
      if (issue === 'catalog loading') mocks.recipesLoading = true
      if (issue === 'metadata error') mocks.metasError = 'Offline'
      if (issue === 'missing plan recipe') usePlan(['absent'])
      if (issue === 'plan without comparable ingredients') mocks.metas = {
        planned: { overrides: { content: recipe('planned', 'Planned dish', '1 tsp salt').content } },
      }
      render(<DiscoverPage />)
      expect(screen.queryByRole('button', { name: 'Show more matches' })).toBeNull()
      expect(screen.queryByText(empty)).toBeNull()
    },
  )

  it('supports Existing and Both, hides browsing in New, and starts fresh on each mode change', () => {
    render(<DiscoverPage />)
    reveal()
    fireEvent.click(screen.getByRole('button', { name: 'From my recipes' }))
    expect(screen.queryByRole('region', { name: heading })).toBeNull()
    reveal()
    expect(additionalLinks()).toHaveLength(3)
    fireEvent.click(screen.getByRole('button', { name: 'New recipes' }))
    expect(screen.queryByRole('button', { name: 'Show more matches' })).toBeNull()
    expect(screen.queryByText(empty)).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Both' }))
    expect(screen.queryByRole('region', { name: heading })).toBeNull()
    expect(matchesButton()).toBeTruthy()
    expect(mocks.subscribeWeekPlan).toHaveBeenCalledOnce()
  })

  it('resets on selected week changes even when both weeks have identical membership', () => {
    render(<DiscoverPage />)
    reveal()
    const selector = screen.getByRole<HTMLSelectElement>('combobox')
    const [original, next] = [...selector.options].map(option => option.value)
    fireEvent.change(selector, { target: { value: next } })
    expect(screen.queryByRole('region', { name: heading })).toBeNull()
    reveal()
    fireEvent.change(selector, { target: { value: original } })
    expect(screen.queryByRole('region', { name: heading })).toBeNull()
    expect(matchesButton()).toBeTruthy()
    expect(mocks.subscribeWeekPlan.mock.calls.map(call => call[1])).toEqual([original, next, original])
  })

  it('resets on owner transitions and restores neither owner’s browsing state', async () => {
    const { rerender } = render(<DiscoverPage />)
    await showOriginalPicks()
    reveal()
    mocks.user.uid = 'user-2'
    rerender(<DiscoverPage />)
    expect(screen.queryByRole('region', { name: heading })).toBeNull()
    expect(screen.queryByRole('link', { name: 'ai-1' })).toBeNull()
    reveal()
    mocks.user.uid = 'user-1'
    rerender(<DiscoverPage />)
    expect(screen.queryByRole('region', { name: heading })).toBeNull()
    expect(screen.queryByRole('link', { name: 'ai-1' })).toBeNull()
    expect(mocks.subscribeWeekPlan.mock.calls.map(call => call[0])).toEqual(['user-1', 'user-2', 'user-1'])
  })

  it('retires browsing during auth loading and sign-out, including same-owner sign-in', () => {
    const { rerender } = render(<DiscoverPage />)
    reveal()
    mocks.authLoading = true
    rerender(<DiscoverPage />)
    expect(screen.queryByRole('button', { name: 'Show more matches' })).toBeNull()
    expect(screen.queryByRole('region', { name: heading })).toBeNull()
    mocks.authLoading = false
    rerender(<DiscoverPage />)
    reveal()
    matchesButton().focus()
    mocks.signedOut = true
    rerender(<DiscoverPage />)
    expect(document.activeElement).toBe(screen.getByText('Sign in to get recommendations'))
    mocks.signedOut = false
    rerender(<DiscoverPage />)
    expect(screen.queryByRole('region', { name: heading })).toBeNull()
    expect(matchesButton()).toBeTruthy()
  })

  it('removes outdated evidence after an effective override changes the recommendation context', async () => {
    const { rerender } = render(<DiscoverPage />)
    await showOriginalPicks()
    reveal()
    expect(within(section()).getByRole('link', { name: 'Avocado dish a' })).toBeTruthy()
    mocks.metas = { a: { overrides: { title: 'Modified dish', content: recipe('a', 'Modified dish', '1 mango').content } } }
    rerender(<DiscoverPage />)
    expect(screen.queryByRole('region', { name: heading })).toBeNull()
    reveal()
    expect(additionalLinks()).not.toContain('/recipes/a')
    expect(screen.queryByRole('link', { name: 'Modified dish' })).toBeNull()
    expect(fetch).toHaveBeenCalledOnce()
  })

  it('refreshes a visible non-shortlisted recipe and its evidence without changing the AI cache context', async () => {
    const candidates = Array.from({ length: 41 }, (_, i) => recipe('rank-' + String(i + 1).padStart(2, '0'), 'Dish ' + (i + 1)))
    mocks.recipes = [catalog()[0], ...candidates]
    vi.mocked(fetch).mockResolvedValueOnce(planResponse({ existing: [pick('rank-01')], new: [] }))
    const { rerender } = render(<DiscoverPage />)
    fireEvent.click(screen.getByRole('button', { name: 'From my recipes' }))
    await showOriginalPicks()
    expect(planRequest().candidates.some(candidate => candidate.recipeId === 'rank-41')).toBe(false)
    for (let i = 0; i < 14; i++) reveal()
    expect(within(section()).getByRole('link', { name: 'Dish 41' })).toBeTruthy()
    mocks.metas = { 'rank-41': { overrides: { title: 'Soy side', content: recipe('rank-41', 'Soy side', '1 tbsp soy sauce').content } } }
    rerender(<DiscoverPage />)
    const lastCard = within(section()).getByRole('link', { name: 'Soy side' }).parentElement!
    expect(within(lastCard).getByText('No priority ingredient matches.')).toBeTruthy()
    expect(within(lastCard).getByText('soy sauce')).toBeTruthy()
    expect(screen.queryByRole('link', { name: 'Dish 41' })).toBeNull()
    expect(screen.getByRole('link', { name: 'Dish 1' })).toBeTruthy()
    expect(fetch).toHaveBeenCalledOnce()
  })

  it('drops a deleted non-shortlisted recipe while retaining the remaining visible matches', async () => {
    const candidates = Array.from({ length: 41 }, (_, i) => recipe('rank-' + String(i + 1).padStart(2, '0'), 'Dish ' + (i + 1)))
    mocks.recipes = [catalog()[0], ...candidates]
    vi.mocked(fetch).mockResolvedValueOnce(planResponse({ existing: [pick('rank-01')], new: [] }))
    const { rerender } = render(<DiscoverPage />)
    await showOriginalPicks()
    for (let i = 0; i < 14; i++) reveal()
    expect(additionalLinks().at(-1)).toBe('/recipes/rank-41')
    // Keep the effective title index stable as another recipe with that title disappears.
    mocks.recipes = [catalog()[0], ...candidates.slice(0, -1), recipe('unranked', 'Dish 41', '1 mango')]
    rerender(<DiscoverPage />)
    expect(additionalLinks()).toHaveLength(39)
    expect(additionalLinks().at(-1)).toBe('/recipes/rank-40')
    expect(screen.queryByRole('link', { name: 'Dish 41' })).toBeNull()
    expect(screen.getByRole('link', { name: 'Dish 1' })).toBeTruthy()
    expect(fetch).toHaveBeenCalledOnce()
  })

  it('reconciles an explicit add through the existing write and excludes the recipe before a snapshot', async () => {
    render(<DiscoverPage />)
    await showOriginalPicks()
    reveal()
    const card = within(section()).getByRole('link', { name: 'Avocado dish a' }).parentElement!
    fireEvent.click(within(card).getByRole('button', { name: 'Add to plan' }))
    await screen.findByText('Planned dish, Avocado dish a')
    expect(mocks.addRecipeToWeekPlan).toHaveBeenCalledWith('user-1', mocks.subscribeWeekPlan.mock.calls[0][1], 'a', 'main')
    expect(mocks.refetchCookingHistory).toHaveBeenCalledOnce()
    expect(screen.queryByRole('region', { name: heading })).toBeNull()
    reveal()
    expect(additionalLinks()).not.toContain('/recipes/a')
    expect(fetch).toHaveBeenCalledOnce()
    expect(mocks.subscribeWeekPlan).toHaveBeenCalledOnce()
  })

  it('reconciles overlapping AI picks after regeneration with the browsing count retained', async () => {
    vi.mocked(fetch).mockResolvedValueOnce(planResponse({ existing: aiResults.map(id => pick(id)), new: [] }))
      .mockResolvedValueOnce(planResponse({ existing: [pick('a'), pick('a'), pick('ai-2')], new: [] }))
    render(<DiscoverPage />)
    await showOriginalPicks()
    reveal()
    await suggest()
    await waitFor(() => expect(screen.getByRole('status').textContent).toBe('2 recipe suggestions found.'))
    expect(additionalLinks()).toEqual(['/recipes/ai-1', '/recipes/ai-3', '/recipes/b'])
    expect(screen.getAllByRole('link', { name: 'Avocado dish a' })).toHaveLength(1)
    expect(screen.getAllByText('AI suggestion')).toHaveLength(2)
    expect(fetch).toHaveBeenCalledTimes(2)
  })

  it('starts browsing fresh when retained AI results are restored after a context change', async () => {
    const { rerender } = render(<DiscoverPage />)
    await showOriginalPicks()
    reveal()
    mocks.metas = { planned: { overrides: { content: recipe('planned', 'Planned dish', '1 mango').content } } }
    rerender(<DiscoverPage />)
    expect(screen.queryByRole('region', { name: heading })).toBeNull()
    expect(screen.queryByRole('link', { name: 'ai-1' })).toBeNull()
    mocks.metas = {}
    rerender(<DiscoverPage />)
    expect(screen.getByRole('link', { name: 'ai-1' })).toBeTruthy()
    expect(screen.queryByRole('region', { name: heading })).toBeNull()
    reveal()
    expect(additionalLinks()).toEqual(['/recipes/a', '/recipes/b', '/recipes/c'])
    expect(fetch).toHaveBeenCalledOnce()
  })

  it('browses the full current ranking after the AI context is evicted from the LRU', async () => {
    const { rerender } = render(<DiscoverPage />)
    await showOriginalPicks()
    reveal()
    for (let i = 0; i < 10; i++) {
      mocks.metas = { planned: { overrides: { content: catalog()[0].content + '\nContext ' + i } } }
      rerender(<DiscoverPage />)
      await showOriginalPicks()
    }
    mocks.metas = {}
    rerender(<DiscoverPage />)
    expect(screen.queryByRole('heading', { name: 'From your collection' })).toBeNull()
    expect(screen.queryByRole('region', { name: heading })).toBeNull()
    reveal()
    expect(additionalLinks()).toEqual(['/recipes/a', '/recipes/ai-1', '/recipes/ai-2'])
    expect(fetch).toHaveBeenCalledTimes(11)
  })

  it('clears browsing after a subscription failure and allows a fresh reveal after same-week recovery', async () => {
    const attempts = observeWeekSubscriptions()
    render(<DiscoverPage />)
    act(() => attempts[0].publish(['planned']))
    await showOriginalPicks()
    reveal()
    matchesButton().focus()
    act(() => attempts[0].fail())
    expect(screen.queryByRole('region', { name: heading })).toBeNull()
    expect(screen.queryByText(empty)).toBeNull()
    expect(document.activeElement).toBe(screen.getByRole('combobox'))
    fireEvent.click(screen.getByRole('button', { name: 'Retry' }))
    act(() => attempts[1].publish(['planned']))
    expect(screen.getByRole('link', { name: 'ai-1' })).toBeTruthy()
    expect(screen.queryByRole('region', { name: heading })).toBeNull()
    reveal()
    expect(additionalLinks()).toHaveLength(3)
    expect(fetch).toHaveBeenCalledOnce()
  })

  it('renders priority and supporting evidence with existing disclosures and deterministic attribution', async () => {
    render(<DiscoverPage />)
    await showOriginalPicks()
    reveal()
    reveal()
    const results = within(section())
    expect(results.getByText('Ranked by ingredient reuse. These matches are not AI recommendations.')).toBeTruthy()
    expect(results.queryByText('AI suggestion')).toBeNull()
    expect(results.queryByText('A bright side')).toBeNull()
    expect(results.getAllByRole('list', { name: 'Priority ingredient matches' })).toHaveLength(4)
    const supportingCard = results.getByRole('link', { name: 'Soy noodles' }).parentElement!
    expect(within(supportingCard).getByText('No priority ingredient matches.')).toBeTruthy()
    expect(within(supportingCard).getByText('soy sauce')).toBeTruthy()
    expect(within(supportingCard).getByText(/unmatched ingredient/).closest('summary')).toBeTruthy()
  })

  it('uses a native browsing button, keeps focus on partial reveal, and focuses the results heading at exhaustion', async () => {
    render(<DiscoverPage />)
    await showOriginalPicks()
    const status = screen.getByRole('status')
    const button = matchesButton()
    expect(button.tagName).toBe('BUTTON')
    expect(button.getAttribute('type')).toBe('button')
    button.focus()
    reveal()
    expect(document.activeElement).toBe(button)
    reveal()
    expect(document.activeElement).toBe(screen.getByRole('heading', { name: heading }))
    expect(screen.getAllByRole('status')).toEqual([status])
    expect(status.textContent).toContain(end)
    expect(status.textContent).not.toContain('recipe suggestions')
  })
})

describe('Generate handoff', () => {
  beforeEach(() => window.history.replaceState({}, '', '/discover#generate'))
  afterEach(() => window.history.replaceState({}, '', '/discover'))
  const prompt = () => screen.getByLabelText('Describe the recipe to generate')

  it('focuses the prompt after authentication without a request or a plan change', () => {
    mocks.authLoading = true
    const view = render(<DiscoverPage />)
    expect(document.activeElement).not.toBe(prompt())
    mocks.authLoading = false
    view.rerender(<DiscoverPage />)
    expect(document.activeElement).toBe(prompt())
    expect(fetch).not.toHaveBeenCalled()
    expect(mocks.addRecipeToWeekPlan).not.toHaveBeenCalled()
  })

  it('focuses sign-in for a guest and hands off after sign-in', () => {
    mocks.signedOut = true
    const view = render(<DiscoverPage />)
    expect(document.activeElement).toBe(screen.getByText('Sign in to get recommendations'))
    mocks.signedOut = false
    view.rerender(<DiscoverPage />)
    expect(document.activeElement).toBe(prompt())
    expect(fetch).not.toHaveBeenCalled()
  })

  it('keeps typed text on a same-page handoff and never puts it in the URL', () => {
    window.history.replaceState({}, '', '/discover')
    render(<DiscoverPage />)
    fireEvent.change(prompt(), { target: { value: 'A private description' } })
    window.history.replaceState({}, '', '/discover#generate')
    fireEvent(window, new Event('hashchange'))
    expect(document.activeElement).toBe(prompt())
    expect((prompt() as HTMLTextAreaElement).value).toBe('A private description')
    expect(location.href).not.toContain('private')
    expect(fetch).not.toHaveBeenCalled()
  })

  it('retains an existing result and creates directly only after explicit Save', async () => {
    mocks.createRecipe.mockResolvedValueOnce('existing-title')
    render(<DiscoverPage />)
    fireEvent.change(prompt(), { target: { value: 'Pasta' } })
    fireEvent.click(screen.getByRole('button', { name: 'Generate Recipe' }))
    await screen.findByText('Existing Title')
    fireEvent(window, new Event('mea:generate'))
    expect(document.activeElement).toBe(document.getElementById('generate'))
    expect(mocks.createRecipe).not.toHaveBeenCalled()
    expect(fetch).toHaveBeenCalledOnce()
    fireEvent.click(screen.getByRole('button', { name: 'Save to My Recipes' }))
    await screen.findByText('Saved!')
    expect(mocks.createRecipe).toHaveBeenCalledOnce()
    expect(mocks.addToQueue).not.toHaveBeenCalled()
    expect(mocks.addRecipeToWeekPlan).not.toHaveBeenCalled()
  })
})
