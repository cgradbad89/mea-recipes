// @vitest-environment jsdom

import { StrictMode } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import type { Recipe } from '@/types/recipe'
import type { SharedPlanEntry, WeekPlan } from '@/lib/userdata'

type Subscription<T> = {
  uid: string
  weekID: string
  data: (value: T) => void
  error: (error: Error) => void
  stop: ReturnType<typeof vi.fn>
}
const mocks = vi.hoisted(() => ({
  user: {
    uid: 'owner-a', displayName: 'Owner A', email: 'owner@example.test', photoURL: '',
    getIdTokenResult: vi.fn().mockResolvedValue({ claims: {} }),
  } as {
    uid: string; displayName: string; email: string; photoURL: string; getIdTokenResult: ReturnType<typeof vi.fn>
  } | null,
  title: '',
  plans: [] as Subscription<WeekPlan | null>[],
  publications: [] as Subscription<SharedPlanEntry | null>[],
  friends: [] as Subscription<SharedPlanEntry[]>[],
  getWeekPlan: vi.fn(),
  addRecipeToWeekPlan: vi.fn(),
  addRecipeToDestination: vi.fn(),
  recipes: ['a', 'b'].map(id => ({
    id: `recipe-${id}`, recipeID: `recipe-${id}`, title: `Recipe ${id.toUpperCase()}`,
    content: 'INGREDIENTS\n1 onion\n\nINSTRUCTIONS\nCook.', category: 'Dinner',
    cuisine: 'test', imageURL: '', sourceURL: '', sourceFile: '', labels: '',
    hasImage: 'false', created: '', modified: '',
  })) as Recipe[],
}))

vi.mock('@/lib/AuthContext', () => ({ useAuth: () => ({ user: mocks.user }) }))
vi.mock('@/components/AppDataProvider', () => ({ useAppData: () => ({
  recipes: mocks.recipes, recipesLoading: false, recipesError: null,
  metas: mocks.title ? { 'recipe-a': { overrides: { title: mocks.title } } } : {}, metasError: null, favoritesError: null, cookingHistoryError: null,
  refetchRecipes: vi.fn(), refetchMetas: vi.fn(), refetchCookingHistory: vi.fn(), refetchFavorites: vi.fn(),
  isFavorite: () => false, toggleFavorite: vi.fn(), isWantToTry: () => false, toggleWantToTry: vi.fn(),
}) }))
vi.mock('@/lib/firebase', () => ({ db: {} }))
vi.mock('@/lib/userdata', async importOriginal => ({
  ...await importOriginal<typeof import('@/lib/userdata')>(),
  getWeekPlan: mocks.getWeekPlan,
  addRecipeToWeekPlan: mocks.addRecipeToWeekPlan,
  addRecipeToDestination: mocks.addRecipeToDestination,
  subscribeWeekPlan: (uid: string, weekID: string, data: Subscription<WeekPlan | null>['data'], error: Subscription<WeekPlan | null>['error']) => {
    const stop = vi.fn()
    mocks.plans.push({ uid, weekID, data, error, stop })
    return stop
  },
  subscribeSharedPlanPublication: (uid: string, weekID: string, data: Subscription<SharedPlanEntry | null>['data'], error: Subscription<SharedPlanEntry | null>['error']) => {
    const stop = vi.fn()
    mocks.publications.push({ uid, weekID, data, error, stop })
    data(null)
    return stop
  },
  subscribeSharedWeekPlans: (weekID: string, uid: string, data: Subscription<SharedPlanEntry[]>['data'], error: Subscription<SharedPlanEntry[]>['error']) => {
    const stop = vi.fn()
    mocks.friends.push({ uid, weekID, data, error, stop })
    data([])
    return stop
  },
}))
vi.mock('@/lib/recipes', async importOriginal => ({
  ...await importOriginal<typeof import('@/lib/recipes')>(),
  getRecipeById: vi.fn(async () => mocks.recipes[0]),
}))
vi.mock('next/navigation', () => ({
  useParams: () => ({ id: 'recipe-a' }), useRouter: () => ({ back: vi.fn(), push: vi.fn() }),
}))
vi.mock('@/lib/googleCalendar', () => ({ runCalendarPush: vi.fn() }))
vi.mock('@/lib/consumptionLog', () => ({
  logCookEvent: vi.fn(), undoCookEvent: vi.fn(), getTodayCookEventForRecipe: vi.fn(),
}))
vi.mock('@/components/RecipeImage', () => ({ default: () => <div />, getCategoryIcon: () => null }))
vi.mock('@/components/NutritionSection', () => ({ default: () => null }))
vi.mock('@/components/CookingMode', () => ({ default: () => null }))
vi.mock('@/components/SignInOptions', () => ({ default: () => <div>Sign-in options</div> }))

import PlanPage from '@/app/plan/page'
import DetailPage from '@/app/recipes/[id]/page'
import RecipeCard from '@/components/RecipeCard'
import { getRecipeById } from '@/lib/recipes'

const current = '2026-09-28'
const next = '2026-10-05'
const previous = '2026-09-21'
function plan(weekID: string, recipeID = 'recipe-a'): WeekPlan {
  return { weekID, weekStartISO: weekID, plannedRecipeIDs: [{ recipeID, day: null, role: 'main' }], cookedRecipeIDs: [] }
}
function subscription(weekID = current, uid = 'owner-a') {
  const found = mocks.plans.findLast(entry => entry.weekID === weekID && entry.uid === uid)
  if (!found) throw new Error(`Missing ${uid}/${weekID} subscription`)
  return found
}
function emit(weekID: string, value: WeekPlan | null, uid = 'owner-a') {
  act(() => subscription(weekID, uid).data(value))
}
function deferred<T>() {
  let resolve!: (value: T) => void
  const promise = new Promise<T>(done => { resolve = done })
  return { promise, resolve }
}
function pendingDefault() {
  const cur = deferred<WeekPlan | null>()
  const nxt = deferred<WeekPlan | null>()
  mocks.getWeekPlan.mockImplementation((_uid: string, week: string) => week === current ? cur.promise : nxt.promise)
  return { cur, nxt }
}
async function finishDefault(check: ReturnType<typeof pendingDefault>, cur: WeekPlan | null = null, nxt: WeekPlan | null = plan(next)) {
  await act(async () => { check.cur.resolve(cur); check.nxt.resolve(nxt) })
}
function expectWeek(weekID: string) {
  expect(sessionStorage.getItem('mea_plan_last_week')).toBe(weekID)
  const labels: Record<string, string> = {
    [current]: 'Sep 28 – Oct 4', [next]: 'Oct 5 – Oct 11',
    [previous]: 'Sep 21 – Sep 27', '2026-10-12': 'Oct 12 – Oct 18',
  }
  expect(screen.getByText(labels[weekID])).toBeTruthy()
}
function expectPending() {
  expect(screen.getByText('Loading meal plan…')).toBeTruthy()
  expect(screen.queryByText('No recipes planned this week')).toBeNull()
  expect(screen.queryByText('Recipe A')).toBeNull()
  expect(screen.queryByText('Recipe B')).toBeNull()
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date(2026, 9, 4, 20, 30))
  window.history.replaceState({}, '', '/plan')
  mocks.title = ''
  sessionStorage.clear()
  mocks.user = {
    uid: 'owner-a', displayName: 'Owner A', email: 'owner@example.test', photoURL: '',
    getIdTokenResult: vi.fn().mockResolvedValue({ claims: {} }),
  }
  mocks.plans.length = mocks.publications.length = mocks.friends.length = 0
  mocks.getWeekPlan.mockReset().mockResolvedValue(null)
  mocks.addRecipeToWeekPlan.mockReset().mockResolvedValue(undefined)
  mocks.addRecipeToDestination.mockReset().mockResolvedValue({ status: 'added' })
})
afterEach(() => { cleanup(); vi.useRealTimers() })

describe('actual Plan owner/week subscription boundary', () => {
  it('shows loading until the first current snapshot, then accepts that snapshot', () => {
    render(<PlanPage />)
    expectWeek(current)
    expectPending()
    emit(current, plan(current))
    expect(screen.getByText('Recipe A')).toBeTruthy()
    expect(screen.queryByText('Loading meal plan…')).toBeNull()
  })

  it('hides Week A beneath the new Week B header while pending, then renders only B', () => {
    render(<PlanPage />)
    emit(current, plan(current))
    fireEvent.click(screen.getByRole('button', { name: 'Next week' }))
    expectWeek(next)
    expectPending()
    emit(next, plan(next, 'recipe-b'))
    expect(screen.getByText('Recipe B')).toBeTruthy()
    expect(screen.queryByText('Recipe A')).toBeNull()
  })

  it('renders a resolved empty Week B without any Week A recipes', () => {
    render(<PlanPage />)
    emit(current, plan(current))
    fireEvent.click(screen.getByRole('button', { name: 'Next week' }))
    expectPending()
    emit(next, null)
    expectWeek(next)
    expect(screen.getByText('No recipes planned this week')).toBeTruthy()
    expect(screen.queryByText('Recipe A')).toBeNull()
  })

  it('ignores stale data and errors both before and after the current callback', () => {
    render(<PlanPage />)
    const old = subscription()
    emit(current, plan(current))
    fireEvent.click(screen.getByRole('button', { name: 'Next week' }))
    expect(old.stop).toHaveBeenCalledTimes(1)
    act(() => { old.data(plan(current)); old.error(new Error('obsolete failure')) })
    expectPending()
    emit(next, plan(next, 'recipe-b'))
    act(() => { old.data(plan(current)); old.error(new Error('obsolete failure')) })
    expect(screen.getByText('Recipe B')).toBeTruthy()
    expect(screen.queryByText('Recipe A')).toBeNull()
    expect(screen.queryByText(/obsolete failure/)).toBeNull()
  })

  it('ignores a retired callback even after navigating back to its owner/week', () => {
    render(<PlanPage />)
    const old = subscription()
    emit(current, plan(current))
    fireEvent.click(screen.getByRole('button', { name: 'Next week' }))
    fireEvent.click(screen.getByRole('button', { name: 'Previous week' }))
    act(() => old.data(plan(current)))
    expectPending()
    emit(current, plan(current, 'recipe-b'))
    expect(screen.getByText('Recipe B')).toBeTruthy()
  })

  it('hides the previous owner and ignores their callback after an owner change', () => {
    const page = render(<PlanPage />)
    const old = subscription()
    emit(current, plan(current))
    mocks.user = { ...mocks.user!, uid: 'owner-b' }
    page.rerender(<PlanPage />)
    expectPending()
    act(() => old.data(plan(current)))
    expectPending()
    emit(current, plan(current, 'recipe-b'), 'owner-b')
    expect(screen.getByText('Recipe B')).toBeTruthy()
    expect(screen.queryByText('Recipe A')).toBeNull()
  })

  it('clears private data on sign-out and rejects it after the same owner signs back in', () => {
    const page = render(<PlanPage />)
    const owner = mocks.user
    const old = subscription()
    emit(current, plan(current))
    mocks.user = null
    page.rerender(<PlanPage />)
    act(() => old.data(plan(current)))
    expect(screen.getByText('Sign-in options')).toBeTruthy()
    expect(screen.queryByText('Recipe A')).toBeNull()
    mocks.user = owner
    page.rerender(<PlanPage />)
    expectPending()
    act(() => old.data(plan(current)))
    expectPending()
    emit(current, null)
    expect(screen.getByText('No recipes planned this week')).toBeTruthy()
  })

  it('shows an initial subscription error, retries unresolved, and ignores the failed listener', () => {
    render(<PlanPage />)
    const old = subscription()
    act(() => old.error(new Error('controlled offline')))
    expect(screen.getByRole('alert').textContent).toContain('controlled offline')
    expect(screen.queryByText('No recipes planned this week')).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Retry' }))
    expectPending()
    act(() => old.data(plan(current)))
    expectPending()
    emit(current, plan(current, 'recipe-b'))
    expect(screen.getByText('Recipe B')).toBeTruthy()
  })

  it('also binds published status and friends’ plans to the selected owner/week', () => {
    render(<PlanPage />)
    const publication = mocks.publications[0]
    const friends = mocks.friends[0]
    const shared = { uid: 'friend', displayName: 'Week A friend', photoURL: '', plannedRecipeIDs: ['recipe-a'] }
    emit(current, null)
    act(() => { publication.data(shared); friends.data([shared]) })
    expect(screen.getByText('Shared plan: Published — private changes not shared')).toBeTruthy()
    expect(screen.getByText('Week A friend')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Next week' }))
    emit(next, null)
    act(() => { publication.data(shared); friends.data([shared]) })
    expect(screen.queryByText(/Shared plan: Published/)).toBeNull()
    expect(screen.queryByText('Week A friend')).toBeNull()
    expect(screen.queryByText('Recipe A')).toBeNull()
  })
})

describe('actual Plan remembered week and automatic selection', () => {
  it.each([
    ['2026-09-28', current], ['2026-09-29', current], ['2026-10-06', next],
  ])('restores %s as %s without reading the old Tuesday document or checking defaults', (remembered, expected) => {
    sessionStorage.setItem('mea_plan_last_week', remembered)
    render(<PlanPage />)
    expectWeek(expected)
    expect(mocks.getWeekPlan).not.toHaveBeenCalled()
    expect(mocks.plans.every(entry => entry.weekID === current || entry.weekID === expected)).toBe(true)
    expect(mocks.plans.some(entry => entry.weekID === expected)).toBe(true)
  })

  it.each(['malformed', '2026-02-30', '2026-13-01'])('ignores invalid memory %s and uses the normal default rule', async remembered => {
    sessionStorage.setItem('mea_plan_last_week', remembered)
    const check = pendingDefault()
    render(<PlanPage />)
    expectWeek(current)
    expect(mocks.getWeekPlan).toHaveBeenCalledWith('owner-a', current)
    expect(mocks.getWeekPlan).toHaveBeenCalledWith('owner-a', next)
    expect(mocks.plans.some(entry => entry.weekID === remembered)).toBe(false)
    await finishDefault(check)
    expectWeek(next)
  })

  it('preserves remembered memory while authentication is pending, then normalizes it on sign-in', () => {
    const owner = mocks.user
    mocks.user = null
    sessionStorage.setItem('mea_plan_last_week', '2026-10-06')
    const page = render(<PlanPage />)
    expect(sessionStorage.getItem('mea_plan_last_week')).toBe('2026-10-06')
    mocks.user = owner
    page.rerender(<PlanPage />)
    expectWeek(next)
    expect(mocks.getWeekPlan).not.toHaveBeenCalled()
    expect(mocks.plans.some(entry => entry.weekID === '2026-10-06')).toBe(false)
  })

  it.each([
    ['Previous week', previous], ['Next week', '2026-10-12'],
  ])('does not let delayed default results override manual %s navigation', async (button, expected) => {
    const check = pendingDefault()
    render(<PlanPage />)
    fireEvent.click(screen.getByRole('button', { name: button }))
    if (button === 'Next week') fireEvent.click(screen.getByRole('button', { name: button }))
    expectWeek(expected)
    await finishDefault(check)
    expectWeek(expected)
  })

  it('still defaults to populated next week when current is empty and the user has not navigated', async () => {
    const check = pendingDefault()
    render(<PlanPage />)
    await finishDefault(check)
    expectWeek(next)
    expectPending()
    emit(next, plan(next, 'recipe-b'))
    expect(screen.getByText('Recipe B')).toBeTruthy()
  })

  it.each([
    ['both empty', null, null],
    ['current populated', plan(current), plan(next)],
    ['only current populated', plan(current), null],
  ])('keeps current week when %s', async (_name, cur, nxt) => {
    const check = pendingDefault()
    render(<PlanPage />)
    await finishDefault(check, cur, nxt)
    expectWeek(current)
  })

  it('preserves automatic selection through Strict Mode effect replay', async () => {
    const check = pendingDefault()
    render(<StrictMode><PlanPage /></StrictMode>)
    await finishDefault(check)
    expectWeek(next)
  })

  it('ignores an unfinished default check from the previous owner', async () => {
    const check = pendingDefault()
    const page = render(<PlanPage />)
    mocks.getWeekPlan.mockImplementation(() => new Promise(() => {}))
    mocks.user = { ...mocks.user!, uid: 'owner-b' }
    page.rerender(<PlanPage />)
    await finishDefault(check)
    expectWeek(current)
  })
})

describe('actual Add-to-Plan pickers keep canonical keys and next-week defaults', () => {
  it.each(['next-week default', 'explicit current week'])('RecipeCard: %s', async choice => {
    render(<RecipeCard recipe={mocks.recipes[0]} />)
    fireEvent.click(screen.getByTitle('Add to plan'))
    expect(screen.getByRole('button', { name: 'This week (Sep 28)' })).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Next week (Oct 5)' }).getAttribute('aria-pressed')).toBe('true')
    if (choice === 'explicit current week') fireEvent.click(screen.getByRole('button', { name: 'This week (Sep 28)' }))
    fireEvent.click(screen.getByRole('button', { name: 'Add to Plan' }))
    await act(async () => {})
    expect(mocks.addRecipeToWeekPlan).toHaveBeenCalledWith('owner-a', choice === 'explicit current week' ? current : next, 'recipe-a', 'main')
    expect(screen.getByText('Added!')).toBeTruthy()
  })

  it.each(['next-week default', 'explicit current week'])('Recipe Detail: %s', async choice => {
    await act(async () => { render(<DetailPage />) })
    fireEvent.click(screen.getByRole('button', { name: 'Add to Plan' }))
    expect(screen.getByRole('button', { name: 'Oct 5 – Oct 11' })).toBeTruthy()
    if (choice === 'explicit current week') fireEvent.click(screen.getByRole('button', { name: /Sep 28 – Oct 4.*this week/ }))
    fireEvent.click(screen.getByRole('button', { name: 'Add' }))
    await act(async () => {})
    expect(mocks.addRecipeToWeekPlan).toHaveBeenCalledWith('owner-a', choice === 'explicit current week' ? current : next, 'recipe-a', 'main')
  })
})

describe('recipe detail loading', () => {
  it('announces the warm loading state until the recipe is available', async () => {
    const pending = deferred<Recipe | null>()
    vi.mocked(getRecipeById).mockReturnValueOnce(pending.promise)
    render(<DetailPage />)
    const status = screen.getByRole('status', { name: 'Loading recipe' })
    expect(status.getAttribute('aria-busy')).toBe('true')
    expect(status.className).toContain('app-loading')
    await act(async () => { pending.resolve(mocks.recipes[0]) })
    expect(screen.queryByRole('status', { name: 'Loading recipe' })).toBeNull()
    expect(screen.getByRole('heading', { name: 'Recipe A' })).toBeTruthy()
  })
})

describe('Warm Pantry planner navigation and actions', () => {
  it('returns to the current week without writing plan data', () => {
    render(<PlanPage />)
    emit(current, plan(current))
    expect(screen.queryByRole('navigation', { name: 'Days in this week' })).toBeNull()
    expect(screen.getAllByRole('heading', { level: 3, name: /^(Monday|Tuesday|Wednesday|Thursday|Friday|Saturday|Sunday)$/ })).toHaveLength(7)
    expect(screen.getByRole('link', { name: 'Add meal for Monday, Sep 28' }).getAttribute('href'))
      .toBe(`/recipes?week=${current}&day=2026-09-28`)
    fireEvent.click(screen.getByRole('button', { name: 'Next week' }))
    expectWeek(next)
    emit(next, null)
    expect(screen.getAllByRole('heading', { level: 3, name: /^(Monday|Tuesday|Wednesday|Thursday|Friday|Saturday|Sunday)$/ })).toHaveLength(7)
    expect(screen.getByRole('link', { name: 'Add meal for Sunday, Oct 11' }).getAttribute('href'))
      .toBe(`/recipes?week=${next}&day=2026-10-11`)
    fireEvent.click(screen.getByRole('button', { name: 'Previous week' }))
    expectWeek(current)
    emit(current, plan(current))
    fireEvent.click(screen.getByRole('button', { name: 'Previous week' }))
    expectWeek(previous)
    emit(previous, null)
    fireEvent.click(screen.getByRole('button', { name: 'This week' }))
    expectWeek(current)
    emit(current, plan(current))
    expect(screen.getAllByRole('heading', { level: 3, name: /^(Monday|Tuesday|Wednesday|Thursday|Friday|Saturday|Sunday)$/ })).toHaveLength(7)
    expect(mocks.addRecipeToWeekPlan).not.toHaveBeenCalled()
  })

  it('keeps cooked and uncooked meals in their assigned day after a snapshot and reload', () => {
    const saved: WeekPlan = { weekID: current, weekStartISO: current, plannedRecipeIDs: [
      { recipeID: 'recipe-a', day: '2026-09-30', role: 'main' },
      { recipeID: 'recipe-b', day: '2026-09-30', role: 'side' },
    ], cookedRecipeIDs: [] }
    const view = render(<PlanPage />)
    emit(current, saved)
    const day = document.getElementById('plan-day-2026-09-30')!
    expect(within(day).getByRole('button', { name: 'Recipe A — open actions' }).className).not.toContain('is-cooked')
    emit(current, { ...saved, cookedRecipeIDs: ['recipe-a'] })
    const cooked = within(day).getByRole('button', { name: 'Recipe A — Cooked — open actions' })
    expect(cooked.className).toContain('is-cooked')
    expect(within(cooked).getByText('Cooked')).toBeTruthy()
    expect(within(cooked).getByText(/Main · test/)).toBeTruthy()
    expect(within(day).getByText(/Side · test/)).toBeTruthy()
    fireEvent.keyDown(cooked, { key: 'Enter' })
    const dialog = screen.getByRole('dialog', { name: 'Recipe A' })
    expect(within(dialog).getByRole('link', { name: 'View recipe' })).toBeTruthy()
    expect(within(dialog).getByRole('button', { name: 'Undo cooked' })).toBeTruthy()
    expect(within(dialog).queryByRole('button', { name: 'Mark cooked' })).toBeNull()
    expect(within(dialog).getByRole('button', { name: 'Add ingredients to grocery' })).toBeTruthy()
    view.unmount()
    render(<PlanPage />)
    emit(current, { ...saved, cookedRecipeIDs: ['recipe-a'] })
    expect(within(document.getElementById('plan-day-2026-09-30')!).getByRole('button', { name: 'Recipe A — Cooked — open actions' })).toBeTruthy()
  })

  it('keeps cooked legacy entries in Unscheduled without assigning a day', () => {
    render(<PlanPage />)
    emit(current, { weekID: current, weekStartISO: current, plannedRecipeIDs: ['recipe-a'], cookedRecipeIDs: ['recipe-a'] })
    const tile = screen.getByRole('button', { name: 'Recipe A — Cooked — open actions' })
    expect(tile.closest('.plan-unscheduled')).toBeTruthy()
    fireEvent.click(tile)
    expect(screen.getByRole('dialog', { name: 'Recipe A' }).textContent).toContain('Unscheduled · Main')
  })

  it('shows multiple roles on a day and names, traps and dismisses the meal sheet', () => {
    render(<PlanPage />)
    emit(current, { weekID: current, weekStartISO: current, plannedRecipeIDs: [
      { recipeID: 'recipe-a', day: '2026-09-30', role: 'main' },
      { recipeID: 'recipe-b', day: '2026-09-30', role: 'side' },
    ], cookedRecipeIDs: [] })
    const opener = screen.getByRole('button', { name: 'Recipe A — open actions' })
    expect(screen.getByText(/Main · test/)).toBeTruthy()
    expect(screen.getByText(/Side · test/)).toBeTruthy()
    opener.focus()
    fireEvent.click(opener)
    const dialog = screen.getByRole('dialog', { name: 'Recipe A' })
    expect(dialog.textContent).toContain('Wednesday, Sep 30 · Main')
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Close' }))
    fireEvent.keyDown(document, { key: 'Tab', shiftKey: true })
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Remove from plan' }))
    fireEvent.keyDown(document, { key: 'Escape' })
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(document.activeElement).toBe(opener)
  })
})


it('confirms the chosen destination and requires an explicit move for a conflict', async () => {
  mocks.addRecipeToDestination.mockResolvedValueOnce({ status: 'conflict', existing: { recipeID: 'recipe-a', day: '2026-09-29', role: 'side' }, token: 'placement' }).mockResolvedValueOnce({ status: 'moved' })
  render(<RecipeCard recipe={mocks.recipes[0]} destination={{ weekID: current, day: '2026-09-30' }} />)
  const opener = screen.getByRole('button', { name: 'Add Recipe A to plan' })
  fireEvent.click(opener)
  expect(screen.getByRole('dialog', { name: 'Add Recipe A to plan' }).textContent).toContain('Wednesday, Sep 30, 2026')
  fireEvent.click(screen.getByRole('button', { name: 'Add to this day' }))
  await act(async () => {})
  expect(screen.getByText(/Already planned: Tuesday, Sep 29, 2026/)).toBeTruthy()
  expect(mocks.addRecipeToDestination).toHaveBeenCalledTimes(1)
  fireEvent.click(screen.getByRole('button', { name: 'Move recipe' }))
  await act(async () => {})
  expect(mocks.addRecipeToDestination).toHaveBeenLastCalledWith('owner-a', current, 'recipe-a', '2026-09-30', 'main', 'placement')
  expect(screen.getByRole('status').textContent).toContain('Moved successfully')
  expect(screen.getByRole('link', { name: 'Return to Meal Plan' }).getAttribute('href')).toBe(`/plan?week=${current}`)
})

it('reports a destination write failure without claiming success', async () => {
  mocks.addRecipeToDestination.mockRejectedValueOnce(new Error('offline'))
  render(<RecipeCard recipe={mocks.recipes[0]} destination={{ weekID: current, day: '2026-09-30' }} />)
  fireEvent.click(screen.getByRole('button', { name: 'Add Recipe A to plan' }))
  fireEvent.click(screen.getByRole('button', { name: 'Add to this day' }))
  await act(async () => {})
  expect(screen.getByRole('alert').textContent).toContain('Couldn’t update the plan')
  expect(screen.queryByText('Added successfully.')).toBeNull()
})

describe('Meal plan agenda', () => {
  it.each([0, 1, 2, 3, 4, 5, 6, 7])('counts %i distinct days including cooked and unavailable mains', count => {
    render(<PlanPage />)
    expect(screen.queryByText(/of 7 days/)).toBeNull()
    const days = [current, '2026-09-29', '2026-09-30', '2026-10-01', '2026-10-02', '2026-10-03', '2026-10-04']
    const mains = days.slice(0, count).map((day, i) => ({ day, role: 'main' as const, recipeID: i ? 'lost' + i : 'recipe-a' }))
    emit(current, { ...plan(current), plannedRecipeIDs: [
      ...mains, 'legacy', { day: next, recipeID: 'future', role: 'main' },
      { day: 'invalid', recipeID: 'bad', role: 'main' },
      { day: current, recipeID: 'recipe-b', role: count ? 'main' : 'side' },
      { day: days[6], recipeID: 'side', role: 'side' },
    ], cookedRecipeIDs: ['recipe-a'] })
    expect(screen.getByText(`${count} of 7 days with a main`)).toBeTruthy()
    expect(document.querySelectorAll('.plan-day')).toHaveLength(8)
    expect(screen.getAllByRole('link', { name: /Add meal/ })).toHaveLength(8)
    expect(document.querySelector('.is-today')?.id).toBe('plan-day-2026-10-04')
  })

  it('keeps one unscheduled entry and separates review, finish and bulk actions', () => {
    render(<PlanPage />)
    emit(current, null)
    expect(screen.getByRole('link', { name: 'Add meal to Unscheduled' }).getAttribute('href')).toBe('/recipes?week=2026-09-28&day=unscheduled')
    expect(screen.getByRole('link', { name: 'Review groceries' }).getAttribute('href')).toBe('/grocery')
    expect(screen.getByRole('link', { name: 'Finish my week' }).getAttribute('href')).toBe('/discover?week=2026-09-28#finish-week')
    expect(screen.queryByRole('button', { name: 'Add all to grocery' })).toBeNull()
    expect(mocks.addRecipeToWeekPlan).not.toHaveBeenCalled()
  })

  it('prefers one explicit week from the first subscription and follows history without a stale sheet', () => {
    sessionStorage.setItem('mea_plan_last_week', previous)
    window.history.replaceState({}, '', '/plan?week=' + next)
    render(<PlanPage />)
    expect(mocks.plans.map(s => s.weekID)).toEqual([next])
    expect(mocks.getWeekPlan).not.toHaveBeenCalled()
    emit(next, plan(next))
    expect(screen.queryByText('Today')).toBeNull()
    expect(screen.queryByLabelText(/Start cooking/)).toBeNull()
    fireEvent.click(screen.getByLabelText('Previous week'))
    expect(location.search).toBe('?week=' + current)
    emit(current, plan(current))
    expect(screen.getByLabelText(/Start cooking/).getAttribute('href')).toBe('/recipes/recipe-a#cook')
    fireEvent.click(screen.getByLabelText('Recipe A — open actions'))
    window.history.replaceState({}, '', '/plan?week=' + next)
    fireEvent(window, new PopStateEvent('popstate'))
    expect(screen.queryByRole('dialog')).toBeNull()
    expectWeek(next)
    expectPending()
  })

  it('ignores repeated URL weeks, masks denied coverage and never infers publication', () => {
    window.history.replaceState({}, '', '/plan?week=' + next + '&week=' + next)
    render(<PlanPage />)
    act(() => subscription().error(new Error('denied')))
    expect(screen.queryByText(/of 7 days/)).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Retry' }))
    emit(current, plan(current))
    act(() => mocks.publications[0].error(new Error('unknown')))
    expect(screen.queryByText(/Shared plan: Private/)).toBeNull()
    expect(screen.queryByText('Publish plan')).toBeNull()
  })

  it('keeps recovery and confirmed removal available for unresolved entries', () => {
    render(<PlanPage />)
    emit(current, plan(current, 'lost'))
    fireEvent.keyDown(screen.getByRole('button', { name: /Recipe unavailable/ }), { key: ' ' })
    expect(screen.getByRole('button', { name: 'Retry' })).toBeTruthy()
    expect(screen.getByRole<HTMLButtonElement>('button', { name: 'Add ingredients to grocery' }).disabled).toBe(true)
    fireEvent.click(screen.getByRole('button', { name: 'Remove from plan' }))
    expect(screen.getByText('Remove from plan?')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }))
    expect(screen.getByText('Recipe unavailable')).toBeTruthy()
  })
})

it.each([
  ['My Basil Chicken', false],
  ['My Basil Chicken', true],
  ['', false],
] as const)('names the meal by its visible title "%s" with cooked state %s', (override, cooked) => {
  mocks.title = override
  sessionStorage.setItem('mea_plan_last_week', current)
  render(<PlanPage />)
  emit(current, { ...plan(current), cookedRecipeIDs: cooked ? ['recipe-a'] : [] })
  const title = override || 'Recipe A'
  const row = screen.getByText(title).closest('[role="button"]')!
  expect(row.getAttribute('aria-label')).toBe(`${title}${cooked ? ' — Cooked' : ''} — open actions`)
  expect(screen.getByRole('button', { name: row.getAttribute('aria-label')! })).toBe(row)
  expect(mocks.recipes[0].title).toBe('Recipe A')
  expect(Boolean(screen.queryByRole('link', { name: 'Start cooking ' + title }))).toBe(!cooked)
})
