import { beforeEach, describe, expect, it, vi } from 'vitest'

const firestore = vi.hoisted(() => ({
  getDocs: vi.fn(),
  runTransaction: vi.fn(),
  serverTimestamp: vi.fn(() => 'SERVER_TIMESTAMP'),
}))

vi.mock('firebase/firestore', async importOriginal => {
  const actual = await importOriginal<typeof import('firebase/firestore')>()
  return {
    ...actual,
    collection: vi.fn((_db, ...segments: string[]) => ({ path: segments.join('/') })),
    doc: vi.fn((root: { path?: string }, ...segments: string[]) => ({
      path: root?.path ? [root.path, ...segments].join('/') : segments.join('/'),
    })),
    getDocs: firestore.getDocs,
    query: vi.fn((path: unknown) => path),
    where: vi.fn(),
    orderBy: vi.fn(),
    runTransaction: firestore.runTransaction,
    serverTimestamp: firestore.serverTimestamp,
  }
})

vi.mock('@/lib/firebase', () => ({ db: {} }))

import { logCookEvent, undoCookEvent } from '@/lib/cookEvents'

type Stored = Record<string, unknown>

function memoryTransaction(store: Map<string, Stored>) {
  return {
    get: vi.fn(async (ref: { path: string }) => ({
      exists: () => store.has(ref.path),
      data: () => store.get(ref.path),
    })),
    set: vi.fn((ref: { path: string }, data: Stored, options?: { merge: boolean }) =>
      store.set(ref.path, options?.merge ? { ...store.get(ref.path), ...data } : data)),
    update: vi.fn((ref: { path: string }, data: Stored) => {
      store.set(ref.path, { ...(store.get(ref.path) || {}), ...data })
    }),
    delete: vi.fn((ref: { path: string }) => store.delete(ref.path)),
  }
}

const planPath = 'users/user-1/pantry/root/weekPlans/2026-08-24'
const event = { recipeId: 'rice', weekID: '2026-08-24', role: 'side' } as const
const store = new Map<string, Stored>()
let transaction: ReturnType<typeof memoryTransaction>

beforeEach(() => {
  store.clear()
  transaction = memoryTransaction(store)
  firestore.runTransaction.mockReset().mockImplementation(async (_, callback) => callback(transaction))
})

describe('week plan cook events', () => {
  it('marks an unplanned dish once with the requested role and week', async () => {
    await logCookEvent('user-1', event)
    await logCookEvent('user-1', event)
    expect([...store.keys()]).toEqual([planPath])
    expect(store.get(planPath)).toMatchObject({
      weekID: event.weekID, weekStartISO: event.weekID,
      plannedRecipeIDs: [{ recipeID: 'rice', day: null, role: 'side' }], cookedRecipeIDs: ['rice'],
    })
    expect(transaction.set).toHaveBeenCalledOnce()
    expect(transaction.get.mock.calls.map(([ref]) => ref.path)).toEqual([planPath, planPath])
    expect(firestore.getDocs).not.toHaveBeenCalled()
  })

  it('preserves placements, roles, legacy entries and unrelated plan data on mark and repeated undo', async () => {
    const existing = {
      plannedRecipeIDs: ['other', { recipeID: 'rice', day: event.weekID, role: 'main' }],
      cookedRecipeIDs: ['other'], calendarEventIds: { monday: 'retained' },
    }
    store.set(planPath, existing)
    await logCookEvent('user-1', event)
    expect(store.get(planPath)).toMatchObject({ ...existing, cookedRecipeIDs: ['other', 'rice'] })
    await undoCookEvent('user-1', event)
    await undoCookEvent('user-1', event)
    expect(store.get(planPath)).toMatchObject(existing)
    expect(transaction.update).toHaveBeenCalledOnce()
    expect(transaction.delete).not.toHaveBeenCalled()
  })

  it('does not create a plan on undo', async () => {
    await undoCookEvent('user-1', event)
    expect(store.size).toBe(0)
  })

  it('repairs missing membership without duplicating a legacy cooked ID', async () => {
    store.set(planPath, { plannedRecipeIDs: ['other'], cookedRecipeIDs: ['rice'] })
    await logCookEvent('user-1', event)
    expect(store.get(planPath)).toMatchObject({
      plannedRecipeIDs: ['other', { recipeID: 'rice', day: null, role: 'side' }], cookedRecipeIDs: ['rice'],
    })
  })

  it('converges after a committed response is reported as uncertain', async () => {
    firestore.runTransaction.mockImplementationOnce(async (_, callback) => {
      await callback(transaction)
      throw new Error('response lost after commit')
    })
    await expect(logCookEvent('user-1', event)).rejects.toThrow('response lost')
    await logCookEvent('user-1', event)
    expect(transaction.set).toHaveBeenCalledOnce()
    expect(store.get(planPath)?.cookedRecipeIDs).toEqual(['rice'])
  })
})
