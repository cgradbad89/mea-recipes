// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import InsightsTab from '@/components/InsightsTab'

const m = vi.hoisted(() => ({ read: vi.fn(), metrics: vi.fn() }))
vi.mock('@/lib/consumptionLog', () => ({ getEntriesForRange: m.read }))
// Keep the real supplemental reader, including its error-to-missing-data contract.
vi.mock('@/lib/firebase', () => ({ db: {} }))
vi.mock('firebase/firestore', () => ({
  collection: (_: unknown, ...path: string[]) => path.join('/'), query: (...args: unknown[]) => args,
  where: (...args: string[]) => args, orderBy: () => 'date', getDocs: m.metrics,
}))
vi.mock('recharts', async original => ({
  ...await original<typeof import('recharts')>(), ResponsiveContainer: () => <div data-testid="chart" />,
}))

const now = new Date(2026, 11, 23, 12)
const row = { id: '1', date: { toMillis: () => now.getTime() }, name: 'Oats', meal: 'lunch',
  nutrition: { calories: 216, protein_g: 10, carbs_g: 32, fat_g: 5, fiber_g: 2, sugar_g: 1 } }
const tab = (uid = 'A') => <InsightsTab userId={uid} goals={null} />
const click = (name: string) => fireEvent.click(screen.getByRole('button', { name }))
const denied = new Error('permission denied at users/A/nutrition/root/log')
const empty = 'No food logged in this range yet'
function delayRead() {
  let resolve!: (rows: typeof row[]) => void, reject!: (reason: Error) => void
  m.read.mockReturnValueOnce(new Promise<typeof row[]>((yes, no) => { resolve = yes; reject = no }))
  return { success: () => act(async () => resolve([row])), fail: () => act(async () => reject(denied)) }
}
function expectNoSnapshot() {
  expect(screen.queryByText(empty)).toBeNull()
  expect(screen.queryByText(/calories eaten|logged days|Oats/)).toBeNull()
  expect(screen.queryByRole('table')).toBeNull()
  expect(screen.queryByTestId('chart')).toBeNull()
}
beforeEach(() => {
  vi.setSystemTime(now)
  m.read.mockResolvedValue([row])
  m.metrics.mockResolvedValue({ docs: [] })
})
afterEach(() => { cleanup(); vi.useRealTimers(); vi.restoreAllMocks(); vi.resetAllMocks() })

it('separates a pending Week from confirmed empty and requests the local Monday through Sunday', async () => {
  const read = delayRead()
  render(tab())
  expectNoSnapshot()
  expect(screen.getByRole('status')).toBeTruthy()
  expect(m.read.mock.calls).toEqual([['A', new Date(2026, 11, 21), new Date(2026, 11, 27, 23, 59, 59, 999)]])
  await read.success()
  expect(screen.getByText('216 calories eaten')).toBeTruthy()
  m.read.mockResolvedValueOnce([])
  click('Month')
  expect(await screen.findByText(empty)).toBeTruthy()
  expect(screen.queryByRole('alert')).toBeNull()
})

it('sanitizes failure and retries exactly the selected month once per attempt, including a second denial', async () => {
  render(tab())
  await screen.findByText('Oats')
  m.read.mockRejectedValueOnce(denied).mockRejectedValueOnce(denied)
  click('Month')
  expect((await screen.findByRole('alert')).textContent).toContain('Couldn’t load nutrition for this range. Please try again.')
  expect(screen.queryByText(/users\/A|permission denied/)).toBeNull()
  expectNoSnapshot()
  click('Retry')
  await screen.findByRole('alert')
  const retry = delayRead()
  const button = screen.getByRole('button', { name: 'Retry' })
  act(() => { button.click(); button.click() })
  expectNoSnapshot()
  expect(screen.queryByRole('alert')).toBeNull()
  await retry.success()
  expect(m.read.mock.calls.slice(1)).toEqual(Array(3).fill(['A', new Date(2026, 11, 1), new Date(2026, 11, 31, 23, 59, 59, 999)]))
  expect(m.metrics).toHaveBeenCalledTimes(4)
  expect(screen.getByText('216 calories eaten')).toBeTruthy()
})

it('invalidates an outstanding Custom read without issuing any queries for an invalid interval', async () => {
  render(tab())
  await screen.findByText('Oats')
  const pending = delayRead()
  click('Custom')
  fireEvent.change(screen.getByLabelText('Start date'), { target: { value: '2026-12-25' } })
  await pending.fail()
  expect(screen.getByText('Pick a valid date range')).toBeTruthy()
  expectNoSnapshot()
  expect(screen.queryByRole('alert')).toBeNull()
  expect(m.read).toHaveBeenCalledTimes(2)
  expect(m.metrics).toHaveBeenCalledTimes(2)
  fireEvent.change(screen.getByLabelText('End date'), { target: { value: '2026-12-26' } })
  await screen.findByText('Oats')
  expect(m.read).toHaveBeenLastCalledWith('A', new Date(2026, 11, 25), new Date(2026, 11, 26, 23, 59, 59, 999))
})

it('withholds the YTD logged-day count and old snapshots while loading or failed', async () => {
  render(tab())
  await screen.findByText('Oats')
  const pending = delayRead()
  click('YTD')
  expect(screen.getByText('2026 to date')).toBeTruthy()
  expectNoSnapshot()
  await pending.fail()
  expect(screen.getByRole('alert')).toBeTruthy()
  expectNoSnapshot()
  expect(m.read).toHaveBeenLastCalledWith('A', new Date(2026, 0, 1), new Date(2026, 11, 23, 23, 59, 59, 999))
})

it('ignores late success and failure across A → B → A, including a retired retry', async () => {
  m.read.mockRejectedValueOnce(denied)
  const view = render(tab())
  await screen.findByRole('alert')
  const retry = delayRead()
  click('Retry')
  const b = delayRead()
  view.rerender(tab('B'))
  const a = delayRead()
  view.rerender(tab())
  await retry.success()
  await b.fail()
  expectNoSnapshot()
  expect(screen.queryByRole('alert')).toBeNull()
  await a.success()
  expect(screen.getByText('Oats')).toBeTruthy()
  expect(m.read.mock.calls.map(([uid]) => uid)).toEqual(['A', 'A', 'B', 'A'])
  expect(m.metrics.mock.calls.map(([[path]]) => path)).toEqual(['A', 'A', 'B', 'A'].map(u => 'users/' + u + '/healthMetrics'))
})

it('ignores an earlier failed period, a retired success and a failure after unmount', async () => {
  const first = delayRead(), second = delayRead()
  m.read.mockResolvedValueOnce([])
  const view = render(tab())
  click('Month')
  click('Week')
  await screen.findByText(empty)
  await first.fail()
  await second.success()
  expect(screen.getByText(empty)).toBeTruthy()
  const late = delayRead()
  click('Custom')
  view.unmount()
  await late.fail()
  expect(m.read).toHaveBeenCalledTimes(4)
})

it.each([false, true])('keeps meals usable with missing activity (supplemental rejection %s)', async reject => {
  vi.spyOn(console, 'error').mockImplementation(() => {})
  if (reject) m.metrics.mockRejectedValueOnce(denied)
  render(tab())
  expect(await screen.findByText('216 calories eaten')).toBeTruthy()
  expect(screen.getByText(/Active calorie data is unavailable/)).toBeTruthy()
  expect(screen.getByText('Calories burned unavailable')).toBeTruthy()
  expect(screen.queryByRole('alert')).toBeNull()
  expect(m.metrics.mock.calls[0][0]).toEqual(['users/A/healthMetrics', ['date', '>=', '2026-12-21'], ['date', '<=', '2026-12-27'], 'date'])
})

it('restores the filters, table and charts after retry and resets filters on a new range', async () => {
  m.read.mockRejectedValueOnce(denied)
  render(tab())
  await screen.findByRole('alert')
  click('Retry')
  await screen.findByText('Oats')
  expect(screen.getAllByTestId('chart')).toHaveLength(2)
  click('Dinner')
  expect(screen.queryByText('Oats')).toBeNull()
  expect(screen.getByText('216 calories eaten')).toBeTruthy()
  click('Month')
  expect(await screen.findByText('Oats')).toBeTruthy()
  expect(screen.getByRole('button', { name: 'Dinner' }).getAttribute('aria-pressed')).toBe('false')
  expect(m.read).toHaveBeenCalledTimes(3)
})

it('keeps a denied custom interval selected through recovery with matching local health dates', async () => {
  render(tab('B'))
  await screen.findByText('Oats')
  click('Custom')
  await screen.findByLabelText('End date')
  m.read.mockRejectedValueOnce(denied)
  fireEvent.change(screen.getByLabelText('Start date'), { target: { value: '2026-03-08' } })
  await screen.findByRole('alert')
  click('Retry')
  expect(await screen.findByText('Oats')).toBeTruthy()
  expect((screen.getByLabelText('Start date') as HTMLInputElement).value).toBe('2026-03-08')
  expect(m.read.mock.calls.slice(2)).toEqual(Array(2).fill(['B', new Date(2026, 2, 8), new Date(2026, 11, 23, 23, 59, 59, 999)]))
  expect(m.metrics.mock.calls.slice(2)).toEqual(Array(2).fill([[
    'users/B/healthMetrics', ['date', '>=', '2026-03-08'], ['date', '<=', '2026-12-23'], 'date',
  ]]))
})
