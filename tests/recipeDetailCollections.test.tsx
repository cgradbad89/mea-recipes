// @vitest-environment jsdom
import { afterEach, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { getRecipeById } from '@/lib/recipes'

const mocks = vi.hoisted(() => ({
  favorite: vi.fn(), wanted: vi.fn(),
  user: null as { uid: string; getIdTokenResult: () => Promise<{ claims: Record<string, unknown> }> } | null,
  metas: {} as Record<string, { note: string }>,
  recipe: { id: 'sample', recipeID: 'sample', title: 'Sample Recipe', content: 'INGREDIENTS\nSalt\n\nINSTRUCTIONS\nStep 1\nStir in the salt until dissolved.', category: 'Sides', cuisine: 'american', imageURL: '', sourceURL: '', sourceFile: '', labels: '', hasImage: '', created: '', modified: '' },
}))
vi.mock('next/navigation', () => ({ useParams: () => ({ id: 'sample' }), useRouter: () => ({ back: vi.fn(), push: vi.fn() }) }))
vi.mock('@/lib/AuthContext', () => ({ useAuth: () => ({ user: mocks.user }) }))
vi.mock('@/components/AppDataProvider', () => ({ useAppData: () => ({
  metas: mocks.metas, metasError: null, favoritesError: null, toggleFavorite: mocks.favorite,
  isFavorite: () => false, toggleWantToTry: mocks.wanted, isWantToTry: () => false,
  refetchMetas: vi.fn(), refetchFavorites: vi.fn(), refetchRecipes: vi.fn(), refetchCookingHistory: vi.fn(),
}) }))
vi.mock('@/lib/recipes', async importOriginal => ({ ...await importOriginal<typeof import('@/lib/recipes')>(), getRecipeById: vi.fn().mockResolvedValue(mocks.recipe) }))
vi.mock('@/components/NutritionSection', () => ({ default: () => null }))
vi.mock('@/components/RecipeImage', () => ({ default: () => null }))
import RecipeDetailPage from '@/app/recipes/[id]/page'

afterEach(() => { cleanup(); mocks.user = null; mocks.metas = {}; vi.clearAllMocks() })

it('keeps the two icon-only collection actions adjacent and independent', async () => {
  render(<RecipeDetailPage />)
  const favorite = await screen.findByRole('button', { name: 'Add to favorites' })
  const wanted = screen.getByRole('button', { name: 'Add to Want to Try' })
  expect(favorite.nextElementSibling).toBe(wanted)
  expect(wanted.textContent).toBe('')
  expect(wanted.getAttribute('aria-pressed')).toBe('false')
  fireEvent.click(wanted)
  expect(mocks.wanted).toHaveBeenCalledWith('sample')
  expect(mocks.favorite).not.toHaveBeenCalled()
  fireEvent.click(favorite)
  expect(mocks.favorite).toHaveBeenCalledWith('sample')
  expect(mocks.wanted).toHaveBeenCalledTimes(1)
})

it('renders Cook Notes as text directly after Instructions', async () => {
  const cookNotes = 'Keep it warm.\n\n• Use <strong>literal text</strong>.'
  mocks.user = { uid: 'synthetic-user', getIdTokenResult: async () => ({ claims: {} }) }
  mocks.metas = { sample: { note: 'A private reminder.' } }
  vi.mocked(getRecipeById).mockResolvedValueOnce({ ...mocks.recipe, cookNotes })
  render(<RecipeDetailPage />)
  const instructions = (await screen.findByRole('heading', { name: 'Instructions' })).closest('section')
  const notes = screen.getByRole('region', { name: 'Cook Notes' })
  expect(instructions?.nextElementSibling).toBe(notes)
  expect(instructions?.textContent).not.toContain('Keep it warm.')
  expect(notes.querySelector('p')?.textContent).toBe(cookNotes)
  expect(notes.querySelector('strong')).toBeNull()
  expect(screen.getByRole<HTMLTextAreaElement>('textbox', { name: 'Recipe notes' }).value).toBe('A private reminder.')
  fireEvent.click(screen.getByRole('button', { name: 'Cooking Mode' }))
  const closeCookingMode = await screen.findByRole('button', { name: 'Close cooking mode' })
  const cookingMode = within(closeCookingMode.closest<HTMLElement>('.cooking-mode')!)
  expect(cookingMode.getByText('Stir in the salt until dissolved.')).toBeTruthy()
  expect(cookingMode.queryByText(/Keep it warm|A private reminder/)).toBeNull()
})

it.each([undefined, '', ' \n '])('hides Cook Notes for %j', async cookNotes => {
  vi.mocked(getRecipeById).mockResolvedValueOnce({ ...mocks.recipe, cookNotes })
  render(<RecipeDetailPage />)
  await screen.findByRole('heading', { name: 'Instructions' })
  expect(screen.queryByRole('region', { name: 'Cook Notes' })).toBeNull()
})
