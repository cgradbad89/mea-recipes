// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import type { GroceryItem, SavedGroceryItem } from '@/lib/userdata'
import { weekIDFromDate } from '@/lib/weekDates'
import { GROCERY_CATEGORIES } from '@/lib/groceryCategories'

type Listener = { data: (rows: GroceryItem[]) => void; fail: () => void; stop: ReturnType<typeof vi.fn> }
const m = vi.hoisted(() => ({
  user: null as null | { uid: string; getIdToken: ReturnType<typeof vi.fn> },
  listeners: [] as Listener[], rows: [] as GroceryItem[], saved: vi.fn(), token: vi.fn(), fetch: vi.fn(),
  write: vi.fn(), update: vi.fn(), remove: vi.fn(), remember: vi.fn(), forget: vi.fn(), trip: vi.fn(),
  preference: vi.fn(), week: vi.fn(), rebuild: vi.fn(), apply: vi.fn(), batch: vi.fn(), delayed: false,
  metas: { a: { overrides: { title: 'Private soup', content: '1 cup oil' } } },
}))
vi.mock('@/lib/AuthContext', () => ({ useAuth: () => ({ user: m.user }) }))
vi.mock('@/components/SignInOptions', () => ({ default: () => null }))
vi.mock('@/components/AppDataProvider', () => ({ useAppData: () => ({
  recipes: [{ id: 'a', title: 'Soup' }, { id: 'b ?#', title: 'Salad' }, { id: 'c', title: 'Toast' }],
  metas: m.metas,
}) }))
vi.mock('@/lib/recipes', () => ({ getRecipeById: async () => null, parseRecipeContent: vi.fn() }))
vi.mock('@/lib/firebase', () => ({ auth: { get currentUser() { return m.user } }, db: {} }))
vi.mock('firebase/firestore', () => ({
  doc: (_db: unknown, ...path: string[]) => path.join('/'), setDoc: m.write, deleteDoc: m.remove,
  updateDoc: m.update, serverTimestamp: () => 'server',
}))
vi.mock('@/lib/userdata', () => ({
  subscribeGroceryItems: (_uid: string, data: Listener['data'], fail: Listener['fail']) => {
    const stop = vi.fn()
    m.listeners.push({ data, fail, stop })
    if (!m.delayed) data(m.rows)
    return stop
  },
  getSavedGroceryItems: m.saved, upsertSavedGroceryItem: m.remember, deleteSavedGroceryItem: m.forget,
  setGroceryItemNeedThisTrip: m.trip, setSavedGroceryItemUsuallyOnHand: m.preference,
  getWeekPlan: m.week, rebuildGroceryFromPlan: m.rebuild, applyGroceryCleanup: m.apply,
  GroceryCleanupApplyError: class extends Error {},
}))
vi.mock('@/lib/firestoreBatch', () => ({ commitFirestoreBatches: m.batch }))

import GroceryPage from '@/app/grocery/page'

const path = 'users/A/pantry/root/groceryItems/'
const row = (name: string, overrides: Partial<GroceryItem> = {}): GroceryItem => ({
  id: name, name, quantity: '1', unit: 'cup', manualSection: 'Produce', isChecked: false, isManual: false,
  sourceRecipeIDs: ['a'], ...overrides,
})
const staple = (name: string): SavedGroceryItem => ({
  id: name, name, usuallyOnHand: true, timesUsed: 7, defaultCategory: 'Beverages', lastUsed: null,
})
function deferred<T>() {
  let resolve!: (v: T) => void
  const promise = new Promise<T>(done => { resolve = done })
  return { promise, resolve }
}
const button = (name: string | RegExp) => screen.getByRole('button', { name })
const click = (name: string | RegExp) => fireEvent.click(button(name))
const field = () => screen.getByLabelText('Item name') as HTMLInputElement
const type = (text: string) => fireEvent.change(field(), { target: { value: text } })
const submit = () => fireEvent.submit(field().form!)
const emit = (rows: GroceryItem[]) => act(() => m.listeners.at(-1)!.data(rows))
const showMore = () => click('More actions for Garlic')
const details = () => click(/Quantity, unit/)
async function mount() {
  const view = render(<GroceryPage />)
  await act(async () => {})
  return view
}
function switchTo(view: ReturnType<typeof render>, uid?: string) {
  m.user = uid ? { uid, getIdToken: m.token } : null
  view.rerender(<GroceryPage />)
}
const preview = async () => {
  click('Rebuild grocery list')
  return screen.findByRole('dialog', { name: 'Rebuild grocery list' })
}
const response = () => new Response(JSON.stringify([{ originalIndex: 0, action: 'normalize',
  name: 'garlic', quantity: '1', unit: 'cup', category: 'Produce', mergedWith: [] }]))
const ai = async () => {
  click('AI clean up list')
  return screen.findByRole('dialog', { name: 'AI Suggestions' })
}
beforeEach(() => {
  history.replaceState(null, '', '/grocery')
  vi.resetAllMocks()
  localStorage.clear()
  m.listeners = []
  m.user = { uid: 'A', getIdToken: m.token }
  m.delayed = false
  m.rows = [row('Garlic')]
  m.saved.mockResolvedValue([])
  m.week.mockResolvedValue(null)
  m.token.mockResolvedValue('synthetic')
  m.fetch.mockImplementation(async () => response())
  vi.stubGlobal('fetch', m.fetch)
})
afterEach(() => { cleanup(); vi.useRealTimers(); vi.restoreAllMocks(); vi.unstubAllGlobals() })

it('counts a mixed trip by active document, independent of collapsed rows, checked staples and shortcuts', async () => {
  m.rows = [row('Garlic', { sourceRecipeIDs: ['a', 'b ?#', 'a', 'missing', 'c'] }),
    row('oil', { manualSection: 'Pantry & Dry Goods' }), row('salt', { unit: 'tsp', needThisTrip: true }),
    row('lime', { isChecked: true }), row('Coffee', { isManual: true, sourceRecipeIDs: [], manualSection: 'Beverages' })]
  m.saved.mockResolvedValue(['oil', 'salt', 'lime', 'tea'].map(staple))
  await mount()
  expect(button('Remaining (3)').getAttribute('aria-pressed')).toBe('true')
  expect(screen.getAllByRole('checkbox')).toHaveLength(3)
  expect(screen.getByText('1 tsp salt')).toBeTruthy()
  expect(screen.queryByText('1 cup oil')).toBeNull()
  expect(screen.getByText('+1 recipe unavailable')).toBeTruthy()
  expect(screen.getByRole('link', { name: /Salad/ }).getAttribute('href')).toBe('/recipes/b%20%3F%23')
  expect(screen.getByRole('link', { name: /Private Soup.*Garlic/ })).toBeTruthy()
  click('Show 1 more recipe for Garlic')
  expect(screen.getByRole('link', { name: /Toast/ }).getAttribute('rel')).toBe('noopener noreferrer')
  click(/Produce/)
  expect(button('Remaining (3)')).toBeTruthy()
  click('All (5)')
  click('Usually On Hand (2)')
  expect(screen.getByLabelText('Mark lime unchecked')).toBeTruthy()
  expect(screen.getByText('1 cup oil')).toBeTruthy()
  expect(m.update).not.toHaveBeenCalled()
})

it('keeps list navigation independent of a remembered week, reads and writes', async () => {
  sessionStorage.setItem('mea_plan_last_week', '2020-01-06')
  await mount()
  expect(screen.getByRole('link', { name: 'Review plan' }).getAttribute('href')).toBe('/plan')
  expect(sessionStorage.getItem('mea_plan_last_week')).toBe('2020-01-06')
  sessionStorage.clear()
  for (const op of [m.week, m.rebuild, m.apply, m.fetch, m.write, m.update, m.remember, m.trip]) expect(op).not.toHaveBeenCalled()
})

it('distinguishes an empty list and keeps shopping and pantry available', async () => {
  m.rows = []
  await mount()
  expect(screen.getByText('List is empty')).toBeTruthy()
  expect(field()).toBeTruthy()
  click('Usually on hand')
  expect(screen.getByText(/Add an item to your list first/)).toBeTruthy()
  expect(m.preference).not.toHaveBeenCalled()
})

it('does not announce purchases when only preferred staples remain', async () => {
  m.saved.mockResolvedValue([staple('Garlic')])
  await mount()
  expect(button('Remaining (0)')).toBeTruthy()
  expect(screen.queryByText('All items checked')).toBeNull()
  expect(screen.getByText(/1 unchecked in Usually/)).toBeTruthy()
  click('Usually on hand')
  click('Need Garlic This Trip')
  await screen.findByText('1 cup Garlic')
  expect(m.trip).toHaveBeenCalledWith('A', 'Garlic', true)
  click('Usually Have Garlic')
  await waitFor(() => expect(button('Remaining (0)')).toBeTruthy())
  expect(m.trip).toHaveBeenLastCalledWith('A', 'Garlic', false)
  expect(m.preference).not.toHaveBeenCalled()
})

it('recovers preferences after denial without hiding needed rows in the meantime', async () => {
  m.saved.mockRejectedValueOnce(Error('denied')).mockResolvedValue([staple('Garlic')])
  await mount()
  expect(screen.getByRole('checkbox')).toBeTruthy()
  click('Retry')
  await screen.findByText(/1 unchecked/)
  expect(screen.queryByRole('checkbox')).toBeNull()
  expect(m.saved.mock.calls).toEqual([['A'], ['A']])
})

it('withholds completion until saved preferences resolve', async () => {
  const pending = deferred<never[]>()
  m.rows = [row('Garlic', { isChecked: true })]
  m.saved.mockReturnValue(pending.promise)
  await mount()
  expect(screen.queryByText('All items checked')).toBeNull()
  await act(async () => pending.resolve([]))
  expect(screen.getByText('All items checked')).toBeTruthy()
})

it('preserves a recent check for undo but clears it on explicit reset', async () => {
  await mount()
  const box = screen.getByRole('checkbox')
  box.focus()
  await act(async () => { fireEvent.click(box) })
  emit([row('Garlic', { isChecked: true })])
  expect(button('Remaining (0)')).toBeTruthy()
  expect(screen.getByText('Undo')).toBeTruthy()
  expect(document.activeElement).toBe(box)
  click('Remaining (0)')
  expect(screen.queryByRole('checkbox')).toBeNull()
  click('Show checked (1)')
  await act(async () => { fireEvent.click(screen.getByRole('checkbox')) })
  expect(m.update.mock.calls).toEqual([[path + 'Garlic', { isChecked: true }], [path + 'Garlic', { isChecked: false }]])
})

it('locks one pending check without blocking another row', async () => {
  m.rows.push(row('lemon'))
  const write = deferred<void>()
  m.update.mockReturnValueOnce(write.promise)
  await mount()
  const [one, two] = screen.getAllByRole('checkbox')
  fireEvent.click(one)
  fireEvent.click(one)
  fireEvent.click(two)
  expect(m.update).toHaveBeenCalledTimes(2)
  expect(one.getAttribute('aria-disabled')).toBe('true')
  await act(async () => write.resolve())
  expect(one.getAttribute('aria-disabled')).toBe('false')
})

it('restores a failed check for a deliberate retry', async () => {
  m.update.mockRejectedValueOnce(Error())
  await mount()
  fireEvent.click(screen.getByRole('checkbox'))
  await screen.findByRole('alert')
  await act(async () => { fireEvent.click(screen.getByRole('checkbox')) })
  expect(m.update).toHaveBeenCalledTimes(2)
  expect(screen.queryByRole('alert')).toBeNull()
})

it('uses existing associations inside More without fabricating manual links', async () => {
  m.rows.push(row('paper', { isManual: true, sourceRecipeIDs: [] }))
  await mount()
  showMore()
  const summary = screen.getByText('Used in 1')
  fireEvent.click(summary)
  expect(within(summary.parentElement!).getByRole('link').getAttribute('target')).toBe('_blank')
  click('More actions for paper')
  expect(screen.queryByText('Used in 1')).toBeNull()
  expect(m.update).not.toHaveBeenCalled()
})

it('keeps a long name intact and removes only its own document', async () => {
  const name = 'verylong'.repeat(40)
  m.rows = [row(name, { id: 'short' })]
  await mount()
  click('More actions for ' + name)
  await act(async () => { click('Remove ' + name) })
  expect(m.remove.mock.calls).toEqual([[path + 'short']])
  expect(m.update).not.toHaveBeenCalled()
})

it('exposes the full real category picker and writes only the selected category', async () => {
  await mount()
  showMore()
  click('Change category for Garlic')
  const dialog = within(screen.getByRole('dialog'))
  for (const name of GROCERY_CATEGORIES) expect(dialog.getByRole('button', { name })).toBeTruthy()
  await act(async () => { click('Bakery & Bread') })
  expect(m.update.mock.calls).toEqual([[path + 'Garlic', { manualSection: 'Bakery & Bread' }]])
})

it('resets manual categorization without altering the item', async () => {
  await mount()
  showMore()
  click('Change category for Garlic')
  await act(async () => { click('Reset to auto') })
  expect(m.update.mock.calls).toEqual([[path + 'Garlic', { manualSection: null }]])
})

it('steps a draft, preserves the unit on blur and saves edited fields once', async () => {
  await mount()
  showMore()
  click('Edit Garlic')
  click('Increase quantity')
  click('Increase quantity')
  click('Decrease quantity')
  fireEvent.change(screen.getByLabelText('Edit item name'), { target: { value: 'Fresh garlic' } })
  const unit = screen.getByLabelText('Edit unit')
  fireEvent.change(unit, { target: { value: 'heads' } })
  fireEvent.blur(unit)
  expect(m.update).not.toHaveBeenCalled()
  await act(async () => { fireEvent.submit(unit.closest('form')!) })
  expect(m.update.mock.calls).toEqual([[path + 'Garlic', { name: 'Fresh garlic', quantity: '2', unit: 'heads', updatedAt: 'server' }]])
})

it('leaves compound amounts editable without rounding or stepping them', async () => {
  m.rows = [row('Garlic', { quantity: '1 cup + 2 oz' })]
  await mount()
  showMore()
  click('Edit Garlic')
  expect(button('Increase quantity').hasAttribute('disabled')).toBe(true)
  fireEvent.keyDown(screen.getByLabelText('Edit quantity'), { key: 'Escape' })
  expect(document.activeElement).toBe(button('More actions for Garlic'))
  expect(m.update).not.toHaveBeenCalled()
})

it('submits a quick line once while its first write is pending', async () => {
  const pending = deferred<void>()
  m.write.mockReturnValue(pending.promise)
  await mount()
  type('2 cups flour')
  submit()
  submit()
  expect(m.write).toHaveBeenCalledTimes(1)
  const [ref, data] = m.write.mock.calls[0]
  expect(ref).toBe(path + data.id)
  expect(data).toMatchObject({ name: 'flour', quantity: '2', unit: 'cups', isManual: true, createdAt: 'server', sourceRecipeIDs: [] })
  await act(async () => pending.resolve())
  expect(m.remember.mock.calls).toEqual([['A', 'flour', 'Pantry & Dry Goods']])
  expect(field().value).toBe('')
})

it('chooses a suggestion without submitting and preserves its actual category', async () => {
  m.saved.mockResolvedValue([staple('Tea')])
  await mount()
  type('te')
  click('Tea · Beverages')
  expect(m.write).not.toHaveBeenCalled()
  await act(async () => { submit() })
  expect(m.write.mock.calls[0][1]).toMatchObject({ name: 'Tea', manualSection: 'Beverages' })
})

it('closes autocomplete on blur or Escape without adding anything', async () => {
  m.saved.mockResolvedValue([staple('Tea')])
  await mount()
  type('te')
  fireEvent.blur(field())
  expect(screen.queryByText('Tea · Beverages')).toBeNull()
  fireEvent.focus(field())
  fireEvent.keyDown(field(), { key: 'Escape' })
  expect(field().value).toBe('te')
  expect(screen.queryByText('Tea · Beverages')).toBeNull()
  expect(m.write).not.toHaveBeenCalled()
})

it('reuses a ranked shortcut once and deletes only the saved item', async () => {
  m.saved.mockResolvedValue([staple('Tea')])
  await mount()
  details()
  const add = button('Add Tea to list')
  await act(async () => { fireEvent.click(add); fireEvent.click(add) })
  expect(m.write).toHaveBeenCalledTimes(1)
  expect(m.write.mock.calls[0][1]).toMatchObject({ name: 'Tea', isManual: true, manualSection: 'Beverages' })
  expect(m.remember.mock.calls).toEqual([['A', 'Tea', 'Beverages']])
  await act(async () => { click('Remove Tea from saved items') })
  expect(m.forget.mock.calls).toEqual([['A', 'Tea']])
  expect(m.remove).not.toHaveBeenCalled()
})

it('retains a failed draft for a later explicit retry', async () => {
  vi.spyOn(console, 'error').mockImplementation(() => {})
  m.write.mockRejectedValueOnce(Error())
  await mount()
  type('flour')
  submit()
  await screen.findByRole('alert')
  expect(field().value).toBe('flour')
  await act(async () => { submit() })
  expect(m.write).toHaveBeenCalledTimes(2)
})

it('sends only the trimmed ambiguous line and retains it on filtering', async () => {
  m.fetch.mockResolvedValue(new Response('', { status: 422 }))
  await mount()
  type('  6 4 ears corn  ')
  await act(async () => { submit() })
  expect(JSON.parse(m.fetch.mock.calls[0][1].body)).toEqual({ mode: 'parse-line', line: '6 4 ears corn' })
  expect(m.write.mock.calls[0][1].name).toBe('6 4 ears corn')
})

it('never sends a parse-line request over the cap', async () => {
  await mount()
  type('6 4 ' + 'a'.repeat(1001))
  await act(async () => { submit() })
  expect(m.fetch).not.toHaveBeenCalled()
  expect(m.write).toHaveBeenCalledTimes(1)
})

it('masks A on the first B render and ignores late listener data, error and saved results', async () => {
  const saved = deferred<SavedGroceryItem[]>()
  m.saved.mockReturnValueOnce(saved.promise)
  const view = await mount()
  showMore()
  type('draft')
  const old = m.listeners[0]
  m.delayed = true
  switchTo(view, 'B')
  expect(screen.queryByText('1 cup Garlic')).toBeNull()
  await act(async () => {
    old.data([row('secret')])
    old.fail()
    saved.resolve([staple('Coffee')])
    m.listeners[1].data([row('Coffee')])
  })
  expect(old.stop).toHaveBeenCalledOnce()
  expect(field().value).toBe('')
  expect(screen.getByText('1 cup Coffee')).toBeTruthy()
  expect(screen.queryByText(/secret/)).toBeNull()
  expect(m.saved.mock.calls).toEqual([['A'], ['B']])
})

it('retires an A parse token through A → B → A', async () => {
  const token = deferred<string>()
  m.token.mockReturnValue(token.promise)
  const view = await mount()
  type('6 4 ears corn')
  submit()
  expect(m.token).toHaveBeenCalledOnce()
  switchTo(view, 'B')
  switchTo(view, 'A')
  await act(async () => token.resolve('retired'))
  expect(m.fetch).not.toHaveBeenCalled()
  expect(m.write).not.toHaveBeenCalled()
  expect(field().value).toBe('')
})

it('stops preference orchestration between writes on sign-out', async () => {
  const trip = deferred<void>()
  m.trip.mockReturnValue(trip.promise)
  const view = await mount()
  showMore()
  click('Mark Garlic as Usually On Hand')
  switchTo(view)
  await act(async () => trip.resolve())
  expect(m.trip.mock.calls).toEqual([['A', 'Garlic', false]])
  expect(m.preference).not.toHaveBeenCalled()
  expect(screen.getByText('Sign in to view your grocery list')).toBeTruthy()
})

it('does not save or refresh a previous shopper’s shortcut after a delayed add', async () => {
  const pending = deferred<void>()
  m.write.mockReturnValue(pending.promise)
  const view = await mount()
  type('Coffee')
  submit()
  switchTo(view, 'B')
  type('tea')
  await act(async () => pending.resolve())
  expect(m.remember).not.toHaveBeenCalled()
  expect(m.saved).toHaveBeenCalledTimes(2)
  expect(field().value).toBe('tea')
})

it('retires denied subscriptions before retrying and closes a pending confirmation', async () => {
  await mount()
  click('Clear all')
  const old = m.listeners[0]
  act(() => old.fail())
  expect(screen.queryByRole('dialog')).toBeNull()
  m.rows = [row('lemon')]
  await act(async () => { click('Retry') })
  act(() => { old.fail(); old.data([row('old')]) })
  expect(screen.getByText('1 cup lemon')).toBeTruthy()
  expect(m.listeners).toHaveLength(2)
  expect(m.batch).not.toHaveBeenCalled()
})

it('drops cleanup before a second batch when the owner changes', async () => {
  m.rows = Array.from({ length: 101 }, (_, i) => row('produce' + i))
  const first = deferred<Response>()
  m.fetch.mockReturnValue(first.promise)
  const view = await mount()
  await act(async () => { click('AI clean up list') })
  expect(m.fetch).toHaveBeenCalledOnce()
  m.rows = []
  switchTo(view, 'B')
  await act(async () => first.resolve(new Response('[]')))
  expect(m.fetch).toHaveBeenCalledOnce()
  expect(screen.queryByRole('dialog')).toBeNull()
  expect(localStorage.getItem('mea-grocery-last-cleaned')).toBeNull()
})

it('keeps completion history out of another session even for the same returning UID', async () => {
  m.fetch.mockImplementation(async () => new Response('[]'))
  const view = await mount()
  click('AI clean up list')
  await screen.findByText(/Last cleaned/)
  switchTo(view, 'B')
  await act(async () => {})
  expect(screen.queryByText(/Last cleaned/)).toBeNull()
  switchTo(view, 'A')
  await act(async () => {})
  expect(screen.queryByText(/Last cleaned/)).toBeNull()
})

it('does not mark a delayed cleanup apply complete in a new account', async () => {
  const applied = deferred<void>()
  m.apply.mockReturnValue(applied.promise)
  const view = await mount()
  await ai()
  click('Apply changes')
  switchTo(view, 'B')
  await act(async () => applied.resolve())
  expect(m.apply).toHaveBeenCalledOnce()
  expect(localStorage.getItem('mea-grocery-last-cleaned')).toBeNull()
  expect(screen.queryByText(/changes saved/)).toBeNull()
})

it('includes hidden unchecked pantry in the minimal payload, excluding checked items', async () => {
  m.saved.mockResolvedValue([staple('Garlic')])
  m.rows.push(row('salt', { isChecked: true }))
  await mount()
  await ai()
  expect(JSON.parse(m.fetch.mock.calls[0][1].body)).toEqual({ items: [
    { name: 'Garlic', quantity: '1', unit: 'cup', isManual: false, manualSection: 'Produce' },
  ] })
  click('Discard')
  expect(m.apply).not.toHaveBeenCalled()
  expect(m.remove).not.toHaveBeenCalled()
})

it('inflects list and cleanup amounts without changing the edit unit or writing an unchanged save', async () => {
  m.rows = [row('Garlic', { quantity: '2' }), row('garlic', { id: 'other', unit: 'cups' })]
  m.fetch.mockImplementation(async () => new Response('[]'))
  await mount()
  expect(screen.getByText('2 cups Garlic')).toBeTruthy()
  expect(screen.getByText('1 cup garlic')).toBeTruthy()
  showMore()
  click('Edit Garlic')
  expect((screen.getByLabelText('Edit unit') as HTMLInputElement).value).toBe('cup')
  await act(async () => { click('Save') })
  expect(m.update).not.toHaveBeenCalled()
  const dialog = within(await ai())
  expect(dialog.getByText(/Was 2 cups/)).toBeTruthy()
  expect(dialog.getByText(/Was 1 cup /)).toBeTruthy()
  expect(dialog.getByText('Proposed 3 cups Garlic · Produce')).toBeTruthy()
})

it('shows both original merge members and rejects and restores the whole change', async () => {
  m.rows = [row('Garlic'), row('garlic', { id: 'other', quantity: '2', unit: 'tbsp' })]
  m.fetch.mockImplementation(async () => new Response('[]'))
  await mount()
  const dialog = within(await ai())
  expect(dialog.getByText(/Was 2 tbsp/)).toBeTruthy()
  expect(dialog.getByText(/Was 1 cup/)).toBeTruthy()
  expect(dialog.getByText('Proposed 1 cup + 2 tbsp Garlic · Produce')).toBeTruthy()
  click('Reject change for Garlic')
  expect(button('Apply changes').hasAttribute('disabled')).toBe(true)
  click('Restore change for Garlic')
  const apply = button('Apply changes')
  await act(async () => { fireEvent.click(apply); fireEvent.click(apply) })
  expect(m.apply).toHaveBeenCalledOnce()
  expect(m.apply.mock.calls[0][1].changes[0]).toMatchObject({ action: 'merge', mergedWith: [1], quantity: '1 1/8', unit: 'cup' })
  expect(m.apply.mock.calls[0][2]).toEqual(new Set())
})

it('refuses a changed captured identity before cleanup application', async () => {
  await mount()
  await ai()
  emit([row('another', { id: 'Garlic' })])
  await act(async () => { click('Apply changes') })
  expect(m.apply).not.toHaveBeenCalled()
  expect(screen.getByText(/Your list changed/)).toBeTruthy()
})

it('does not offer suggestions that arrived after a check-off', async () => {
  const reply = deferred<Response>()
  m.fetch.mockReturnValue(reply.promise)
  await mount()
  click('AI clean up list')
  emit([row('Garlic', { isChecked: true })])
  await act(async () => reply.resolve(response()))
  expect(screen.queryByRole('dialog')).toBeNull()
  expect(screen.getByRole('alert').textContent).toContain('list changed')
})

it('previews an empty plan without writing and restores focus on cancellation', async () => {
  await mount()
  button('Rebuild grocery list').focus()
  const dialog = await preview()
  expect(within(dialog).getByText(/remove all recipe items/)).toBeTruthy()
  expect(m.week.mock.calls).toEqual([['A', weekIDFromDate(new Date())]])
  fireEvent.keyDown(dialog, { key: 'Escape' })
  expect(document.activeElement).toBe(button('Rebuild grocery list'))
  expect(m.rebuild).not.toHaveBeenCalled()
})

it('rechecks the reviewed mixed plan and passes every entry and personal override exactly once', async () => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date(2026, 11, 30, 12))
  const plannedRecipeIDs = ['a', { recipeID: 'b ?#', day: '2026-12-30', role: 'side' }]
  m.week.mockResolvedValue({ weekID: '2026-12-28', plannedRecipeIDs, cookedRecipeIDs: ['a'] })
  await mount()
  const dialog = await preview()
  expect(dialog.textContent).toContain('Dec 28, 2026 – Jan 3, 2027')
  expect(dialog.textContent).toContain('Private SoupUnscheduled · Cooked')
  expect(dialog.textContent).toContain('Salad2026-12-30')
  const rebuild = button('Rebuild')
  await act(async () => { fireEvent.click(rebuild); fireEvent.click(rebuild) })
  expect(m.week.mock.calls).toEqual([['A', '2026-12-28'], ['A', '2026-12-28']])
  expect(m.rebuild.mock.calls).toEqual([[{
    uid: 'A', source: 'grocery', weekID: '2026-12-28', groceryItems: m.rows,
    plan: { weekID: '2026-12-28', plannedRecipeIDs: [{ recipeID: 'a', day: null, role: 'main' }, plannedRecipeIDs[1]], cookedRecipeIDs: ['a'] },
    recipes: [{ recipeID: 'a', ...m.metas.a.overrides }, { recipeID: 'b ?#', title: 'Salad', content: '' }],
  }, { assertCurrent: expect.any(Function) }]])
})

it('blocks a changed plan between review and confirmation', async () => {
  m.week.mockResolvedValueOnce(null).mockResolvedValue({ weekID: weekIDFromDate(new Date()), plannedRecipeIDs: ['a'] })
  await mount()
  await preview()
  await act(async () => { click('Rebuild') })
  expect(m.rebuild).not.toHaveBeenCalled()
  expect(screen.getByText(/Preview the current week again/)).toBeTruthy()
})

it('invalidates the preview after local Monday rollover', async () => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date(2026, 11, 20, 23, 59))
  await mount()
  await preview()
  vi.setSystemTime(new Date(2026, 11, 21, 0, 1))
  fireEvent.focus(window)
  expect(button('Rebuild').hasAttribute('disabled')).toBe(true)
  expect(m.rebuild).not.toHaveBeenCalled()
})

it('invalidates the preview on an active list edit', async () => {
  await mount()
  await preview()
  emit([row('Garlic', { quantity: '99' })])
  expect(button('Rebuild').hasAttribute('disabled')).toBe(true)
  expect(m.rebuild).not.toHaveBeenCalled()
})

it('drops a delayed plan recheck across accounts', async () => {
  const second = deferred<null>()
  m.week.mockResolvedValueOnce(null).mockReturnValueOnce(second.promise)
  const view = await mount()
  await preview()
  click('Rebuild')
  switchTo(view, 'B')
  await act(async () => second.resolve(null))
  expect(m.rebuild).not.toHaveBeenCalled()
  expect(screen.queryByRole('dialog')).toBeNull()
})

it('makes unavailable plan recipes explicit and blocks replacement', async () => {
  m.week.mockResolvedValue({ weekID: weekIDFromDate(new Date()), plannedRecipeIDs: ['missing'] })
  await mount()
  const dialog = await preview()
  expect(within(dialog).getByText('Recipe unavailable')).toBeTruthy()
  expect(button('Rebuild').hasAttribute('disabled')).toBe(true)
  expect(m.rebuild).not.toHaveBeenCalled()
})

it('traps keyboard focus and cancels a full clear without writes', async () => {
  await mount()
  const opener = button('Clear all')
  opener.focus()
  fireEvent.click(opener)
  button('Yes, clear all').focus()
  fireEvent.keyDown(document.activeElement!, { key: 'Tab' })
  expect(document.activeElement).toBe(button('Close'))
  fireEvent.keyDown(document.activeElement!, { key: 'Tab', shiftKey: true })
  expect(document.activeElement).toBe(button('Yes, clear all'))
  click('Cancel')
  expect(document.activeElement).toBe(opener)
  expect(m.batch).not.toHaveBeenCalled()
})

it.each([false, true])('clears the right hidden and visible paths with all=%s', async all => {
  m.rows.push(row('salt', { isChecked: true }), row('tea', { isManual: true, sourceRecipeIDs: [] }))
  m.saved.mockResolvedValue([staple('salt'), staple('tea')])
  const remove = vi.fn()
  m.batch.mockImplementation((_db, steps) => {
    for (const step of steps) step({ delete: remove })
  })
  await mount()
  if (all) click('Clear all')
  await act(async () => { click(all ? 'Yes, clear all' : 'Clear checked (1)') })
  expect(m.batch).toHaveBeenCalledOnce()
  expect(remove.mock.calls).toEqual((all ? ['Garlic', 'salt', 'tea'] : ['salt']).map(id => [path + id]))
  expect(m.forget).not.toHaveBeenCalled()
})

it('submits exactly once with Enter from the optional unit field, keeping the selected category', async () => {
  await mount()
  type('berries')
  details()
  fireEvent.change(screen.getByLabelText('Quantity'), { target: { value: '3' } })
  fireEvent.change(screen.getByLabelText('Item category'), { target: { value: 'Produce' } })
  const unit = screen.getByLabelText('Unit')
  fireEvent.change(unit, { target: { value: 'boxes' } })
  await act(async () => { fireEvent.keyDown(unit, { key: 'Enter' }) })
  expect(m.write).toHaveBeenCalledOnce()
  expect(m.write.mock.calls[0][1]).toMatchObject({ quantity: '3', unit: 'boxes', manualSection: 'Produce' })
})

it('returns focus to Edit after keyboard save without checking the row', async () => {
  await mount()
  showMore()
  click('Edit Garlic')
  const name = screen.getByLabelText('Edit item name')
  fireEvent.change(name, { target: { value: 'Cloves' } })
  await act(async () => { fireEvent.keyDown(name, { key: 'Enter' }) })
  expect(m.update.mock.calls).toEqual([[path + 'Garlic', { name: 'Cloves', quantity: '1', unit: 'cup', updatedAt: 'server' }]])
  expect(document.activeElement).toBe(button('Edit Garlic'))
})

it('refuses to clear a document that arrived after confirmation opened', async () => {
  await mount()
  click('Clear all')
  emit([...m.rows, row('new')])
  expect(button('Yes, clear all').hasAttribute('disabled')).toBe(true)
  click('Yes, clear all')
  expect(m.batch).not.toHaveBeenCalled()
})

it.each(['shortcut', 'suggestion'])('uses Auto for a recognized saved Other via %s', async source => {
  m.saved.mockResolvedValue([{ ...staple('milk'), defaultCategory: 'Other' }])
  await mount()
  if (source === 'shortcut') {
    details()
    await act(async () => { click('Add milk to list') })
  } else {
    type('mi')
    click('milk · Auto')
    await act(async () => { submit() })
  }
  expect(m.write.mock.calls[0][1]).not.toHaveProperty('manualSection')
  expect(m.remember).toHaveBeenCalledWith('A', 'milk', 'Dairy & Eggs')
})

it('reopens the matching manual form from a saved shortcut and preserves its saved category', async () => {
  m.rows = [row('parsley', { isManual: true, unit: 'cup' }),
    row('dried parsley', { isManual: true, unit: 'tsp', isChecked: true })]
  m.saved.mockResolvedValue([{ ...staple('dried parsley'), defaultCategory: 'Pantry & Dry Goods' }])
  await mount()
  details()
  await act(async () => { click('Add dried parsley to list') })
  expect(m.update).toHaveBeenCalledWith(path + 'dried parsley', expect.objectContaining({
    manualSection: 'Pantry & Dry Goods', quantity: '1', unit: 'tsp', isChecked: false,
  }))
  expect(m.write).not.toHaveBeenCalled()
})

it('remembers the resolved shortcut while leaving the active manual name as typed', async () => {
  await mount()
  type('1 tsp Parsley')
  await act(async () => { submit() })
  expect(m.write.mock.calls[0][1].name).toBe('Parsley')
  expect(m.remember).toHaveBeenCalledWith('A', 'dried parsley', 'Spices & Seasonings')
})

it.each([
  ['1.13', '1.13'], ['33/100', '0.33'], ['19/48', '0.4'], ['23/112', '0.21'], ['1.005', '1.01'],
])('keeps the original quantity %s behind the readable edit field', async (quantity, shown) => {
  m.rows = [row('Garlic', { quantity })]
  await mount()
  showMore()
  click('Edit Garlic')
  expect((screen.getByLabelText('Edit quantity') as HTMLInputElement).value).toBe(shown)
  await act(async () => { click('Save') })
  expect(m.update).not.toHaveBeenCalled()
  click('Edit Garlic')
  fireEvent.change(screen.getByLabelText('Edit item name'), { target: { value: 'Fresh garlic' } })
  await act(async () => { click('Save') })
  expect(m.update).toHaveBeenCalledWith(path + 'Garlic', expect.objectContaining({ quantity, unit: 'cup' }))
})

it('steps a mixed number exactly and renders the kitchen amount separately', async () => {
  m.rows = [row('Garlic', { quantity: '19/48' })]
  await mount()
  expect(screen.getByText('1/3 cup + 1 tbsp Garlic')).toBeTruthy()
  showMore()
  click('Edit Garlic')
  const field = screen.getByLabelText('Edit quantity') as HTMLInputElement
  click('Increase quantity')
  expect(field.value).toBe('1.4')
  click('Decrease quantity')
  expect(field.value).toBe('0.4')
  click('Increase quantity')
  await act(async () => { click('Save') })
  expect(m.update.mock.calls[0][1].quantity).toBe('1 19/48')
})

it('stores every typed decimal place when replacing a rounded quantity', async () => {
  m.rows = [row('Garlic', { quantity: '1/7' })]
  await mount()
  showMore()
  click('Edit Garlic')
  fireEvent.change(screen.getByLabelText('Edit quantity'), { target: { value: '0.145' } })
  await act(async () => { click('Save') })
  expect(m.update.mock.calls[0][1].quantity).toBe('0.145')
})

it('preserves a manual fraction on shortcut reuse and sums any inline shortcut measure', async () => {
  m.rows = [row('Oil', { isManual: true, quantity: '1 1/8' })]
  m.saved.mockResolvedValue([staple('Oil'), staple('2 tbsp Oil')])
  await mount()
  details()
  await act(async () => { click('Add Oil to list') })
  expect(m.update.mock.calls[0][1]).toMatchObject({ quantity: '1 1/8', unit: 'cup' })
  await act(async () => { click('Add 2 tbsp Oil to list') })
  expect(m.update.mock.calls[1][1]).toMatchObject({ quantity: '1 1/4', unit: 'cup' })
})

it.each(['typed', 'saved'])('prepares both measurements from a %s manual entry', async source => {
  const line = '1/2 cup plus 1 tbsp oil'
  m.saved.mockResolvedValue([staple(line)])
  await mount()
  if (source === 'saved') {
    details()
    await act(async () => { click('Add ' + line + ' to list') })
  } else {
    type(line)
    await act(async () => { submit() })
  }
  expect(m.write.mock.calls[0][1]).toMatchObject({ name: 'oil', quantity: '9/16', unit: 'cup' })
  expect(m.fetch).not.toHaveBeenCalled()
})
