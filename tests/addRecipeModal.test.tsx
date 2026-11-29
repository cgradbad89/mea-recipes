// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { RECIPE_CATEGORIES } from '@/lib/recipeCategories'

const mocks = vi.hoisted(() => ({
  addToQueue: vi.fn(),
  push: vi.fn(),
  getIdToken: vi.fn(),
}))

vi.mock('@/lib/queue', () => ({ addToQueue: mocks.addToQueue }))
vi.mock('@/lib/AuthContext', () => ({
  useAuth: () => ({ user: { uid: 'user-1', getIdToken: mocks.getIdToken } }),
}))
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: mocks.push }) }))

import AddRecipeModal from '@/components/AddRecipeModal'

function aiResult(category: unknown) {
  return {
    title: 'Test Recipe',
    cuisine: 'test',
    category,
    imageURL: '',
    description: '',
    servings: '4',
    prepTime: '',
    cookTime: '',
    ingredients: ['1 test ingredient'],
    instructions: ['Cook it.'],
  }
}

async function openPreview(category: unknown, fields: Record<string, unknown> = {}) {
  vi.mocked(fetch).mockResolvedValueOnce(new Response(JSON.stringify({ ...aiResult(category), ...fields })))
  render(<AddRecipeModal onClose={vi.fn()} />)
  fireEvent.change(screen.getByPlaceholderText('https://www.seriouseats.com/recipes/...'), {
    target: { value: 'https://recipes.example/test' },
  })
  fireEvent.click(screen.getByRole('button', { name: 'Fetch & Parse Recipe' }))
  await screen.findByText('Review & Edit')
  return screen.getByRole('combobox') as HTMLSelectElement
}

beforeEach(() => {
  vi.stubGlobal('fetch', vi.fn())
  mocks.getIdToken.mockReset().mockResolvedValue('token')
  mocks.addToQueue.mockReset().mockResolvedValue('queue-1')
  mocks.push.mockReset()
})

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

describe('AddRecipeModal category review', () => {
  it('moves focus into the dialog and dismisses with Escape', () => {
    const onClose = vi.fn()
    render(<AddRecipeModal onClose={onClose} />)
    expect(screen.getByRole('dialog', { name: 'Add Recipe' })).toBeTruthy()
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Close add recipe' }))
    fireEvent.keyDown(document, { key: 'Escape' })
    expect(onClose).toHaveBeenCalledOnce()
  })

  it('keeps missing or invalid AI categories unresolved instead of defaulting to Chicken', async () => {
    const select = await openPreview('Chicken')

    expect(select.value).toBe('')
    expect(select.selectedOptions[0]?.textContent).toBe('Select category')
    expect(select.value).not.toBe('Chicken & Poultry')
  })

  it('uses the exact canonical choices', async () => {
    const select = await openPreview('')

    expect(Array.from(select.options).map(option => option.value)).toEqual([
      '',
      ...RECIPE_CATEGORIES,
    ])
  })

  it('stages an intentional canonical selection without inventing a default', async () => {
    const select = await openPreview('')
    fireEvent.change(select, { target: { value: 'Sides' } })
    fireEvent.click(screen.getByRole('button', { name: 'Add to review queue' }))

    await waitFor(() => expect(mocks.addToQueue).toHaveBeenCalledTimes(1))
    expect(mocks.addToQueue.mock.calls[0][1]).toMatchObject({ category: 'Sides' })
  })

  it('stages the publisher nutrition returned by URL ingestion', async () => {
    const macros = { calories: 120, protein_g: 8, carbs_g: 18, fat_g: 4, fiber_g: 2, sugar_g: 3 }
    const sourceNutrition = {
      ...macros, servings: 4, source: 'source_site', confidence: 'high',
      total: { calories: 480, protein_g: 32, carbs_g: 72, fat_g: 16, fiber_g: 8, sugar_g: 12 },
    }
    await openPreview('Sides', { sourceNutrition })
    fireEvent.click(screen.getByRole('button', { name: 'Add to review queue' }))
    await waitFor(() => expect(mocks.addToQueue).toHaveBeenCalledWith('user-1', expect.objectContaining({ sourceNutrition })))
  })

  it('stages new suggestions after editing instructions without confirming them', async () => {
    await openPreview('Sides', { instructions: ['Air fry for 10 minutes.'] })
    fireEvent.change(screen.getByPlaceholderText('Step 1'), { target: { value: 'Grill the vegetables until tender.' } })
    expect(screen.getByRole<HTMLInputElement>('checkbox', { name: 'Grill' }).checked).toBe(true)
    fireEvent.click(screen.getByRole('button', { name: 'Add to review queue' }))
    await waitFor(() => expect(mocks.addToQueue).toHaveBeenCalledOnce())
    const staged = mocks.addToQueue.mock.calls[0][1]
    expect(staged.suggestedCookingMethods).toEqual([{ method: 'grill', stepIndex: 0 }])
    expect(staged).not.toHaveProperty('cookingMethods')
  })

  it('preserves a manual empty set through an instruction edit', async () => {
    await openPreview('Sides', { instructions: ['Air fry for 10 minutes.'] })
    fireEvent.click(screen.getByRole('checkbox', { name: 'Air Fryer' }))
    fireEvent.change(screen.getByPlaceholderText('Step 1'), { target: { value: 'Grill the vegetables until tender.' } })
    expect(screen.getByRole('status').textContent).toContain('Instructions changed')
    fireEvent.click(screen.getByRole('button', { name: 'Add to review queue' }))
    await waitFor(() => expect(mocks.addToQueue).toHaveBeenCalledWith('user-1', expect.objectContaining({
      cookingMethods: [], suggestedCookingMethods: [{ method: 'grill', stepIndex: 0 }],
    })))
  })
})
