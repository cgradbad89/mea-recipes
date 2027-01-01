// @vitest-environment jsdom
// Only auth, routing and the SDK are fixtures. Exercise the actual provider,
// direct reads, parser and transaction writer together, including their ordering.
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { useLayoutEffect } from 'react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { AppDataProvider, useAppData } from '@/components/AppDataProvider'
import PlanPage from '@/app/plan/page'
import GroceryPage from '@/app/grocery/page'
import { invalidateRecipeCache } from '@/lib/recipes'
import type { GroceryItem, RecipeMeta } from '@/lib/userdata'

vi.mock('@/lib/firebase', () => ({ auth: { get currentUser() { return store.user } }, db: {} }))
vi.mock('@/lib/AuthContext', () => ({ useAuth: () => ({ user: store.user, loading: false }) }))
vi.mock('next/navigation', () => ({ usePathname: () => store.route }))
vi.mock('@/components/SignInOptions', () => ({ default: () => null }))
vi.mock('firebase/firestore', async original => ({
  ...await original<typeof import('firebase/firestore')>(),
  collection: (_db: unknown, ...segments: string[]) => segments.join('/'),
  doc: (root: unknown, ...segments: string[]) => [typeof root === 'string' ? root : '', ...segments].filter(Boolean).join('/'),
  query: (path: string) => path, orderBy: () => null, serverTimestamp: () => 'server',
  getDocsFromServer: (path: string) => readCollection(path),
  runTransaction: async (_db: unknown, run: (tx: unknown) => Promise<void>) => {
    const batch = recordBatch()
    await run({ ...batch, get: async (path: string) => {
      const id = path.split('/').at(-1)!
      if (path.startsWith('recipes/')) return readDocument(path)
      const value = path.startsWith(pathA + '/') ? store.a[id] : path.includes('/meta/') ? store.meta[id] :
        (await readDocument(path)).data()
      return { id, exists: () => !!value, data: () => value }
    } })
    if (batch.hasWrites()) await batch.commit()
  },
  getDocs: (path: string) => readCollection(path),
  getDoc: (path: string) => readDocument(path),
  onSnapshot: (path: string, listener: (snap: unknown) => void) => {
    if (path.startsWith('sharedWeekPlans/')) {
      listener({ exists: () => false, docs: [] })
      return () => {}
    }
    if (path.includes('/weekPlans/')) {
      store.planChanged = () => listener({
        exists: () => true, data: () => ({ weekID: path.split('/').at(-1), plannedRecipeIDs: [...store.ids], cookedRecipeIDs: [] }),
      })
      store.planChanged()
      return () => {}
    }
    const send = () => listener(snapshot(path, rows(path)))
    store.publish = send
    send()
    return () => { store.publish = () => {} }
  },
  writeBatch: () => recordBatch(),
}))

const week = '2026-12-14'
const pathA = 'users/A/pantry/root/groceryItems'
const stale = 'The plan, recipe, list or week changed. Preview the current week again.'
const body = (ingredient: string) => 'INGREDIENTS\n' + ingredient + '\nINSTRUCTIONS\nCook.'
const citrus = { title: 'Citrus', content: body('2 lemons') }
const carrots = { ...citrus, content: body('3 carrots') }
const privateBody = body('4 pears')
const old: GroceryItem = {
  id: 'old', isManual: false, name: 'onions', quantity: '1', unit: '', isChecked: true, sourceRecipeIDs: ['r'],
}
const manual = { ...old, id: 'manual', isManual: true, name: 'tea', sourceRecipeIDs: [] }
type Operation = { path: string; set?: GroceryItem }
type Documents = Record<string, GroceryItem>
type Gate = 'plan' | 'list' | 'recipe' | 'catalog' | 'commit'
function fixture() {
  return {
    route: '/grocery', user: { uid: 'A' } as { uid: string } | null, planChanged: () => {}, offline: false, reject: false, ids: ['r'], meta: {} as Record<string, RecipeMeta>,
    catalog: {} as Record<string, typeof citrus>, service: { r: citrus } as Record<string, typeof citrus | null>,
    a: {} as Documents, b: {} as Documents, publish: () => {}, reads: [] as string[],
    staged: [] as Operation[], attempts: 0, completed: 0, deny: false, wrongID: false, onStage: () => {},
    gate: undefined as undefined | { at: Gate; reached: boolean; wait: Promise<void>; release: () => void },
  }
}
let store: ReturnType<typeof fixture>
const observe = vi.fn<(data: ReturnType<typeof useAppData>) => void>()
const provider = () => observe.mock.calls.at(-1)![0]
function Observer() {
  const data = useAppData()
  useLayoutEffect(() => { observe(data) }, [data])
  return null
}
function pause(at: Gate) {
  let release!: () => void
  const wait = new Promise<void>(resolve => { release = resolve })
  store.gate = { at, wait, reached: false, release }
  return async () => {
    expect(store.gate?.reached).toBe(true)
    await act(async () => release())
  }
}
async function checkpoint(at: Gate) {
  if (store.gate?.at === at) {
    store.gate.reached = true
    await store.gate.wait
  }
}
function rows(path: string) {
  if (path === pathA) return store.a
  if (path === 'users/B/pantry/root/groceryItems') return store.b
  throw new Error('Unexpected grocery path')
}
function snapshot(path: string, data: object) {
  return { docs: Object.entries(data).map(([id, value]) => ({ id, ref: path + '/' + id, data: () => value })) }
}
async function readCollection(path: string) {
  store.reads.push(path)
  if (path === 'recipes') {
    await checkpoint('catalog')
    return snapshot(path, store.catalog)
  }
  if (path.endsWith('/groceryItems')) {
    if (store.offline) throw new Error('INTERNAL offline')
    const result = snapshot(path, rows(path))
    await checkpoint('list')
    return result
  }
  return snapshot(path, path.endsWith('/meta') ? store.meta : {})
}
async function readDocument(path: string) {
  store.reads.push(path)
  if (path.startsWith('users/A/pantry/root/weekPlans/')) {
    await checkpoint('plan')
    return { exists: () => true, data: () => ({ weekID: path.split('/').at(-1), plannedRecipeIDs: [...store.ids], cookedRecipeIDs: [] }) }
  }
  if (!path.startsWith('recipes/')) throw new Error('Unexpected document')
  await checkpoint('recipe')
  if (store.deny) throw new Error('Synthetic denial')
  const id = path.split('/')[1]
  const value = store.service[id]
  return { id: store.wrongID ? 'other' : id, exists: () => !!value, data: () => value }
}
function recordBatch() {
  const operations: Operation[] = []
  function stage(op: Operation) {
    operations.push(op)
    store.staged.push(op)
    store.onStage()
  }
  return {
    hasWrites: () => operations.length > 0,
    delete: (path: string) => stage({ path }),
    set: (path: string, set: GroceryItem) => stage({ path, set }),
    commit: async () => {
      store.attempts++
      await checkpoint('commit')
      if (store.reject) throw new Error('INTERNAL commit outcome')
      for (const op of operations) {
        const id = op.path.slice(pathA.length + 1)
        if (!op.path.startsWith(pathA + '/')) throw new Error('Unexpected target')
        if (op.set) store.a[id] = op.set
        else delete store.a[id]
      }
      store.completed++
      store.publish()
    },
  }
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date(2026, 11, 16, 12))
  invalidateRecipeCache()
  store = fixture()
  history.replaceState(null, '', '/grocery')
})
afterEach(() => { cleanup(); vi.useRealTimers() })
function tree() {
  return <AppDataProvider><Observer />{store.route === '/grocery' && <GroceryPage />}{store.route === '/plan' && <PlanPage />}</AppDataProvider>
}
const button = (name: string) => screen.getByRole('button', { name }) as HTMLButtonElement
async function click(name: string) {
  await act(async () => { fireEvent.click(button(name)) })
}
const preview = () => click('Rebuild grocery list')
const confirm = () => click('Rebuild')
function noWrites() {
  expect(store.staged).toEqual([])
  expect([store.attempts, store.completed]).toEqual([0, 0])
  expect(screen.queryByText('Recipe items rebuilt.')).toBeNull()
}
async function open(priorRoute = false) {
  if (priorRoute) store.route = '/recipes'
  const ui = render(tree())
  await act(async () => {})
  if (priorRoute) {
    store.route = '/grocery'
    await act(async () => ui.rerender(tree()))
  }
  expect(provider().metasLoading).toBe(false)
  expect(button('Rebuild grocery list').disabled).toBe(false)
  await preview()
  noWrites()
  return ui
}
function rejected() {
  noWrites()
  expect(screen.getByRole('alert').textContent).toBe(stale)
}
function success(id = 'lemon', quantity = '2') {
  expect([store.attempts, store.completed]).toEqual([1, 1])
  expect(store.staged).toEqual([{ path: pathA + '/' + id, set: expect.objectContaining({ quantity, sourceRecipeIDs: ['r'] }) }])
  expect(store.a[id]).toMatchObject({ quantity, isChecked: false, isManual: false })
  expect(screen.getByText('Recipe items rebuilt.')).toBeTruthy()
}

it.each(['cold', 'warm', 'mixed'])('rejects changed ingredients before staging (%s)', async mode => {
  if (mode === 'warm') store.catalog.r = citrus
  if (mode === 'mixed') {
    store.ids.unshift('h')
    store.service.h = store.catalog.h = { title: 'Side', content: body('1 apple') }
  }
  await open(mode !== 'cold')
  expect(provider().recipesLoading).toBe(mode === 'cold')
  expect(store.reads.includes('recipes')).toBe(mode !== 'cold')
  expect(store.reads.includes('recipes/r')).toBe(mode !== 'warm')
  expect(screen.getByRole('dialog').textContent).toContain('Citrus')
  expect(screen.getByRole('dialog').textContent).not.toContain('lemons')
  store.service.r = carrots
  await confirm()
  expect(store.reads.filter(p => p === 'recipes/r')).toHaveLength(mode === 'warm' ? 1 : 2)
  rejected()
  expect(store.a).toEqual({})
})

it('requires fresh review after a direct title change and accepts the new version once', async () => {
  await open()
  store.service.r = { ...citrus, title: 'Changed' }
  await confirm()
  rejected()
  await preview()
  expect(screen.getByRole('dialog').textContent).toContain('Changed')
  await confirm()
  success()
})

it.each([true, false])('handles delayed catalog arrival by effective value (same %s)', async same => {
  const release = pause('catalog')
  store.catalog.r = same ? citrus : carrots
  await open(true)
  expect(provider().recipesLoading).toBe(true)
  await release()
  expect(button('Rebuild').disabled).toBe(!same)
  if (!same) return rejected()
  await confirm()
  success()
})

it.each([
  { title: 'Mine', content: undefined },
  { title: undefined, content: privateBody },
  { title: 'Mine', content: privateBody },
])('accepts masked shared changes under $title / $content', async overrides => {
  store.meta.r = { overrides }
  store.catalog.r = citrus
  await open(true)
  expect(screen.getByRole('dialog').textContent).toContain(overrides.title || citrus.title)
  store.service.r = { title: overrides.title ? 'Hidden' : citrus.title, content: overrides.content ? carrots.content : citrus.content }
  await confirm()
  if (overrides.content) success('pear', '4')
  else success()
})

it.each(['edit', 'remove'])('invalidates an observed override %s without a catalog', async action => {
  store.meta.r = { overrides: { content: privateBody } }
  await open()
  store.meta = action === 'edit' ? { r: { overrides: { content: carrots.content } } } : {}
  await act(async () => { await provider().refetchMetas() })
  expect(button('Rebuild').disabled).toBe(true)
  rejected()
})

it.each(['missing', 'denied', 'identity', 'malformed'])('stops confirmation on %s and permits a deliberate retry', async problem => {
  await open()
  if (problem === 'missing') store.service.r = null
  if (problem === 'denied') store.deny = true
  if (problem === 'identity') store.wrongID = true
  if (problem === 'malformed') store.service.r = { ...citrus, content: 42 as unknown as string }
  await confirm()
  noWrites()
  expect(screen.getByRole('alert').textContent).toBeTruthy()
  store.wrongID = store.deny = false
  store.service.r = citrus
  await preview()
  await confirm()
  success()
})

it('cancels cleanly and submits unchanged direct inputs only once on double activation', async () => {
  await open()
  await click('Cancel')
  noWrites()
  await preview()
  const submit = button('Rebuild')
  await act(async () => { fireEvent.click(submit); fireEvent.click(submit) })
  success()
})

it.each(['AB', 'ABA', 'unmount', 'edit', 'Monday'])('retires a pending empty-plan deletion on %s', async event => {
  store.ids = []
  store.a = { old, manual }
  store.b = { manual }
  const ui = await open()
  const release = pause('list')
  await confirm()
  expect(store.reads.at(-1)).toBe(pathA)
  expect(store.reads.filter(p => p.endsWith('/' + week))).toHaveLength(2)
  if (event === 'unmount') ui.unmount()
  if (event === 'AB' || event === 'ABA') {
    for (const uid of event.slice(1)) {
      store.user = { uid }
      await act(async () => ui.rerender(tree()))
    }
  }
  if (event === 'edit') {
    store.a = { ...store.a, old: { ...old, quantity: '11' } }
    act(store.publish)
  }
  if (event === 'Monday') {
    vi.setSystemTime(new Date(2026, 11, 21, 0, 1))
    fireEvent.focus(window)
  }
  await release()
  expect(store.reads).not.toContain('recipes/r')
  noWrites()
  expect(store.a).toEqual({ manual, old: event === 'edit' ? { ...old, quantity: '11' } : old })
  expect(store.b).toEqual({ manual })
  if (event === 'edit' || event === 'Monday') rejected()
  else expect(screen.queryByRole('alert')).toBeNull()
})

it('rejects a writer snapshot that changed before subscription delivery', async () => {
  await open()
  store.a = { old }
  await confirm()
  rejected()
  expect(store.a).toEqual({ old })
})

it('accepts reorder alone and deletes only the automatic row for an empty plan', async () => {
  store.ids = []
  store.a = { manual, old }
  await open()
  store.a = { old, manual }
  await confirm()
  expect(store.staged).toEqual([{ path: pathA + '/old' }])
  expect([store.attempts, store.completed]).toEqual([1, 1])
  expect(store.a).toEqual({ manual })
  expect(screen.getByText('Recipe items rebuilt.')).toBeTruthy()
})

it('confirms a manual-only empty plan without writing', async () => {
  store.ids = []
  store.a = { manual }
  await open()
  await confirm()
  expect([store.staged.length, store.attempts, store.completed]).toEqual([0, 0, 0])
  expect(store.a).toEqual({ manual })
  expect(screen.getByText('Recipe items rebuilt.')).toBeTruthy()
})

it('blocks a changed recipe returned during the pending writer lookup', async () => {
  await open()
  const release = pause('recipe')
  await confirm()
  store.service.r = carrots
  await release()
  rejected()
})

it('checks again after staging with no commit if Monday changes at the final boundary', async () => {
  await open()
  store.onStage = () => { vi.setSystemTime(new Date(2026, 11, 21, 0, 1)) }
  await confirm()
  expect(store.staged).toHaveLength(1)
  expect([store.attempts, store.completed]).toEqual([0, 0])
  expect(store.a).toEqual({})
  expect(screen.getByRole('alert').textContent).toBe(stale)
  expect(screen.queryByText('Recipe items rebuilt.')).toBeNull()
})

it('acknowledges the submitted batch despite a later change and its own snapshot', async () => {
  await open()
  const release = pause('commit')
  await confirm()
  expect([store.attempts, store.completed]).toEqual([1, 0])
  store.service.r = carrots
  await release()
  success()
  expect(screen.queryByRole('alert')).toBeNull()
})

async function planReview(selected = week) {
  history.replaceState(null, '', '/plan?week=' + selected)
  store.route = '/plan'
  store.catalog.r = citrus
  store.a = { manual, old }
  const ui = render(tree())
  await act(async () => {})
  await preview()
  expect(button('Rebuild').disabled).toBe(false)
  noWrites()
  return ui
}

it.each(['signout', 'AB', 'ABA', 'unmount', 'route', 'week', 'manual', 'override', 'subscription'])(
  'Plan rejects pending recipe work on %s', async change => {
    const ui = await planReview()
    const release = pause('recipe')
    await confirm()
    if (change === 'signout' || change === 'AB' || change === 'ABA') {
      store.user = change === 'signout' ? null : { uid: 'B' }
      await act(async () => ui.rerender(tree()))
      if (change === 'ABA') {
        store.user = { uid: 'A' }
        await act(async () => ui.rerender(tree()))
      }
    }
    if (change === 'unmount') ui.unmount()
    if (change === 'route') history.pushState(null, '', '/recipes')
    if (change === 'week') await click('Next week')
    if (change === 'manual') store.a.lemon = { ...manual, id: 'lemon' }
    if (change === 'override') {
      store.meta.r = { overrides: { content: privateBody } }
      await act(async () => { await provider().refetchMetas() })
    }
    if (change === 'subscription') {
      store.ids = []
      act(store.planChanged)
    }
    await release()
    noWrites()
    expect(store.a).toEqual({ old, manual, ...(change === 'manual' ? { lemon: { ...manual, id: 'lemon' } } : {}) })
    expect(store.b).toEqual({})
    expect(screen.queryByText('Done!')).toBeNull()
  },
)

it.each(['plan', 'grocery'])('stops %s during a held plan read even before auth rerenders', async route => {
  if (route === 'plan') await planReview()
  else await open()
  const release = pause('plan')
  await confirm()
  store.user = null
  await release()
  noWrites()
  expect(screen.queryByRole('alert')).toBeNull()
})

it.each([week, '2026-12-21'])('Plan confirms only selected %s once on double activation', async selected => {
  await planReview(selected)
  const submit = button('Rebuild')
  await act(async () => { fireEvent.click(submit); fireEvent.click(submit) })
  expect(store.reads.filter(path => path.includes('/weekPlans/'))).toEqual(['users/A/pantry/root/weekPlans/' + selected])
  expect([store.attempts, store.completed]).toEqual([1, 1])
  expect(store.a).toEqual({ manual, lemon: expect.objectContaining({ quantity: '2', isChecked: false }) })
  expect(screen.getByText('Done!')).toBeTruthy()
})

it('Plan closes on Escape and restores focus, and navigation discards consent', async () => {
  await planReview()
  expect(document.activeElement).toBe(button('Cancel'))
  fireEvent.keyDown(button('Cancel'), { key: 'Escape' })
  expect(document.activeElement).toBe(button('Rebuild grocery list'))
  await preview()
  await click('Next week')
  expect(screen.queryByRole('button', { name: 'Rebuild' })).toBeNull()
  noWrites()
})

it.each(['plan', 'grocery'])('requires fresh %s review after unavailable server', async route => {
  if (route === 'plan') await planReview()
  else await open()
  store.offline = true
  await confirm()
  noWrites()
  expect(screen.getByRole('alert').textContent).not.toContain('INTERNAL')
  store.offline = false
  await preview()
  noWrites()
  await confirm()
  expect([store.attempts, store.completed]).toEqual([1, 1])
  expect(store.a.lemon.quantity).toBe('2')
})

it.each(['plan', 'grocery'])('suppresses retired %s success and errors after dispatch', async route => {
  for (const reject of [false, true]) {
    store = fixture()
    const ui = route === 'plan' ? await planReview() : await open()
    const release = pause('commit')
    await confirm()
    expect(store.attempts).toBe(1)
    store.reject = reject
    store.user = { uid: 'B' }
    await act(async () => ui.rerender(tree()))
    await release()
    expect(store.completed).toBe(reject ? 0 : 1)
    expect(store.b).toEqual({})
    expect(screen.queryByText(/Done!|Recipe items rebuilt/)).toBeNull()
    expect(screen.queryByRole('alert')).toBeNull()
    ui.unmount()
  }
})

it.each(['plan', 'grocery'])('retires %s review even for a replacement auth object with the same UID', async route => {
  const ui = route === 'plan' ? await planReview() : await open()
  store.user = { uid: 'A' }
  await act(async () => ui.rerender(tree()))
  expect(screen.queryByRole('button', { name: 'Rebuild' })).toBeNull()
  noWrites()
})

it('rejects Monday rollover during Plan confirmation without switching the selected Monday', async () => {
  await planReview()
  const release = pause('recipe')
  await confirm()
  vi.setSystemTime(new Date(2026, 11, 21, 0, 1))
  await release()
  noWrites()
  expect(location.search).toBe('?week=' + week)
  expect(store.a).toEqual({ old, manual })
})

it.each(['plan', 'grocery'])('does not accept a %s confirmation after URL departure before unmount', async route => {
  if (route === 'plan') await planReview()
  else await open()
  history.pushState(null, '', '/recipes')
  await confirm()
  noWrites()
  expect(store.a).toEqual(route === 'plan' ? { manual, old } : {})
})

it.each(['plan', 'grocery'])('reconciles a rejected %s handoff before a new confirmation', async route => {
  if (route === 'plan') await planReview()
  else await open()
  store.reject = true
  await confirm()
  expect([store.attempts, store.completed]).toEqual([1, 0])
  expect(screen.getByRole('alert').textContent).toContain('Check the grocery list')
  expect(store.a).toEqual(route === 'plan' ? { manual, old } : {})
  store.reject = false
  store.reads = []
  await preview()
  expect(store.reads).toContain(pathA)
  expect(store.attempts).toBe(1)
  await confirm()
  expect([store.attempts, store.completed]).toEqual([2, 1])
  expect(store.a.lemon.quantity).toBe('2')
})

it('Plan restores the rebuild trigger after the changed-recipe catalog refresh finishes', async () => {
  await planReview()
  store.catalog.r = store.service.r = carrots
  const release = pause('catalog')
  await confirm()
  noWrites()
  await release()
  expect(screen.getByRole('alert').textContent).toContain('A recipe changed')
  expect(document.activeElement).toBe(button('Rebuild grocery list'))
  expect(store.a).toEqual({ manual, old })
})

it('rebuilds two garlic recipes together and preserves an old-name trip override and manual row', async () => {
  store.ids = ['r', 'second']
  store.service = {
    r: { title: 'Garlic One', content: body('3 garlic cloves, minced') },
    second: { title: 'Garlic Two', content: body('4 cloves garlic, peeled and chopped') },
  }
  store.a = {
    old: { ...old, name: 'garlic cloves, minced', needThisTrip: true },
    manual: { ...manual, name: 'garlic' },
  }
  await open()
  await confirm()
  expect(store.completed).toBe(1)
  expect(Object.values(store.a)).toEqual(expect.arrayContaining([
    expect.objectContaining({ name: 'garlic', quantity: '7', unit: 'cloves', sourceRecipeIDs: ['r', 'second'], needThisTrip: true, isManual: false }),
    expect.objectContaining({ id: 'manual', name: 'garlic', isManual: true }),
  ]))
  expect(Object.values(store.a)).toHaveLength(2)
})
