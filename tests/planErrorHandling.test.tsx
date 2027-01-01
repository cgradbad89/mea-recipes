// @vitest-environment jsdom

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'

const mocks = vi.hoisted(() => {
  const user = {
    uid: 'user-1',
    displayName: 'Meal Planner',
    email: 'planner@example.com',
    photoURL: '',
  }
  const recipe = {
    id: 'recipe-1',
    title: 'Test Recipe',
    content: '',
    category: 'Dinner',
    cuisine: 'Italian',
    imageURL: '',
  }
  const plan = {
    weekID: '2026-08-17',
    weekStartISO: '2026-08-17',
    plannedRecipeIDs: [{ recipeID: recipe.id, day: null, role: 'main' as const }],
    cookedRecipeIDs: [],
  }
  return {
    user,
    recipe,
    plan,
    sharedPlan: null as null | {
      uid: string
      displayName: string
      photoURL: string
      plannedRecipeIDs: string[]
    },
    publishSharedPlan: vi.fn().mockResolvedValue(undefined),
    unpublishSharedPlan: vi.fn().mockResolvedValue(undefined),
    rebuildGroceryFromPlan: vi.fn().mockResolvedValue(undefined),
    setPlannedRecipeRole: vi.fn(),
    assignRecipeToDay: vi.fn(),
    addRecipeIngredientsToGrocery: vi.fn(),
    refetchRecipes: vi.fn().mockResolvedValue(undefined),
    refetchMetas: vi.fn().mockResolvedValue(undefined),
    refetchCookingHistory: vi.fn().mockResolvedValue(undefined),
  }
})

vi.mock('@/lib/AuthContext', () => ({
  useAuth: () => ({ user: mocks.user }),
}))

vi.mock('@/components/AppDataProvider', () => ({
  useAppData: () => ({
    recipes: [mocks.recipe],
    recipesLoading: false,
    recipesError: null,
    metas: {},
    metasError: null,
    cookingHistoryError: null,
    refetchRecipes: mocks.refetchRecipes,
    refetchMetas: mocks.refetchMetas,
    refetchCookingHistory: mocks.refetchCookingHistory,
  }),
}))

vi.mock('@/lib/firebase', () => ({ auth: { get currentUser() { return mocks.user } }, db: {} }))

vi.mock('firebase/firestore', () => ({
  collection: vi.fn(() => ({})),
  getDocs: vi.fn().mockResolvedValue({ docs: [] }),
}))

vi.mock('@/lib/userdata', () => ({
  subscribeWeekPlan: (_uid: string, _weekID: string, onData: (plan: unknown) => void) => {
    onData(mocks.plan)
    return vi.fn()
  },
  subscribeSharedWeekPlans: (_weekID: string, _uid: string, onData: (plans: unknown[]) => void) => {
    onData([])
    return vi.fn()
  },
  subscribeSharedPlanPublication: (_uid: string, _weekID: string, onData: (plan: unknown) => void) => {
    onData(mocks.sharedPlan)
    return vi.fn()
  },
  weekIDFromDate: () => '2026-08-17',
  getWeekPlan: vi.fn().mockResolvedValue(null),
  publishSharedPlan: mocks.publishSharedPlan,
  unpublishSharedPlan: mocks.unpublishSharedPlan,
  normalizePlanned: (entries?: unknown[]) => entries || [],
  plannedRecipeIDList: (entries?: Array<{ recipeID: string }>) => (entries || []).map(entry => entry.recipeID),
  resolveRecipeRole: () => 'main',
  setPlannedRecipeRole: mocks.setPlannedRecipeRole,
  removeRecipeFromWeekPlan: vi.fn(),
  addRecipeIngredientsToGrocery: mocks.addRecipeIngredientsToGrocery,
  moveRecipeToWeek: vi.fn(),
  saveRecipeMeta: vi.fn(),
  getRecipeMeta: vi.fn(),
  readRebuildItems: vi.fn().mockResolvedValue([]),
  rebuildGroceryFromPlan: mocks.rebuildGroceryFromPlan,
  addRecipeToWeekPlan: vi.fn(),
  assignRecipeToDay: mocks.assignRecipeToDay,
  saveCalendarEventIds: vi.fn(),
}))

vi.mock('@/lib/recipes', () => ({
  parseRecipeContent: vi.fn(() => ({ ingredients: [] })),
  getRecipeById: vi.fn(),
  recipeUrl: (id: string) => `/recipes/${id}`,
}))

vi.mock('@/lib/googleCalendar', () => ({ runCalendarPush: vi.fn() }))
vi.mock('@/lib/cookEvents', () => ({
  logCookEvent: vi.fn(),
  undoCookEvent: vi.fn(),
}))
vi.mock('@/components/RecipeImage', () => ({ default: () => <div data-testid="recipe-image" /> }))

import PlanPage from '@/app/plan/page'

beforeEach(() => {
  history.replaceState(null, '', '/plan?week=2026-08-17')
  mocks.sharedPlan = null
  mocks.publishSharedPlan.mockReset().mockResolvedValue(undefined)
  mocks.unpublishSharedPlan.mockReset().mockResolvedValue(undefined)
  mocks.rebuildGroceryFromPlan.mockReset().mockResolvedValue(undefined)
  mocks.setPlannedRecipeRole.mockReset().mockResolvedValue(undefined)
  mocks.assignRecipeToDay.mockReset().mockResolvedValue(undefined)
  mocks.addRecipeIngredientsToGrocery.mockReset().mockResolvedValue(undefined)
})

afterEach(() => {
  cleanup()
  vi.clearAllMocks()
})

describe('plan write errors', () => {
  it('renders an inline message when changing a planned recipe role fails', async () => {
    mocks.setPlannedRecipeRole.mockRejectedValueOnce(new Error('offline'))
    render(<PlanPage />)

    fireEvent.click(await screen.findByRole('button', { name: 'Test Recipe — open actions' }))
    fireEvent.click(await screen.findByRole('button', { name: /side/i }))

    const alert = await screen.findByRole('alert')
    expect(alert.textContent).toContain('Couldn’t change that recipe’s role')
  })

  it('keeps private plan edits private until the user explicitly publishes', async () => {
    render(<PlanPage />)

    expect(await screen.findByText('Shared plan: Private')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Test Recipe — open actions' }))
    fireEvent.click(await screen.findByRole('button', { name: /side/i }))
    await waitFor(() => expect(mocks.setPlannedRecipeRole).toHaveBeenCalled())
    expect(mocks.publishSharedPlan).not.toHaveBeenCalled()

    fireEvent.click(screen.getByRole('button', { name: 'Publish plan' }))
    await waitFor(() => expect(mocks.publishSharedPlan).toHaveBeenCalledWith(
      'user-1',
      'Meal Planner',
      '',
      '2026-08-17',
      mocks.plan.plannedRecipeIDs,
    ))
  })

  it('shows a persisted publication and unpublishes only the signed-in user', async () => {
    mocks.sharedPlan = {
      uid: 'user-1',
      displayName: 'Meal Planner',
      photoURL: '',
      plannedRecipeIDs: ['recipe-1'],
    }
    render(<PlanPage />)

    expect(await screen.findByText('Shared plan: Published')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Unpublish' }))
    await waitFor(() => expect(mocks.unpublishSharedPlan).toHaveBeenCalledWith('user-1', '2026-08-17'))
  })

  it('keeps sharing failures visible without changing the private plan', async () => {
    mocks.publishSharedPlan.mockRejectedValueOnce(new Error('permission denied'))
    render(<PlanPage />)

    fireEvent.click(await screen.findByRole('button', { name: 'Publish plan' }))
    expect((await screen.findByRole('alert')).textContent).toContain('publishing its shared snapshot failed')
    expect(screen.getByText('Test Recipe')).toBeTruthy()
  })

  it('reports an atomic grocery rebuild abort and clears the pending state', async () => {
    mocks.rebuildGroceryFromPlan.mockRejectedValueOnce(Object.assign(new Error(
      'Rebuild stopped because a planned recipe could not be loaded. Your grocery list was not changed.',
    ), { code: 'grocery-rebuild-aborted' }))
    render(<PlanPage />)

    fireEvent.click(await screen.findByRole('button', { name: 'Rebuild grocery list' }))
    fireEvent.click(await screen.findByRole('button', { name: 'Rebuild' }))

    expect((await screen.findByRole('alert')).textContent).toContain('grocery list was not changed')
    expect(screen.getByRole('button', { name: 'Rebuild grocery list' }).getAttribute('disabled')).toBeNull()
  })
})


describe('planner movement and grocery feedback', () => {
  it('opens a native meal sheet, restores focus after dismissal and hands off to confirmation', async () => {
    render(<PlanPage />)
    const opener = await screen.findByRole('button', { name: 'Test Recipe — open actions' })
    for (const action of ['backdrop', 'cancel', 'remove']) {
      fireEvent.click(opener)
      const dialog = screen.getByRole<HTMLDialogElement>('dialog', { name: 'Test Recipe' })
      expect(dialog.open).toBe(true)
      expect(document.activeElement).toBe(within(dialog).getByRole('button', { name: 'Close' }))
      if (action === 'backdrop') fireEvent.click(dialog)
      else if (action === 'cancel') fireEvent(dialog, new Event('cancel', { cancelable: true }))
      else fireEvent.click(within(dialog).getByRole('button', { name: 'Remove from plan' }))
      expect(dialog.isConnected).toBe(false)
      if (action === 'remove') expect(screen.getByRole<HTMLDialogElement>('dialog', { name: 'Remove from plan?' }).open).toBe(true)
      else expect(document.activeElement).toBe(opener)
    }
  })

  it('assigns an unscheduled meal through the sheet with its current role', async () => {
    render(<PlanPage />)
    fireEvent.click(await screen.findByRole('button', { name: 'Test Recipe — open actions' }))
    fireEvent.click(within(screen.getByRole('dialog', { name: 'Test Recipe' })).getByRole('button', { name: 'Monday, Aug 17' }))
    await waitFor(() => expect(mocks.assignRecipeToDay).toHaveBeenCalledWith('user-1', '2026-08-17', 'recipe-1', '2026-08-17', 'main'))
  })

  it('uses the same assignment writer for a desktop drop', async () => {
    const view = render(<PlanPage />)
    const meal = await screen.findByRole('button', { name: 'Test Recipe — open actions' })
    fireEvent.dragStart(meal, { dataTransfer: { effectAllowed: '', setData: vi.fn() } })
    const target = view.container.querySelector('#plan-day-2026-08-18')!
    fireEvent.dragOver(target)
    fireEvent.drop(target)
    await waitFor(() => expect(mocks.assignRecipeToDay).toHaveBeenCalledWith('user-1', '2026-08-17', 'recipe-1', '2026-08-18', 'main'))
  })

  it('reports a grocery failure inside the open sheet', async () => {
    mocks.addRecipeIngredientsToGrocery.mockRejectedValueOnce(new Error('offline'))
    render(<PlanPage />)
    fireEvent.click(await screen.findByRole('button', { name: 'Test Recipe — open actions' }))
    fireEvent.click(screen.getByRole('button', { name: 'Add ingredients to grocery' }))
    expect((await screen.findByRole('alert')).textContent).toContain('Couldn’t add those ingredients')
  })
})
