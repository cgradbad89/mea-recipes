// @vitest-environment jsdom
import { StrictMode } from 'react'
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import type { WeekPlan, PlannedElement } from '@/lib/userdata'
import { CookingSessionProvider } from '@/components/CookingSessionProvider'
import Tonight from '@/components/Tonight'

const mock = vi.hoisted(() => ({
  uid: 'A', loading: false, catalogPending: false, failed: false, empty: false,
  content: '', title: '', subscribe: vi.fn(),
}))
vi.mock('@/lib/AuthContext', () => ({ useAuth: () => ({
  user: mock.uid ? { uid: mock.uid } : null, loading: mock.loading,
}) }))
vi.mock('@/lib/userdata', () => ({ subscribeWeekPlan: mock.subscribe }))
vi.mock('@/lib/firebase', () => ({ db: {} }))
vi.mock('@/components/AppDataProvider', () => ({ useAppData: () => ({
  recipes: mock.empty ? [] : [{ id: 'rice', title: 'Rice', content: 'INGREDIENTS\nRice', prepTime: '5 min' }],
  recipesLoading: mock.catalogPending, recipesError: mock.failed ? 'offline' : null,
  metas: { rice: { overrides: { title: mock.title, content: mock.content } } },
}) }))

const monday = '2026-12-14'
const today = '2026-12-16'
const meal = { recipeID: 'rice', day: today, role: 'main' as const }
const attempts: Array<{
  uid: string; week: string; stop: ReturnType<typeof vi.fn>
  data: (plan: WeekPlan | null) => void; fail: (error: Error) => void
}> = []
function current() { return attempts[attempts.length - 1] }
function emit(entries: PlannedElement[], cooked: string[] = [], sub = current()) {
  act(() => sub.data({
    weekID: sub.week, weekStartISO: sub.week, plannedRecipeIDs: entries, cookedRecipeIDs: cooked,
  }))
}
const start = () => screen.queryByRole('link', { name: 'Start cooking' })
const choose = () => screen.queryByRole('link', { name: 'Choose tonight' })

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date', 'setTimeout', 'clearTimeout'] })
  vi.setSystemTime(new Date(today + 'T18:00:00'))
  sessionStorage.setItem('mea_plan_last_week', '2028-06-05')
  attempts.length = 0
  Object.assign(mock, { uid: 'A', loading: false, catalogPending: false, failed: false, empty: false, content: '', title: '' })
  mock.subscribe.mockImplementation((uid, week, data, fail) => {
    const stop = vi.fn()
    attempts.push({ uid, week, data, fail, stop })
    return stop
  })
})
afterEach(() => { cleanup(); sessionStorage.clear(); vi.useRealTimers() })

it('uses the current local Monday and keeps an unknown plan distinct from empty', () => {
  render(<Tonight />)
  expect(current()).toMatchObject({ uid: 'A', week: monday })
  expect(screen.getByRole('status').textContent).toContain('Loading')
  expect(choose()).toBeNull()
  act(() => current().data(null))
  expect(choose()?.getAttribute('href')).toBe('/discover#choose')
})

it('resolves today before looking at cooked history and uses the personal title', () => {
  mock.title = 'Ginger rice'
  render(<Tonight />)
  emit(['legacy', { ...meal, recipeID: 'old', day: monday }, meal], ['old'])
  expect(screen.getByText('Ginger Rice').getAttribute('href')).toBe('/recipes/rice')
  expect(start()?.getAttribute('href')).toBe('/recipes/rice#cook')
  expect(screen.queryByText(/min|servings|Resume/i)).toBeNull()
})

it('offers the chooser for a resolved unscheduled and other-day plan', () => {
  render(<Tonight />)
  emit(['rice', { ...meal, day: '2026-12-17' }], ['rice'])
  expect(choose()).toBeTruthy()
})

it.each(['side', 'main'] as const)('counts a second %s before resolving missing recipes or cooked flags', role => {
  render(<Tonight />)
  emit([meal, { ...meal, role, recipeID: 'missing' }], ['rice'])
  expect(screen.getByText('2 recipes planned today')).toBeTruthy()
  expect(screen.getByRole('link').getAttribute('href')).toBe('/plan?week=2026-12-14#plan-day-2026-12-16')
  expect(screen.queryByText('Rice')).toBeNull()
})

it.each(['cooked', 'missing', 'no steps', 'catalog error'] as const)('avoids invented meal state for %s', reason => {
  mock.failed = reason === 'catalog error'
  if (reason === 'no steps') mock.content = 'Description only'
  render(<Tonight />)
  emit([{ ...meal, recipeID: reason === 'missing' ? 'lost' : 'rice' }], reason === 'cooked' ? ['rice'] : [])
  expect(screen.getByRole('link').textContent).toBe('View today’s plan')
  expect(screen.queryByText(/cooked|resume|dinner/i)).toBeNull()
})

it('holds the shortcut until recipe data resolves', () => {
  mock.catalogPending = true
  const root = render(<Tonight />)
  emit([meal])
  expect(screen.getByRole('status').textContent).toContain('recipe')
  mock.catalogPending = false
  root.rerender(<Tonight />)
  expect(start()).toBeTruthy()
  expect(mock.subscribe).toHaveBeenCalledOnce()
})

it('does not treat an absent catalog as an empty plan', () => {
  mock.empty = true
  mock.failed = true
  render(<Tonight />)
  expect(choose()).toBeNull()
  expect(screen.getByText('Recipe details unavailable')).toBeTruthy()
  expect(screen.getByRole('link').textContent).toContain('plan')
})

it('stays silent for an empty catalog so the listing explains first use once', () => {
  mock.empty = true
  const { container } = render(<Tonight />)
  expect(container.textContent).toBe('')
  expect(screen.queryByText(/No recipes available/)).toBeNull()
  expect(screen.queryByRole('link')).toBeNull()
})

it('points two planned dishes at Serve together without adding another action', () => {
  render(<Tonight />)
  emit([meal, { ...meal, role: 'side', recipeID: 'beans' }])
  expect(screen.getByText('Cooking both together? Open either recipe and choose Serve together.')).toBeTruthy()
  expect(screen.getAllByRole('link')).toHaveLength(1)
})

it('does not show the Serve together hint for a single or crowded day', () => {
  render(<Tonight />)
  emit([meal, { ...meal, role: 'side', recipeID: 'beans' }, { ...meal, role: 'side', recipeID: 'salad' }])
  expect(screen.getByText('3 recipes planned today')).toBeTruthy()
  expect(screen.queryByText(/Serve together/)).toBeNull()
})

it('retires the failed attempt on denial and retries the same scope only on request', () => {
  render(<Tonight />)
  const first = current()
  emit([meal])
  act(() => first.fail(new Error('denied')))
  expect(screen.getByRole('alert').textContent).toContain('denied')
  expect(start()).toBeNull()
  expect(attempts).toHaveLength(1)
  fireEvent.click(screen.getByRole('button', { name: 'Retry' }))
  expect(first.stop).toHaveBeenCalledOnce()
  expect(current().week).toBe(monday)
  emit([meal], [], first)
  expect(start()).toBeNull()
  emit([])
  expect(choose()).toBeTruthy()
})

it('does not reuse A data, errors or callbacks across A → B → A', () => {
  const root = render(<Tonight />)
  const first = current()
  emit([meal])
  mock.uid = 'B'
  root.rerender(<Tonight />)
  expect(start()).toBeNull()
  const second = current()
  emit([])
  mock.uid = 'A'
  root.rerender(<Tonight />)
  act(() => second.fail(new Error('late')))
  emit([meal], [], first)
  expect(screen.queryByRole('link')).toBeNull()
  expect(screen.getByRole('status')).toBeTruthy()
  expect(attempts.map(s => s.uid)).toEqual(['A', 'B', 'A'])
  expect(attempts.filter(s => !s.stop.mock.calls.length)).toHaveLength(1)
})

it('unsubscribes on pending auth, guest and unmount under replay', () => {
  const scheduled = vi.spyOn(globalThis, 'setTimeout')
  const cleared = vi.spyOn(globalThis, 'clearTimeout')
  const tree = () => <StrictMode><Tonight /></StrictMode>
  const root = render(tree())
  expect(attempts.filter(s => !s.stop.mock.calls.length)).toHaveLength(1)
  mock.loading = true
  root.rerender(tree())
  mock.loading = false
  mock.uid = ''
  root.rerender(tree())
  expect(attempts.every(s => s.stop.mock.calls.length === 1)).toBe(true)
  expect(root.container.textContent).toBe('')
  mock.uid = 'A'
  root.rerender(tree())
  root.unmount()
  expect(current().stop).toHaveBeenCalledOnce()
  const midnights = scheduled.mock.results.filter((_, i) => scheduled.mock.calls[i][1] === 6 * 60 * 60 * 1000)
  expect(midnights.length).toBeGreaterThan(0)
  for (const timer of midnights) expect(cleared).toHaveBeenCalledWith(timer.value)
  scheduled.mockRestore()
  cleared.mockRestore()
})

it('updates a same-week day at midnight without another listener', () => {
  vi.setSystemTime(new Date(today + 'T23:59:59'))
  render(<Tonight />)
  emit([meal])
  act(() => vi.advanceTimersByTime(1000))
  expect(choose()).toBeTruthy()
  expect(mock.subscribe).toHaveBeenCalledOnce()
})

it.each(['timer', 'focus', 'visibilitychange', 'pageshow'])('retires Sunday on Monday via %s', event => {
  vi.setSystemTime(new Date('2026-12-20T23:59:59'))
  render(<Tonight />)
  const old = current()
  emit([{ ...meal, day: '2026-12-20' }])
  expect(start()).toBeTruthy()
  act(() => {
    if (event === 'timer') vi.advanceTimersByTime(1000)
    else {
      vi.setSystemTime(new Date('2026-12-21T00:01:00'))
      const target = event === 'visibilitychange' ? document : window
      target.dispatchEvent(new Event(event))
    }
  })
  expect(old.stop).toHaveBeenCalledOnce()
  expect(current().week).toBe('2026-12-21')
  emit([meal], [], old)
  expect(screen.queryByRole('link')).toBeNull()
  emit([{ ...meal, day: '2026-12-21' }])
  expect(start()).toBeTruthy()
})

it('keeps unavailable progress private without fabricating Tonight or Resume', () => {
  mock.empty = true
  sessionStorage.setItem('mea-cooking-session-v1', JSON.stringify({
    version: 1, ownerUid: 'A', recipeId: 'missing', sessionId: 'test', sourceHash: 'a'.repeat(64),
    stepIndex: 12, checkedIndices: [], timers: [], updatedAt: Date.now(), largeText: false,
  }))
  render(<CookingSessionProvider><Tonight /></CookingSessionProvider>)
  expect(screen.queryByText(/Step 13|Resume cooking/)).toBeNull()
  expect(screen.getByRole('link', { name: 'Review recipe' }).getAttribute('href')).toBe('/recipes/missing')
  expect(screen.getByRole('button', { name: 'End session' })).toBeTruthy()
  expect(mock.subscribe).not.toHaveBeenCalled()
})
