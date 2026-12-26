// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import NutritionPage from '@/app/nutrition/page'

const m = vi.hoisted(() => ({
  user: null as { uid: string; getIdToken: () => Promise<string> } | null, loading: false,
  token: vi.fn(), day: vi.fn(), goals: vi.fn(), save: vi.fn(), add: vi.fn(),
  recent: vi.fn(), favorites: vi.fn(), star: vi.fn(), fetch: vi.fn(), media: vi.fn(),
}))
const nutrition = { calories: 432, carbs_g: 10, fat_g: 4, protein_g: 9, fiber_g: 2, sugar_g: 0 }
const food = { id: 'one', source: 'usda', name: 'Private A oats', nutrition }
const recipes = [{ id: 'r', title: 'Pasta', nutrition }]
vi.mock('@/lib/AuthContext', () => ({ useAuth: () => ({ user: m.user, loading: m.loading }) }))
vi.mock('@/lib/consumptionLog', () => ({
  getEntriesForRange: m.day, getGoals: m.goals, saveGoals: m.save, addLogEntry: m.add,
  getRecents: m.recent, getSavedFoods: m.favorites, saveFavorite: m.star,
  dayBounds: (date: Date) => ({ start: date, end: date }), autoMealForTime: () => 'lunch',
  scaleMacros: (data: typeof nutrition, n: number) => ({ ...data, calories: data.calories * n }),
}))
vi.mock('@/components/AppDataProvider', () => ({ useAppData: () => ({ recipes }) }))
vi.mock('@/lib/healthMetrics', () => ({ getHealthMetricsForRange: async () => [] }))
vi.mock('@/components/SignInPrompt', () => ({ default: () => <p>Signed out</p> }))
vi.mock('@/components/MfpDiaryStatus', () => ({ default: () => null }))
vi.mock('@/components/InsightsTab', () => ({ default: () => null }))

function deferred() {
  let resolve!: (value?: unknown) => void, reject!: (error: Error) => void
  const promise = new Promise((yes, no) => { resolve = yes; reject = no })
  return { promise, pass: (value?: unknown) => act(async () => resolve(value)),
    fail: () => act(async () => reject(new Error('delayed denial'))) }
}
function identity(uid: string | null, loading = false) {
  m.user = uid ? { uid, getIdToken: m.token } : null
  m.loading = loading
}
beforeEach(() => {
  vi.useFakeTimers()
  vi.setSystemTime(new Date(2026, 11, 21, 17))
  identity('A')
  m.token.mockResolvedValue('synthetic')
  m.day.mockResolvedValue([])
  m.goals.mockImplementation(async uid => uid === 'A' ? { ...nutrition, calories: 2317 } : null)
  m.recent.mockResolvedValue([])
  m.favorites.mockResolvedValue([])
  m.save.mockResolvedValue(undefined)
  m.add.mockResolvedValue('id')
  m.star.mockResolvedValue('star')
  vi.stubGlobal('fetch', m.fetch)
  vi.stubGlobal('navigator', Object.assign(Object.create(navigator), { mediaDevices: { getUserMedia: m.media } }))
  m.media.mockRejectedValue(new Error('denied'))
})
afterEach(() => {
  cleanup()
  vi.useRealTimers()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
  vi.resetAllMocks()
})

const dialog = () => within(screen.getByRole('dialog'))
const button = (name: string | RegExp) => dialog().getByRole('button', { name })
const click = async (name: string | RegExp) => act(async () => { fireEvent.click(button(name)) })
const input = (placeholder: string | RegExp, value: string) =>
  fireEvent.change(dialog().getByPlaceholderText(placeholder), { target: { value } })
const advance = (ms: number) => act(async () => { await vi.advanceTimersByTimeAsync(ms) })
const open = async (name = 'Log food') => act(async () => {
  fireEvent.click(screen.getAllByRole('button', { name })[0])
})
async function page() {
  const view = render(<NutritionPage />)
  await advance(0)
  return {
    unmount: view.unmount,
    change: async (uid: string | null, loading = false) => {
      identity(uid, loading)
      await act(async () => view.rerender(<NutritionPage />))
    },
  }
}
async function manual() {
  await click('Manual')
  input('Food name', 'Private lunch')
  input('required', '432')
}
async function lookup(mode: 'Search' | 'Scan') {
  await click(mode)
  if (mode === 'Search') {
    input(/Big Mac/, 'oats')
    await advance(500)
  } else {
    input(/049000/, '12345678')
    await click('Look up')
  }
}
const hit = { ...food, found: true, source: 'openfoodfacts', basis: 'per_100g', serving_grams: 50 }
const response = (payload: unknown) => ({ ok: true, json: async () => payload })

it('retires all seven goals at A → B and opens B with genuinely blank targets', async () => {
  const view = await page()
  await open('Goals')
  expect(dialog().getByDisplayValue('2317')).toBeTruthy()
  await view.change('B')
  expect(screen.queryByRole('dialog')).toBeNull()
  await open('Goals')
  expect(dialog().getAllByRole('spinbutton').map(i => (i as HTMLInputElement).value)).toEqual(Array(7).fill(''))
  expect(m.goals.mock.calls.flat()).toEqual(['A', 'A', 'B', 'B'])
  expect(m.save).not.toHaveBeenCalled()
})

it('blocks opens while unresolved and discards drafts on loading, sign-out and ABA', async () => {
  const view = await page()
  for (const [uid, loading] of [['A', true], [null, false], ['B', false]] as const) {
    await open()
    await manual()
    await view.change(uid, loading)
    expect(screen.queryByRole('dialog')).toBeNull()
    if (loading) await open()
    await view.change('A')
    expect(screen.queryByRole('dialog')).toBeNull()
  }
  expect(m.add).not.toHaveBeenCalled()
})

it('preserves same-uid edits and validates the baseline, blank and zero on a single save plus retry', async () => {
  const view = await page()
  await open('Goals')
  const set = (label: RegExp, value: string) =>
    fireEvent.change(dialog().getByRole('spinbutton', { name: label }), { target: { value } })
  set(/Natural burn/, '-1')
  expect((button('Save goals') as HTMLButtonElement).disabled).toBe(true)
  set(/Natural burn/, '1850')
  set(/Protein/, '')
  await view.change('A')
  expect(m.goals).toHaveBeenCalledTimes(2)
  m.save.mockRejectedValueOnce(new Error('denied'))
  const save = button('Save goals')
  await act(async () => { save.click(); save.click() })
  expect(m.save).toHaveBeenCalledTimes(1)
  expect(dialog().getByRole('alert')).toBeTruthy()
  await click('Save goals')
  expect(m.save).toHaveBeenLastCalledWith('A', { ...nutrition, calories: 2317, calorie_baseline: 1850, protein_g: 0 })
  expect(m.day).toHaveBeenCalledTimes(2)
  await advance(600)
  expect(screen.queryByRole('dialog')).toBeNull()
})

it('does not overwrite during a pending or denied load or apply it to a reopened dialog', async () => {
  await page()
  const late = deferred()
  m.goals.mockReturnValueOnce(late.promise).mockRejectedValueOnce(new Error('denied'))
  await open('Goals')
  await click('Save goals')
  await click('Close')
  await open('Goals')
  await late.pass({ calories: 997 })
  expect(dialog().getByRole('alert')).toBeTruthy()
  expect(dialog().queryByDisplayValue('997')).toBeNull()
  await click('Save goals')
  expect(m.save).not.toHaveBeenCalled()
})

it('keeps an already dispatched goals save on A and suppresses stale refresh and close after ABA', async () => {
  const pending = deferred()
  m.save.mockReturnValueOnce(pending.promise)
  const view = await page()
  await open('Goals')
  await click('Save goals')
  await view.change('B')
  await view.change('A')
  await open('Goals')
  await pending.pass()
  await advance(700)
  expect(m.save.mock.calls.map(([uid]) => uid)).toEqual(['A'])
  expect(m.day).toHaveBeenCalledTimes(3)
  expect(button('Save goals')).toBeTruthy()
})

it('retires both success timers on ordinary close and returns focus on Escape', async () => {
  await page()
  for (const name of ['Goals', 'Log food']) {
    const trigger = screen.getAllByRole('button', { name })[0]
    trigger.focus()
    await open(name)
    if (name === 'Log food') await manual()
    await click(name === 'Goals' ? 'Save goals' : 'Log it')
    fireEvent.keyDown(document, { key: 'Escape' })
    expect(document.activeElement).toBe(trigger)
    await open(name)
    await advance(710)
    await click('Close')
  }
})

it('dates a manual entry at local noon, locks rapid clicks and reuses only its own retry ID', async () => {
  const view = await page()
  fireEvent.click(screen.getByRole('button', { name: 'Previous day' }))
  await open()
  await manual()
  await view.change('A')
  await click('Saved')
  await click('Manual')
  m.add.mockRejectedValueOnce(new Error('denied'))
  const log = button('Log it')
  await act(async () => { log.click(); log.click() })
  expect(m.add).toHaveBeenCalledTimes(1)
  expect(dialog().getByText(/Couldn't save/)).toBeTruthy()
  await click('Log it')
  await advance(700)
  await open()
  await manual()
  await click('Log it')
  const [first, retry, fresh] = m.add.mock.calls
  expect(first).toEqual(['A', expect.objectContaining({ date: new Date(2026, 11, 20, 12), name: 'Private lunch',
    meal: 'lunch', source: 'manual', is_cook_event: false, nutrition: expect.objectContaining({ calories: 432 }) }), expect.any(String)])
  expect(retry).toEqual(first)
  expect(fresh[2]).not.toBe(first[2])
})

it('retires delayed recent and favorite reads and private selections before B can submit', async () => {
  const recent = deferred(), saved = deferred()
  m.recent.mockReturnValueOnce(recent.promise)
  m.favorites.mockReturnValueOnce(saved.promise)
  const view = await page()
  await open()
  await view.change('B')
  await open()
  await recent.pass([food])
  await saved.pass([food])
  expect(dialog().getByText(/Nothing saved/)).toBeTruthy()
  expect(m.recent.mock.calls).toEqual([['A', 30], ['B', 30]])
  expect(m.favorites.mock.calls).toEqual([['A'], ['B']])
  await click('Recipes')
  await click(/Pasta/)
  await view.change(null)
  await view.change('A')
  expect(screen.queryByRole('dialog')).toBeNull()
  expect(m.add).not.toHaveBeenCalled()
})

it('prefills a Saved snapshot without lookup and preserves ordinary recipe semantics', async () => {
  m.favorites.mockResolvedValueOnce([food])
  await page()
  await open()
  await click(/Private A oats/)
  await advance(550)
  await click('Log it')
  expect(m.fetch).not.toHaveBeenCalled()
  await advance(700)
  await open()
  await click('Recipes')
  await click(/Pasta/)
  await click('Log it')
  expect(m.add.mock.calls.map(([uid, row]) => [uid, row.source, row.recipe_id, row.is_cook_event, row.nutrition.calories]))
    .toEqual([['A', 'usda', null, false, 432], ['A', 'recipe', 'r', false, 432]])
})

it('ignores late log success and failure after closing or switching owner', async () => {
  const view = await page()
  for (const next of ['A', 'B']) {
    const pending = deferred()
    m.add.mockReturnValueOnce(pending.promise)
    await open()
    await manual()
    await click('Log it')
    if (next === 'A') await click('Close')
    else await view.change(next)
    await open()
    const reads = m.day.mock.calls.length
    if (next === 'A') await pending.pass()
    else await pending.fail()
    await advance(800)
    expect(dialog().getByText(/Nothing saved/)).toBeTruthy()
    expect(dialog().queryByText(/Couldn't save/)).toBeNull()
    expect(m.day).toHaveBeenCalledTimes(reads)
    await click('Close')
  }
  expect(m.add.mock.calls.map(([uid]) => uid)).toEqual(['A', 'A'])
})

it.each(['Search', 'Scan'] as const)('blocks %s dispatch after token acquisition on mode change and unmount', async mode => {
  const view = await page()
  await open()
  for (const retire of [() => click('Manual'), view.unmount]) {
    const token = deferred()
    m.token.mockReturnValueOnce(token.promise)
    await lookup(mode)
    await retire()
    await token.pass('late')
    expect(m.fetch).not.toHaveBeenCalled()
  }
  expect(m.token).toHaveBeenCalledTimes(2)
})

it('cancels debounce and ignores stale JSON after clearing or prefilling Search', async () => {
  m.favorites.mockResolvedValueOnce([food])
  const view = await page()
  await open()
  await click('Search')
  input(/Big Mac/, 'abc')
  await advance(400)
  await click('Manual')
  await advance(200)
  expect(m.token).not.toHaveBeenCalled()
  const late = deferred()
  m.fetch.mockResolvedValueOnce(response(late.promise))
  await lookup('Search')
  input(/Big Mac/, '')
  await click('Saved')
  await click(/Private A oats/)
  await late.pass({ ...food, name: 'obsolete' })
  expect(dialog().queryByText('obsolete')).toBeNull()
  await view.change('B')
  expect(screen.queryByRole('dialog')).toBeNull()
  expect(m.fetch).toHaveBeenCalledTimes(1)
})

it.each(['Search', 'Scan'] as const)('guards %s favorite and follow-up reads on retirement', async mode => {
  m.fetch.mockResolvedValue(response(mode === 'Scan' ? hit : food))
  const view = await page()
  const saved = deferred()
  m.star.mockReturnValueOnce(saved.promise)
  await open()
  await lookup(mode)
  await click('Save to favorites')
  await click('Close')
  await saved.pass()
  expect(m.favorites).toHaveBeenCalledTimes(1)
  await open()
  await lookup(mode)
  const reread = deferred()
  m.favorites.mockReturnValueOnce(reread.promise)
  await click('Save to favorites')
  await view.change('B')
  await open()
  await reread.pass([food])
  expect(dialog().getByText(/Nothing saved/)).toBeTruthy()
  expect(m.star.mock.calls.map(([uid, payload]) => [uid, payload.name])).toEqual([['A', food.name], ['A', food.name]])
  expect(m.favorites.mock.calls).toEqual([['A'], ['A'], ['A'], ['B']])
})

it('discards superseded barcode results and logs only the current per-100g basis', async () => {
  const late = deferred()
  m.fetch.mockResolvedValueOnce(response(late.promise)).mockResolvedValueOnce(response(hit))
  await page()
  await open()
  await lookup('Scan')
  await click('Saved')
  await lookup('Scan')
  await late.pass({ ...hit, name: 'stale packet' })
  await click('Log it')
  expect(m.add).toHaveBeenCalledWith('A', expect.objectContaining({ name: food.name,
    source: 'openfoodfacts', amount_label: '50 g', servings_eaten: 0.5 }), expect.any(String))
})

it('stops all tracks even if the camera arrives after identity retirement', async () => {
  const late = deferred(), stops = [vi.fn(), vi.fn()]
  m.media.mockReturnValueOnce(late.promise)
  const view = await page()
  await open()
  await click('Scan')
  await view.change('B')
  await late.pass({ getTracks: () => stops.map(stop => ({ stop })), getVideoTracks: () => [] })
  stops.forEach(stop => expect(stop).toHaveBeenCalledOnce())
  expect(m.token).not.toHaveBeenCalled()
})

it('turns the torch off and cancels a native decode, timer and interval on unmount', async () => {
  const track = { stop: vi.fn(), getCapabilities: () => ({ torch: true }), applyConstraints: vi.fn().mockResolvedValue(null) }
  m.media.mockResolvedValue({ getTracks: () => [track], getVideoTracks: () => [track] })
  vi.spyOn(HTMLMediaElement.prototype, 'play').mockResolvedValue()
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({ drawImage: vi.fn() } as unknown as CanvasRenderingContext2D)
  const decode = deferred(), detect = vi.fn(() => decode.promise)
  vi.stubGlobal('BarcodeDetector', class { static getSupportedFormats = async () => ['ean_13']; detect = detect })
  const view = await page()
  await open()
  await click('Scan')
  const video = document.querySelector('video')!
  Object.defineProperties(video, { readyState: { value: 3 }, videoWidth: { value: 640 }, videoHeight: { value: 480 } })
  await click('Turn flashlight on')
  await advance(205)
  expect(detect).toHaveBeenCalledOnce()
  view.unmount()
  await decode.pass([{ rawValue: '12345678' }])
  await advance(1100)
  expect(track.stop).toHaveBeenCalledOnce()
  expect(track.applyConstraints).toHaveBeenLastCalledWith({ advanced: [{ torch: false }] })
  expect(m.token).not.toHaveBeenCalled()
  expect(detect).toHaveBeenCalledOnce()
})
