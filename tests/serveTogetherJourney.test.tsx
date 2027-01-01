// @vitest-environment jsdom
import { StrictMode, useLayoutEffect } from 'react'
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { initializeApp, deleteApp } from 'firebase/app'
import { connectFirestoreEmulator, collection, doc, getDocsFromServer, getFirestore, setDoc, terminate, type Firestore } from 'firebase/firestore'
import { startFirestoreEmulator } from './helpers/firestoreEmulator'
import { weekIDFromDate } from '@/lib/weekDates'
import { afterAll, beforeAll, describe, afterEach, beforeEach, expect, it, vi } from 'vitest'
import RecipeDetail from '@/app/recipes/[id]/page'
import Recipes from '@/app/recipes/page'
import { CookingSessionProvider, useCookingSession, type CookingSessionState } from '@/components/CookingSessionProvider'
import { ServeTogether } from '@/components/ServeTogether'
import type { Recipe } from '@/types/recipe'
import type { PairedSession, PairDraft } from '@/lib/serveTogether'
import { formatScheduleDate, formatScheduleTimestamp } from '@/lib/serveTogether'
import type { RecipeMeta } from '@/lib/userdata'

const key = 'mea-cooking-session-v1'
const rice = {
  id: 'rice', title: 'Jasmine Rice', category: 'Sides', cuisine: 'Thai', servings: 4,
  imageURL: '', sourceURL: '', content: [
    'INGREDIENTS', '1.5 cups jasmine rice', '2 cups water', '1 pinch salt', 'INSTRUCTIONS',
    'Step 1', 'Rinse the rice. Put rice, water and salt in a small saucepan and bring to a boil.',
    'Step 2', 'Cover and simmer on low until the water is absorbed, about 20 minutes.',
    'Step 3', 'Remove from heat and rest under the lid for 5 minutes. Fluff with a fork.',
  ].join('\n'),
}
const chicken = {
  ...rice, id: 'chicken', title: 'Thai Basil Chicken', category: 'Chicken', defaultRole: 'main',
  content: ['INGREDIENTS', '1 lb ground chicken', '4 cloves garlic', 'INSTRUCTIONS', 'Step 1',
    'Chop the garlic and chiles. Pick the basil leaves and mix both sauces in a bowl.', 'Step 2',
    'Heat the oil in a wide skillet. Stir-fry the garlic and chiles until fragrant.', 'Step 3',
    'Add the chicken. Break it up and cook through, stirring for about 6 minutes.', 'Step 4',
    'Pour in the sauce. Toss for 2 minutes, then turn off the heat and fold in the basil. Serve with rice.'].join('\n'),
}
const recipes = [chicken, rice] as unknown as Recipe[]
const mock = vi.hoisted(() => ({
  id: 'rice', uid: 'A', loading: false, metas: {} as Record<string, RecipeMeta>,
  meta: vi.fn(), push: vi.fn(), get: vi.fn(), token: vi.fn(), mark: vi.fn(), fetch: vi.fn(), save: vi.fn(),
  db: undefined as Firestore | undefined, error: '', pending: false, missing: false, vibration: vi.fn(),
}))
vi.mock('@/lib/firebase', () => ({ get db() { return mock.db } }))
vi.mock('next/navigation', () => ({
  useParams: () => ({ id: mock.id }), useSearchParams: () => new URLSearchParams(),
  useRouter: () => ({ push: mock.push, back: vi.fn() }),
}))
vi.mock('@/lib/AuthContext', () => ({ useAuth: () => ({
  loading: mock.loading, user: mock.uid ? { uid: mock.uid, getIdToken: mock.token,
    getIdTokenResult: async () => ({ claims: {} }) } : null,
}) }))
vi.mock('@/components/AppDataProvider', () => ({ useAppData: () => ({
  recipes: mock.missing ? [] : recipes, metas: mock.metas, metasLoading: mock.pending, metasError: mock.error,
  favorites: new Set(), wantToTry: new Set(), isFavorite: () => false, isWantToTry: () => false,
  refetchCookingHistory: vi.fn(), refetchRecipes: vi.fn(), refetchMetas: vi.fn(),
}) }))
vi.mock('@/lib/recipes', async original => ({
  ...await original<typeof import('@/lib/recipes')>(), getRecipeById: mock.get,
}))
vi.mock('@/lib/cookEvents', () => ({ logCookEvent: mock.mark }))
vi.mock('@/lib/userdata', async original => ({
  ...await original<typeof import('@/lib/userdata')>(), saveRecipeMeta: mock.save, getRecipeMeta: mock.meta,
  subscribeWeekPlan: vi.fn(() => vi.fn()),
}))
vi.mock('@/components/AddRecipeModal', () => ({ default: () => null }))

let state: CookingSessionState
function Observer() {
  const value = useCookingSession()
  useLayoutEffect(() => { state = value! })
  return null
}
function tree(route = 'detail') {
  return <StrictMode><CookingSessionProvider><Observer />
    {route === 'detail' ? <RecipeDetail /> : route === 'listing' ? <Recipes /> : null}
  </CookingSessionProvider></StrictMode>
}
const stored = (): PairedSession => JSON.parse(sessionStorage.getItem(key)!)
const button = (name: string) => screen.getByRole<HTMLButtonElement>('button', { name })
const mode = () => within(screen.getByRole('dialog', { name: 'Cooking mode' }))
const click = (name: string) => fireEvent.click(mode().getByRole('button', { name }))
const escape = (element: HTMLElement) => fireEvent.keyDown(element, { key: 'Escape' })
const route = (url: string) => history.replaceState({ retained: true }, '', url)
function deferred<T>() {
  let resolve!: (value: T) => void
  const promise = new Promise<T>(done => { resolve = done })
  return { promise, resolve }
}
beforeEach(() => {
  route('/recipes/rice')
  Object.assign(mock, { uid: 'A', id: 'rice', loading: false, metas: {}, error: '', pending: false, missing: false })
  vi.clearAllMocks()
  mock.get.mockImplementation(async id => recipes.find(row => row.id === id))
  mock.meta.mockImplementation(async (_, id) => mock.metas[id] ?? null)
  mock.mark.mockResolvedValue(undefined)
  mock.fetch.mockImplementation(async () => Response.json({ reply: 'Try a fork.' }))
  mock.token.mockResolvedValue('synthetic')
  vi.stubGlobal('fetch', mock.fetch)
  Object.defineProperty(navigator, 'vibrate', { value: mock.vibration, configurable: true })
})
afterEach(() => {
  cleanup()
  Reflect.deleteProperty(navigator, 'vibrate')
  sessionStorage.clear()
  localStorage.clear()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
  vi.useRealTimers()
})

function change(label: string, value: string) {
  fireEvent.change(screen.getByLabelText(label), { target: { value } })
}
function pick(label: string, query: string) {
  change(label, query)
  fireEvent.click(screen.getByRole('option'))
}
function setup(at?: Date, choices = recipes) {
  if (at) vi.useFakeTimers().setSystemTime(at)
  const start = vi.fn<(draft: PairDraft) => void>()
  const close = vi.fn()
  render(<ServeTogether recipes={choices} initialId="rice" onStart={start} onClose={close} />)
  return { start, close }
}
async function launch() {
  const view = render(tree())
  fireEvent.click(await screen.findByRole('button', { name: 'Serve together' }))
  pick('Second dish', 'chicken')
  fireEvent.click(button('Cook together'))
  await screen.findByRole('dialog', { name: 'Cooking mode' })
  return view
}

it('preselects only the requested dish, rejects duplicate IDs and cancels without a start', () => {
  const { start, close } = setup()
  expect((screen.getByLabelText('First dish') as HTMLInputElement).value).toBe('Jasmine Rice')
  expect((screen.getByLabelText('Second dish') as HTMLInputElement).value).toBe('')
  change('Second dish', 'rice')
  expect(screen.getByText('No matching recipes')).toBeTruthy()
  expect(screen.queryByRole('option')).toBeNull()
  escape(screen.getByLabelText('Second dish'))
  expect(close).not.toHaveBeenCalled()
  expect(button('Cook together').disabled).toBe(true)
  escape(button('Cancel'))
  expect(close).toHaveBeenCalledOnce()
  expect(start).not.toHaveBeenCalled()
})
it('preserves catalog order, filters instructions and ranks title matches within the resolved roles', () => {
  setup(undefined, [...recipes,
    { ...recipes[0], id: 'beans', title: 'Beans', defaultRole: 'side' },
    { ...recipes[1], id: 'sauce', title: 'Garlic sauce' },
    { ...recipes[1], id: 'soup', title: 'Garlic soup', defaultRole: 'main' },
    { ...recipes[0], id: 'empty', title: 'Garlic', content: '' },
  ])
  const names = () => screen.getAllByRole('option').map(row => row.textContent)
  fireEvent.click(screen.getByLabelText('First dish'))
  expect(names()).toEqual([chicken.title, rice.title, 'Beans', 'Garlic Sauce', 'Garlic Soup'])
  expect(screen.queryByText('Sides')).toBeNull()
  change('First dish', 'garlic')
  expect(names()).toEqual(['Garlic Sauce', 'Garlic Soup', chicken.title, 'Beans'])
  change('Second dish', 'garlic')
  expect(names()).toEqual(['Garlic Sauce', 'Beans', 'Garlic Soup', chicken.title])
  const sides = within(screen.getByRole('group', { name: 'Sides' }))
  expect(sides.getByRole('option', { name: 'Beans' })).toBeTruthy()
  const other = within(screen.getByRole('group', { name: 'Other recipes' }))
  fireEvent.click(other.getByRole('option', { name: 'Garlic Soup' }))
  fireEvent.click(screen.getByLabelText('First dish'))
  expect(names()).not.toContain('Garlic Soup')
})

it('opens with native autofocus on the heading and never focuses a text input', () => {
  const nativeFocus = vi.fn()
  // jsdom does not run the native dialog focusing steps. Simulate their choice
  // of autofocus target before falling back to the first focusable control.
  const original = Object.getOwnPropertyDescriptor(HTMLDialogElement.prototype, 'showModal')
  Object.defineProperty(HTMLDialogElement.prototype, 'showModal', { configurable: true, value: function (this: HTMLDialogElement) {
    this.open = true
    const target = this.querySelector<HTMLElement>('[autofocus]') ?? this.querySelector('input')!
    nativeFocus(target)
    target.focus()
  } })
  const focusEvents = vi.fn()
  document.addEventListener('focusin', focusEvents)
  try {
    setup()
    const heading = screen.getByRole('heading', { name: 'Serve together' })
    expect(nativeFocus).toHaveBeenCalledWith(heading)
    expect(focusEvents.mock.calls.map(([event]) => event.target)).toEqual([heading])
    expect(document.activeElement).toBe(heading)
  } finally {
    document.removeEventListener('focusin', focusEvents)
    if (original) Object.defineProperty(HTMLDialogElement.prototype, 'showModal', original)
    else Reflect.deleteProperty(HTMLDialogElement.prototype, 'showModal')
  }
})

it('moves the first Tab to the first dish and wraps both directions within the sheet', () => {
  setup()
  const heading = screen.getByRole('heading', { name: 'Serve together' })
  const first = screen.getByRole('combobox', { name: 'First dish' })
  expect(document.activeElement).toBe(heading)
  fireEvent.keyDown(heading, { key: 'Tab', shiftKey: true })
  expect(document.activeElement).toBe(button('Cancel'))
  heading.focus()
  fireEvent.keyDown(heading, { key: 'Tab' })
  expect(document.activeElement).toBe(first)
})

it('wraps Tab around enabled controls and dismisses the list when moving to Clear', () => {
  setup()
  const first = screen.getByRole('combobox', { name: 'First dish' })
  first.focus()
  fireEvent.keyDown(first, { key: 'Tab', shiftKey: true })
  expect(document.activeElement).toBe(button('Cancel'))
  fireEvent.keyDown(button('Cancel'), { key: 'Tab' })
  expect(document.activeElement).toBe(first)
  fireEvent.keyDown(first, { key: 'ArrowDown' })
  fireEvent.keyDown(first, { key: 'Tab' })
  expect(screen.queryByRole('listbox')).toBeNull()
  expect(first.nextElementSibling).toBe(button('Clear first dish'))
})

it.each(['First dish', 'Second dish'])('moves focus off the %s input after a touch selection', label => {
  setup()
  const field = screen.getByRole<HTMLInputElement>('combobox', { name: label })
  field.focus()
  change(label, 'chicken')
  const option = screen.getByRole('option', { name: chicken.title })
  fireEvent.pointerDown(option, { pointerType: 'touch' })
  fireEvent.pointerUp(option, { pointerType: 'touch' })
  fireEvent.click(option)
  expect(field.value).toBe(chicken.title)
  expect(field.getAttribute('aria-expanded')).toBe('false')
  expect(document.activeElement).toBe(screen.getByRole('heading', { name: 'Serve together' }))
})

it.each(['First dish', 'Second dish'])('retains keyboard focus after a %s selection and reopens it on Clear', label => {
  setup()
  const field = screen.getByRole<HTMLInputElement>('combobox', { name: label })
  field.focus()
  change(label, 'chicken')
  fireEvent.keyDown(field, { key: 'Enter' })
  expect(field.value).toBe(chicken.title)
  expect(field.getAttribute('aria-expanded')).toBe('false')
  expect(document.activeElement).toBe(field)
  const clear = button('Clear ' + label.toLowerCase())
  clear.focus()
  fireEvent.click(clear)
  expect(field.value).toBe('')
  expect(field.getAttribute('aria-expanded')).toBe('true')
  expect(document.activeElement).toBe(field)
  expect(screen.getByRole('listbox')).toBeTruthy()
})

it('navigates, selects and clears by keyboard and consumes native cancel before closing', () => {
  const { close } = setup()
  const dialog = screen.getByRole('dialog')
  const field = screen.getByRole<HTMLInputElement>('combobox', { name: 'Second dish' })
  field.focus()
  fireEvent.keyDown(field, { key: 'ArrowDown' })
  expect(field.getAttribute('aria-activedescendant')).toBe(screen.getByRole('option').id)
  fireEvent.keyDown(field, { key: 'Enter' })
  expect(field.value).toBe(chicken.title)
  expect(field.getAttribute('aria-expanded')).toBe('false')
  fireEvent.click(button('Clear second dish'))
  expect(field.value).toBe('')
  expect(button('Cook together').disabled).toBe(true)
  fireEvent(dialog, new Event('cancel', { cancelable: true }))
  expect(close).not.toHaveBeenCalled()
  expect(field.getAttribute('aria-expanded')).toBe('false')
  fireEvent(dialog, new Event('cancel', { cancelable: true }))
  expect(close).toHaveBeenCalledOnce()
})

it('keeps focus, zero and blank minutes across reorder and a dish swap', () => {
  const { start } = setup()
  pick('Second dish', 'chicken')
  const label = 'Jasmine Rice step 1 minutes'
  const field = screen.getByLabelText(label)
  field.focus()
  change(label, '0')
  expect(document.activeElement).toBe(field)
  change('Jasmine Rice step 2 minutes', '')
  fireEvent.click(button('Clear second dish'))
  pick('First dish', 'chicken')
  pick('Second dish', 'rice')
  change('Jasmine Rice step 3 minutes', '181')
  expect(button('Cook together').disabled).toBe(true)
  change('Jasmine Rice step 3 minutes', '180')
  fireEvent.click(button('Cook together'))
  expect(start.mock.calls[0][0].times[1]).toEqual([
    { minutes: 0, origin: 'manual' }, { minutes: null, origin: 'unknown' }, { minutes: 180, origin: 'manual' },
  ])
})
it('leaves ambiguous instructions unknown without losing a single whole-minute estimate', () => {
  const directions = ['Stir every 2 minutes.', 'Cook 10–15 minutes.', 'Rest 1 to 3 minutes.',
    'Heat 5 minutes and cool 3 minutes.', 'Rest 0 minutes.', 'Rest 181 minutes.', 'Wait 1.5 minutes.',
    'Wait 5 minutes per side.', 'Rest 1/2 minute.', 'Cook 1 hour.', 'Rest 10 minutes.']
  const { start } = setup(undefined, [recipes[0], { ...recipes[1],
    content: 'INSTRUCTIONS\n' + directions.map((s, i) => 'Step ' + (i + 1) + '\n' + s).join('\n') }])
  pick('Second dish', 'chicken')
  fireEvent.click(button('Cook together'))
  const times = start.mock.calls[0][0].times[0]
  expect(times.map(t => t.minutes)).toEqual([...Array(9).fill(null), 60, 10])
  expect(times[10].origin).toBe('instruction')
})
it('rolls to tomorrow, freezes the instant and adds elapsed minutes', () => {
  const { start } = setup(new Date(2026, 11, 20, 20))
  pick('Second dish', 'chicken')
  vi.setSystemTime(new Date(2026, 11, 21, 1))
  fireEvent.click(button('+10 min'))
  fireEvent.click(button('Cook together'))
  expect(start.mock.calls[0][0].serveAt).toBe(new Date(2026, 11, 21, 18, 40).getTime())
})
it('rejects a nonexistent local time and rechecks a past target at Start', () => {
  const { start } = setup(new Date(2026, 2, 8, 0))
  pick('Second dish', 'chicken')
  change('Serve at', '02:30')
  expect(button('Cook together').disabled).toBe(true)
  change('Serve at', '03:15')
  vi.setSystemTime(new Date(2026, 2, 8, 4))
  fireEvent.click(button('Cook together'))
  expect(start).not.toHaveBeenCalled()
})
it('distinguishes repeated local times by UTC offset', () => {
  const { start } = setup(new Date(2026, 10, 1, 0))
  pick('Second dish', 'chicken')
  change('Serve at', '01:30')
  const options = within(screen.getByLabelText('Repeated local time')).getAllByRole('option')
  expect(options[0].textContent).not.toEqual(options[1].textContent)
  change('Repeated local time', String(Date.parse('2026-11-01T01:30:00-05:00')))
  fireEvent.click(button('Cook together'))
  expect(start.mock.calls[0][0].serveAt).toBe(Date.parse('2026-11-01T06:30:00Z'))
})

function setupSteps(first: string[], second: string[], at = new Date(2026, 11, 21, 17)) {
  const withSteps = (recipe: Recipe, directions: string[]) => ({ ...recipe,
    content: 'INSTRUCTIONS\n' + directions.map((step, i) => `Step ${i + 1}\n${step}`).join('\n'),
  })
  const result = setup(at, [withSteps(recipes[1], first), withSteps(recipes[0], second)])
  pick('Second dish', 'chicken')
  return result
}

const duration = (name: string) => screen.getByLabelText<HTMLInputElement>(name)
const list = (name: string) => within(screen.getByRole('region', { name }))
const riceFirst = 'Jasmine Rice step 1 minutes'
const riceSecond = 'Jasmine Rice step 2 minutes'

it('renders missing estimates first, grouped by dish and in original step order', () => {
  setupSteps(['Rinse the rice.', 'Drain thoroughly.', 'Simmer for 20 minutes.'], ['Chop garlic.', 'Cook for 10 minutes.'])
  const dialog = screen.getByRole('dialog', { name: 'Serve together' })
  expect(within(dialog).getAllByRole('region').map(node => node.getAttribute('aria-labelledby') &&
    document.getElementById(node.getAttribute('aria-labelledby')!)?.textContent)).toEqual(['Missing estimates', 'Timed steps'])
  const riceMissing = within(list('Missing estimates').getByRole('group', { name: rice.title }))
  expect(riceMissing.getAllByRole('textbox')).toEqual([duration(riceFirst), duration(riceSecond)])
  expect(riceMissing.getByText('Rinse the rice.')).toBeTruthy()
  expect(list('Missing estimates').getByText('Chop garlic.')).toBeTruthy()
  expect(list('Timed steps').getByText('Cook for 10 minutes.')).toBeTruthy()
  expect(button('Cook together').disabled).toBe(false)
})

it('distinguishes waiting steps on clear and retains the other dish’s absolute start', () => {
  setupSteps(['Boil for 10 minutes.', 'Simmer for 20 minutes.'], ['Cook for 10 minutes.'])
  const chickenStart = list('Timed steps').getByText('Cook for 10 minutes.').closest('.cook-time-row')!.querySelector('time')!.dateTime
  change(riceSecond, '')
  expect(list('Missing estimates').getByLabelText(riceSecond)).toHaveProperty('value', '')
  expect(list('Waiting for estimates').getByLabelText(riceFirst)).toHaveProperty('value', '10')
  expect(list('Waiting for estimates').getByText('Waiting for estimate')).toBeTruthy()
  expect(list('Waiting for estimates').getByText(/Needs step 2 estimate/)).toBeTruthy()
  expect(list('Timed steps').getByText('Cook for 10 minutes.').closest('.cook-time-row')!.querySelector('time')!.dateTime).toBe(chickenStart)
  expect(screen.getAllByLabelText(riceFirst)).toHaveLength(1)
})

it('keeps the same input, focus, caret and scroll position while showing a two-digit estimate immediately', () => {
  setupSteps(['Rinse the rice.', 'Simmer for 20 minutes.'], ['Cook for 10 minutes.'])
  const dialog = screen.getByRole('dialog', { name: 'Serve together' })
  const field = duration(riceFirst)
  dialog.scrollTop = 100
  act(() => field.focus())
  change(riceFirst, '1')
  field.setSelectionRange(1, 1)
  expect(list('Missing estimates').getByLabelText(riceFirst)).toBe(field)
  expect(document.activeElement).toBe(field)
  expect(field.selectionStart).toBe(1)
  change(riceFirst, '15')
  expect(document.activeElement).toBe(field)
  expect(field.selectionStart).toBe(2)
  expect(dialog.scrollTop).toBe(100)
  const row = field.closest('.cook-time-row')!
  expect(row.querySelector('time')?.dateTime).toBe(new Date(2026, 11, 21, 17, 55).toISOString())
})

it('retains keyboard field order through a tab and regroups when focus reaches the next action', () => {
  setupSteps(['Rinse the rice.', 'Drain thoroughly.'], ['Chop garlic.'])
  const first = duration(riceFirst)
  const next = duration(riceSecond)
  act(() => first.focus())
  change(riceFirst, '15')
  fireEvent.keyDown(first, { key: 'Tab' })
  // jsdom does not execute the browser's default Tab movement.
  expect(list('Missing estimates').getAllByRole('textbox').slice(0, 2)).toEqual([first, next])
  act(() => next.focus())
  change(riceSecond, '10')
  expect(document.activeElement).toBe(next)
  expect(list('Missing estimates').getByLabelText(riceSecond)).toBe(next)
  const cancel = button('Cancel')
  act(() => cancel.focus())
  expect(document.activeElement).toBe(cancel)
  expect(list('Timed steps').getByLabelText(riceFirst)).toHaveProperty('value', '15')
  expect(list('Timed steps').getByLabelText(riceSecond)).toHaveProperty('value', '10')
})

it.each(['+10 min', 'Cook together'])('delivers pointer activation of %s after an editing blur', action => {
  const { start } = setupSteps(['Rinse the rice.'], ['Cook for 10 minutes.'])
  const field = duration(riceFirst)
  act(() => field.focus())
  change(riceFirst, '15')
  const control = button(action)
  fireEvent.pointerDown(control)
  act(() => control.focus())
  expect(list('Missing estimates').getByLabelText(riceFirst)).toBe(field)
  fireEvent.pointerUp(control)
  fireEvent.click(control)
  expect(screen.queryByRole('region', { name: 'Missing estimates' })).toBeNull()
  if (action === '+10 min') fireEvent.click(button('Cook together'))
  expect(start).toHaveBeenCalledOnce()
  expect(start.mock.calls[0][0]).toMatchObject({ ids: ['rice', 'chicken'],
    serveAt: new Date(2026, 11, 21, 18, action === '+10 min' ? 40 : 30).getTime(),
    times: [[{ minutes: 15, origin: 'manual' }], [{ minutes: 10, origin: 'instruction' }]],
  })
})

it('identifies both days for a midnight timeline and preserves Past and full timestamp text', () => {
  setupSteps(['Boil for 10 minutes.', 'Simmer for 20 minutes.'], ['Cook for 5 minutes.', 'Plate the chicken.'], new Date(2026, 11, 20, 23, 40))
  change('Serve at', '00:05')
  change('Thai Basil Chicken step 2 minutes', '0')
  const target = new Date(2026, 11, 21, 0, 5).getTime()
  const first = new Date(2026, 11, 20, 23, 35).getTime()
  expect(screen.getAllByText(formatScheduleDate(target), { exact: true })).toHaveLength(1)
  expect(list('Timed steps').getByText(formatScheduleDate(first), { exact: true })).toBeTruthy()
  expect(list('Timed steps').getByText('Serving day')).toBeTruthy()
  const earliest = list('Timed steps').getByText('Boil for 10 minutes.').closest('.cook-time-row')!
  expect(earliest.querySelector('time')?.dateTime).toBe(new Date(first).toISOString())
  expect(within(earliest as HTMLElement).getByText(formatScheduleTimestamp(first), { exact: true })).toBeTruthy()
  expect(earliest.textContent).toContain('Past')
  expect(screen.queryByRole('region', { name: 'Missing estimates' })).toBeNull()
})

it('keeps one boundary per day when an edited timed row temporarily loses its start', () => {
  setupSteps(['Boil for 40 minutes.', 'Simmer for 10 minutes.'],
    ['Cook for 30 minutes.', 'Plate the chicken.'], new Date(2026, 11, 20, 23))
  change('Serve at', '00:05')
  change('Thai Basil Chicken step 2 minutes', '0')
  const chickenFirst = 'Thai Basil Chicken step 1 minutes'
  const field = duration(chickenFirst)
  act(() => field.focus())
  change(chickenFirst, '')

  const timeline = screen.getByRole('region', { name: 'Timed steps' })
  expect(within(timeline).getByLabelText(chickenFirst)).toBe(field)
  expect(document.activeElement).toBe(field)
  expect([...timeline.querySelectorAll('.cook-schedule-day')].map(label => label.textContent))
    .toEqual([formatScheduleDate(new Date(2026, 11, 20, 23).getTime()), 'Serving day'])
  expect(within(timeline).getByText('Simmer for 10 minutes.').closest('.cook-time-row')?.querySelector('time')?.dateTime)
    .toBe(new Date(2026, 11, 20, 23, 55).toISOString())
})

it('omits waiting and timed groups when there are no valid durations', () => {
  const { start } = setupSteps(['Rinse the rice.'], ['Chop garlic.'])
  expect(list('Missing estimates').getAllByRole('textbox')).toHaveLength(2)
  expect(screen.queryByRole('region', { name: 'Waiting for estimates' })).toBeNull()
  expect(screen.queryByRole('region', { name: 'Timed steps' })).toBeNull()
  fireEvent.click(button('Cook together'))
  expect(start.mock.calls[0][0].times).toEqual([[{ minutes: null, origin: 'unknown' }], [{ minutes: null, origin: 'unknown' }]])
})

it('rejects invalid edits and preserves an explicit zero instead of clearing it', () => {
  const { start } = setupSteps(['Rinse the rice.'], ['Chop garlic.'])
  for (const value of ['-1', '1.5', '181']) {
    change(riceFirst, value)
    expect(duration(riceFirst)).toHaveProperty('value', value)
    expect(duration(riceFirst).getAttribute('aria-invalid')).toBe('true')
    expect(button('Cook together').disabled).toBe(true)
  }
  expect(start).not.toHaveBeenCalled()
  change(riceFirst, '0')
  fireEvent.click(button('Cook together'))
  expect(start.mock.calls[0][0].times[0]).toEqual([{ minutes: 0, origin: 'manual' }])
})

it('keeps the active schedule read-only and shifts serving without changing active or paused timers', async () => {
  const view = render(tree())
  fireEvent.click(await screen.findByRole('button', { name: 'Serve together' }))
  pick('Second dish', 'chicken')
  change(riceFirst, '5')
  change('Thai Basil Chicken step 4 minutes', '10')
  fireEvent.click(button('Cook together'))
  await screen.findByRole('dialog', { name: 'Cooking mode' })
  click('2 cups water')
  click('Next step')
  click('Start 20m timer')
  click(chicken.title)
  click('Step 3')
  click('Start 6m timer')
  const timer = mode().getByRole('group', { name: /Chicken · 6m/ })
  fireEvent.click(within(timer).getByRole('button', { name: 'Pause timer' }))
  const before = stored()
  click('Schedule')
  const schedule = within(screen.getByRole('dialog', { name: 'Cooking schedule' }))
  expect(schedule.queryByRole('textbox')).toBeNull()
  expect(schedule.getByRole('region', { name: 'Missing estimates' })).toBeTruthy()
  expect(schedule.getByRole('region', { name: 'Waiting for estimates' })).toBeTruthy()
  const serving = schedule.getByText(/Serve at/).querySelector('time')!
  click('+10 min')
  expect(serving.dateTime).toBe(new Date(before.serveAt + 600000).toISOString())
  expect(stored().dishes).toEqual(before.dishes)
  expect(stored().dishes.map(dish => dish.timers[0].status)).toEqual(['running', 'paused'])
  expect(mock.mark).not.toHaveBeenCalled()
  view.unmount()
})

it('connects both dishes, step AI, private notes, hidden timers, listing Resume and Finish', async () => {
  mock.metas = { chicken: { note: 'Private', overrides: { title: 'My basil chicken' } } }
  const view = await launch()
  click('2 cups water')
  click('Next step')
  click('Start 20m timer')
  click('My Basil Chicken')
  click('Step 3')
  click('Start 6m timer')
  const before = stored()
  click('Schedule')
  click('+10 min')
  expect(stored().serveAt).toBe(before.serveAt + 600000)
  expect(stored().dishes).toEqual(before.dishes)
  click('Back to cooking')
  click('Ask AI')
  fireEvent.click(button('How do I do this step?'))
  await screen.findByText('Try a fork.')
  const dialog = screen.getByRole('dialog', { name: 'Recipe assistant · Step 3 of 4' })
  const title = dialog.getAttribute('aria-labelledby')
  expect(document.getElementById(title!)?.closest('dialog')).toBe(dialog)
  const [url, request] = mock.fetch.mock.calls[0]
  expect(url).toBe('/api/recipe-assistant')
  expect(request.headers.Authorization).toBe('Bearer synthetic')
  expect(JSON.parse(request.body)).toMatchObject({ recipe: { title: 'My basil chicken' },
    messages: [{ role: 'user', content: 'I’m on step 3 of 4. How do I do this step?' }] })
  expect(request.body).not.toMatch(/Jasmine Rice|Private|2 cups water/)
  fireEvent.click(button('Save to my notes'))
  await waitFor(() => expect(mock.save).toHaveBeenCalledWith('A', 'chicken', { note: 'Private\n\nTry a fork.' }))
  escape(button('Close'))
  click('Close cooking mode')
  route('/recipes')
  view.rerender(tree('listing'))
  const href = (await screen.findByRole('link', { name: 'Resume cooking' })).getAttribute('href')
  expect(href).toBe('/recipes/chicken#resume')
  mock.id = 'chicken'
  route(href!)
  view.rerender(tree())
  await screen.findByRole('dialog', { name: 'Cooking mode' })
  expect(mode().getByText('Step 3 of 4')).toBeTruthy()
  click('Jasmine Rice')
  expect(mode().getByText('Step 2 of 3')).toBeTruthy()
  expect(stored().dishes[0].checkedIndices).toEqual([1])
  expect(mode().getAllByRole('timer')).toHaveLength(2)
  expect(sessionStorage.getItem(key)).not.toMatch(/Private|fork|water|chiles/)
  click('Finish cooking')
  click('Keep cooking')
  expect(mock.mark).not.toHaveBeenCalled()
})

it('protects double clicks and skips an unselected dish', async () => {
  await launch()
  click('Finish cooking')
  fireEvent.click(screen.getByRole('checkbox', { name: chicken.title }))
  const selectRice = screen.getByRole('checkbox', { name: rice.title })
  fireEvent.click(selectRice)
  expect(button('Mark cooked').disabled).toBe(true)
  fireEvent.click(selectRice)
  const submit = button('Mark cooked')
  fireEvent.click(submit)
  fireEvent.click(submit)
  await screen.findByText('Saved')
  expect(mock.mark).toHaveBeenCalledOnce()
  expect(mock.mark).toHaveBeenCalledWith('A', expect.objectContaining({ recipeId: 'rice', role: 'side' }))
  expect(stored().dishes[1].occurredAt).toBeNull()
})
it.each([0, 1])('locks successes and retries only failed slot %i after midnight', async slot => {
  const now = vi.spyOn(Date, 'now').mockReturnValue(new Date(2026, 11, 20, 23, 59).getTime())
  mock.mark.mockImplementation(async (_, input) => {
    if (input.recipeId === (slot ? 'chicken' : 'rice')) throw { code: slot ? 'permission-denied' : 'unavailable' }
  })
  await launch()
  click('Finish cooking')
  click('Mark cooked')
  await screen.findByText(slot ? /Permission denied/ : /Save unconfirmed/)
  expect(stored().dishes.map(d => d.saved)).toEqual([!!slot, !slot])
  const original = stored().dishes[slot].occurredAt
  expect(original).toBe(Date.now())
  now.mockReturnValue(new Date(2026, 11, 21, 0, 5).getTime())
  mock.mark.mockResolvedValue(undefined)
  click('Retry unsaved dish')
  await screen.findByText('Done')
  expect(mock.mark.mock.calls.map(([uid, submission]) => [uid, submission.recipeId, submission.occurredAt.getTime()]))
    .toEqual([['A', 'rice', original], ['A', 'chicken', original], ['A', slot ? 'chicken' : 'rice', original]])
  expect(stored().dishes.every(d => d.saved)).toBe(true)
})

it('states complete, partial and unsaved outcomes distinctly and keeps the actions beside them', async () => {
  mock.mark.mockRejectedValue({ code: 'permission-denied' })
  await launch()
  click('Finish cooking')
  const sheet = screen.getByRole('dialog', { name: 'Dinner’s ready' })
  expect(sheet.querySelector('.cook-outcome')).toBeNull()
  click('Mark cooked')
  await screen.findByText('Nothing saved yet.')
  expect(sheet.querySelector('.cook-outcome')!.getAttribute('data-outcome')).toBe('unsaved')
  mock.mark.mockImplementation(async (_, input) => { if (input.recipeId === 'chicken') throw new Error('offline') })
  click('Mark cooked')
  await screen.findByText('1 of 2 dishes saved. The other is not saved yet.')
  expect(sheet.querySelector('.cook-outcome')!.getAttribute('data-outcome')).toBe('partial')
  const retry = button('Retry unsaved dish')
  expect(sheet.querySelector('.cook-sheet-body')!.contains(retry)).toBe(false)
  expect(sheet.querySelector('.cook-actions')!.contains(retry)).toBe(true)
  expect(retry.getAttribute('aria-describedby')).toBe(sheet.querySelector('.cook-outcome')!.id)
  mock.mark.mockResolvedValue(undefined)
  click('Retry unsaved dish')
  await screen.findByText('Both dishes saved.')
  expect(sheet.querySelector('.cook-outcome')!.getAttribute('data-outcome')).toBe('complete')
  expect(button('Done').getAttribute('aria-describedby')).toBe(sheet.querySelector('.cook-outcome')!.id)
})
it('ties each dish’s failure to its own checkbox and returns focus to retry', async () => {
  mock.mark.mockImplementation(async (_, input) => { if (input.recipeId === 'rice') throw { code: 'permission-denied' } })
  await launch()
  click('Finish cooking')
  click('Mark cooked')
  const alert = await screen.findByRole('alert')
  expect(alert.textContent).toMatch(/Permission denied/)
  const failed = screen.getByRole<HTMLInputElement>('checkbox', { name: rice.title })
  expect(failed.getAttribute('aria-describedby')).toBe(alert.id)
  expect(failed.getAttribute('aria-invalid')).toBe('true')
  expect(screen.getByRole('checkbox', { name: chicken.title }).closest('fieldset')!.disabled).toBe(true)
  await waitFor(() => expect(document.activeElement).toBe(button('Retry unsaved dish')))
  // The sheet stays open with recovery information until the cook chooses to leave.
  expect(screen.getByRole('dialog', { name: 'Dinner’s ready' })).toBeTruthy()
  expect(screen.getByText('Saved')).toBeTruthy()
})
it('keeps every dish’s countdown, name and controls in the tray while titles are long', async () => {
  const original = recipes.map(row => ({ ...row }))
  const long = ' with a very long descriptive title that keeps going and going'.repeat(3)
  recipes[0] = { ...recipes[0], title: chicken.title + long } as Recipe
  recipes[1] = { ...recipes[1], title: rice.title + long } as Recipe
  try {
    await launch()
    click('Next step')
    click('Start 20m timer')
    click(chicken.title + ' with a Very Long Descriptive Title That Keeps Going and Going'.repeat(3))
    click('Step 3')
    click('Start 6m timer')
    const tray = mode().getByRole('group', { name: 'Timers, 2' })
    expect(screen.getByRole('dialog', { name: 'Cooking mode' }).querySelector('.cook-scroll')!.contains(tray)).toBe(false)
    const rows = within(tray).getAllByRole('group')
    expect(rows.map(row => row.getAttribute('aria-label'))).toEqual([
      expect.stringMatching(/^Dish 1 · Jasmine Rice with a Very Long.* · 20m$/),
      expect.stringMatching(/^Dish 2 · Thai Basil Chicken with a Very Long.* · 6m$/),
    ])
    for (const row of rows) {
      expect(within(row).getByRole('timer').textContent).toMatch(/^\d+:\d\d$/)
      expect(within(row).getByRole('button', { name: 'Pause timer' })).toBeTruthy()
      expect(within(row).getByRole('button', { name: 'Cancel timer' })).toBeTruthy()
    }
    expect(within(rows[0]).getByText('Dish 1 · 20m')).toBeTruthy()
    expect(within(rows[1]).getByText('Dish 2 · 6m')).toBeTruthy()
    // Dismissing one dish’s timer leaves the other dish’s identity and state intact.
    fireEvent.click(within(rows[0]).getByRole('button', { name: 'Cancel timer' }))
    expect(stored().dishes.map(d => d.timers.length)).toEqual([0, 1])
    expect(within(mode().getByRole('group', { name: 'Timers, 1' })).getByText('Dish 2 · 6m')).toBeTruthy()
  } finally { recipes.splice(0, 2, ...original as Recipe[]) }
})
it('uses initial submission wording for a dish previously omitted from review', async () => {
  const instant = new Date(2026, 11, 21, 17).getTime()
  vi.spyOn(Date, 'now').mockReturnValue(instant)
  await launch()
  click('Finish cooking')
  const omitted = () => screen.getByRole<HTMLInputElement>('checkbox', { name: chicken.title })
  fireEvent.click(omitted())
  click('Mark cooked')
  await screen.findByText('Saved')
  expect(omitted().checked).toBe(false)
  expect(stored().dishes[1].occurredAt).toBeNull()
  expect(screen.queryByRole('button', { name: 'Retry unsaved dish' })).toBeNull()
  expect(screen.queryByText(/Save unconfirmed/)).toBeNull()
  fireEvent.click(omitted())
  click('Mark cooked')
  await screen.findByRole('button', { name: 'Done' })
  expect(mock.mark.mock.calls.map(([uid, submission]) => [uid, submission.recipeId, submission.occurredAt.getTime()]))
    .toEqual([['A', 'rice', instant], ['A', 'chicken', instant]])
})

it('shows Saving during an explicit retry and locks out repeated retry clicks', async () => {
  const instant = new Date(2026, 11, 21, 17).getTime()
  vi.spyOn(Date, 'now').mockReturnValue(instant)
  mock.mark.mockRejectedValueOnce({ code: 'permission-denied' })
  await launch()
  click('Finish cooking')
  expect(mock.mark).not.toHaveBeenCalled()
  click('Mark cooked')
  await screen.findByText(/Permission denied/)
  const pending = deferred<void>()
  mock.mark.mockReturnValueOnce(pending.promise)
  const retry = button('Retry unsaved dish')
  fireEvent.click(retry)
  fireEvent.click(retry)
  expect(button('Saving…').disabled).toBe(true)
  await waitFor(() => expect(mock.mark).toHaveBeenCalledTimes(3))
  await act(async () => pending.resolve())
  expect(button('Done').disabled).toBe(false)
  expect(mock.mark.mock.calls.map(([uid, submission]) => [uid, submission.recipeId, submission.occurredAt.getTime()]))
    .toEqual([['A', 'rice', instant], ['A', 'chicken', instant], ['A', 'rice', instant]])
})

it('stops between writes on account retirement, even through A → B → A', async () => {
  const task = deferred<void>()
  mock.mark.mockReturnValueOnce(task.promise)
  const view = await launch()
  click('Finish cooking')
  click('Mark cooked')
  await waitFor(() => expect(mock.mark).toHaveBeenCalledOnce())
  mock.uid = 'B'
  view.rerender(tree())
  mock.uid = 'A'
  view.rerender(tree())
  await act(async () => task.resolve())
  expect(mock.mark.mock.calls.map(([uid, submission]) => [uid, submission.recipeId])).toEqual([['A', 'rice']])
  expect(state.session).toBeNull()
})
it('withholds both dishes after an effective content change', async () => {
  const view = await launch()
  mock.metas.rice = { overrides: { content: 'INSTRUCTIONS\nStep 1\nNew recipe.' } }
  view.rerender(tree())
  await screen.findByText(/The recipe changed/)
  expect(screen.queryByRole('dialog', { name: 'Cooking mode' })).toBeNull()
  expect(stored().dishes).toHaveLength(2)
  expect(mock.mark).not.toHaveBeenCalled()
})
it('blocks a denied read before replacement and keeps the old session', async () => {
  await launch()
  click('Close cooking mode')
  const old = stored()
  fireEvent.click(button('Serve together'))
  pick('Second dish', 'chicken')
  fireEvent.click(button('Cook together'))
  fireEvent.click(button('Cancel'))
  expect(stored()).toEqual(old)
  mock.meta.mockRejectedValueOnce({ code: 'permission-denied' })
  fireEvent.click(button('Resume cooking'))
  await screen.findByText(/Permission denied for a dish/)
  expect(stored()).toEqual(old)
})
it('keeps guest pairs local and never offers authenticated writes', async () => {
  mock.uid = ''
  await launch()
  click('Finish cooking')
  expect(screen.queryByText('Mark cooked')).toBeNull()
  click('End without saving remaining dishes')
  expect(sessionStorage.getItem(key)).toBeNull()
  expect(mock.meta).not.toHaveBeenCalled()
  expect(mock.mark).not.toHaveBeenCalled()
})
it('retains live switching with failed tab storage', async () => {
  vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new Error('blocked') })
  await launch()
  click(chicken.title)
  expect(mode().getByText(/Memory only/)).toBeTruthy()
  expect(sessionStorage.getItem(key)).toBeNull()
})

it('expires simultaneous hidden timers once, keeps paused time through reload and dismisses by dish', async () => {
  const now = vi.spyOn(Date, 'now').mockReturnValue(new Date(2026, 11, 20, 16).getTime())
  const view = await launch()
  for (const name of [rice.title, chicken.title]) {
    click(name)
    click('Custom timer')
    change('Timer name', 'Rest')
    change('Minutes', '1')
    click('Start timer')
  }
  click('Step 3')
  click('Start 6m timer')
  const group = mode().getByRole('group', { name: /Chicken · 6m/ })
  fireEvent.click(within(group).getByRole('button', { name: 'Pause timer' }))
  click('Close cooking mode')
  now.mockReturnValue(Date.now() + 60001)
  act(() => { document.dispatchEvent(new Event('visibilitychange')); window.dispatchEvent(new Event('focus')) })
  expect(mock.vibration).toHaveBeenCalledTimes(2)
  expect(stored().dishes[1].timers.map(t => t.status)).toEqual(['finished', 'paused'])
  view.unmount()
  route('/recipes/rice#resume')
  render(tree())
  await screen.findByRole('dialog', { name: 'Cooking mode' })
  expect(mode().getByText('Step 1 of 3')).toBeTruthy()
  expect(stored().dishes[1].timers[1].remainingMs).toBe(360000)
  const first = mode().getByRole('group', { name: /Rice · Rest/ })
  fireEvent.click(within(first).getByRole('button', { name: 'Dismiss timer' }))
  expect(stored().dishes[0].timers).toEqual([])
  expect(stored().dishes[1].timers).toHaveLength(2)
  expect(mock.vibration).toHaveBeenCalledTimes(2)
})

it('never dispatches a stale submit after ending during validation', async () => {
  await launch()
  const request = deferred<Recipe>()
  mock.get.mockReturnValueOnce(request.promise)
  click('Finish cooking')
  click('Mark cooked')
  act(() => state.end(stored().sessionId))
  await act(async () => request.resolve(recipes[1]))
  expect(mock.mark).not.toHaveBeenCalled()
  expect(state.session).toBeNull()
})

it('restores an uncertain occurrence without replaying the request', async () => {
  const view = await launch()
  mock.mark.mockRejectedValueOnce(new Error('No acknowledgement'))
  click('Finish cooking')
  click('Mark cooked')
  await screen.findByText(/Save unconfirmed/)
  const original = stored().dishes[0].occurredAt
  view.unmount()
  route('/recipes/rice#resume')
  render(tree())
  await screen.findByRole('dialog', { name: 'Cooking mode' })
  click('Finish cooking')
  expect(mock.mark).toHaveBeenCalledTimes(2)
  expect(screen.getByText(`Save unconfirmed. Retry for ${formatScheduleTimestamp(original!)}.`)).toBeTruthy()
  expect(button('Retry unsaved dish').disabled).toBe(false)
  click('Retry unsaved dish')
  await screen.findByText('Done')
  expect(mock.mark.mock.calls.map(([uid, submission]) => [uid, submission.recipeId]))
    .toEqual([['A', 'rice'], ['A', 'chicken'], ['A', 'rice']])
  expect(mock.mark.mock.calls[2][1].occurredAt.getTime()).toBe(original)
})

it('retains a separate unsent question for each dish', async () => {
  await launch()
  click('Ask AI')
  const field = 'Ask the recipe assistant'
  const input = () => within(screen.getByRole('dialog', { name: /Recipe assistant/ })).getByLabelText<HTMLInputElement>(field)
  fireEvent.change(input(), { target: { value: 'Rice question' } })
  escape(button('Close'))
  click(chicken.title)
  click('Ask AI')
  expect(input().value).toBe('')
  escape(button('Close'))
  click(rice.title)
  click('Ask AI')
  expect(input().value).toBe('Rice question')
  expect(mock.fetch).not.toHaveBeenCalled()
})

it('discards an assistant response after switching dishes', async () => {
  const pending = deferred<Response>()
  mock.fetch.mockReturnValueOnce(pending.promise)
  await launch()
  click('Ask AI')
  fireEvent.click(button('How do I do this step?'))
  await waitFor(() => expect(mock.fetch).toHaveBeenCalledOnce())
  escape(button('Close'))
  click(chicken.title)
  await act(async () => pending.resolve(Response.json({ reply: 'Stale rice reply' })))
  click('Ask AI')
  expect(screen.queryByText('Stale rice reply')).toBeNull()
  expect(mock.fetch.mock.calls[0][1].signal.aborted).toBe(true)
})

it('offers Serve together beside Start cooking with a hint that distinguishes the two', async () => {
  render(tree())
  await waitFor(() => expect(button('Start cooking').disabled).toBe(false))
  const start = button('Start cooking'), serve = button('Serve together')
  expect(serve.parentElement).toBe(start.parentElement)
  expect(serve.getAttribute('aria-haspopup')).toBe('dialog')
  const hint = document.getElementById(serve.getAttribute('aria-describedby')!)!
  expect(hint.textContent).toContain('Cooking two dishes for one meal?')
  expect(hint.textContent).toContain('Start cooking is for this recipe alone')
  fireEvent.click(serve)
  expect(screen.getByRole('dialog', { name: 'Serve together' })).toBeTruthy()
})

it('stops explaining the choice once this recipe is already being cooked', async () => {
  render(tree())
  await waitFor(() => expect(button('Start cooking').disabled).toBe(false))
  fireEvent.click(button('Start cooking'))
  click('Close cooking mode')
  await waitFor(() => expect(screen.queryByText(/Cooking two dishes for one meal/)).toBeNull())
  expect(button('Serve together').hasAttribute('aria-describedby')).toBe(false)
})

it('replaces an existing single only on confirmation', async () => {
  render(tree())
  await waitFor(() => expect(button('Start cooking').disabled).toBe(false))
  fireEvent.click(button('Start cooking'))
  click('Close cooking mode')
  const old = state.session
  fireEvent.click(button('Serve together'))
  pick('Second dish', 'chicken')
  fireEvent.click(button('Cook together'))
  expect(state.session).toEqual(old)
  fireEvent.click(button('End & start new'))
  await screen.findByRole('dialog', { name: 'Cooking mode' })
  expect(state.session?.version).toBe(2)
  expect(mock.mark).not.toHaveBeenCalled()
})

describe('disposable Firestore transaction readback', () => {
  let emulator: Awaited<ReturnType<typeof startFirestoreEmulator>>
  beforeAll(async () => {
    const projectId = 'demo-mea-serve-together'
    emulator = await startFirestoreEmulator(projectId)
    mock.db = getFirestore(initializeApp({ projectId }, 'serve-together'))
    connectFirestoreEmulator(mock.db, '127.0.0.1', emulator.port)
  }, 45_000)
  afterAll(async () => {
    try {
      if (mock.db) {
        const app = mock.db.app
        await terminate(mock.db)
        await deleteApp(app)
      }
    } finally { await emulator?.stop() }
  }, 15_000)
  it('reads two marks in one preserved plan, including a duplicate retry', async () => {
    const actual = await vi.importActual<typeof import('@/lib/cookEvents')>('@/lib/cookEvents')
    mock.mark.mockImplementation(actual.logCookEvent)
    const weekID = weekIDFromDate(new Date())
    const plans = collection(mock.db!, 'users/A/pantry/root/weekPlans')
    const logs = collection(mock.db!, 'users/A/nutrition/root/log')
    const plannedRecipeIDs = ['legacy', { recipeID: 'rice', day: null, role: 'side' }]
    await setDoc(doc(plans, weekID), { weekID, plannedRecipeIDs, cookedRecipeIDs: ['legacy'] })
    const original = recipes.slice()
    try {
      for (const [i, recipe] of original.entries()) recipes[i] = { ...recipe, servings: 4 }
      mock.metas = { rice: { overrides: { servings: 2 } as RecipeMeta['overrides'] } }
      await launch()
      click('Finish cooking')
      expect((await getDocsFromServer(logs)).empty).toBe(true)
      click('Mark cooked')
      // Two real emulator transactions: allow for load when the whole suite runs in parallel.
      await screen.findByText('Done', undefined, { timeout: 8000 })
      expect(mock.mark).toHaveBeenCalledTimes(2)
      await actual.logCookEvent('A', mock.mark.mock.calls[0][1])
      expect((await getDocsFromServer(logs)).empty).toBe(true)
      const plan = (await getDocsFromServer(plans)).docs[0]
      expect(plan.id).toBe(weekID)
      expect(plan.data()).toMatchObject({ plannedRecipeIDs: [...plannedRecipeIDs, { recipeID: 'chicken', day: null, role: 'main' }],
        cookedRecipeIDs: ['legacy', 'rice', 'chicken'] })
    } finally { recipes.splice(0, 2, ...original) }
  })
})

it('uses one reviewed local day even when dish one acknowledges after midnight', async () => {
  const date = new Date(2026, 11, 20, 23, 59).getTime()
  const now = vi.spyOn(Date, 'now').mockReturnValue(date)
  mock.mark.mockImplementationOnce(async () => { now.mockReturnValue(date + 120000) })
  await launch()
  click('Finish cooking')
  click('Mark cooked')
  await screen.findByText('Done')
  expect(stored().dishes.map(d => d.occurredAt)).toEqual([date, date])
})

it('never restores a pair through denied metadata reads on reload', async () => {
  const view = await launch()
  const old = stored()
  view.unmount()
  mock.meta.mockRejectedValue({ code: 'permission-denied' })
  route('/recipes/rice#resume')
  render(tree())
  await screen.findByText(/Permission denied for a dish/)
  expect(screen.queryByRole('dialog', { name: 'Cooking mode' })).toBeNull()
  expect(stored()).toEqual(old)
  expect(mock.mark).not.toHaveBeenCalled()
})

it('keeps a pair without Web Crypto out of storage until close', async () => {
  vi.stubGlobal('crypto', {})
  await launch()
  expect(sessionStorage.getItem(key)).toBeNull()
  click('Next step')
  click('Start 20m timer')
  expect(sessionStorage.getItem(key)).toBeNull()
  click('Close cooking mode')
  expect(state.session).toBeNull()
})

it('checks the other dish again before a confirmed write', async () => {
  await launch()
  mock.meta.mockImplementation(async (_, id) => id === 'chicken' ?
    { overrides: { content: 'INSTRUCTIONS\nStep 1\nDifferent.' } } : null)
  click('Finish cooking')
  click('Mark cooked')
  await waitFor(() => expect(screen.getAllByText(/Couldn’t verify both recipes/)).toHaveLength(2))
  expect(mock.mark).not.toHaveBeenCalled()
  expect(stored().dishes.every(d => d.occurredAt === null)).toBe(true)
})
