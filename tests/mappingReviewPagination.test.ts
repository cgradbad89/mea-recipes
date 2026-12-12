import { expect, it, vi } from 'vitest'
const mocks = vi.hoisted(() => ({ group: vi.fn(), recipe: vi.fn().mockResolvedValue(null) }))
vi.mock('server-only', () => ({}))
vi.mock('@/lib/firebaseAdmin', () => ({ getAdminDb: () => ({ collectionGroup: mocks.group, doc: (path: string) => ({ path }) }) }))
vi.mock('@/lib/recipes', () => ({ getRecipeById: mocks.recipe }))
import { loadMappingReviewQueuePage } from '@/lib/cookingModeMappingReviewQueue'

it('keeps revisions for a boundary recipe together across two cursor requests', async () => {
  const docs = ['a', 'a', 'a', 'a', 'a', 'a', 'a', 'a', 'a', 'a', 'b', 'b', 'b', 'c'].map((id, i) => {
    const path = 'recipes/' + id + '/mappingProposals'
    return { ref: { parent: { path }, path: path + '/' + i }, data: () => ({ recipeId: id, persistenceStatus: 'READY' }) }
  })
  let start = 0
  const query = {
    orderBy: () => query,
    startAfter: (ref: { path: string }) => { start = docs.findIndex(doc => doc.ref.path === ref.path) + 1; return query },
    limit: (max: number) => ({ get: async () => ({ docs: docs.slice(start, start + max) }) }),
  }
  mocks.group.mockReturnValue(query)
  const first = await loadMappingReviewQueuePage(null)
  expect(first.next).toBe(docs[9].ref.path)
  expect(mocks.recipe.mock.calls).toEqual([['a']])
  expect((await loadMappingReviewQueuePage(first.next)).next).toBeNull()
  expect(mocks.recipe.mock.calls).toEqual([['a'], ['b'], ['c']])
})
