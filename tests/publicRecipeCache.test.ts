// @vitest-environment jsdom
import { afterEach, expect, it, vi } from 'vitest'

const f = vi.hoisted(() => ({
  db: { app: { options: {} } }, catalog: { name: 'public' }, read: vi.fn(), clear: vi.fn(),
  terminate: vi.fn(), deleteApp: vi.fn(), multi: vi.fn(() => 'multi-tab'), initialize: vi.fn(),
}))
vi.mock('@/lib/firebase', () => ({ db: f.db }))
vi.mock('firebase/app', () => ({ initializeApp: () => ({}), deleteApp: f.deleteApp }))
vi.mock('firebase/firestore', () => ({
  collection: (db: unknown, path: string) => ({ db, path }), getDocs: f.read, terminate: f.terminate,
  clearIndexedDbPersistence: f.clear, initializeFirestore: (...args: unknown[]) => { f.initialize(...args); return f.catalog },
  persistentLocalCache: (options: unknown) => options, persistentMultipleTabManager: f.multi,
}))
import { readPublicRecipes, clearPublicRecipeCache } from '@/lib/publicRecipeCache'

afterEach(() => { vi.unstubAllGlobals(); vi.unstubAllEnvs(); vi.clearAllMocks() })

it('serializes a catalog read and sign-out clearing on the same origin lock', async () => {
  let preceding = Promise.resolve<unknown>(undefined)
  const request = vi.fn((_name: string, task: () => Promise<unknown>) => {
    preceding = preceding.then(task)
    return preceding
  })
  vi.stubGlobal('indexedDB', {})
  vi.stubGlobal('navigator', { locks: { request } })
  await Promise.all([readPublicRecipes(), clearPublicRecipeCache()])
  expect(request.mock.calls.map(call => call[0])).toEqual(['mea-public-recipes', 'mea-public-recipes'])
  expect(f.read).toHaveBeenCalledExactlyOnceWith({ db: f.catalog, path: 'recipes' })
  expect(f.initialize.mock.calls[0][1]).toEqual({ localCache: { tabManager: 'multi-tab' } })
  expect(f.clear).toHaveBeenCalledExactlyOnceWith(f.catalog)
  expect(f.deleteApp.mock.invocationCallOrder[0]).toBeLessThan(f.clear.mock.invocationCallOrder[0])
})

it('keeps emulator reads in memory even with persistence APIs available', async () => {
  vi.stubEnv('NEXT_PUBLIC_USE_FIRESTORE_EMULATOR', 'true')
  vi.stubGlobal('indexedDB', {})
  vi.stubGlobal('navigator', { locks: {} })
  await readPublicRecipes()
  await clearPublicRecipeCache()
  expect(f.read).toHaveBeenCalledExactlyOnceWith({ db: f.db, path: 'recipes' })
  expect(f.initialize).not.toHaveBeenCalled()
})
