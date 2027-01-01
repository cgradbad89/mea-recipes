// @vitest-environment jsdom

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'

// Regression coverage for the manual grocery-add path (app/grocery/page.tsx's
// handleAddItem) after the 2026-08-23 shared prepareGroceryItem consolidation
// — see docs/audits/shared-grocery-preparation-pipeline-2026-08-23.md. Drives
// the real rendered form so the orchestration around the shared helper
// (explicit-field overrides, category override, exact-noun merge into manual
// items only, manual flag, quantity merge/unit conversion) is exercised
// end-to-end. No live Firestore is used.

const mocks = vi.hoisted(() => ({
  setDoc: vi.fn().mockResolvedValue(undefined),
  updateDoc: vi.fn().mockResolvedValue(undefined),
  user: { uid: 'user-1' },
  items: [] as unknown[],
}))

vi.mock('@/lib/AuthContext', () => ({
  useAuth: () => ({ user: mocks.user }),
}))

vi.mock('@/lib/firebase', () => ({ db: {} }))

vi.mock('firebase/firestore', () => ({
  doc: vi.fn((...parts: unknown[]) => ({ kind: 'doc', parts })),
  updateDoc: mocks.updateDoc,
  deleteDoc: vi.fn(),
  setDoc: mocks.setDoc,
  serverTimestamp: vi.fn(() => 'timestamp'),
}))

vi.mock('@/lib/userdata', () => ({
  subscribeGroceryItems: (_uid: string, onData: (items: unknown[]) => void) => {
    onData(mocks.items)
    return vi.fn()
  },
  weekIDFromDate: () => '2026-08-17',
  getWeekPlan: vi.fn().mockResolvedValue(null),
  rebuildGroceryFromPlan: vi.fn(),
  getSavedGroceryItems: vi.fn().mockResolvedValue([]),
  upsertSavedGroceryItem: vi.fn().mockResolvedValue(undefined),
  setGroceryItemNeedThisTrip: vi.fn().mockResolvedValue(undefined),
  setSavedGroceryItemUsuallyOnHand: vi.fn().mockResolvedValue(undefined),
  deleteSavedGroceryItem: vi.fn().mockResolvedValue(undefined),
}))

vi.mock('@/lib/recipes', () => ({
  getRecipeById: vi.fn(),
  parseRecipeContent: vi.fn(() => ({ ingredients: [] })),
}))

vi.mock('@/lib/firestoreBatch', () => ({
  commitFirestoreBatches: vi.fn(),
}))

import GroceryPage from '@/app/grocery/page'

async function openAddForm() {
  render(<GroceryPage />)
  fireEvent.click(await screen.findByRole('button', { name: /quantity, unit, category/i }))
}

function fillAndSubmit(opts: { name: string; qty?: string; unit?: string; category?: string }) {
  fireEvent.change(screen.getByLabelText('Item name'), { target: { value: opts.name } })
  if (opts.qty !== undefined) fireEvent.change(screen.getByPlaceholderText('Qty'), { target: { value: opts.qty } })
  if (opts.unit !== undefined) fireEvent.change(screen.getByPlaceholderText('Unit'), { target: { value: opts.unit } })
  if (opts.category !== undefined) fireEvent.change(screen.getByRole('combobox'), { target: { value: opts.category } })
  fireEvent.click(screen.getByRole('button', { name: /^add$/i }))
}

beforeEach(() => {
  Object.defineProperty(globalThis, 'localStorage', {
    configurable: true,
    value: { getItem: vi.fn(() => null), setItem: vi.fn(), removeItem: vi.fn(), clear: vi.fn() },
  })
  mocks.setDoc.mockClear()
  mocks.updateDoc.mockClear()
  mocks.items = []
})

afterEach(() => {
  cleanup()
  vi.clearAllMocks()
})

describe('manual add — normal item preparation', () => {
  it('parses inline quantity/unit from the typed name with default category', async () => {
    await openAddForm()
    expect((screen.getByRole('combobox') as HTMLSelectElement).value).toBe('Auto')
    fillAndSubmit({ name: '2 cups rice' })

    await waitFor(() => expect(mocks.setDoc).toHaveBeenCalled())
    const [, written] = mocks.setDoc.mock.calls[0]
    expect(written).toMatchObject({ name: 'rice', quantity: '2', unit: 'cups', isManual: true })
    expect(written).not.toHaveProperty('manualSection')
  })
})

describe('manual add — explicit category override', () => {
  it('uses the selected category, not automatic classification', async () => {
    await openAddForm()
    fillAndSubmit({ name: 'oat milk', category: 'Dairy & Eggs' })

    await waitFor(() => expect(mocks.setDoc).toHaveBeenCalled())
    const [, written] = mocks.setDoc.mock.calls[0]
    expect(written).toMatchObject({ name: 'oat milk', manualSection: 'Dairy & Eggs' })
  })
})

describe('manual add — same-unit merge', () => {
  it('sums into an existing manual item of the same identity', async () => {
    mocks.items = [{
      id: 'flour', name: 'flour', quantity: '2', unit: 'cups', isChecked: false, isManual: true, manualSection: 'Pantry & Dry Goods', sourceRecipeIDs: [],
    }]
    await openAddForm()
    fillAndSubmit({ name: '1 cup flour' })

    await waitFor(() => expect(mocks.updateDoc).toHaveBeenCalled())
    const [, written] = mocks.updateDoc.mock.calls[0]
    expect(written).toMatchObject({ quantity: '3', unit: 'cups' })
    expect(mocks.setDoc).not.toHaveBeenCalled()
  })
})

describe('manual add — compatible-unit merge', () => {
  it('uses the larger unit', async () => {
    mocks.items = [{
      id: 'chicken-broth', name: 'chicken broth', quantity: '1', unit: 'cup', isChecked: false, isManual: true, manualSection: 'Pantry & Dry Goods', sourceRecipeIDs: [],
    }]
    await openAddForm()
    fillAndSubmit({ name: '8 tbsp chicken broth' })

    await waitFor(() => expect(mocks.updateDoc).toHaveBeenCalled())
    const [, written] = mocks.updateDoc.mock.calls[0]
    expect(written).toMatchObject({ quantity: '1 1/2', unit: 'cup' })
  })

  it('keeps the original dried form when a merge moves from teaspoons to tablespoons', async () => {
    mocks.items = [{ id: 'herb', name: 'parsley', quantity: '1', unit: 'tsp', isManual: true, sourceRecipeIDs: [] }]
    await openAddForm()
    fillAndSubmit({ name: '1 tbsp dried parsley' })
    await waitFor(() => expect(mocks.updateDoc).toHaveBeenCalledOnce())
    expect(mocks.updateDoc.mock.calls[0][1]).toMatchObject({
      name: 'dried parsley', quantity: '1 1/3', unit: 'tbsp',
    })
  })

  it('preserves Need This Trip while merging compatible quantities', async () => {
    mocks.items = [{
      id: 'chicken-broth', name: 'chicken broth', quantity: '1', unit: 'cup', isChecked: false,
      isManual: true, manualSection: 'Pantry & Dry Goods', sourceRecipeIDs: [], needThisTrip: true,
    }]
    await openAddForm()
    fillAndSubmit({ name: '8 tbsp chicken broth' })

    await waitFor(() => expect(mocks.updateDoc).toHaveBeenCalled())
    const [, written] = mocks.updateDoc.mock.calls[0]
    expect(written).toMatchObject({ quantity: '1 1/2', unit: 'cup', needThisTrip: true })
  })
})

describe('manual add — incompatible-unit merge', () => {
  it('lists side by side instead of converting weight into volume', async () => {
    mocks.items = [{
      id: 'flour', name: 'flour', quantity: '1', unit: 'cup', isChecked: false, isManual: true, manualSection: 'Pantry & Dry Goods', sourceRecipeIDs: [],
    }]
    await openAddForm()
    fillAndSubmit({ name: '200 g flour' })

    await waitFor(() => expect(mocks.updateDoc).toHaveBeenCalled())
    const [, written] = mocks.updateDoc.mock.calls[0]
    expect(written).toMatchObject({ quantity: '1 cup + 200 g', unit: '' })
  })
})

describe('manual add — manual flag preserved', () => {
  it('always writes isManual: true for a new manual item', async () => {
    await openAddForm()
    fillAndSubmit({ name: 'ground beef', qty: '8', unit: 'oz' })

    await waitFor(() => expect(mocks.setDoc).toHaveBeenCalled())
    const [, written] = mocks.setDoc.mock.calls[0]
    expect(written).toMatchObject({ isManual: true, quantity: '8', unit: 'oz', name: 'ground beef' })
  })
})

describe('manual add — manual/recipe pool separation', () => {
  it('never merges a manual add into a recipe-sourced item of the same identity', async () => {
    mocks.items = [{
      id: 'garlic', name: 'garlic', quantity: '', unit: '', isChecked: false, isManual: false, sourceRecipeIDs: ['recipe-1'],
    }]
    await openAddForm()
    fillAndSubmit({ name: 'garlic' })

    await waitFor(() => expect(mocks.setDoc).toHaveBeenCalled())
    expect(mocks.updateDoc).not.toHaveBeenCalled()
    const [, written] = mocks.setDoc.mock.calls[0]
    expect(written).toMatchObject({ name: 'garlic', isManual: true })
  })
})

it('keeps a deliberately chosen Other for a recognized item', async () => {
  await openAddForm()
  fillAndSubmit({ name: 'milk', category: 'Other' })
  await waitFor(() => expect(mocks.setDoc).toHaveBeenCalled())
  expect(mocks.setDoc.mock.calls[0][1]).toMatchObject({ name: 'milk', manualSection: 'Other' })
})

it.each([
  ['2 chicken breasts (about 1 pound)', 'chicken breasts (about 2 pounds)'],
  ['2 chicken breasts', 'chicken breasts'],
])('updates the weight on an existing manual row after adding %s', async (name, expected) => {
  mocks.items = [{ id: 'chicken', name: 'chicken breasts (about 1 pound)', quantity: '2', unit: '',
    isManual: true, isChecked: false, sourceRecipeIDs: [] }]
  await openAddForm()
  fillAndSubmit({ name })
  await waitFor(() => expect(mocks.updateDoc).toHaveBeenCalledOnce())
  expect(mocks.updateDoc.mock.calls[0][1]).toMatchObject({ name: expected, quantity: '4', unit: '' })
})

it('combines a typed garlic clove with the clove count in an existing manual name', async () => {
  mocks.items = [{ id: 'manual', name: 'medium garlic clove, minced', quantity: '1', unit: '',
    isManual: true, isChecked: false, sourceRecipeIDs: [] }]
  await openAddForm()
  fillAndSubmit({ name: '2 large cloves garlic, pressed or minced (about 5 g)' })
  await waitFor(() => expect(mocks.updateDoc).toHaveBeenCalledOnce())
  expect(mocks.updateDoc.mock.calls[0][1]).toMatchObject({ name: 'garlic', quantity: '3', unit: 'cloves' })
})

it('keeps the count in a typed manual noun exactly once', async () => {
  await openAddForm()
  fillAndSubmit({ name: '1 large bunch parsley' })
  await waitFor(() => expect(mocks.setDoc).toHaveBeenCalledOnce())
  expect(mocks.setDoc.mock.calls[0][1]).toMatchObject({ name: 'large bunch parsley', unit: '', quantity: '1' })
})

it('uses the final unit to distinguish forms and keeps the manually typed noun', async () => {
  mocks.items = [{ id: 'dry', name: 'parsley', quantity: '2', unit: 'tsp', isManual: true, isChecked: false, sourceRecipeIDs: [] }]
  await openAddForm()
  fillAndSubmit({ name: '1 tsp Parsley', unit: 'cup' })
  await waitFor(() => expect(mocks.setDoc).toHaveBeenCalled())
  expect(mocks.setDoc.mock.calls[0][1]).toMatchObject({ name: 'Parsley', unit: 'cup', quantity: '1' })
  expect(mocks.updateDoc).not.toHaveBeenCalled()
})

it('reopens a checked manual purchase in the same update as the total and keeps the section', async () => {
  mocks.items = [{ id: 'fresh', name: 'Basil leaves', quantity: '2', unit: 'cups', isManual: true,
    isChecked: true, manualSection: 'Other', sourceRecipeIDs: [] }]
  await openAddForm()
  fillAndSubmit({ name: '1 cup fresh basil' })
  await waitFor(() => expect(mocks.updateDoc).toHaveBeenCalledOnce())
  expect(mocks.updateDoc.mock.calls[0][1]).toEqual({ quantity: '3', unit: 'cups', isChecked: false, updatedAt: 'timestamp' })
  expect(mocks.setDoc).not.toHaveBeenCalled()
})
