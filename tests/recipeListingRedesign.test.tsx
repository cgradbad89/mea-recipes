// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { renderToString } from 'react-dom/server'
import { hydrateRoot } from 'react-dom/client'
import { SearchParamsContext } from 'next/dist/shared/lib/hooks-client-context.shared-runtime'
import type { Recipe } from '@/types/recipe'
import type { RecipeMeta } from '@/lib/userdata'

const mocks = vi.hoisted(() => ({ toggleWant: vi.fn(), user: null as null | { uid: string }, getPlans: vi.fn(), extraMetas: {} as Record<string, RecipeMeta>, recipes: [
  { id: 'soup', recipeID: 'soup', title: 'Black Bean Soup', content: 'black beans onion', category: 'Soups, Stews & Chili', cuisine: 'mexican', imageURL: '', sourceURL: '', sourceFile: '', labels: '', hasImage: '', created: '', modified: '', prepTime: '10 min', cookTime: '20 min' },
  { id: 'noodles', recipeID: 'noodles', title: 'Noodles', content: 'noodles garlic', category: 'Pasta, Noodles & Rice', cuisine: 'asian', imageURL: '', sourceURL: '', sourceFile: '', labels: '', hasImage: '', created: '', modified: '', prepTime: '15 min' },
] as Recipe[] }))
vi.mock('@/lib/AuthContext', () => ({ useAuth: () => ({ user: mocks.user }) }))
vi.mock('@/components/AppDataProvider', () => ({ useAppData: () => ({ recipes: mocks.recipes, metas: { soup: { rating: 4.5 }, ...mocks.extraMetas }, recipesLoading: false, recipesError: '', metasError: '', favorites: new Set(['noodles']), favoritesLoading: false, favoritesError: '', refetchFavorites: vi.fn(), wantToTry: new Set(['soup']), wantToTryLoading: false, wantToTryError: '', refetchWantToTry: vi.fn(), refetchRecipes: vi.fn(), refetchMetas: vi.fn(), isWantToTry: (id: string) => id === 'soup', toggleWantToTry: mocks.toggleWant }) }))
vi.mock('@/lib/userdata', () => ({ getAllWeekPlans: mocks.getPlans, addRecipeToWeekPlan: vi.fn(), weekIDFromDate: vi.fn(), resolveRecipeRole: vi.fn() }))
vi.mock('@/components/AddRecipeModal', () => ({ default: () => null }))
import RecipesPage from '@/app/recipes/page'

const defaultRecipes = mocks.recipes

afterEach(() => { cleanup(); localStorage.clear(); mocks.user = null; vi.clearAllMocks() })

describe('Recipes cooking method facet', () => {
  beforeEach(() => {
    mocks.recipes = [
      { ...defaultRecipes[0], cookingMethods: ['pressure_cooker', 'slow_cooker'] },
      { ...defaultRecipes[1], cookTime: '35 min', cookingMethods: ['slow_cooker'] },
      { ...defaultRecipes[0], id: 'salad', title: 'Unclassified Salad', cookingMethods: undefined },
    ]
  })
  afterEach(() => { mocks.recipes = defaultRecipes; mocks.extraMetas = {} })

  function openMethods() {
    fireEvent.click(screen.getByRole('button', { name: /^Filters/ }))
    fireEvent.click(screen.getByText(/^Cooking Method(?: \(\d\))?$/, { selector: 'summary' }))
  }
  const input = (name: string) => screen.getByRole<HTMLInputElement>('checkbox', { name })
  const count = (name: string) => document.getElementById(input(name).getAttribute('aria-describedby')!)?.textContent

  it('starts with an unclassified recipe visible', () => {
    render(<RecipesPage />)
    expect(screen.getByRole('link', { name: /Unclassified Salad/ })).toBeTruthy()
  })

  it('matches OR and renders a recipe with both tags only once', () => {
    render(<RecipesPage />)
    openMethods()
    fireEvent.click(input('Instant Pot / Pressure Cooker'))
    expect(screen.getByText('1 of 3 recipes')).toBeTruthy()
    fireEvent.click(input('Slow Cooker'))
    expect(screen.getAllByRole('link', { name: /Black Bean Soup/ })).toHaveLength(1)
    expect(screen.getByText('2 of 3 recipes')).toBeTruthy()
  })

  it('counts the eligible base with cuisine but without the active method filter', () => {
    render(<RecipesPage />)
    openMethods()
    fireEvent.click(input('Grill'))
    expect(count('Slow Cooker')).toBe('2 recipes')
    fireEvent.click(within(screen.getByRole('group', { name: 'Cuisine' })).getByRole('button', { name: 'mexican' }))
    expect(count('Slow Cooker')).toBe('1 recipe')
    expect(count('Instant Pot / Pressure Cooker')).toBe('1 recipe')
    expect(count('Grill')).toBe('0 recipes')
  })

  it('composes the method with the existing collection and elapsed-time controls', () => {
    render(<RecipesPage />)
    fireEvent.click(screen.getByRole('button', { name: 'Favorites' }))
    openMethods()
    fireEvent.click(input('Slow Cooker'))
    expect(screen.getByRole('link', { name: /Noodles/ })).toBeTruthy()
    fireEvent.change(screen.getByRole('combobox', { name: 'Total time' }), { target: { value: '30' } })
    expect(screen.getByText('No recipes found')).toBeTruthy()
    expect(count('Slow Cooker')).toBe('0 recipes')
  })

  it('uses private selections consistently for counts and card labels', () => {
    mocks.extraMetas = { soup: { overrides: { cookingMethods: ['air_fryer'] } } }
    localStorage.setItem('mea_recipes_cookingMethods', '["air_fryer"]')
    render(<RecipesPage />)
    expect(screen.getByRole('link', { name: /Black Bean Soup.*Air Fryer/ })).toBeTruthy()
    openMethods()
    expect(count('Instant Pot / Pressure Cooker')).toBe('0 recipes')
    expect(count('Air Fryer')).toBe('1 recipe')
  })

  it('renders one visual badge, an overflow count, and all methods for assistive technology', () => {
    render(<RecipesPage />)
    const card = within(screen.getByRole('link', { name: /Black Bean Soup/ }))
    expect(card.getByText('Pressure Cooker').getAttribute('aria-hidden')).toBe('true')
    expect(card.getByText('+1')).toBeTruthy()
    expect(card.getByText('Cooking methods: Instant Pot / Pressure Cooker, Slow Cooker')).toBeTruthy()
  })

  it('keeps active chips visible after closing filters and lets a chip be removed', () => {
    render(<RecipesPage />)
    openMethods()
    fireEvent.click(input('Slow Cooker'))
    fireEvent.click(screen.getByRole('button', { name: 'Filters (1)' }))
    fireEvent.click(screen.getByRole('button', { name: 'Remove Slow Cooker filter' }))
    expect(screen.getByText('3 recipes')).toBeTruthy()
  })

  it('offers method-only clearing in the zero-match state', () => {
    localStorage.setItem('mea_recipes_cookingMethods', '["grill"]')
    render(<RecipesPage />)
    expect(screen.getByText('No recipes found')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Clear cooking method filter' }))
    expect(screen.getByRole('link', { name: /Unclassified Salad/ })).toBeTruthy()
  })

  it('persists validated state independently of Favorites and includes it in reset', () => {
    localStorage.setItem('mea_favorites_cookingMethods', '["grill"]')
    localStorage.setItem('mea_recipes_cookingMethods', '["slow_cooker","slow_cooker"]')
    render(<RecipesPage />)
    expect(localStorage.getItem('mea_recipes_cookingMethods')).toBe('["slow_cooker"]')
    openMethods()
    fireEvent.click(screen.getByRole('button', { name: 'Reset filters' }))
    expect(localStorage.getItem('mea_recipes_cookingMethods')).toBe('[]')
    expect(localStorage.getItem('mea_favorites_cookingMethods')).toBe('["grill"]')
  })

  it.each(['\"grill\"', '["grill","oven"]', 'unfinished'])('ignores a stale preference %s', stored => {
    localStorage.setItem('mea_recipes_cookingMethods', stored)
    render(<RecipesPage />)
    expect(screen.getByText('3 recipes')).toBeTruthy()
    expect(screen.queryByRole('group', { name: 'Selected cooking methods' })).toBeNull()
  })
})

describe('Recipes listing redesign', () => {
  it('renders 24 cards and can search the full catalog before expanding it', async () => {
    mocks.recipes = Array.from({ length: 27 }, (_, i) => ({ ...defaultRecipes[0], id: String(i), title: i === 26 ? 'Zebra cake' : 'Soup ' + i }))
    try {
      render(<RecipesPage />)
      expect(screen.getAllByRole('article')).toHaveLength(24)
      fireEvent.click(screen.getByRole('button', { name: 'Show more recipes' }))
      expect(screen.getAllByRole('article')).toHaveLength(27)
      fireEvent.change(screen.getByRole('textbox', { name: 'Search recipes and ingredients' }), { target: { value: 'zebra' } })
      await waitFor(() => expect(screen.getAllByRole('article')).toHaveLength(1))
      expect(screen.getByText('Zebra Cake')).toBeTruthy()
    } finally {
      mocks.recipes = defaultRecipes
    }
  })

  it('hydrates persisted collection and sort selections without stale server attributes', async () => {
    localStorage.setItem('mea_recipes_filter', 'wantToTry')
    localStorage.setItem('mea_recipes_sort', 'az')
    const container = document.createElement('div')
    document.body.appendChild(container)
    container.innerHTML = renderToString(<RecipesPage />)
    const errors = vi.fn()
    let root: ReturnType<typeof hydrateRoot>
    await act(async () => { root = hydrateRoot(container, <RecipesPage />, { onRecoverableError: errors }) })
    expect(within(container).getByRole('button', { name: 'Want to Try' }).getAttribute('aria-pressed')).toBe('true')
    expect(within(container).getByRole('button', { name: 'All' }).getAttribute('aria-pressed')).toBe('false')
    expect((within(container).getByRole('combobox', { name: 'Sort recipes' }) as HTMLSelectElement).value).toBe('az')
    expect(within(container).queryByRole('link', { name: /Noodles/ })).toBeNull()
    expect(errors).not.toHaveBeenCalled()
    await act(async () => root.unmount())
    container.remove()
  })

  it('searches ingredients, reports empty results, and clears search independently', async () => {
    render(<RecipesPage />)
    const search = screen.getByRole('textbox', { name: 'Search recipes and ingredients' })
    fireEvent.change(search, { target: { value: 'garlic' } })
    await waitFor(() => expect(screen.queryByRole('link', { name: /Black Bean Soup/ })).toBeNull())
    expect(screen.getByRole('link', { name: /Noodles/ })).toBeTruthy()
    fireEvent.change(search, { target: { value: 'zzzzzzzz' } })
    await waitFor(() => expect(screen.getByText('No recipes found')).toBeTruthy())
    fireEvent.click(screen.getByRole('button', { name: 'Clear search' }))
    expect((search as HTMLInputElement).value).toBe('')
    await waitFor(() => expect(screen.getByRole('link', { name: /Black Bean Soup/ })).toBeTruthy())
  })
  it('exposes sorting and independent resettable filters', () => {
    render(<RecipesPage />)
    const sort = screen.getByRole('combobox', { name: 'Sort recipes' }) as HTMLSelectElement
    fireEvent.change(sort, { target: { value: 'az' } })
    expect(sort.value).toBe('az')
    fireEvent.click(screen.getByRole('button', { name: 'Filters' }))
    fireEvent.change(screen.getByRole('combobox', { name: 'Category' }), { target: { value: 'Soups, Stews & Chili' } })
    expect(screen.getByRole('button', { name: 'Filters (1)' }).getAttribute('aria-expanded')).toBe('true')
    expect(screen.queryByRole('link', { name: /Noodles/ })).toBeNull()
    fireEvent.change(screen.getByRole('textbox', { name: 'Search recipes and ingredients' }), { target: { value: 'soup' } })
    fireEvent.click(screen.getByRole('button', { name: 'Reset filters' }))
    expect((screen.getByRole('textbox', { name: 'Search recipes and ingredients' }) as HTMLInputElement).value).toBe('soup')
    expect(sort.value).toBe('az')
  })
  it('filters Favorites inline and keeps Want to Try separate from recipe navigation', () => {
    render(<RecipesPage />)
    fireEvent.click(screen.getByRole('button', { name: 'Favorites' }))
    expect(screen.getByText('1 of 2 recipes')).toBeTruthy()
    expect(screen.queryByRole('link', { name: /Black Bean Soup/ })).toBeNull()
    expect(window.location.pathname).toBe('/')
    fireEvent.click(screen.getByRole('button', { name: 'Want to Try' }))
    expect(screen.getByRole('button', { name: 'Want to Try' }).getAttribute('aria-pressed')).toBe('true')
    expect(screen.queryByRole('link', { name: /Noodles/ })).toBeNull()
    const card = screen.getByRole('link', { name: /Black Bean Soup/ }).closest('article')!
    expect(within(card).getByRole('link').querySelector('button')).toBeNull()
    fireEvent.click(within(card).getByRole('button', { name: /Remove Black Bean Soup from Want to Try/ }))
    expect(mocks.toggleWant).toHaveBeenCalledWith('soup')
  })
  it('sorts cuisine names alphabetically and combines the scope with filters', () => {
    render(<RecipesPage />)
    fireEvent.click(screen.getByRole('button', { name: 'Favorites' }))
    fireEvent.click(screen.getByRole('button', { name: 'Filters' }))
    const cuisine = screen.getByRole('group', { name: 'Cuisine' })
    const labels = within(cuisine).getAllByRole('button').map(button => button.textContent)
    expect(labels[0]).toBe('All')
    expect(labels.slice(1)).toEqual([...labels.slice(1)].sort((a, b) => a!.localeCompare(b!, undefined, { sensitivity: 'base' })))
    fireEvent.click(within(cuisine).getByRole('button', { name: 'mexican' }))
    expect(screen.getByText('No recipes found')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Want to Try' }))
    expect(screen.getByRole('link', { name: /Black Bean Soup/ })).toBeTruthy()
    expect(screen.queryByRole('link', { name: /Noodles/ })).toBeNull()
  })
  it('combines a personal scope with cooking history and persists both', async () => {
    mocks.user = { uid: 'test-user' }
    mocks.getPlans.mockResolvedValue([{ weekStartISO: new Date().toISOString().slice(0, 10), cookedRecipeIDs: ['soup'] }])
    const view = render(<RecipesPage />)
    fireEvent.click(screen.getByRole('button', { name: 'Want to Try' }))
    fireEvent.click(screen.getByRole('button', { name: 'Filters' }))
    fireEvent.change(screen.getByRole('combobox', { name: 'Cooking history' }), { target: { value: 'cookedRecently' } })
    await waitFor(() => expect(screen.getByRole('link', { name: /Black Bean Soup/ })).toBeTruthy())
    fireEvent.click(screen.getByRole('button', { name: 'Favorites' }))
    expect(screen.getByText('No recipes found')).toBeTruthy()
    view.unmount()
    render(<RecipesPage />)
    expect(screen.getByRole('button', { name: 'Favorites' }).getAttribute('aria-pressed')).toBe('true')
    fireEvent.click(screen.getByRole('button', { name: 'Filters (1)' }))
    expect((screen.getByRole('combobox', { name: 'Cooking history' }) as HTMLSelectElement).value).toBe('cookedRecently')
  })
  it('persists the selected collection and sort across remounts', () => {
    const view = render(<RecipesPage />)
    fireEvent.click(screen.getByRole('button', { name: 'Favorites' }))
    fireEvent.change(screen.getByRole('combobox', { name: 'Sort recipes' }), { target: { value: 'az' } })
    view.unmount()
    render(<RecipesPage />)
    expect(screen.getByRole('button', { name: 'Favorites' }).getAttribute('aria-pressed')).toBe('true')
    expect((screen.getByRole('combobox', { name: 'Sort recipes' }) as HTMLSelectElement).value).toBe('az')
    expect(screen.queryByRole('link', { name: /Black Bean Soup/ })).toBeNull()
  })
  it('places a rating after the category and omits it for unrated cards', () => {
    render(<RecipesPage />)
    const rated = screen.getByRole('link', { name: /Black Bean Soup/ })
    const category = within(rated).getByText('Soups, Stews & Chili')
    const rating = within(rated).getByLabelText('Rating 4.5 out of 5')
    expect(category.compareDocumentPosition(rating) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    const unrated = screen.getByRole('link', { name: /Noodles/ })
    expect(within(unrated).queryByLabelText(/Rating/)).toBeNull()
  })
  it('shows a calculated time only when both components are available', () => {
    render(<RecipesPage />)
    expect(screen.getByText('30 min')).toBeTruthy()
    expect(screen.queryByText('15 min')).toBeNull()
  })
})

it('follows a changed planner destination without remounting the listing', () => {
  const route = (day: string) => <SearchParamsContext.Provider value={new URLSearchParams({ week: '2026-11-09', day })}><RecipesPage /></SearchParamsContext.Provider>
  const view = render(route('2026-11-09'))
  const initial = screen.getByText(/^Adding to /).textContent
  view.rerender(route('2026-11-10'))
  expect(screen.getByText(/^Adding to /).textContent).not.toBe(initial)
})
