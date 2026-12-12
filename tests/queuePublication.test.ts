import { beforeEach, describe, expect, it, vi } from 'vitest'

const firestore = vi.hoisted(() => ({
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
    runTransaction: firestore.runTransaction,
    serverTimestamp: firestore.serverTimestamp,
  }
})

vi.mock('@/lib/firebase', () => ({ db: {} }))

import { publishQueuedRecipe, publishQueuedRecipeInTransaction, buildRecipeContent } from '@/lib/queue'
import { RecipeAlreadyExistsError, type SharedRecipeWrite } from '@/lib/recipes'
import type { RecipeNutrition } from '@/types/recipe'

const recipe: SharedRecipeWrite = {
  recipeID: '',
  title: 'Queue Collision',
  content: 'INGREDIENTS\n1 test ingredient',
  category: 'Sides',
  cuisine: 'test',
  imageURL: '',
  sourceURL: '',
  sourceFile: '',
  labels: 'Recipes',
  hasImage: 'false',
  created: '',
  modified: '',
}

function snapshot(exists: boolean, data: Record<string, unknown> = {}) {
  return { exists: () => exists, data: () => data }
}

function transactionWith(states: Record<string, ReturnType<typeof snapshot>>) {
  return {
    get: vi.fn(async (ref: { path: string }) => states[ref.path] || snapshot(false)),
    set: vi.fn(),
    update: vi.fn(),
  }
}

describe('atomic queue publication', () => {
  beforeEach(() => firestore.runTransaction.mockReset())

  it('creates the recipe and marks the queue item published in one transaction', async () => {
    const transaction = transactionWith({
      'users/user-1/recipeQueue/queue-1': snapshot(true, { status: 'pending' }),
    })
    await expect(publishQueuedRecipeInTransaction(transaction as never, 'user-1', 'queue-1', recipe, 'user-1')).resolves.toEqual({
      recipeId: 'queue-collision',
      created: true,
    })
    expect(transaction.set).toHaveBeenCalledWith(
      expect.objectContaining({ path: 'recipes/queue-collision' }),
      expect.objectContaining({ title: 'Queue Collision', recipeID: 'queue-collision', addedBy: 'user-1' }),
    )
    expect(transaction.update).toHaveBeenCalledWith(
      expect.objectContaining({ path: 'users/user-1/recipeQueue/queue-1' }),
      expect.objectContaining({ status: 'published', publishedRecipeId: 'queue-collision' }),
    )
  })

  it('normalizes new accented titles and recognizes a previously published legacy ID', async () => {
    const accented = { ...recipe, title: 'Crème brûlée' }
    const pending = transactionWith({ 'users/user-1/recipeQueue/q': snapshot(true, { status: 'pending' }) })
    expect((await publishQueuedRecipeInTransaction(pending as never, 'user-1', 'q', accented, 'user-1')).recipeId).toBe('creme-brulee')
    const previous = transactionWith({
      'users/user-1/recipeQueue/q': snapshot(true, { status: 'published', publishedRecipeId: 'cr-me-br-l-e' }),
      'recipes/cr-me-br-l-e': snapshot(true, { title: accented.title }),
    })
    expect(await publishQueuedRecipeInTransaction(previous as never, 'user-1', 'q', accented, 'user-1'))
      .toEqual({ recipeId: 'cr-me-br-l-e', created: false })
    expect(previous.set).not.toHaveBeenCalled()
  })

  it('publishes captured comments solely to owner metadata and keeps existing notes through a merge', async () => {
    const topComments = ['Try lemon.']
    const transaction = transactionWith({ 'users/user-1/recipeQueue/q': snapshot(true, { status: 'pending', topComments }) })
    await publishQueuedRecipeInTransaction(transaction as never, 'user-1', 'q', { ...recipe, topComments } as SharedRecipeWrite, 'user-1')
    const writes = transaction.set.mock.calls
    expect(writes[0][1]).not.toHaveProperty('topComments')
    expect(writes[1]).toEqual([{ path: 'users/user-1/recipes/root/meta/queue-collision' }, { recipeID: 'queue-collision', topComments }, { merge: true }])
  })

  it('leaves the pending queue item and existing recipe untouched on collision', async () => {
    const existing = { title: 'Original', content: 'original bytes' }
    const transaction = transactionWith({
      'users/user-1/recipeQueue/queue-1': snapshot(true, { status: 'pending' }),
      'recipes/queue-collision': snapshot(true, existing),
    })
    await expect(publishQueuedRecipeInTransaction(transaction as never, 'user-1', 'queue-1', recipe, 'user-1'))
      .rejects.toBeInstanceOf(RecipeAlreadyExistsError)
    expect(transaction.set).not.toHaveBeenCalled()
    expect(transaction.update).not.toHaveBeenCalled()
    expect(existing).toEqual({ title: 'Original', content: 'original bytes' })
  })

  it('recognizes a completed publication retry without writing again', async () => {
    const transaction = transactionWith({
      'users/user-1/recipeQueue/queue-1': snapshot(true, {
        status: 'published',
        publishedRecipeId: 'queue-collision',
      }),
      'recipes/queue-collision': snapshot(true, { title: 'Queue Collision' }),
    })
    await expect(publishQueuedRecipeInTransaction(transaction as never, 'user-1', 'queue-1', recipe, 'user-1')).resolves.toEqual({
      recipeId: 'queue-collision',
      created: false,
    })
    expect(transaction.set).not.toHaveBeenCalled()
    expect(transaction.update).not.toHaveBeenCalled()
  })

  it('does not report published status when the recipe write transaction fails', async () => {
    firestore.runTransaction.mockRejectedValueOnce(new Error('simulated commit failure'))

    await expect(publishQueuedRecipe('user-1', 'queue-1', recipe, 'user-1'))
      .rejects.toThrow('simulated commit failure')
  })

  it('preserves complete publisher nutrition on the recipe document', async () => {
    const nutrition: RecipeNutrition = {
      calories: 420, protein_g: 28, carbs_g: 36, fat_g: 18, fiber_g: 6, sugar_g: 7,
      servings: 4, total: { calories: 1680, protein_g: 112, carbs_g: 144, fat_g: 72, fiber_g: 24, sugar_g: 28 },
      source: 'source_site', confidence: 'high',
    }
    const transaction = transactionWith({
      'users/user-1/recipeQueue/queue-1': snapshot(true, { status: 'pending' }),
    })

    await publishQueuedRecipeInTransaction(transaction as never, 'user-1', 'queue-1', {
      ...recipe, nutrition, nutritionStatus: 'computed',
    }, 'user-1')

    expect(transaction.set).toHaveBeenCalledWith(
      expect.objectContaining({ path: 'recipes/queue-collision' }),
      expect.objectContaining({ nutrition, nutritionStatus: 'computed' }),
    )
  })
})


import { nachosQueue } from './helpers/bookmarkletFixture'
import { parseRecipeContent } from '@/lib/recipeContent'

it('publishes the entire 13/7 bookmarklet source with exact order and both tails', async () => {
  const transaction = transactionWith({ 'users/user-1/recipeQueue/queue-1': snapshot(true, { ...nachosQueue }) })
  const content = buildRecipeContent(nachosQueue)
  await publishQueuedRecipeInTransaction(transaction as never, 'user-1', 'queue-1', { ...recipe, title: nachosQueue.title, content, sourceURL: nachosQueue.sourceURL }, 'user-1')
  const stored = transaction.set.mock.calls[0][1]
  expect(stored.content).toBe(content)
  const parsed = parseRecipeContent(stored.content)
  expect(parsed.ingredients).toEqual(nachosQueue.ingredients)
  expect(parsed.instructions).toEqual(nachosQueue.instructions)
  expect(parsed.ingredients).toHaveLength(13)
  expect(parsed.instructions).toHaveLength(7)
  expect(parsed.ingredients.at(-1)).toBe('scallions')
  expect(parsed.instructions.at(-1)).toContain('Garnish with avocado, queso fresco and scallions')
})
