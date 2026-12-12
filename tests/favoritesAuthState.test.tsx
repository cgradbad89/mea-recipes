// @vitest-environment jsdom

import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Recipe } from '@/types/recipe'

const mocks = vi.hoisted(() => ({
  authState: {
    user: null as { uid: string } | null,
    loading: false,
  },
  fetchAllRecipes: vi.fn(),
  getDocs: vi.fn(),
  getFavoriteIDs: vi.fn(),
  addFavorite: vi.fn(),
  removeFavorite: vi.fn(),
  getWantToTryIDs: vi.fn(),
  addWantToTry: vi.fn(),
  removeWantToTry: vi.fn(),
}))

vi.mock('@/lib/AuthContext', () => ({
  useAuth: () => mocks.authState,
}))
vi.mock('@/lib/firebase', () => ({ db: {} }))
vi.mock('firebase/firestore', () => ({
  collection: vi.fn(),
  getDocs: mocks.getDocs,
  orderBy: vi.fn(),
  query: vi.fn(),
}))
vi.mock('@/lib/recipes', () => ({
  getAllRecipes: mocks.fetchAllRecipes,
}))
vi.mock('@/lib/userdata', () => ({
  getFavoriteIDs: mocks.getFavoriteIDs,
  addFavorite: mocks.addFavorite,
  removeFavorite: mocks.removeFavorite,
  getWantToTryIDs: mocks.getWantToTryIDs,
  addWantToTry: mocks.addWantToTry,
  removeWantToTry: mocks.removeWantToTry,
}))
vi.mock('@/components/RecipeCard', () => ({ default: ({ recipe }: { recipe: Recipe }) => <a href={`/recipes/${recipe.id}`}>{recipe.title}</a> }))

import { AppDataProvider, useAppData } from '@/components/AppDataProvider'
import RecipesPage from '@/app/recipes/page'
import { SearchParamsContext } from 'next/dist/shared/lib/hooks-client-context.shared-runtime'
function FavoritesPage() {
  return <SearchParamsContext.Provider value={new URLSearchParams({ collection: 'favorites' })}><RecipesPage /></SearchParamsContext.Provider>
}
vi.mock('@/components/AddRecipeModal', () => ({ default: () => null }))

function FavoritesProbe() {
  const { favorites, favoritesLoading } = useAppData()
  const ids = [...favorites].sort().join(',')
  return <div data-testid="favorites">{favoritesLoading ? 'loading' : 'ready'}:{ids}</div>
}

function provider() {
  return (
    <AppDataProvider>
      <FavoritesProbe />
    </AppDataProvider>
  )
}

function installLocalStorage() {
  const values = new Map<string, string>()
  Object.defineProperty(globalThis, 'localStorage', {
    configurable: true,
    value: {
      clear: () => values.clear(),
      getItem: (key: string) => values.get(key) ?? null,
      removeItem: (key: string) => values.delete(key),
      setItem: (key: string, value: string) => values.set(key, String(value)),
    },
  })
}

describe('AppDataProvider favorites auth ownership', () => {
  beforeEach(() => {
    installLocalStorage()
    localStorage.clear()
    mocks.authState.user = null
    mocks.authState.loading = false
    mocks.fetchAllRecipes.mockReset().mockResolvedValue([])
    mocks.getDocs.mockReset().mockResolvedValue({ docs: [] })
    mocks.getFavoriteIDs.mockReset()
    mocks.addFavorite.mockReset()
    mocks.removeFavorite.mockReset()
    mocks.getWantToTryIDs.mockReset().mockResolvedValue(new Set())
    mocks.addWantToTry.mockReset()
    mocks.removeWantToTry.mockReset()
  })

  afterEach(cleanup)

  it('loads the signed-in user favorites normally', async () => {
    mocks.authState.user = { uid: 'user-a' }
    mocks.getFavoriteIDs.mockResolvedValueOnce(new Set(['recipe-a', 'recipe-b']))

    render(provider())

    await waitFor(() => {
      expect(screen.getByTestId('favorites').textContent).toBe('ready:recipe-a,recipe-b')
    })
    expect(mocks.getFavoriteIDs).toHaveBeenCalledWith('user-a')
  })

  it('clears authenticated favorites on sign-out without clearing filter preferences', async () => {
    localStorage.setItem('mea_favorites_search', 'pasta')
    localStorage.setItem('mea_favorites_sort', 'az')
    mocks.authState.user = { uid: 'user-a' }
    mocks.getFavoriteIDs.mockResolvedValueOnce(new Set(['authenticated-recipe']))
    const { rerender } = render(provider())
    await waitFor(() => {
      expect(screen.getByTestId('favorites').textContent).toBe('ready:authenticated-recipe')
    })

    mocks.authState.user = null
    rerender(provider())

    expect(screen.getByTestId('favorites').textContent).not.toContain('authenticated-recipe')
    await waitFor(() => {
      expect(screen.getByTestId('favorites').textContent).toBe('ready:')
    })
    expect(localStorage.getItem('mea_favorites_search')).toBe('pasta')
    expect(localStorage.getItem('mea_favorites_sort')).toBe('az')
  })

  it('hydrates the supported anonymous source and ignores a late authenticated fetch', async () => {
    let resolveAuthenticated!: (ids: Set<string>) => void
    const authenticatedRequest = new Promise<Set<string>>(resolve => {
      resolveAuthenticated = resolve
    })
    localStorage.setItem('mea-favorites', JSON.stringify(['anonymous-recipe']))
    mocks.authState.user = { uid: 'user-a' }
    mocks.getFavoriteIDs.mockReturnValueOnce(authenticatedRequest)
    const { rerender } = render(provider())
    await waitFor(() => expect(mocks.getFavoriteIDs).toHaveBeenCalledWith('user-a'))

    mocks.authState.user = null
    rerender(provider())
    await waitFor(() => {
      expect(screen.getByTestId('favorites').textContent).toBe('ready:anonymous-recipe')
    })

    await act(async () => {
      resolveAuthenticated(new Set(['authenticated-recipe']))
      await authenticatedRequest
    })

    expect(screen.getByTestId('favorites').textContent).toBe('ready:anonymous-recipe')
  })

  function favoritesPage(ids: string[]) {
    const recipe = { content: '', category: 'Sides', cuisine: 'american', labels: '' }
    mocks.authState.user = { uid: 'user-a' }
    mocks.fetchAllRecipes.mockResolvedValue([
      { ...recipe, id: 'a', title: 'Favorite Grill', cookingMethods: ['grill'] },
      { ...recipe, id: 'b', title: 'Favorite Air Fry', cookingMethods: ['air_fryer'] },
      { ...recipe, id: 'c', title: 'Unfavorited Grill', cookingMethods: ['grill'] },
    ])
    mocks.getFavoriteIDs.mockResolvedValue(new Set(ids))
    return render(<AppDataProvider><FavoritesPage /></AppDataProvider>)
  }

  it('filters and counts only favorites using the shared Recipes preference', async () => {
    window.localStorage.setItem('mea_recipes_cookingMethods', '["grill"]')
    favoritesPage(['a', 'b'])
    expect(await screen.findByRole('link', { name: 'Favorite Grill' })).toBeTruthy()
    expect(screen.queryByRole('link', { name: 'Favorite Air Fry' })).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: /^Filters/ }))
    fireEvent.click(screen.getByText('Cooking Method (1)', { selector: 'summary' }))
    const grill = screen.getByRole('checkbox', { name: 'Grill' })
    expect(document.getElementById(grill.getAttribute('aria-describedby')!)?.textContent).toBe('1 recipe')
    fireEvent.click(screen.getByRole('checkbox', { name: 'Air Fryer' }))
    expect(screen.getByRole('link', { name: 'Favorite Air Fry' })).toBeTruthy()
    expect(screen.queryByRole('link', { name: 'Unfavorited Grill' })).toBeNull()
    expect(window.localStorage.getItem('mea_recipes_cookingMethods')).toBe('["air_fryer","grill"]')
    fireEvent.click(screen.getByRole('button', { name: 'Reset filters' }))
    expect(window.localStorage.getItem('mea_recipes_cookingMethods')).toBe('[]')
    window.localStorage.clear()
  })

  it('matches a favorite using the corrected method derived from private directions', async () => {
    const content = 'INGREDIENTS\n1 cup beans\n\nINSTRUCTIONS\nPut the beans in the slow cooker. Cook for 6 hours on low.'
    window.localStorage.setItem('mea_recipes_cookingMethods', '["slow_cooker"]')
    mocks.authState.user = { uid: 'user-a' }
    mocks.fetchAllRecipes.mockResolvedValue([
      { id: 'beans', title: 'Beans', content, category: 'Sides', cuisine: 'american', labels: '', cookingMethods: ['grill'] },
    ])
    mocks.getDocs.mockResolvedValue({ docs: [{
      id: 'beans', data: () => ({ overrides: { content: `${content}\nMix a garnish separately.` } }),
    }] })
    mocks.getFavoriteIDs.mockResolvedValue(new Set(['beans']))
    render(<AppDataProvider><FavoritesPage /></AppDataProvider>)

    fireEvent.click(await screen.findByRole('button', { name: /^Filters/ }))
    fireEvent.click(screen.getByText('Cooking Method (1)', { selector: 'summary' }))
    const slowCooker = screen.getByRole('checkbox', { name: 'Slow Cooker' })
    await waitFor(() => {
      expect(document.getElementById(slowCooker.getAttribute('aria-describedby')!)?.textContent).toBe('1 recipe')
      expect(screen.getByRole('link', { name: 'Beans' })).toBeTruthy()
    })
    expect(mocks.getDocs).toHaveBeenCalled()
  })

  it.each([
    [['a'], 'No recipes found', true],
    [[], 'No favorites yet', false],
  ] as const)('distinguishes a zero-match Favorites filter from an empty collection (%j)', async (ids, message, clear) => {
    window.localStorage.setItem('mea_recipes_cookingMethods', '["pressure_cooker"]')
    favoritesPage([...ids])
    expect(await screen.findByText(message)).toBeTruthy()
    expect(Boolean(screen.queryByRole('button', { name: 'Clear cooking method filter' }))).toBe(clear)
    window.localStorage.clear()
  })
})
