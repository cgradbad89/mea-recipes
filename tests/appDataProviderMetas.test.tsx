// @vitest-environment jsdom
import { PathnameContext } from 'next/dist/shared/lib/hooks-client-context.shared-runtime'
import { StrictMode, useLayoutEffect } from 'react'
import { act, cleanup, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { RecipeMeta } from '@/lib/userdata'
import type { WeekPlanData } from '@/components/AppDataProvider'

const mocks = vi.hoisted(() => ({
  auth: { user: { uid: 'owner-a' } as { uid: string } | null, loading: false },
  read: vi.fn(),
  history: vi.fn(),
  recipesRead: vi.fn(),
}))
vi.mock('@/lib/AuthContext', () => ({ useAuth: () => mocks.auth }))
vi.mock('@/lib/firebase', () => ({ db: {} }))
vi.mock('firebase/firestore', () => ({
  collection: (_db: unknown, ...path: string[]) => path.join('/'),
  getDocs: (path: string) => path.endsWith('/meta') ? mocks.read(path) : mocks.history(path),
  orderBy: (field: string, direction: string) => [field, direction],
  query: (path: string, order: string[]) => {
    expect(order).toEqual(['weekStartISO', 'desc'])
    return path
  },
}))
vi.mock('@/lib/recipes', () => ({ getAllRecipes: mocks.recipesRead }))
vi.mock('@/lib/userdata', () => ({
  getFavoriteIDs: vi.fn().mockResolvedValue(new Set()),
  getWantToTryIDs: vi.fn().mockResolvedValue(new Set()),
}))
import { AppDataProvider, useAppData } from '@/components/AppDataProvider'
let current: ReturnType<typeof useAppData>
const commits: typeof current[] = []
function Probe() {
  const data = useAppData()
  useLayoutEffect(() => { current = data; commits.push(data) }, [data])
  return <output data-testid="meta">{JSON.stringify({
    data: data.metas, loading: data.metasLoading, error: data.metasError,
  })}</output>
}
function provider(strict = false) {
  const element = <AppDataProvider><Probe /></AppDataProvider>
  return strict ? <StrictMode>{element}</StrictMode> : element
}
function snapshot(note: string) {
  return { docs: [{ id: 'recipe', data: () => ({ note, overrides: { content: note } }) }] }
}
function deferred() {
  let resolve!: (value: ReturnType<typeof snapshot>) => void
  let reject!: (reason: Error) => void
  const promise = new Promise<ReturnType<typeof snapshot>>((yes, no) => { resolve = yes; reject = no })
  return { resolve, reject, promise }
}
function visible() { return JSON.parse(screen.getByTestId('meta').textContent!) as {
  data: Record<string, RecipeMeta>; loading: boolean; error: string | null
} }
beforeEach(() => {
  commits.length = 0
  mocks.history.mockReset().mockResolvedValue({ docs: [] })
  mocks.auth.user = { uid: 'owner-a' }
  mocks.auth.loading = false
  mocks.read.mockReset().mockResolvedValue(snapshot('initial'))
  mocks.recipesRead.mockReset().mockResolvedValue([])
})
afterEach(cleanup)

it('defers the full catalog on direct Grocery entry until the first populated snapshot requests it', async () => {
  render(<PathnameContext.Provider value="/grocery">{provider()}</PathnameContext.Provider>)
  expect(mocks.recipesRead).not.toHaveBeenCalled()
  await act(async () => current.requestCatalog())
  expect(mocks.recipesRead).toHaveBeenCalledOnce()
})

it('keeps the post-publication catalog when an older recipe load resolves later', async () => {
  let finishInitial!: (value: Array<{ id: string }>) => void
  const initial = new Promise<Array<{ id: string }>>(resolve => { finishInitial = resolve })
  mocks.recipesRead.mockReturnValueOnce(initial).mockResolvedValueOnce([{ id: 'published' }])
  render(provider())
  await act(async () => { await current.refetchRecipes() })
  expect(current.recipes.map(recipe => recipe.id)).toEqual(['published'])
  await act(async () => { finishInitial([{ id: 'previous' }]); await initial })
  expect(current.recipes.map(recipe => recipe.id)).toEqual(['published'])
  expect(current.recipesLoading).toBe(false)
})

describe('RecipeMeta provider request and owner boundaries', () => {
  it.each(['new-first', 'old-first'])('latest request wins when completion is %s', async order => {
    render(provider())
    await waitFor(() => expect(visible().data.recipe?.note).toBe('initial'))
    const old = deferred(), fresh = deferred()
    mocks.read.mockReturnValueOnce(old.promise).mockReturnValueOnce(fresh.promise)
    let requestA!: Promise<void>, requestB!: Promise<void>
    await act(async () => {
      requestA = current.refetchMetas()
      requestB = current.refetchMetas()
    })
    const rejectedA = expect(requestA).rejects.toThrow('superseded')
    if (order === 'new-first') {
      await act(async () => { fresh.resolve(snapshot('NEW')); await requestB })
      expect(visible().data.recipe.note).toBe('NEW')
      await act(async () => { old.resolve(snapshot('OLD')); await rejectedA })
    } else {
      await act(async () => { old.resolve(snapshot('OLD')); await rejectedA })
      expect(visible().loading).toBe(true)
      expect(visible().data.recipe.note).toBe('initial')
      await act(async () => { fresh.resolve(snapshot('NEW')); await requestB })
    }
    expect(visible()).toMatchObject({ data: { recipe: { note: 'NEW' } }, loading: false, error: null })
  })

  it('discards a pending A read after sign-out', async () => {
    const a = deferred()
    mocks.read.mockReturnValueOnce(a.promise)
    const view = render(provider())
    mocks.auth.user = null
    view.rerender(provider())
    expect(visible().data).toEqual({})
    await act(async () => { a.resolve(snapshot('A')); await a.promise })
    expect(visible()).toEqual({ data: {}, loading: false, error: null })
  })

  it('discards late A data while B loads and then publishes B normally', async () => {
    const a = deferred(), b = deferred()
    mocks.read.mockReturnValueOnce(a.promise).mockReturnValueOnce(b.promise)
    const view = render(provider())
    mocks.auth.user = { uid: 'owner-b' }
    view.rerender(provider())
    expect(visible()).toEqual({ data: {}, loading: true, error: null })
    await act(async () => { a.resolve(snapshot('A')); await a.promise })
    expect(visible()).toEqual({ data: {}, loading: true, error: null })
    await act(async () => { b.resolve(snapshot('B')); await b.promise })
    expect(visible().data.recipe.note).toBe('B')
    expect(mocks.read.mock.calls.map(call => call[0])).toEqual([
      'users/owner-a/recipes/root/meta', 'users/owner-b/recipes/root/meta',
    ])
  })

  it('hides already-loaded A data and errors on the first B render', async () => {
    const view = render(provider())
    await waitFor(() => expect(visible().data.recipe?.note).toBe('initial'))
    mocks.read.mockRejectedValueOnce(new Error('A failure'))
    await act(async () => { await expect(current.refetchMetas()).rejects.toThrow('A failure') })
    const b = deferred()
    mocks.read.mockReturnValueOnce(b.promise)
    mocks.auth.user = { uid: 'owner-b' }
    view.rerender(provider())
    expect(visible()).toEqual({ data: {}, loading: true, error: null })
    await act(async () => { b.resolve(snapshot('B')); await b.promise })
  })

  it('rejects an imperative failed read, exposes the error, and successfully retries', async () => {
    render(provider())
    await waitFor(() => expect(visible().loading).toBe(false))
    const failure = new Error('metadata offline')
    mocks.read.mockRejectedValueOnce(failure)
    await act(async () => { await expect(current.refetchMetas()).rejects.toBe(failure) })
    expect(visible()).toMatchObject({ loading: false, error: 'metadata offline' })
    mocks.read.mockResolvedValueOnce(snapshot('retry'))
    await act(async () => { await expect(current.refetchMetas()).resolves.toBeUndefined() })
    expect(visible()).toMatchObject({ data: { recipe: { note: 'retry' } }, error: null, loading: false })
  })

  it('handles a passive load rejection without an unhandled promise', async () => {
    mocks.read.mockRejectedValueOnce(new Error('passive offline'))
    render(provider())
    await waitFor(() => expect(visible().error).toBe('passive offline'))
    expect(visible().loading).toBe(false)
  })

  it('retires the first Strict Mode effect request', async () => {
    const replayed = deferred(), active = deferred()
    mocks.read.mockReturnValueOnce(replayed.promise).mockReturnValueOnce(active.promise)
    const view = render(provider(true))
    expect(mocks.read).toHaveBeenCalledTimes(2)
    await act(async () => { active.resolve(snapshot('current')); await active.promise })
    await act(async () => { replayed.resolve(snapshot('retired')); await replayed.promise })
    expect(visible().data.recipe.note).toBe('current')
    mocks.auth.user = null
    view.rerender(provider(true))
    expect(visible().data).toEqual({})
  })

  it('retires an unmounted instance and rejects its imperative pending read', async () => {
    const view = render(provider())
    await waitFor(() => expect(visible().loading).toBe(false))
    const pending = deferred()
    mocks.read.mockReturnValueOnce(pending.promise)
    let request!: Promise<void>
    await act(async () => { request = current.refetchMetas() })
    const rejected = expect(request).rejects.toThrow('superseded')
    view.unmount()
    render(provider())
    await waitFor(() => expect(visible().loading).toBe(false))
    await act(async () => { pending.resolve(snapshot('retired')); await rejected })
    expect(visible().data.recipe.note).toBe('initial')
  })

  it('rejects callbacks captured for a previous owner without starting another read', async () => {
    const view = render(provider())
    await waitFor(() => expect(visible().loading).toBe(false))
    const staleRefetch = current.refetchMetas
    mocks.auth.user = { uid: 'owner-b' }
    view.rerender(provider())
    await waitFor(() => expect(visible().loading).toBe(false))
    await expect(staleRefetch()).rejects.toThrow('no longer current')
    expect(mocks.read).toHaveBeenCalledTimes(2)
  })
})

describe('retired metadata failures and owner generations', () => {
  it('does not let an older failed read replace a newer successful state or error', async () => {
    const old = deferred(), fresh = deferred()
    mocks.read.mockReturnValueOnce(old.promise)
    render(provider())
    mocks.read.mockReturnValueOnce(fresh.promise)
    let request!: Promise<void>
    await act(async () => { request = current.refetchMetas() })
    await act(async () => { fresh.resolve(snapshot('saved')); await request })
    await act(async () => { old.reject(new Error('old failure')); await old.promise.catch(() => {}) })
    expect(visible()).toMatchObject({ data: { recipe: { note: 'saved' } }, loading: false, error: null })
  })

  it('does not revive the first A request after A → B → A', async () => {
    const aOld = deferred(), b = deferred(), aCurrent = deferred()
    mocks.read.mockReturnValueOnce(aOld.promise).mockReturnValueOnce(b.promise).mockReturnValueOnce(aCurrent.promise)
    const view = render(provider(true))
    // Strict Mode consumed the first two requests for A; switching owners retires both.
    mocks.auth.user = { uid: 'owner-b' }
    view.rerender(provider(true))
    mocks.auth.user = { uid: 'owner-a' }
    view.rerender(provider(true))
    await waitFor(() => expect(visible().data.recipe?.note).toBe('initial'))
    await act(async () => {
      aOld.resolve(snapshot('retired A')); b.resolve(snapshot('retired replay')); aCurrent.resolve(snapshot('retired B'))
      await Promise.all([aOld.promise, b.promise, aCurrent.promise])
    })
    expect(visible().data.recipe.note).toBe('initial')
  })
})

describe('Cooking history ownership and request order', () => {
  const week = (id: string): WeekPlanData => ({
    weekID: '2026-12-14', weekStartISO: '2026-12-14', plannedRecipeIDs: [], cookedRecipeIDs: [id],
  })
  const rows = (id: string) => ({ docs: [{ data: () => week(id) }] })
  const pending = () => {
    const read = Promise.withResolvers<ReturnType<typeof rows>>()
    mocks.history.mockReturnValueOnce(read.promise)
    return read
  }
  const state = (data: typeof current = current) => ({
    weeks: data.cookingHistory, loading: data.cookingHistoryLoading, error: data.cookingHistoryError,
  })
  const loading = { weeks: [], loading: true, error: null }
  const empty = { ...loading, loading: false }

  async function loaded() {
    mocks.history.mockResolvedValueOnce(rows('a'))
    const view = render(provider())
    await waitFor(() => expect(state()).toEqual({ ...empty, weeks: [week('a')] }))
    return view
  }

  it('masks rows and errors on the very first B commit, before the effect starts its read', async () => {
    const view = await loaded()
    mocks.history.mockRejectedValueOnce(Error('A offline'))
    await act(async () => { await current.refetchCookingHistory() })
    expect(state()).toEqual({ weeks: [week('a')], error: 'A offline', loading: false })
    const b = pending()
    mocks.auth.user = { uid: 'owner-b' }
    commits.length = 0
    view.rerender(provider())
    expect(state(commits[0])).toEqual(loading)
    await act(async () => b.resolve(rows('b')))
    expect(state()).toEqual({ ...empty, weeks: [week('b')] })
    expect(mocks.history.mock.calls.map(([path]) => path)).toEqual([
      'users/owner-a/pantry/root/weekPlans', 'users/owner-a/pantry/root/weekPlans',
      'users/owner-b/pantry/root/weekPlans',
    ])
  })

  it('retires a session while auth is pending, even if the same UID returns', async () => {
    const view = await loaded()
    const stale = current.refetchCookingHistory
    mocks.auth.loading = true
    view.rerender(provider())
    expect(state()).toEqual(loading)
    await act(async () => { await stale() })
    expect(mocks.history).toHaveBeenCalledOnce()
    const fresh = pending()
    mocks.auth.loading = false
    commits.length = 0
    view.rerender(provider())
    expect(state(commits[0])).toEqual(loading)
    await act(async () => fresh.resolve(rows('fresh')))
    expect(state()).toEqual({ ...empty, weeks: [week('fresh')] })
  })

  it('clears a failed read on the first guest commit and does not fetch as guest', async () => {
    mocks.history.mockRejectedValueOnce(Error('denied'))
    const view = render(provider())
    await waitFor(() => expect(state().error).toBe('denied'))
    mocks.auth.user = null
    commits.length = 0
    view.rerender(provider())
    expect(state(commits[0])).toEqual(empty)
    await act(async () => { await current.refetchCookingHistory() })
    expect(state()).toEqual(empty)
    expect(mocks.history).toHaveBeenCalledOnce()
  })

  it('does not revive old callbacks or reads on A → B → A', async () => {
    const first = pending(), b = pending(), last = pending()
    const view = render(provider())
    await waitFor(() => expect(mocks.history).toHaveBeenCalledOnce())
    const stale = current.refetchCookingHistory
    for (const uid of ['owner-b', 'owner-a']) {
      mocks.auth.user = { uid }
      await act(async () => view.rerender(provider()))
      await act(async () => { void stale() })
    }
    expect(mocks.history).toHaveBeenCalledTimes(3)
    await act(async () => last.resolve(rows('returning')))
    await act(async () => { first.resolve(rows('old')); b.reject(Error('retired')) })
    expect(state()).toEqual({ ...empty, weeks: [week('returning')] })
  })

  it.each(['success', 'failure'])('keeps a newer refresh pending through a retired %s', async outcome => {
    await loaded()
    const older = pending(), latest = pending()
    let first!: Promise<void>, second!: Promise<void>
    await act(async () => {
      first = current.refetchCookingHistory()
      second = current.refetchCookingHistory()
    })
    await act(async () => {
      if (outcome === 'success') older.resolve(rows('old'))
      else older.reject(Error('retired'))
      await first
    })
    expect(state()).toEqual({ ...loading, weeks: [week('a')] })
    await act(async () => { latest.resolve(rows('fresh')); await second })
    expect(state()).toEqual({ ...empty, weeks: [week('fresh')] })
  })

  it.each(['success', 'failure'])('ignores an older %s after the latest denial and retries to empty', async outcome => {
    await loaded()
    const older = pending(), latest = pending()
    let first!: Promise<void>, second!: Promise<void>
    await act(async () => {
      first = current.refetchCookingHistory()
      second = current.refetchCookingHistory()
    })
    await act(async () => { latest.reject(Error('current failure')); await second })
    const denied = { weeks: [week('a')], error: 'current failure', loading: false }
    expect(state()).toEqual(denied)
    await act(async () => {
      if (outcome === 'success') older.resolve(rows('old'))
      else older.reject(Error('retired'))
      await first
    })
    expect(state()).toEqual(denied)
    await act(async () => { await current.refetchCookingHistory() })
    expect(state()).toEqual(empty)
  })

  it('keeps the latest same-owner result on reverse completion', async () => {
    const first = pending(), latest = pending()
    render(provider())
    await waitFor(() => expect(mocks.history).toHaveBeenCalledOnce())
    await act(async () => { void current.refetchCookingHistory() })
    await act(async () => latest.resolve(rows('new')))
    await act(async () => first.resolve(rows('old')))
    expect(state()).toEqual({ ...empty, weeks: [week('new')] })
  })

  it('retires the first Strict Mode load across cleanup and replay', async () => {
    const first = pending(), replay = pending()
    render(provider(true))
    await waitFor(() => expect(mocks.history).toHaveBeenCalledTimes(2))
    await act(async () => replay.resolve(rows('new')))
    await act(async () => first.reject(Error('retired')))
    expect(state()).toEqual({ ...empty, weeks: [week('new')] })
  })

  it('resolves retired work harmlessly and refuses refreshes on an unmounted provider', async () => {
    const view = await loaded()
    const stale = current.refetchCookingHistory
    const read = pending()
    let request!: Promise<void>
    await act(async () => { request = stale() })
    view.unmount()
    await loaded()
    await act(async () => { read.reject(Error('retired')); await request; await stale() })
    expect(mocks.history).toHaveBeenCalledTimes(3)
    expect(state()).toEqual({ ...empty, weeks: [week('a')] })
  })
})
