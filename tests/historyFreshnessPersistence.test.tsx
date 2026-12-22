// @vitest-environment jsdom

// R13 / R10-05. The real AppDataProvider, History page, recipe detail page, Cooking
// Mode and logCookEvent run against a disposable Firestore emulator. A second SDK
// client reads the server independently. The provider is never remounted between
// cooking and History, so a passing test proves History refreshed without a reload.
import { useLayoutEffect } from 'react'
import { act, cleanup, configure, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { initializeApp, deleteApp, type FirebaseApp } from 'firebase/app'
import {
  collection, connectFirestoreEmulator, doc, getDocsFromServer, getFirestore, terminate,
  type DocumentReference, type Firestore, type Transaction, type TransactionOptions,
} from 'firebase/firestore'
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { startFirestoreEmulator } from './helpers/firestoreEmulator'
import { weekIDFromDate } from '@/lib/weekDates'
import type { Recipe } from '@/types/recipe'

const total = { calories: 800, protein_g: 10, carbs_g: 150, fat_g: 4, fiber_g: 6, sugar_g: 1 }
const rice = {
  id: 'rice', title: 'Jasmine Rice', category: 'Sides', cuisine: 'Thai', servings: 4,
  imageURL: '', sourceURL: '', nutrition: { total, servings: 4 }, content: [
    'INGREDIENTS', '1.5 cups jasmine rice', '2 cups water', 'INSTRUCTIONS',
    'Step 1', 'Rinse the rice and bring it to a boil.',
    'Step 2', 'Cover and simmer on low for 20 minutes.',
  ].join('\n'),
}
const chicken = {
  ...rice, id: 'chicken', title: 'Thai Basil Chicken', category: 'Chicken', defaultRole: 'main',
  content: ['INGREDIENTS', '1 lb ground chicken', 'INSTRUCTIONS', 'Step 1', 'Chop the garlic.',
    'Step 2', 'Cook the chicken for 6 minutes.'].join('\n'),
}
const recipes = [chicken, rice] as unknown as Recipe[]

const mock = vi.hoisted(() => ({
  db: undefined as Firestore | undefined,
  uid: 'u-0' as string | null, id: 'rice',
  failRecipes: new Set<string>(),
  hold: undefined as undefined | Promise<void>,
  failures: [] as string[],
}))
const identities = new Map<string, object>()
const identity = (uid: string) => {
  let user = identities.get(uid)
  if (!user) {
    user = { uid, getIdToken: async () => 'synthetic', getIdTokenResult: async () => ({ claims: {} }) }
    identities.set(uid, user)
  }
  return user
}
vi.mock('@/lib/firebase', () => ({ auth: { currentUser: null }, get db() { return mock.db } }))
vi.mock('next/navigation', () => ({
  useParams: () => ({ id: mock.id }), useSearchParams: () => new URLSearchParams(),
  usePathname: () => '/recipes/' + mock.id,
  useRouter: () => ({ push: vi.fn(), back: vi.fn() }),
}))
vi.mock('@/lib/AuthContext', () => ({ useAuth: () => ({
  loading: false, user: mock.uid ? identity(mock.uid) : null,
}) }))
vi.mock('@/lib/recipes', async original => ({
  ...await original<typeof import('@/lib/recipes')>(),
  getRecipeById: async (id: string) => recipes.find(row => row.id === id) ?? null,
  getAllRecipes: async () => recipes,
}))
vi.mock('firebase/firestore', async importOriginal => {
  const original = await importOriginal<typeof import('firebase/firestore')>()
  return {
    ...original,
    // The SDK still commits or aborts. The wrapper only holds a transaction before
    // it starts, or aborts it before any write is staged for a selected recipe.
    runTransaction: (db: Firestore, run: (tx: Transaction) => Promise<unknown>, options?: TransactionOptions) =>
      original.runTransaction(db, async tx => {
        await mock.hold
        const guarded = {
          get: async (ref: DocumentReference) => {
            const recipe = /\/cook-\d{4}-\d\d-\d\d-(.+)$/.exec(ref.path)?.[1]
            if (recipe && mock.failRecipes.has(recipe)) {
              mock.failures.push(recipe)
              throw Object.assign(new Error('Synthetic unavailable'), { code: 'unavailable' })
            }
            return tx.get(ref)
          },
          set: tx.set.bind(tx), update: tx.update.bind(tx), delete: tx.delete.bind(tx),
        }
        return run(guarded as unknown as Transaction)
      }, options),
  }
})
vi.mock('@/components/NutritionSection', () => ({ default: () => null }))
vi.mock('@/components/AddRecipeModal', () => ({ default: () => null }))
vi.mock('@/components/RecipeImage', () => ({ default: () => <div /> }))

import RecipeDetail from '@/app/recipes/[id]/page'
import HistoryPage from '@/app/history/page'
import { AppDataProvider, useAppData } from '@/components/AppDataProvider'
import { CookingSessionProvider } from '@/components/CookingSessionProvider'
import { cookEventDocumentId, logCookEvent, undoCookEvent } from '@/lib/consumptionLog'

let data: ReturnType<typeof useAppData>
function Probe() {
  const value = useAppData()
  useLayoutEffect(() => { data = value })
  return null
}
type Page = 'detail' | 'history'
function Harness({ page }: { page: Page }) {
  return <AppDataProvider><CookingSessionProvider><Probe />
    {page === 'detail' ? <RecipeDetail /> : <HistoryPage />}
  </CookingSessionProvider></AppDataProvider>
}

const projectID = 'demo-mea-history-freshness'
let app: FirebaseApp
let reader: Firestore
let readerApp: FirebaseApp
let emulator: Awaited<ReturnType<typeof startFirestoreEmulator>>
let counter = 0
let uid = ''

beforeAll(async () => {
  // Real emulator round trips: keep waits generous so a loaded parallel run does not flake.
  configure({ asyncUtilTimeout: 8000 })
  emulator = await startFirestoreEmulator(projectID)
  app = initializeApp({ projectId: projectID }, 'history-writer')
  mock.db = getFirestore(app)
  connectFirestoreEmulator(mock.db, '127.0.0.1', emulator.port)
  // An independent client with its own cache reads what the server actually holds.
  readerApp = initializeApp({ projectId: projectID }, 'history-reader')
  reader = getFirestore(readerApp)
  connectFirestoreEmulator(reader, '127.0.0.1', emulator.port)
}, 45_000)
afterAll(async () => {
  configure({ asyncUtilTimeout: 1000 })
  try {
    await Promise.all([mock.db && terminate(mock.db), reader && terminate(reader)])
    await Promise.all([app && deleteApp(app), readerApp && deleteApp(readerApp)])
  } finally { await emulator?.stop() }
}, 20_000)
beforeEach(() => {
  uid = 'u-' + ++counter
  Object.assign(mock, { uid, id: 'rice', hold: undefined })
  mock.failRecipes.clear()
  mock.failures.length = 0
  history.replaceState({}, '', '/recipes/rice')
})
afterEach(() => {
  cleanup()
  sessionStorage.clear()
  localStorage.clear()
  vi.restoreAllMocks()
})

const button = (name: string) => screen.getByRole<HTMLButtonElement>('button', { name })
const mode = () => within(screen.getByRole('dialog', { name: 'Cooking mode' }))
const click = (name: string) => fireEvent.click(mode().getByRole('button', { name }))
const cooked = () => data.cookingHistory.flatMap(week => week.cookedRecipeIDs)
const totalCooked = () => screen.getByText('Total cooked').closest('.rounded-2xl')!.querySelector('.font-display')!.textContent
async function serverLogs(owner = uid) {
  const snapshot = await getDocsFromServer(collection(reader, `users/${owner}/nutrition/root/log`))
  return snapshot.docs.map(entry => entry.data())
}
async function serverWeeks(owner = uid) {
  const snapshot = await getDocsFromServer(collection(reader, `users/${owner}/pantry/root/weekPlans`))
  return snapshot.docs.map(entry => entry.data())
}
async function openHistory() {
  const view = render(<Harness page="history" />)
  await screen.findByText('No cooking history yet')
  expect(totalCooked()).toBe('0')
  return view
}
async function startSingle(view: ReturnType<typeof render>) {
  view.rerender(<Harness page="detail" />)
  await waitFor(() => expect(button('Start cooking').disabled).toBe(false))
  fireEvent.click(button('Start cooking'))
  click('Finish cooking')
}
async function startPair(view: ReturnType<typeof render>) {
  view.rerender(<Harness page="detail" />)
  fireEvent.click(await screen.findByRole('button', { name: 'Serve together' }))
  fireEvent.change(screen.getByLabelText('Second dish'), { target: { value: 'chicken' } })
  fireEvent.click(button('Cook together'))
  await screen.findByRole('dialog', { name: 'Cooking mode' })
  click('Finish cooking')
}

describe('single-recipe completion', () => {
  it('shows an acknowledged cook in History without remounting or reloading', async () => {
    const view = await openHistory()
    await startSingle(view)
    click('Mark cooked')
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Cooking mode' })).toBeNull())
    await waitFor(() => expect(cooked()).toEqual(['rice']))
    view.rerender(<Harness page="history" />)
    await waitFor(() => expect(totalCooked()).toBe('1'))
    expect(screen.getByText('Jasmine Rice')).toBeTruthy()
    expect(screen.getByText(/Week of/)).toBeTruthy()
    // Independent readback agrees with what the page shows.
    expect((await serverWeeks())[0]).toMatchObject({ cookedRecipeIDs: ['rice'] })
    expect(await serverLogs()).toHaveLength(1)
  })

  it('does not show a failed save, keeps retry in place and shows the cook after retry', async () => {
    mock.failRecipes.add('rice')
    const view = await openHistory()
    await startSingle(view)
    click('Mark cooked')
    await screen.findByText(/Couldn’t save/)
    expect(mock.failures).toEqual(['rice'])
    expect(cooked()).toEqual([])
    expect(await serverLogs()).toEqual([])
    expect(await serverWeeks()).toEqual([])
    // The disabled button dropped focus while saving. It returns to the retry action.
    await waitFor(() => expect(document.activeElement).toBe(button('Mark cooked')))
    expect(button('Mark cooked').getAttribute('aria-describedby')).toBe(screen.getByRole('alert').id)
    mock.failRecipes.clear()
    click('Mark cooked')
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Cooking mode' })).toBeNull())
    await waitFor(() => expect(cooked()).toEqual(['rice']))
    expect(await serverLogs()).toHaveLength(1)
  })

  it('creates one event and one History entry for a double click', async () => {
    const view = await openHistory()
    await startSingle(view)
    const submit = button('Mark cooked')
    fireEvent.click(submit)
    fireEvent.click(submit)
    await waitFor(() => expect(cooked()).toEqual(['rice']))
    expect(await serverLogs()).toHaveLength(1)
    expect((await serverWeeks())[0].cookedRecipeIDs).toEqual(['rice'])
  })

  it('stays correct through Undo and a repeated completion on the same day', async () => {
    const view = await openHistory()
    await startSingle(view)
    click('Mark cooked')
    await waitFor(() => expect(cooked()).toEqual(['rice']))
    const weekID = weekIDFromDate(new Date())
    await undoCookEvent(uid, { recipeId: 'rice', weekID })
    await act(async () => { await data.refetchCookingHistory() })
    expect(cooked()).toEqual([])
    expect(await serverLogs()).toEqual([])
    // The deterministic document ID makes a repeated completion idempotent.
    const input = { recipeId: 'rice', recipeName: 'Jasmine Rice', perServing: { ...total, calories: 200 }, servingsEaten: 1 }
    await logCookEvent(uid, input)
    await expect(logCookEvent(uid, input)).resolves.toMatchObject({ duplicate: true })
    await act(async () => { await data.refetchCookingHistory() })
    expect(cooked()).toEqual(['rice'])
    expect((await serverLogs()).map(entry => entry.cook_event_key)).toEqual([cookEventDocumentId('rice', new Date())])
  })
})

describe('Serve Together completion', () => {
  it('shows both dishes after a complete save', async () => {
    const view = await openHistory()
    await startPair(view)
    click('Mark cooked')
    await screen.findByText('Both dishes saved.')
    await waitFor(() => expect(cooked().sort()).toEqual(['chicken', 'rice']))
    click('Done')
    view.rerender(<Harness page="history" />)
    await waitFor(() => expect(totalCooked()).toBe('2'))
    expect(screen.getByText('Jasmine Rice')).toBeTruthy()
    expect(screen.getByText('Thai Basil Chicken')).toBeTruthy()
    expect(await serverLogs()).toHaveLength(2)
  })

  it('shows only the confirmed dish after a partial save and only the outstanding dish on retry', async () => {
    mock.failRecipes.add('chicken')
    const view = await openHistory()
    await startPair(view)
    click('Mark cooked')
    await screen.findByText('1 of 2 dishes saved. The other is not saved yet.')
    expect(mock.failures).toEqual(['chicken'])
    // Only the dish the server confirmed is in History, and the server agrees.
    await waitFor(() => expect(cooked()).toEqual(['rice']))
    expect((await serverLogs()).map(entry => entry.recipe_id)).toEqual(['rice'])
    expect(mode().getByText('Saved')).toBeTruthy()
    expect(await serverWeeks()).toHaveLength(1)
    await waitFor(() => expect(document.activeElement).toBe(button('Retry unsaved dish')))

    mock.failRecipes.clear()
    mock.failures.length = 0
    click('Retry unsaved dish')
    await screen.findByText('Both dishes saved.')
    await waitFor(() => expect(cooked().sort()).toEqual(['chicken', 'rice']))
    // No transaction was started for the saved dish, so nothing was written twice.
    expect(mock.failures).toEqual([])
    const logs = await serverLogs()
    expect(logs.map(entry => entry.recipe_id).sort()).toEqual(['chicken', 'rice'])
    expect((await serverWeeks())[0].cookedRecipeIDs.slice().sort()).toEqual(['chicken', 'rice'])
    click('Done')
    view.rerender(<Harness page="history" />)
    await waitFor(() => expect(totalCooked()).toBe('2'))
  })

  it('keeps an unconfirmed save out of History while recovery details stay on the sheet', async () => {
    mock.failRecipes.add('rice').add('chicken')
    const view = await openHistory()
    await startPair(view)
    click('Mark cooked')
    await screen.findByText('Nothing saved yet.')
    expect(await mode().findAllByText(/Save unconfirmed/)).toHaveLength(2)
    expect(cooked()).toEqual([])
    expect(await serverLogs()).toEqual([])
  })
})

describe('account isolation', () => {
  it('never shows another account’s cook and ignores a refresh from a retired session', async () => {
    const view = await openHistory()
    await startSingle(view)
    click('Mark cooked')
    await waitFor(() => expect(cooked()).toEqual(['rice']))
    const retired = data.refetchCookingHistory
    const owner = uid

    mock.uid = 'other-' + counter
    view.rerender(<Harness page="history" />)
    await screen.findByText('No cooking history yet')
    expect(cooked()).toEqual([])
    await act(async () => { await retired() })
    expect(cooked()).toEqual([])
    expect(totalCooked()).toBe('0')
    expect(await serverLogs(owner)).toHaveLength(1)
    expect(await serverLogs(mock.uid!)).toEqual([])
  })

  it('persists a dispatched save for its owner but never publishes it to the next account', async () => {
    let release!: () => void
    mock.hold = new Promise<void>(resolve => { release = resolve })
    const view = await openHistory()
    await startSingle(view)
    click('Mark cooked')
    const owner = uid
    mock.uid = 'next-' + counter
    view.rerender(<Harness page="history" />)
    await screen.findByText('No cooking history yet')
    release()
    await waitFor(async () => expect(await serverLogs(owner)).toHaveLength(1))
    await act(async () => { await new Promise(resolve => setTimeout(resolve, 100)) })
    expect(cooked()).toEqual([])
    expect(totalCooked()).toBe('0')
    expect(await serverLogs(mock.uid!)).toEqual([])
    expect(await serverWeeks(mock.uid!)).toEqual([])
  })
})
