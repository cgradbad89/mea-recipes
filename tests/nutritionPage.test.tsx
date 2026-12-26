// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import NutritionPage from '@/app/nutrition/page'

const mocks = vi.hoisted(() => ({
  user: { uid: 'A' } as { uid: string } | null,
  entries: vi.fn(), goals: vi.fn(), remove: vi.fn(), update: vi.fn(), health: vi.fn(),
}))
vi.mock('@/lib/AuthContext', () => ({ useAuth: () => ({ user: mocks.user, loading: false }) }))
vi.mock('@/lib/consumptionLog', () => ({
  dayBounds: (date: Date) => ({ start: date, end: new Date(date.getTime() + 86_399_999) }),
  getEntriesForRange: mocks.entries, getGoals: mocks.goals, deleteLogEntry: mocks.remove,
  updateLogEntryServings: mocks.update,
}))
vi.mock('@/lib/healthMetrics', () => ({ getHealthMetricsForRange: mocks.health }))
vi.mock('@/components/SignInPrompt', () => ({ default: () => <p>Signed out</p> }))
vi.mock('@/components/MfpDiaryStatus', () => ({ default: () => null }))
vi.mock('@/components/LogFoodSheet', () => ({ default: () => null }))
vi.mock('@/components/GoalsModal', () => ({ default: () => null }))
vi.mock('@/components/InsightsTab', () => ({
  default: ({ userId, goals }: { userId: string; goals: { calories: number } | null }) =>
    <p>{userId} target {goals?.calories ?? 'unset'}</p>,
}))

beforeEach(() => {
  mocks.user = { uid: 'A' }
  mocks.entries.mockImplementation(async (uid: string) => [{
    id: 'dinner', name: uid + ' supper', source: 'manual', meal: 'dinner',
    servings_eaten: 1, nutrition: { calories: uid === 'A' ? 432 : 216 },
  }])
  mocks.goals.mockResolvedValue(null)
  mocks.health.mockResolvedValue([])
})
afterEach(() => { cleanup(); vi.restoreAllMocks() })

async function startDelete() {
  let fail!: () => void
  mocks.remove.mockImplementationOnce(() => new Promise<void>((_, reject) => {
    fail = () => reject(new Error('denied'))
  }))
  const view = render(<NutritionPage />)
  fireEvent.click(await screen.findByRole('button', { name: 'Delete entry' }))
  expect(mocks.remove).toHaveBeenCalledWith('A', 'dinner')
  return { ...view, fail: () => act(async () => { fail() }) }
}

it('never retries a failed deletion under a retired owner or replaces the next diary', async () => {
  const view = await startDelete()
  mocks.user = { uid: 'B' }
  view.rerender(<NutritionPage />)
  await screen.findByText('B supper')
  await view.fail()
  for (const read of [mocks.entries, mocks.goals, mocks.health]) {
    expect(read.mock.calls.map(([uid]) => uid)).toEqual(['A', 'B'])
  }
  expect(screen.getByText('B supper')).toBeTruthy()
  expect(screen.queryByText('A supper')).toBeNull()
})

it('retires the old deletion even on returning to the same uid after sign-out', async () => {
  const view = await startDelete()
  mocks.user = null
  view.rerender(<NutritionPage />)
  expect(screen.getByText('Signed out')).toBeTruthy()
  mocks.user = { uid: 'A' }
  view.rerender(<NutritionPage />)
  await screen.findByText('A supper')
  await view.fail()
  expect(mocks.entries).toHaveBeenCalledTimes(2)
  expect(screen.getByText('A supper')).toBeTruthy()
})

it('recovers a denied deletion from the server for the still-current day', async () => {
  const view = await startDelete()
  expect(screen.queryByText('A supper')).toBeNull()
  await view.fail()
  expect(mocks.entries).toHaveBeenCalledTimes(2)
  expect(screen.getByText('A supper')).toBeTruthy()
})

it('withholds retired goals from Insights if the new owner cannot load the day', async () => {
  vi.spyOn(console, 'error').mockImplementation(() => {})
  mocks.goals.mockResolvedValueOnce({ calories: 2317 }).mockRejectedValueOnce(new Error('denied'))
  const view = render(<NutritionPage />)
  await screen.findByText('A supper')
  mocks.user = { uid: 'B' }
  view.rerender(<NutritionPage />)
  await screen.findByRole('alert')
  fireEvent.click(screen.getByRole('button', { name: 'Insights' }))
  expect(screen.getByText('B target unset')).toBeTruthy()
  fireEvent.click(screen.getByRole('button', { name: 'Today' }))
  fireEvent.click(screen.getByRole('button', { name: 'Retry' }))
  expect(await screen.findByText('B supper')).toBeTruthy()
})

it('does not strand the selected day on Loading when an earlier deletion fails', async () => {
  const view = await startDelete()
  mocks.entries.mockResolvedValueOnce([])
  fireEvent.click(screen.getByRole('button', { name: 'Previous day' }))
  await screen.findByText(/Nothing logged on/)
  await view.fail()
  expect(screen.getByText(/Nothing logged on/)).toBeTruthy()
  expect(mocks.entries).toHaveBeenCalledTimes(2)
})

it('names the serving count and submits a correction for the displayed entry', async () => {
  mocks.update.mockResolvedValueOnce({ calories: 864 })
  render(<NutritionPage />)
  fireEvent.click(await screen.findByRole('button', { name: 'Edit servings' }))
  const amount = screen.getByRole('spinbutton', { name: /servings/i })
  fireEvent.change(amount, { target: { value: '2' } })
  fireEvent.click(screen.getByRole('button', { name: 'Save servings' }))
  await screen.findByRole('button', { name: 'Edit servings' })
  expect(mocks.update).toHaveBeenCalledWith('A', expect.objectContaining({ id: 'dinner' }), 2)
})
