// @vitest-environment jsdom
import { useLayoutEffect } from 'react'
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { AuthProvider, useAuth } from '@/lib/AuthContext'
import { AppDataProvider, useAppData, type WeekPlanData } from '@/components/AppDataProvider'
import AuthButton from '@/components/AuthButton'
import DiscoverPage from '@/app/discover/page'
import { invalidateRecipeCache } from '@/lib/recipes'
import { AI_CACHE_ID, aiCacheKey } from '@/lib/aiConfig'

type Owner = 'A' | 'B'
const service = vi.hoisted(() => ({
  authChanged: (_user: unknown): void => { throw Error('No auth observer') },
  popup: vi.fn(), read: vi.fn(), catalog: vi.fn(), write: vi.fn(),
}))
vi.mock('@/lib/firebase', () => ({ auth: {}, googleProvider: {}, db: {} }))
vi.mock('firebase/auth', () => ({
  getRedirectResult: async () => null,
  onAuthStateChanged: (_auth: unknown, observer: (user: unknown) => void) => {
    service.authChanged = observer
    return vi.fn()
  },
  signOut: async () => service.authChanged(null),
  signInWithPopup: async () => service.authChanged(service.popup()),
}))
vi.mock('@/lib/publicRecipeCache', () => ({
  readPublicRecipes: service.catalog, clearPublicRecipeCache: async () => {},
}))
vi.mock('firebase/firestore', () => ({
  collection: (_db: unknown, ...path: string[]) => path.join('/'),
  doc: (path: string, id: string) => path + '/' + id,
  orderBy: (field: string, direction: string) => [field, direction],
  query: (path: string, order: string[]) => {
    expect(order).toEqual(['weekStartISO', 'desc'])
    return path
  },
  getDocs: service.read,
  onSnapshot: (path: string, next: (snapshot: unknown) => void) => {
    expect(path).toMatch(/^users\/[AB]\/pantry\/root\/weekPlans\/\d{4}-\d\d-\d\d$/)
    next({ exists: () => false })
    return vi.fn()
  },
  setDoc: service.write, runTransaction: service.write, addDoc: service.write, updateDoc: service.write,
}))

const recipes = [
  { id: 'a', title: 'Amber rice', cuisine: 'Italian', category: 'Pasta, Noodles & Rice' },
  { id: 'b', title: 'Blue bowl', cuisine: 'Thai', category: 'Salads & Bowls' },
]
function weeks(owner: Owner): WeekPlanData[] {
  return (owner === 'A' ? ['2026-12-14', '2026-12-07'] : ['2026-12-14']).map(weekID => ({
    weekID, weekStartISO: weekID, plannedRecipeIDs: [], cookedRecipeIDs: [owner.toLowerCase()],
  }))
}
function snapshot(rows: WeekPlanData[]) {
  return { docs: rows.map(row => ({ id: row.weekID, data: () => row })) }
}
const reads: Array<{ owner: Owner } & PromiseWithResolvers<ReturnType<typeof snapshot>>> = []
const recommendations = '/api/recommendations'
const ideas = '/api/new-recipe-suggestions'
const recKey = aiCacheKey('mea-recommendations-cache-v2', 'B')
const ideaKey = aiCacheKey('mea-new-suggestions-cache-v2', 'B')
const posts: { owner: Owner; url: string; body: unknown }[] = []
const replies = (source: string) => ({
  picks: { cookAgain: recipes.map(({ title }) => ({ title, reason: 'Pick ' + source })), tryNew: [], longTime: [] },
  ideas: [{ title: 'Idea ' + source, cuisine: 'Thai', category: 'Sides', description: 'Mint', searchQuery: 'mint side' }],
})
let token: PromiseWithResolvers<void> | undefined
let response: PromiseWithResolvers<Response> | undefined
let current: ReturnType<typeof useAppData>
let owner: string | undefined
const user = (uid: Owner) => ({
  uid, displayName: uid, providerData: [],
  getIdTokenResult: async () => ({ claims: {} }),
  getIdToken: async () => { await token?.promise; return 'fixture-' + uid },
})

function Probe() {
  const data = useAppData()
  const { user } = useAuth()
  useLayoutEffect(() => {
    current = data
    owner = user?.uid
  }, [data, user])
  return null
}

function tree(visible = true) {
  return <AuthProvider><AppDataProvider>
    <Probe /><AuthButton />{visible && <DiscoverPage />}
  </AppDataProvider></AuthProvider>
}
async function change(uid: Owner) {
  await act(async () => service.authChanged(user(uid)))
  expect(owner).toBe(uid)
}
async function open(uid: Owner) {
  const view = render(tree())
  await change(uid)
  return view
}
const button = (name: string) => screen.getByRole<HTMLButtonElement>('button', { name })
async function click(name: string) {
  const target = button(name)
  expect(target.disabled).toBe(false)
  await act(async () => { fireEvent.click(target) })
}
async function switchTo(uid: Owner) {
  fireEvent.click(screen.getByLabelText('Account'))
  await click('Sign out')
  await click('Sign out')
  expect(owner).toBeUndefined()
  service.popup.mockReturnValueOnce(user(uid))
  await click('Continue with Google')
  expect(owner).toBe(uid)
}
async function release(index: number, uid: Owner, result: WeekPlanData[] | Error = weeks(uid)) {
  const read = reads[index]
  expect(read.owner).toBe(uid)
  await act(async () => {
    if (result instanceof Error) read.reject(result)
    else read.resolve(snapshot(result))
  })
}
function expectHistory(rows: WeekPlanData[], loading = false, error: string | null = null) {
  expect(owner).toBe('B')
  expect(current.cookingHistory).toEqual(rows)
  expect(current.cookingHistoryLoading).toBe(loading)
  expect(current.cookingHistoryError).toBe(error)
}
async function expectBlocked(warm: boolean) {
  const count = posts.length
  for (const [view, initial] of [['For you', 'Get Suggestions'], ['New ideas', 'Suggest new recipes to try']]) {
    await click(view)
    const action = button(warm ? 'Refresh' : initial)
    expect(action.disabled).toBe(true)
    fireEvent.click(action)
    expect(screen.queryByText(/Cooked during/)).toBeNull()
  }
  expect(posts).toHaveLength(count)
  await click('For you')
}
function expectFacts() {
  const card = (id: string) => document.querySelector(`a[href="/recipes/${id}"]`)!.closest('.discover-pick')!
  expect(card('a').querySelector('[aria-label="Your activity"]')).toBeNull()
  expect(Array.from(card('b').querySelectorAll('li'), li => li.textContent)).toEqual([
    'One of your favorites', 'You rated this 4.5 stars', 'On your Want to Try list', 'Cooked during one week',
  ])
  expect(screen.queryByText('Cooked during 2 different weeks')).toBeNull()
}
async function requestB(warm = false, empty = false) {
  const count = posts.length
  await click('For you')
  await click(warm ? 'Refresh' : 'Get Suggestions')
  const source = empty ? 'empty' : 'b'
  expect.soft(screen.queryAllByText(new RegExp('Pick ' + source))).toHaveLength(2)
  if (empty) expect(screen.queryByText(/Cooked during/)).toBeNull()
  await click('New ideas')
  await click(warm ? 'Refresh' : 'Suggest new recipes to try')
  expect.soft(screen.queryByText('Idea ' + (empty ? 'Empty' : 'B'))).toBeTruthy()
  expect(posts.slice(count)).toEqual([
    { owner: 'B', url: recommendations, body: {
      recipes, cookCounts: empty ? {} : { b: 1 }, ratings: { b: 4.5 }, favorites: ['b'],
    } },
    { owner: 'B', url: ideas, body: {
      topCuisines: empty ? [] : ['Thai'], topCategories: empty ? [] : ['Salads & Bowls'],
      recentTitles: empty ? [] : ['Blue bowl'],
    } },
  ])
  for (const [key, data] of [[recKey, replies(source).picks], [ideaKey, replies(source).ideas]] as const) {
    expect.soft(JSON.parse(localStorage.getItem(key)!)).toEqual({ identity: AI_CACHE_ID, timestamp: Date.now(), data })
  }
  await click('For you')
  if (!empty) expectFacts()
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date('2026-12-20T17:00:00Z'))
  vi.stubGlobal('matchMedia', () => ({ matches: false }))
  window.history.replaceState({}, '', '/discover#for-you')
  invalidateRecipeCache()
  service.catalog.mockResolvedValue({ docs: recipes.map(recipe => ({ id: recipe.id, data: () => recipe })) })
  service.read.mockImplementation((path: string) => {
    const uid = path.split('/')[1] as Owner
    expect(['A', 'B']).toContain(uid)
    if (path === 'users/' + uid + '/pantry/root/weekPlans') {
      const read = { owner: uid, ...Promise.withResolvers<ReturnType<typeof snapshot>>() }
      reads.push(read)
      return read.promise
    }
    expect(path).toMatch(/^users\/[AB]\/recipes\/root\/(favorites|wantToTry|meta)$/)
    return Promise.resolve({ docs: [{ id: uid.toLowerCase(), data: () => ({ rating: uid === 'B' ? 4.5 : 3 }) }] })
  })
  vi.stubGlobal('fetch', vi.fn((url: string, init: RequestInit) => {
    const uid = (['A', 'B'] as const).find(id => new Headers(init.headers).get('Authorization') === 'Bearer fixture-' + id)
    if (!uid || init.method !== 'POST' || ![recommendations, ideas].includes(url)) throw Error('Unexpected request')
    const body = JSON.parse(String(init.body))
    posts.push({ owner: uid, url, body })
    // Derive the response from the actual request, independently of its credentials and cache key.
    const source = url === recommendations ? Object.keys(body.cookCounts)[0]
      : recipes.find(recipe => recipe.title === body.recentTitles[0])?.id
    const data = replies(source ?? 'empty')
    return response?.promise ?? Promise.resolve(Response.json(url === recommendations ? data.picks : data.ideas))
  }))
})
afterEach(() => {
  cleanup()
  expect(service.write).not.toHaveBeenCalled()
  expect(fetch).toHaveBeenCalledTimes(posts.length)
  token = response = undefined
  reads.length = posts.length = 0
  vi.restoreAllMocks()
  localStorage.clear()
  vi.unstubAllGlobals()
  vi.useRealTimers()
})

it.each([true, false])('uses a cold B profile, empty = %s', async empty => {
  await open('B')
  await expectBlocked(false)
  await release(0, 'B', empty ? [] : weeks('B'))
  expectHistory(empty ? [] : weeks('B'))
  await requestB(false, empty)
  expect(reads).toHaveLength(1)
})

it.each([
  { warm: false, early: false }, { warm: false, early: true },
  { warm: true, early: false }, { warm: true, early: true },
])('isolates B through sign-out and popup sign-in, warm=$warm, A first=$early', async ({ warm, early }) => {
  const view = await open(warm ? 'B' : 'A')
  if (warm) {
    await release(0, 'B')
    await requestB()
    await switchTo('A')
    expect(screen.queryByText(/Pick b/)).toBeNull()
  }
  await switchTo('B')
  const a = warm ? 1 : 0
  if (early) await release(a, 'A')
  await expectBlocked(warm)
  expectHistory([], true)
  await release(a + 1, 'B')
  if (!early) await release(a, 'A')
  expectHistory(weeks('B'))
  await requestB(warm)
  view.rerender(tree(false))
  view.rerender(tree())
  expectFacts()
  expect(reads).toHaveLength(a + 2)
  expect(posts).toHaveLength(warm ? 4 : 2)
})

it('restores valid activity on a clean direct switch without a remount', async () => {
  await open('A')
  await release(0, 'A')
  await click('Get Suggestions')
  expect(screen.getByText('Cooked during 2 different weeks')).toBeTruthy()
  await change('B')
  expectHistory([], true)
  await release(1, 'B')
  await requestB()
})

it('uses only B when Discover is away for the transition and A completes last', async () => {
  const view = await open('A')
  view.rerender(tree(false))
  await change('B')
  await release(1, 'B')
  await release(0, 'A')
  view.rerender(tree())
  await requestB()
})

it.each(['before', 'after'])('ignores an A rejection %s B succeeds', async when => {
  await open('A')
  await change('B')
  if (when === 'before') {
    await release(0, 'A', Error('retired'))
    expectHistory([], true)
    await expectBlocked(false)
  }
  await release(1, 'B')
  if (when === 'after') await release(0, 'A', Error('retired'))
  expectHistory(weeks('B'))
  await requestB()
})

it('keeps a B denial through a late A success, blocking both cached actions until retry', async () => {
  await open('B')
  await release(0, 'B')
  await requestB()
  await change('A')
  await change('B')
  await release(2, 'B', Error('denied'))
  await release(1, 'A')
  expectHistory([], false, 'denied')
  await expectBlocked(true)
  await act(async () => { void current.refetchCookingHistory() })
  await expectBlocked(true)
  await release(3, 'B')
  expectFacts()
  await requestB(true)
})

it('never reads or removes old namespaces, including on a fresh root, and clears only current picks', async () => {
  const old = replies('a')
  const legacy = [
    [aiCacheKey('mea-recommendations-cache', 'B'), old.picks],
    [aiCacheKey('mea-new-suggestions-cache', 'B'), old.ideas],
    [aiCacheKey('mea-recommendations-cache-v2', 'A'), old.picks],
    ['unrelated', { keep: true }],
  ] as const
  const preserved = legacy.map(([key, data]) => [key, JSON.stringify({ data, identity: AI_CACHE_ID, timestamp: Date.now() })] as const)
  for (const [key, value] of preserved) localStorage.setItem(key, value)
  const get = vi.spyOn(Storage.prototype, 'getItem')
  const first = await open('B')
  await release(0, 'B')
  expect(screen.queryAllByText(/Pick a/)).toHaveLength(0)
  await click('New ideas')
  expect(screen.queryByText('Idea A')).toBeNull()
  first.unmount()
  invalidateRecipeCache()
  const view = await open('B')
  await release(1, 'B')
  expect(screen.queryByRole('button', { name: 'Refresh' })).toBeNull()
  expect(fetch).not.toHaveBeenCalled()
  await requestB()
  view.unmount()
  invalidateRecipeCache()
  await open('B')
  await expectBlocked(true)
  await release(2, 'B')
  expectFacts()
  expect(screen.getAllByText(/Pick b/)).toHaveLength(2)
  await click('New ideas')
  expect(screen.getByText('Idea B')).toBeTruthy()
  await click('For you')
  await click('Clear suggestions')
  expect(localStorage.getItem(recKey)).toBeNull()
  expect(localStorage.getItem(ideaKey)).toBeTruthy()
  expect(posts).toHaveLength(2)
  expect(get).toHaveBeenCalledWith(recKey)
  for (const [key, value] of preserved) {
    expect(get).not.toHaveBeenCalledWith(key)
    expect(localStorage.getItem(key)).toBe(value)
  }
})

it.each([recommendations, ideas])('retires credentials, responses and rejections for %s', async url => {
  const isIdea = url === ideas
  const start = async () => {
    await click(isIdea ? 'New ideas' : 'For you')
    await click(isIdea ? 'Suggest new recipes to try' : 'Get Suggestions')
  }
  await open('A')
  await release(0, 'A')
  token = Promise.withResolvers<void>()
  await start()
  await change('B')
  await act(async () => token!.resolve())
  expect(posts).toHaveLength(0)
  token = undefined
  await release(1, 'B')
  for (const reject of [false, true]) {
    response = Promise.withResolvers<Response>()
    await start()
    expect(posts.at(-1)?.owner).toBe('B')
    await change('A')
    await act(async () => {
      if (reject) response!.reject(Error('retired failure'))
      else response!.resolve(Response.json(isIdea ? replies('old').ideas : replies('old').picks))
    })
    expect(screen.queryByText(/old|retired failure/)).toBeNull()
    expect(localStorage.getItem(isIdea ? ideaKey : recKey)).toBeNull()
    await change('B')
    await release(reads.length - 1, 'B')
  }
  expect(posts).toHaveLength(2)
})

it('retires both pending replies when the current history changes', async () => {
  await open('B')
  await release(0, 'B')
  response = Promise.withResolvers<Response>()
  await click('Get Suggestions')
  const first = response
  response = Promise.withResolvers<Response>()
  await click('New ideas')
  await click('Suggest new recipes to try')
  expect(posts).toHaveLength(2)
  await act(async () => { void current.refetchCookingHistory() })
  await release(1, 'B', [])
  await act(async () => {
    first.resolve(Response.json(replies('old').picks))
    response!.reject(Error('obsolete'))
  })
  expect(screen.queryByText('obsolete')).toBeNull()
  await click('For you')
  expect(screen.queryByText(/Pick old/)).toBeNull()
  expect(localStorage.getItem(recKey)).toBeNull()
  expect(localStorage.getItem(ideaKey)).toBeNull()
})
