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
import { computeCookingMappingSourceHash } from '@/lib/cookingStepMapping'
import { parseRecipeContent } from '@/lib/recipes'
import type { CookingSession } from '@/lib/cookingSession'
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
const mock = vi.hoisted(() => ({
  id: 'rice', uid: 'A', loading: false, metas: {} as Record<string, RecipeMeta>,
  push: vi.fn(), get: vi.fn(), token: vi.fn(), mark: vi.fn(), fetch: vi.fn(), save: vi.fn(),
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
  recipes: mock.missing ? [] : [rice], metas: mock.metas, metasLoading: mock.pending, metasError: mock.error,
  favorites: new Set(), wantToTry: new Set(), isFavorite: () => false, isWantToTry: () => false,
  refetchCookingHistory: vi.fn(), refetchRecipes: vi.fn(), refetchMetas: vi.fn(),
}) }))
vi.mock('@/lib/recipes', async original => ({
  ...await original<typeof import('@/lib/recipes')>(), getRecipeById: mock.get,
}))
vi.mock('@/lib/consumptionLog', () => ({ logCookEvent: mock.mark }))
vi.mock('@/lib/userdata', async original => ({
  ...await original<typeof import('@/lib/userdata')>(), saveRecipeMeta: mock.save,
  subscribeWeekPlan: vi.fn(() => vi.fn()),
}))
vi.mock('@/components/NutritionSection', () => ({ default: () => null }))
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
const stored = (): CookingSession => JSON.parse(sessionStorage.getItem(key)!)
const button = (name: string) => screen.getByRole<HTMLButtonElement>('button', { name })
const mode = () => within(screen.getByRole('dialog', { name: 'Cooking mode' }))
const click = (name: string) => fireEvent.click(mode().getByRole('button', { name }))
const escape = (element: HTMLElement) => fireEvent.keyDown(element, { key: 'Escape' })
const route = (url: string) => history.replaceState({ retained: true }, '', url)
async function start() {
  const view = render(tree())
  await waitFor(() => expect(button('Start cooking').disabled).toBe(false))
  fireEvent.click(button('Start cooking'))
  expect(mode().getByText('Step 1 of 3')).toBeTruthy()
  return view
}
async function seed(changes: Partial<CookingSession> = {}) {
  const { ingredients, instructions } = parseRecipeContent(rice.content)
  const session: CookingSession = {
    version: 1, sessionId: 'old', ownerUid: 'A', recipeId: 'rice',
    sourceHash: await computeCookingMappingSourceHash(ingredients, instructions),
    checkedIndices: [1], largeText: true, stepIndex: 1, timers: [], updatedAt: Date.now(), ...changes,
  }
  sessionStorage.setItem(key, JSON.stringify(session))
  return session
}
function deferred<T>() {
  let resolve!: (value: T) => void
  const promise = new Promise<T>(done => { resolve = done })
  return { promise, resolve }
}
beforeEach(() => {
  route('/recipes/rice')
  Object.assign(mock, { uid: 'A', id: 'rice', loading: false, metas: {}, error: '', pending: false, missing: false })
  mock.get.mockImplementation(async id => ({ ...rice, id, title: id === 'rice' ? rice.title : 'Another rice' }))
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

it('connects detail, a step, original checks, timer, Ask, Hide, My recipes, Resume and one confirmed cook', async () => {
  const view = await start()
  click('Next step')
  click('2 cups water')
  click('Change text size')
  click('Start 20m timer')
  const ask = mode().getByRole('button', { name: 'Ask AI' })
  fireEvent.click(ask)
  expect(mock.fetch).not.toHaveBeenCalled()
  fireEvent.click(button('How do I know when it’s done?'))
  await screen.findByText('Try a fork.')
  const [url, request] = mock.fetch.mock.calls[0]
  expect(url).toBe('/api/recipe-assistant')
  expect(request.headers.Authorization).toBe('Bearer synthetic')
  const { ingredients, instructions } = parseRecipeContent(rice.content)
  expect(JSON.parse(request.body)).toEqual({
    recipe: { title: rice.title, cuisine: rice.cuisine, category: rice.category, ingredients, instructions },
    messages: [{ role: 'user', content: 'I’m on step 2 of 3. How do I know when it’s done?' }],
  })
  escape(button('Close'))
  expect(document.activeElement).toBe(ask)
  expect(stored()).toMatchObject({ stepIndex: 1, checkedIndices: [1], largeText: true, timers: [{ totalSeconds: 1200 }] })
  expect(sessionStorage.getItem(key)).not.toMatch(/Try a fork|synthetic|cups water|Cover and simmer/)
  click('Close cooking mode')
  route('/recipes')
  view.rerender(tree('listing'))
  const link = await screen.findByRole('link', { name: 'Resume cooking' })
  expect(link.getAttribute('href')).toBe('/recipes/rice#resume')
  expect(screen.getByText('Step 2 of 3')).toBeTruthy()
  route('/recipes/rice?from=home#resume')
  view.rerender(tree())
  await screen.findByLabelText('Close cooking mode')
  expect(location.hash).toBe('')
  expect(location.search).toBe('?from=home')
  expect(history.state.retained).toBe(true)
  expect(mode().getByRole('button', { name: '2 cups water' }).getAttribute('aria-pressed')).toBe('true')
  click('Step 3')
  click('Finish')
  fireEvent.click(button('Keep cooking'))
  expect(mock.mark).not.toHaveBeenCalled()
  click('Finish')
  fireEvent.change(screen.getByLabelText('Servings eaten'), { target: { value: '1.5' } })
  fireEvent.click(button('Mark cooked'))
  await waitFor(() => expect(state.session).toBeNull())
  expect(mock.mark).toHaveBeenCalledOnce()
  expect(mock.mark).toHaveBeenCalledWith('A', expect.objectContaining({ recipeId: 'rice', servingsEaten: 1.5, occurredAt: expect.any(Date) }))
  expect(mock.fetch).toHaveBeenCalledOnce()
  expect(mock.save).not.toHaveBeenCalled()
  expect(sessionStorage.getItem(key)).toBeNull()
})

it('accepts one matching start and rejects stale start, update and end synchronously', async () => {
  const old = await seed()
  render(tree('provider'))
  const next = { ...old, sessionId: 'new' }
  act(() => {
    expect(state.start({ ...next, ownerUid: 'B' }, 'old')).toBe(false)
    expect(state.start(next, 'old')).toBe(true)
    expect(state.start({ ...next, sessionId: 'third' }, 'old')).toBe(false)
    state.update('old', () => old)
    state.end('old')
    state.update('new', value => ({ ...value, recipeId: 'other' }))
  })
  expect(stored()).toEqual(next)
})
it('keeps initial loading and StrictMode replay separate from observed logout', async () => {
  const saved = await seed()
  mock.loading = true
  const view = render(tree('provider'))
  expect(state.ready).toBe(false)
  expect(stored()).toEqual(saved)
  mock.loading = false
  view.rerender(tree('provider'))
  expect(state.session).toEqual(saved)
  mock.uid = ''
  view.rerender(tree('provider'))
  expect(state.session).toBeNull()
  expect(stored()).toBeNull()
})
it('retires live functions through A to B to A and unmount', async () => {
  const saved = await seed()
  const view = render(tree('provider'))
  const previous = state
  mock.uid = 'B'
  view.rerender(tree('provider'))
  expect(state.session).toBeNull()
  mock.uid = 'A'
  view.rerender(tree('provider'))
  expect(previous.start(saved, null)).toBe(false)
  expect(state.session).toBeNull()
  view.unmount()
  expect(state.start(saved, null)).toBe(false)
})
it('preserves progress through blocked writes and removes the stale saved copy', async () => {
  const saved = await seed()
  vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new Error('quota') })
  render(tree('provider'))
  act(() => state.update(saved.sessionId, s => ({ ...s, stepIndex: 2 })))
  expect(state.storageAvailable).toBe(false)
  expect(state.session?.version === 1 && state.session.stepIndex).toBe(2)
  expect(stored()).toBeNull()
})
it('keeps working in memory without readable storage', async () => {
  vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => { throw new Error('blocked') })
  vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new Error('blocked') })
  await start()
  click('Next step')
  click('Close cooking mode')
  fireEvent.click(button('Resume cooking'))
  expect(mode().getByText('Step 2 of 3')).toBeTruthy()
  expect(mode().getByText(/Memory only/)).toBeTruthy()
})
it('keeps guests local through Ask, timer and finish', async () => {
  mock.uid = ''
  await start()
  click('Ask AI')
  expect(screen.getByText('Sign in to ask about this recipe.')).toBeTruthy()
  fireEvent.click(button('Close'))
  click('Next step')
  click('Start 20m timer')
  click('Finish cooking')
  fireEvent.click(button('Finish without saving'))
  expect(mock.fetch).not.toHaveBeenCalled()
  expect(mock.mark).not.toHaveBeenCalled()
  expect(stored()).toBeNull()
})
it.each(['cook', 'resume', 'invalid resume'])('handles a %s fragment on an already mounted detail', async action => {
  const old = action === 'resume' ? await seed() : null
  render(tree())
  const trigger = old ? 'Resume cooking' : 'Start cooking'
  await waitFor(() => expect(button(trigger).disabled).toBe(false))

  route('/recipes/rice?from=plan#ingredients')
  fireEvent(window, new HashChangeEvent('hashchange'))
  expect(location.hash).toBe('#ingredients')
  route('/recipes/rice?from=plan#' + (action === 'cook' ? 'cook' : 'resume'))
  fireEvent(window, new HashChangeEvent('hashchange'))
  expect(location.hash).toBe('')
  expect(location.search).toBe('?from=plan')
  expect(history.state).toEqual({ retained: true })
  if (action === 'invalid resume') {
    expect(await screen.findByText(/can’t be resumed/)).toBeTruthy()
    expect(stored()).toBeNull()
  } else {
    const close = await screen.findByLabelText('Close cooking mode')
    if (old) expect(stored()).toEqual(old)
    else expect(stored().recipeId).toBe('rice')
    escape(close)
    fireEvent(window, new HashChangeEvent('hashchange'))
  }
  expect(screen.queryByLabelText('Close cooking mode')).toBeNull()
  expect(mock.mark).not.toHaveBeenCalled()
  expect(mock.fetch).not.toHaveBeenCalled()
})

it('rejects an invalid Resume without starting and consumes the fragment once', async () => {
  route('/recipes/rice#resume')
  render(tree())
  await screen.findByText(/can’t be resumed/)
  expect(location.hash).toBe('')
  expect(stored()).toBeNull()
  expect(screen.queryByLabelText('Close cooking mode')).toBeNull()
})
it('recovers once on reload and Back does not replay a consumed intent', async () => {
  await seed()
  route('/recipes/rice#resume')
  const view = render(tree())
  const close = await screen.findByLabelText('Close cooking mode')
  expect(mode().getByText('Step 2 of 3')).toBeTruthy()
  escape(close)
  view.unmount()
  render(tree())
  await screen.findByRole('button', { name: 'Resume cooking' })
  expect(screen.queryByLabelText('Close cooking mode')).toBeNull()
  expect(mock.fetch).not.toHaveBeenCalled()
})
it.each(['content', 'step', 'header', 'index'])('requires explicit restart after a changed %s', async reason => {
  const old = await seed(reason === 'step' ? { stepIndex: 3 } : reason === 'index' ? { checkedIndices: [3] } : {})
  if (reason === 'content') mock.metas = { rice: { overrides: { content: rice.content.replace('water', 'stock') } } }
  if (reason === 'header') {
    const content = rice.content.replace('2 cups water', 'For the sauce:')
    mock.metas = { rice: { overrides: { content } } }
    const parsed = parseRecipeContent(content)
    old.sourceHash = await computeCookingMappingSourceHash(parsed.ingredients, parsed.instructions)
    await seed(old)
  }
  route('/recipes/rice#resume')
  render(tree())
  await screen.findByText(/The recipe changed/)
  expect(stored()).toEqual(old)
  fireEvent.click(button('Restart cooking'))
  fireEvent.click(button('End & start new'))
  expect(stored().sessionId).not.toBe('old')
  expect(stored().checkedIndices).toEqual([])
  expect(stored().stepIndex).toBe(0)
})
it('keeps a read failure and a missing recipe recoverable with explicit End', async () => {
  const old = await seed()
  mock.get.mockRejectedValue(new Error('offline'))
  render(tree())
  await screen.findByText(/Couldn’t load this recipe/)
  expect(stored()).toEqual(old)
  mock.get.mockResolvedValue(null)
  fireEvent.click(button('Retry'))
  await screen.findByText('Recipe not found')
  fireEvent.click(button('End session'))
  fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'End session' }))
  expect(stored()).toBeNull()
  expect(mock.mark).not.toHaveBeenCalled()
})
it('suspends recovery during metadata loading or denial and retries after recovery', async () => {
  const old = await seed()
  mock.pending = true
  route('/recipes/rice#resume')
  const view = render(tree())
  await screen.findByText(/Progress kept/)
  mock.pending = false
  mock.error = 'offline'
  view.rerender(tree())
  expect(stored()).toEqual(old)
  expect(screen.queryByLabelText('Close cooking mode')).toBeNull()
  mock.error = ''
  view.rerender(tree())
  await screen.findByLabelText('Close cooking mode')
  expect(mode().getByText('Step 2 of 3')).toBeTruthy()
})
it('preserves cancel, encodes Resume instead and replaces only on confirmation', async () => {
  const old = await seed({ recipeId: 'A & B' })
  route('/recipes/rice#cook')
  render(tree())
  await screen.findByRole('dialog', { name: 'Replace this session?' })
  fireEvent.click(button('Cancel'))
  expect(stored()).toEqual(old)
  fireEvent.click(button('Start cooking'))
  fireEvent.click(button('Resume instead'))
  expect(mock.push).toHaveBeenCalledWith('/recipes/A%20%26%20B#resume')
  expect(stored()).toEqual(old)
  fireEvent.click(button('Start cooking'))
  fireEvent.click(button('End & start new'))
  expect(stored().recipeId).toBe('rice')
  expect(mock.mark).not.toHaveBeenCalled()
})
it('resumes the same verified #cook without resetting checks', async () => {
  const old = await seed()
  route('/recipes/rice#cook')
  render(tree())
  await screen.findByLabelText('Close cooking mode')
  expect(stored()).toEqual(old)
})

it('uses the original occurrence through a failed save and retry across Monday', async () => {
  mock.mark.mockRejectedValueOnce(new Error('offline'))
  await start()
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date('2026-12-20T23:59:59'))
  click('Finish cooking')
  const input = screen.getByLabelText('Servings eaten')
  for (const value of ['', '0', '-1']) {
    fireEvent.change(input, { target: { value } })
    expect(button('Mark cooked').disabled).toBe(true)
  }
  fireEvent.change(input, { target: { value: '2' } })
  fireEvent.click(button('Mark cooked'))
  await screen.findByText(/Couldn’t save/)
  const id = stored().sessionId
  vi.setSystemTime(new Date('2026-12-21T00:00:01'))
  fireEvent.click(button('Mark cooked'))
  await waitFor(() => expect(state.session).toBeNull())
  expect(id).toBeTruthy()
  const dates = mock.mark.mock.calls.map(([, params]) => params.occurredAt.getDate())
  expect(dates).toEqual([20, 20])
})
it('keeps the active session after missing nutrition without implying a successful mark', async () => {
  mock.mark.mockRejectedValueOnce({ code: 'cook-event-nutrition-unavailable' })
  await start()
  click('Finish cooking')
  fireEvent.click(button('Mark cooked'))
  await screen.findByText(/Nutrition is unavailable/)
  expect(stored()).toBeTruthy()
  fireEvent.click(button('Finish without saving'))
  expect(mock.mark).toHaveBeenCalledOnce()
  expect(stored()).toBeNull()
})
it('ignores a stale success after replacement and consumes Escape while saving', async () => {
  const pending = deferred<void>()
  mock.mark.mockReturnValueOnce(pending.promise)
  await start()
  click('Finish cooking')
  fireEvent.click(button('Mark cooked'))
  escape(button('Saving…'))
  expect(button('Keep cooking').disabled).toBe(true)
  const previous = stored()
  act(() => { state.start({ ...previous, sessionId: 'other', recipeId: 'soup' }, previous.sessionId) })
  await act(async () => pending.resolve())
  expect(stored().sessionId).toBe('other')
})
it('retries the original contextual question and binds a follow-up to the new step', async () => {
  mock.fetch.mockResolvedValueOnce(new Response('', { status: 429 }))
  await start()
  click('Ask AI')
  fireEvent.click(button('How do I do this step?'))
  await screen.findByText(/Too many requests/)
  fireEvent.click(button('Retry'))
  await screen.findByText('Try a fork.')
  expect(mock.fetch.mock.calls[0][1].body).toBe(mock.fetch.mock.calls[1][1].body)
  fireEvent.click(button('Close'))
  click('Next step')
  click('Ask AI')
  fireEvent.change(screen.getByLabelText('Ask the recipe assistant'), { target: { value: 'Why?' } })
  fireEvent.click(button('Send'))
  await waitFor(() => expect(mock.fetch).toHaveBeenCalledTimes(3))
  expect(JSON.parse(mock.fetch.mock.calls[2][1].body).messages.map((turn: { content: string }) => turn.content))
    .toEqual(['I’m on step 1 of 3. How do I do this step?', 'Try a fork.', 'I’m on step 2 of 3. Why?'])
})
it('counts context in AI message bounds before token acquisition', async () => {
  await start()
  click('Ask AI')
  fireEvent.change(screen.getByLabelText('Ask the recipe assistant'), { target: { value: 'x'.repeat(7999) } })
  fireEvent.click(button('Send'))
  expect(screen.getByText(/8,000 characters/)).toBeTruthy()
  expect(mock.token).not.toHaveBeenCalled()
})
it.each(['session', 'account', 'source'])('retires the token request on a %s change', async reason => {
  const token = deferred<string>()
  mock.token.mockReturnValueOnce(token.promise)
  const view = await start()
  click('Ask AI')
  fireEvent.click(button('Make it healthier'))
  if (reason === 'session') act(() => state.end(stored().sessionId))
  if (reason === 'account') mock.uid = 'B'
  if (reason === 'source') mock.metas = { rice: { overrides: { content: 'INGREDIENTS\nLemon' } } }
  view.rerender(tree())
  await act(async () => token.resolve('late'))
  expect(mock.fetch).not.toHaveBeenCalled()
  expect(mock.save).not.toHaveBeenCalled()
})
it('runs memory-only cooking when hashing is unavailable', async () => {
  vi.spyOn(crypto.subtle, 'digest').mockRejectedValue(new Error('unavailable'))
  await start()
  click('Next step')
  expect(mode().getByText('Step 2 of 3')).toBeTruthy()
  expect(state.session).toBeNull()
  expect(stored()).toBeNull()
})
it('finishes hidden duplicate timers once, tolerates rejected audio and never stores ticks', async () => {
  const close = vi.fn(async () => {})
  vi.stubGlobal('AudioContext', class {
    state = 'suspended'
    resume = async () => { throw new Error('muted') }
    close = close
  })
  const view = await start()
  vi.useFakeTimers()
  const writes = vi.spyOn(Storage.prototype, 'setItem')
  for (let i = 0; i < 2; i++) {
    click('Custom timer')
    fireEvent.change(screen.getByLabelText('Timer name'), { target: { value: 'Rice' } })
    fireEvent.change(screen.getByLabelText('Minutes'), { target: { value: '0.1' } })
    fireEvent.click(button('Start timer'))
  }
  expect(new Set(stored().timers.map(t => t.id)).size).toBe(2)
  click('Close cooking mode')
  writes.mockClear()
  act(() => vi.advanceTimersByTime(3000))
  expect(writes).not.toHaveBeenCalled()
  vi.setSystemTime(Date.now() + 4500)
  fireEvent.focus(window)
  expect(mock.vibration).toHaveBeenCalledTimes(2)
  expect(stored().timers.every(t => t.status === 'finished')).toBe(true)
  act(() => vi.advanceTimersByTime(6000))
  expect(writes).toHaveBeenCalledOnce()
  view.unmount()
  render(tree('provider'))
  expect(close).toHaveBeenCalledOnce()
  expect(mock.vibration).toHaveBeenCalledTimes(2)
})
it('restores elapsed timers silently with a zero remainder', async () => {
  await seed({ timers: [{ id: '1', label: 'Rice', endsAt: Date.now() - 1, remainingMs: 500,
    status: 'running', totalSeconds: 1 }] })
  render(tree('provider'))
  expect(stored().timers[0]).toMatchObject({ status: 'finished', endsAt: null, remainingMs: 0 })
  expect(mock.vibration).not.toHaveBeenCalled()
})
it('cancels End on My recipes and stops explicitly without logging', async () => {
  const old = await seed()
  render(tree('listing'))
  await screen.findByRole('link', { name: 'Resume cooking' })
  fireEvent.click(button('End session'))
  escape(button('Cancel'))
  expect(stored()).toEqual(old)
  fireEvent.click(button('End session'))
  fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'End session' }))
  expect(stored()).toBeNull()
  expect(mock.mark).not.toHaveBeenCalled()
})

describe('real cook transaction', () => {
  let emulator: Awaited<ReturnType<typeof startFirestoreEmulator>> | undefined
  beforeAll(async () => {
    const projectId = 'demo-mea-cooking-journey'
    emulator = await startFirestoreEmulator(projectId)
    mock.db = getFirestore(initializeApp({ projectId }, 'cooking-journey'))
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

  it('commits only on confirmation and reads one real snapshot plus preserved placements from the server', async () => {
    const actual = await vi.importActual<typeof import('@/lib/consumptionLog')>('@/lib/consumptionLog')
    mock.mark.mockImplementation(actual.logCookEvent)
    const total = { calories: 800, protein_g: 10, carbs_g: 150, fat_g: 4, fiber_g: 6, sugar_g: 1 }
    mock.get.mockResolvedValue({ ...rice, nutrition: { total, servings: 4 } })
    mock.metas = { rice: { overrides: { servings: 2 } } }
    const weekID = weekIDFromDate(new Date())
    const plans = collection(mock.db!, 'users/A/pantry/root/weekPlans')
    const logs = collection(mock.db!, 'users/A/nutrition/root/log')
    const plannedRecipeIDs = ['other', { recipeID: 'rice', day: null, role: 'side' }]
    await setDoc(doc(plans, weekID), { weekID, plannedRecipeIDs, cookedRecipeIDs: ['other'] })
    await start()
    click('Finish cooking')
    expect((await getDocsFromServer(logs)).empty).toBe(true)
    const submit = button('Mark cooked')
    fireEvent.click(submit)
    fireEvent.click(submit)
    await waitFor(() => expect(state.session).toBeNull())
    expect(mock.mark).toHaveBeenCalledOnce()
    const entries = await getDocsFromServer(logs)
    expect(entries.size).toBe(1)
    expect(entries.docs[0].data()).toMatchObject({ is_cook_event: true, recipe_id: 'rice',
      cook_event_week_id: weekID, nutrition: { calories: 400 }, servings_eaten: 1 })
    expect((await getDocsFromServer(plans)).docs[0].data()).toMatchObject({ plannedRecipeIDs, cookedRecipeIDs: ['other', 'rice'] })
  })
})
