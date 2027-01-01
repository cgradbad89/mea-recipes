import { beforeEach, describe, expect, it, vi } from 'vitest'

const firestore = vi.hoisted(() => {
  const batch = {
    delete: vi.fn(),
    set: vi.fn(),
    update: vi.fn(),
    commit: vi.fn(async () => undefined),
  }
  return {
    batch,
    getDocs: vi.fn(),
    updateDoc: vi.fn().mockResolvedValue(undefined),
    setDoc: vi.fn().mockResolvedValue(undefined),
    onSnapshot: vi.fn(),
  }
})

vi.mock('@/lib/firebase', () => ({ db: { kind: 'mock-db' } }))

vi.mock('firebase/firestore', () => ({
  collection: vi.fn((...parts: unknown[]) => ({ kind: 'collection', parts })),
  doc: vi.fn((...parts: unknown[]) => {
    const id = String(parts.at(-1) ?? '')
    return reviewedRows?.find(d => d.id === id)?.ref ?? { kind: 'doc', parts, id }
  }),
  getDocs: firestore.getDocs,
  getDoc: vi.fn(),
  setDoc: firestore.setDoc,
  deleteDoc: vi.fn(),
  updateDoc: firestore.updateDoc,
  query: vi.fn(),
  orderBy: vi.fn(),
  serverTimestamp: vi.fn(() => 'mock-timestamp'),
  onSnapshot: firestore.onSnapshot,
  writeBatch: vi.fn(() => firestore.batch),
  deleteField: vi.fn(),
  getDocsFromServer: async () => ({ docs: reviewedRows }),
  runTransaction: async (_db: unknown, run: (tx: unknown) => Promise<void>) => {
    await run({ ...firestore.batch, get: async ({ id, parts }: { id: string; parts: unknown[] }) => {
      if (parts?.[1] === 'recipes') {
        const recipe = await loadRecipe(id)
        return { id, data: () => recipe && { ...recipe, title: id } }
      }
      const row = reviewedRows.find(d => d.id === id)
      return { id, exists: () => !!row, data: () => id === week ? currentPlan : row?.data() }
    } })
    await firestore.batch.commit()
  },
}))

vi.mock('@/lib/firestoreBatch', () => ({
  FIRESTORE_SAFE_BATCH_SIZE: 450,
  commitFirestoreBatches: vi.fn(async (_db: unknown, operations: Array<(batch: typeof firestore.batch) => void>) => {
    if (operations.length === 0) return
    operations.forEach(operation => operation(firestore.batch))
    await firestore.batch.commit()
  }),
}))

import {
  clearAllGroceryItems,
  rebuildGroceryFromPlan as commitReview,
  type GroceryItem, type PlannedElement,
  setGroceryItemNeedThisTrip,
  subscribeGroceryItems,
} from '@/lib/userdata'

function document(id: string, data: Record<string, unknown>) {
  return { id, ref: { kind: 'ref', id }, data: () => data }
}

const week = '2026-08-24'
let reviewedRows: ReturnType<typeof document>[]
let currentPlan: { weekID: string; plannedRecipeIDs: PlannedElement[]; weekStartISO: string; cookedRecipeIDs: string[] }
let loadRecipe: (id: string) => Promise<{ content: string } | null>

async function runFixtureRebuild(
  uid: string, plannedRecipeIDs: PlannedElement[], load: typeof loadRecipe,
  parse: () => { ingredients: string[]; description: string; instructions: string[] },
) {
  reviewedRows = (await firestore.getDocs()).docs
  currentPlan = { weekID: week, plannedRecipeIDs, weekStartISO: week, cookedRecipeIDs: [] }
  loadRecipe = load
  const recipes = plannedRecipeIDs.map(entry => {
    const id = typeof entry === 'string' ? entry : entry.recipeID
    return { recipeID: id, title: id, content: 'INGREDIENTS\n1 tbsp olive oil\nINSTRUCTIONS\nCook' }
  })
  await commitReview({
    uid, weekID: week, plan: currentPlan, source: 'plan', recipes,
    groceryItems: reviewedRows.map(d => d.data() as unknown as GroceryItem),
  }, { assertCurrent: vi.fn() }, () => ({ ...parse(), sourceURL: '' }))
}

beforeEach(() => {
  reviewedRows = []
  vi.clearAllMocks()
  firestore.updateDoc.mockResolvedValue(undefined)
  firestore.setDoc.mockResolvedValue(undefined)
  firestore.batch.commit.mockResolvedValue(undefined)
})

describe('Need This Trip active-item persistence', () => {
  it.each([true, false])('sets %s using a narrow owner-scoped partial update', async needThisTrip => {
    await setGroceryItemNeedThisTrip('user-1', 'olive-oil', needThisTrip)

    expect(firestore.updateDoc).toHaveBeenCalledWith(
      expect.objectContaining({
        parts: [{ kind: 'collection', parts: [{ kind: 'mock-db' }, 'users', 'user-1', 'pantry', 'root', 'groceryItems'] }, 'olive-oil'],
      }),
      { needThisTrip, updatedAt: 'mock-timestamp' },
    )
    expect(firestore.setDoc).not.toHaveBeenCalled()
  })

  it('leaves historical absence absent on read so it behaves as false without a backfill', () => {
    firestore.onSnapshot.mockImplementation((_path, onData: (snapshot: unknown) => void) => {
      onData({
        docs: [document('salt', {
          id: 'salt', name: 'salt', quantity: '1', unit: 'tsp', isChecked: false,
          isManual: false, sourceRecipeIDs: ['recipe-1'],
        })],
      })
      return vi.fn()
    })
    const received = vi.fn()

    subscribeGroceryItems('user-1', received)

    expect(received).toHaveBeenCalledWith([
      expect.not.objectContaining({ needThisTrip: expect.anything() }),
    ])
    expect(firestore.updateDoc).not.toHaveBeenCalled()
    expect(firestore.setDoc).not.toHaveBeenCalled()
  })

  it('expires overrides naturally when the active list is cleared', async () => {
    const active = document('olive-oil', {
      id: 'olive-oil', name: 'olive oil', needThisTrip: true, isManual: false,
    })
    firestore.getDocs.mockResolvedValue({ docs: [active] })

    await clearAllGroceryItems('user-1')

    expect(firestore.batch.delete).toHaveBeenCalledWith(active.ref)
    expect(firestore.updateDoc).not.toHaveBeenCalled()
    expect(firestore.setDoc).not.toHaveBeenCalled()
  })
})

describe('Need This Trip plan-rebuild lifecycle', () => {
  const recipe = {
    recipeID: 'recipe-1',
    content: 'INGREDIENTS\n1 tbsp olive oil\nINSTRUCTIONS\nCook',
  }
  const parseContent = () => ({ ingredients: ['1 tbsp olive oil'], instructions: [], description: '' })

  it('reapplies an override to a recreated exact normalized identity', async () => {
    const oldItem = document('old-oil', {
      id: 'old-oil', name: 'Olive oils', isManual: false, needThisTrip: true,
    })
    firestore.getDocs.mockResolvedValueOnce({ docs: [oldItem] })

    await runFixtureRebuild(
      'user-1', ['recipe-1'], async () => recipe as never, parseContent,
    )

    expect(firestore.batch.delete).toHaveBeenCalledWith(oldItem.ref)
    expect(firestore.batch.set).toHaveBeenCalledWith(
      expect.objectContaining({ id: 'olive-oil' }),
      expect.objectContaining({ name: 'olive oil', needThisTrip: true }),
    )
  })

  it('does not resurrect an overridden identity missing from the rebuilt list', async () => {
    const oldItem = document('old-oil', {
      id: 'old-oil', name: 'olive oil', isManual: false, needThisTrip: true,
    })
    firestore.getDocs.mockResolvedValueOnce({ docs: [oldItem] })

    await runFixtureRebuild(
      'user-1', ['recipe-1'], async () => recipe as never,
      () => ({ ingredients: ['1 clove garlic'], instructions: [], description: '' }),
    )

    expect(firestore.batch.set).toHaveBeenCalledWith(
      expect.anything(), expect.not.objectContaining({ needThisTrip: true }),
    )
  })

  it('never transfers the override to a different or fuzzy identity', async () => {
    const oldItem = document('old-oil', {
      id: 'old-oil', name: 'olive oil', isManual: false, needThisTrip: true,
    })
    firestore.getDocs.mockResolvedValueOnce({ docs: [oldItem] })

    await runFixtureRebuild(
      'user-1', ['recipe-1'], async () => recipe as never,
      () => ({ ingredients: ['1 tbsp extra-virgin olive oil'], instructions: [], description: '' }),
    )

    expect(firestore.batch.set).toHaveBeenCalledWith(
      expect.anything(), expect.not.objectContaining({ needThisTrip: true }),
    )
  })

  it('keeps manual overridden items in place without rebuild reapplication', async () => {
    const manualItem = document('olive-oil', {
      id: 'olive-oil', name: 'olive oil', isManual: true, needThisTrip: true,
    })
    firestore.getDocs.mockResolvedValueOnce({ docs: [manualItem] })

    await runFixtureRebuild(
      'user-1', ['recipe-1'], async () => recipe as never, parseContent,
    )

    expect(firestore.batch.delete).not.toHaveBeenCalledWith(manualItem.ref)
    expect(firestore.batch.update).not.toHaveBeenCalledWith(
      manualItem.ref, expect.objectContaining({ needThisTrip: true }),
    )
    expect(firestore.batch.set).toHaveBeenCalledWith(
      expect.objectContaining({ id: 'olive-oil-recipe' }),
      expect.objectContaining({ isManual: false }),
    )
  })

  it('aborts before scheduling writes when a planned recipe is missing', async () => {
    firestore.getDocs.mockResolvedValueOnce({ docs: [document('old', {
      id: 'old', name: 'old item', isManual: false,
    })] })

    await expect(runFixtureRebuild(
      'user-1', ['missing'], async () => null, parseContent,
    )).rejects.toThrow('could not be loaded')

    expect(firestore.batch.delete).not.toHaveBeenCalled()
    expect(firestore.batch.set).not.toHaveBeenCalled()
    expect(firestore.batch.commit).not.toHaveBeenCalled()
  })

  it('aborts before scheduling writes when ingredient parsing fails', async () => {
    firestore.getDocs.mockResolvedValueOnce({ docs: [] })

    await expect(runFixtureRebuild(
      'user-1', ['recipe-1'], async () => recipe as never, () => { throw new Error('bad content') },
    )).rejects.toThrow('could not be parsed')

    expect(firestore.batch.delete).not.toHaveBeenCalled()
    expect(firestore.batch.set).not.toHaveBeenCalled()
    expect(firestore.batch.commit).not.toHaveBeenCalled()
  })

  it('uses one atomic commit so a simulated write failure cannot expose a partial replacement', async () => {
    const oldItem = document('old', { id: 'old', name: 'old item', isManual: false })
    firestore.getDocs.mockResolvedValueOnce({ docs: [oldItem] })
    firestore.batch.commit.mockRejectedValueOnce(new Error('atomic commit failed'))

    await expect(runFixtureRebuild(
      'user-1', ['recipe-1'], async () => recipe as never, parseContent,
    )).rejects.toThrow('atomic commit failed')

    expect(firestore.batch.commit).toHaveBeenCalledTimes(1)
  })

  it('fails before mutation when the replacement exceeds the safe atomic write limit', async () => {
    const existing = Array.from({ length: 450 }, (_, index) => document(`old-${index}`, {
      id: `old-${index}`, name: `old item ${index}`, isManual: false,
    }))
    firestore.getDocs.mockResolvedValueOnce({ docs: existing })

    await expect(runFixtureRebuild(
      'user-1', ['recipe-1'], async () => recipe as never, parseContent,
    )).rejects.toThrow('above the safe atomic limit')

    expect(firestore.batch.delete).not.toHaveBeenCalled()
    expect(firestore.batch.set).not.toHaveBeenCalled()
    expect(firestore.batch.commit).not.toHaveBeenCalled()
  })

  it('accepts legacy and object plan entries without letting day or role change inclusion', async () => {
    firestore.getDocs.mockResolvedValueOnce({ docs: [] })
    const getRecipe = vi.fn(async () => recipe as never)

    await runFixtureRebuild(
      'user-1', [
        'recipe-1',
        { recipeID: 'recipe-1', day: '2026-08-25', role: 'side' },
      ],
      getRecipe,
      parseContent,
    )

    expect(getRecipe).toHaveBeenCalledTimes(2)
    expect(firestore.batch.set).toHaveBeenCalledTimes(1)
    expect(firestore.batch.set).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ quantity: '1', unit: 'tbsp', sourceRecipeIDs: ['recipe-1'] }),
    )
  })

  it('rebuilds from source on retry without doubling quantities', async () => {
    const rebuilt = document('olive-oil', {
      id: 'olive-oil', name: 'olive oil', quantity: '1', unit: 'tbsp',
      isManual: false, sourceRecipeIDs: ['recipe-1'],
    })
    firestore.getDocs
      .mockResolvedValueOnce({ docs: [] })
      .mockResolvedValueOnce({ docs: [rebuilt] })

    await runFixtureRebuild('user-1', ['recipe-1'], async () => recipe as never, parseContent)
    await runFixtureRebuild('user-1', ['recipe-1'], async () => recipe as never, parseContent)

    expect(firestore.batch.set).toHaveBeenCalledTimes(2)
    for (const [, payload] of firestore.batch.set.mock.calls) {
      expect(payload).toEqual(expect.objectContaining({ quantity: '1', unit: 'tbsp' }))
    }
  })
})

it('rebuilds garlic variants into one purchase and carries forward an old-name trip override', async () => {
  firestore.getDocs.mockResolvedValueOnce({ docs: [
    document('old-garlic', { id: 'old-garlic', name: 'garlic cloves, minced', isManual: false, needThisTrip: true }),
  ] })
  await runFixtureRebuild(
    'user-1', ['recipe-1'], async () => ({
      content: 'INGREDIENTS\n1 tbsp olive oil\nINSTRUCTIONS\nCook',
    }),
    () => ({ ingredients: ['3 garlic cloves, minced', '4 cloves garlic, peeled and chopped'], instructions: [], description: '' }),
  )
  expect(firestore.batch.set).toHaveBeenCalledTimes(1)
  expect(firestore.batch.set).toHaveBeenCalledWith(
    expect.objectContaining({ id: 'garlic' }),
    expect.objectContaining({ name: 'garlic', quantity: '7', unit: 'cloves', needThisTrip: true }),
  )
})

it('rebuilds fresh and dried separately with section and trip intent on the matching recreated form', async () => {
  firestore.getDocs.mockResolvedValueOnce({ docs: [document('old', {
    id: 'old', name: 'parsley', quantity: '1', unit: 'tsp', isManual: false,
    manualSection: 'Other', needThisTrip: true,
  })] })
  await runFixtureRebuild('user-1', ['recipe-1'], async () => ({
    content: 'INGREDIENTS\n1 tbsp olive oil\nINSTRUCTIONS\nCook',
  }), () => ({ ingredients: ['1 cup parsley', '1 tsp parsley'], description: '', instructions: [] }))
  const rows = firestore.batch.set.mock.calls.map(call => call[1])
  expect(rows).toHaveLength(2)
  expect(rows.find(row => row.name === 'dried parsley')).toMatchObject({ manualSection: 'Other', needThisTrip: true })
  const fresh = rows.find(row => row.name === 'fresh parsley')
  expect(fresh).not.toHaveProperty('manualSection')
  expect(fresh).not.toHaveProperty('needThisTrip')
})
