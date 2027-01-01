// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { renderToString } from 'react-dom/server'
import { hydrateRoot } from 'react-dom/client'
import { SearchParamsContext } from 'next/dist/shared/lib/hooks-client-context.shared-runtime'
import { getCompleteRecipeTime, getTotalTime } from '@/lib/recipes'
import type { Recipe } from '@/types/recipe'
import type { RecipeMeta } from '@/lib/userdata'

const mocks = vi.hoisted(() => ({ toggleWant: vi.fn(), favorite: vi.fn(), place: vi.fn(), user: null as null | { uid: string }, getPlans: vi.fn(), extraMetas: {} as Record<string, RecipeMeta>, recipes: [
  { id: 'soup', recipeID: 'soup', title: 'Black Bean Soup', content: 'INGREDIENTS\nblack beans\nonion\nINSTRUCTIONS\nSimmer until tender.', category: 'Soups, Stews & Chili', cuisine: 'mexican', imageURL: '', sourceURL: '', sourceFile: '', labels: '', hasImage: '', created: '', modified: '', prepTime: '10 min', cookTime: '20 min' },
  { id: 'noodles', recipeID: 'noodles', title: 'Noodles', content: 'INGREDIENTS\nnoodles\ngarlic\nINSTRUCTIONS\nCook until tender.', category: 'Pasta, Noodles & Rice', cuisine: 'asian', imageURL: '', sourceURL: '', sourceFile: '', labels: '', hasImage: '', created: '', modified: '', prepTime: '15 min' },
] as Recipe[] }))
vi.mock('@/lib/AuthContext', () => ({ useAuth: () => ({ user: mocks.user }) }))
vi.mock('@/components/AppDataProvider', () => ({ useAppData: () => ({ recipes: mocks.recipes, metas: { soup: { rating: 4.5 }, ...mocks.extraMetas }, recipesLoading: false, recipesError: '', metasError: '', favorites: new Set(['noodles']), favoritesLoading: false, favoritesError: '', refetchFavorites: vi.fn(), wantToTry: new Set(['soup']), wantToTryLoading: false, wantToTryError: '', refetchWantToTry: vi.fn(), refetchRecipes: vi.fn(), refetchMetas: vi.fn(), isWantToTry: (id: string) => id === 'soup', toggleWantToTry: mocks.toggleWant, toggleFavorite: mocks.favorite }) }))
vi.mock('@/lib/userdata', () => ({ subscribeWeekPlan: vi.fn(() => vi.fn()), getAllWeekPlans: mocks.getPlans, addRecipeToWeekPlan: vi.fn(), weekIDFromDate: (d: Date) => { const week = Math.round((d.getTime() - Date.now()) / 604800000); return new Date(Date.UTC(2026, 10, 9 + week * 7)).toISOString().slice(0, 10) }, resolveRecipeRole: () => 'main', addRecipeToDestination: mocks.place }))
vi.mock('@/components/AddRecipeModal', () => ({ default: () => null }))
import RecipeCard from '@/components/RecipeCard'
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
    fireEvent.click(screen.getByRole('button', { name: 'Under 30 min' }))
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
    fireEvent.click(screen.getByRole('button', { name: 'Show 2 recipes' }))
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
      expect(screen.getByText('Zebra cake')).toBeTruthy()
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
    fireEvent.click(screen.getByRole('button', { name: 'Soups, Stews & Chili' }))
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
    fireEvent.click(screen.getByRole('button', { name: 'Show 1 recipe' }))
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

describe('My recipes', () => {
  const button = (name: string) => screen.getByRole('button', { name })
  const route = (query: string) => <SearchParamsContext.Provider value={new URLSearchParams(query)}><RecipesPage /></SearchParamsContext.Provider>
  function openPlan(day = '2026-11-10') {
    mocks.user = { uid: 'cook' }
    render(route('week=2026-11-09&day=' + day))
    fireEvent.click(button('Add Black Bean Soup to plan'))
  }

  it('starts in grid and switches without replacing the results, sort or focus', () => {
    localStorage.setItem('mea_recipes_search', 'beans')
    render(<RecipesPage />)
    expect(button('Photo grid').getAttribute('aria-pressed')).toBe('true')
    const sort = screen.getByRole<HTMLSelectElement>('combobox', { name: 'Sort recipes' })
    fireEvent.change(sort, { target: { value: 'rating' } })
    const card = screen.getByRole('article')
    const toggle = button('Compact list')
    toggle.focus()
    fireEvent.click(toggle)
    expect(document.activeElement).toBe(toggle)
    expect(screen.getByRole('article')).toBe(card)
    expect(card.parentElement?.dataset.layout).toBe('list')
    expect(sort.value).toBe('rating')
    expect(screen.getByRole<HTMLInputElement>('textbox').value).toBe('beans')
  })

  it.each(['Compact list', 'Photo grid'])('keeps independent saves and detail links in %s', async layout => {
    render(<RecipesPage />)
    fireEvent.click(button(layout))
    const link = screen.getByRole('link', { name: /Black Bean Soup/ })
    expect(link.getAttribute('href')).toBe('/recipes/soup')
    expect(link.querySelector('button')).toBeNull()
    await act(async () => fireEvent.click(button('Add Black Bean Soup to Favorites')))
    expect(mocks.favorite).toHaveBeenCalledWith('soup')
    expect(mocks.toggleWant).not.toHaveBeenCalled()
    await act(async () => fireEvent.click(button('Remove Black Bean Soup from Want to Try')))
    expect(mocks.toggleWant).toHaveBeenCalledWith('soup')
  })

  it('recovers invalid preference values before rendering the filters', () => {
    mocks.user = { uid: 'cook' }
    for (const [key, value] of Object.entries({ cuisine: '[3]', minRating: '9', source: 'team', sort: 'old', timeFilter: '3x' })) {
      localStorage.setItem('mea_recipes_' + key, value)
    }
    render(<RecipesPage />)
    expect(screen.getAllByRole('article')).toHaveLength(2)
    expect(button('Filters')).toBeTruthy()
    expect(localStorage.getItem('mea_recipes_sort')).toBe('default')
  })

  it('uses the URL collection before storage and responds to back navigation', () => {
    localStorage.setItem('mea_recipes_filter', 'wantToTry')
    const view = render(route('collection=favorites'))
    expect(screen.getByRole('article').textContent).toContain('Noodles')
    view.rerender(route('collection=wantToTry'))
    expect(screen.getByRole('article').textContent).toContain('Black Bean Soup')
    view.rerender(route('collection=favorites'))
    expect(button('Favorites').getAttribute('aria-pressed')).toBe('true')
  })

  it('wraps Filters and cancels the preview on Escape', () => {
    render(<RecipesPage />)
    const trigger = button('Filters')
    fireEvent.click(trigger)
    const close = button('Close')
    expect(document.activeElement).toBe(close)
    fireEvent.click(button('Under 30 min'))
    fireEvent.keyDown(close, { key: 'Tab', shiftKey: true })
    expect(document.activeElement).toBe(button('Show 0 recipes'))
    fireEvent.keyDown(document.activeElement!, { key: 'Tab' })
    expect(document.activeElement).toBe(close)
    fireEvent.keyDown(close, { key: 'Escape' })
    expect(document.activeElement).toBe(trigger)
    expect(localStorage.getItem('mea_recipes_timeFilter')).toBe('0')
    expect(screen.getAllByRole('article')).toHaveLength(2)
  })

  it('applies the strict time boundary and restores the trigger', () => {
    mocks.extraMetas = { noodles: { overrides: { cookTime: '14 min' } } }
    render(<RecipesPage />)
    fireEvent.click(button('Filters'))
    fireEvent.click(button('Under 30 min'))
    fireEvent.click(button('Show 1 recipe'))
    expect(document.activeElement).toBe(button('Filters (1)'))
    expect(screen.getByRole('article').textContent).toContain('Noodles')
    mocks.extraMetas = {}
  })

  it('shows a category fallback after a broken photo', () => {
    mocks.recipes = [{ ...defaultRecipes[0], imageURL: '/fixture.jpg' }]
    try {
      render(<RecipesPage />)
      const card = screen.getByRole('article')
      fireEvent.error(card.querySelector('img')!)
      expect(card.querySelector('img')).toBeNull()
      expect(card.textContent).toContain('🍲')
    } finally { mocks.recipes = defaultRecipes }
  })

  it('offers discovery and a full reset after an empty search', () => {
    localStorage.setItem('mea_recipes_search', 'zzznomatch')
    render(<RecipesPage />)
    expect(screen.getByRole('link', { name: 'Find new ideas' }).getAttribute('href')).toBe('/discover#new-ideas')
    fireEvent.click(button('Show all recipes'))
    expect(screen.getAllByRole('article')).toHaveLength(2)
  })

  it('does not expose an unfiltered count during a failed cooking history read', async () => {
    mocks.user = { uid: 'cook' }
    mocks.getPlans.mockRejectedValueOnce(new Error('denied')).mockResolvedValueOnce([])
    localStorage.setItem('mea_recipes_history', 'cookedRecently')
    render(<RecipesPage />)
    expect((await screen.findByRole('alert')).textContent).toContain('denied')
    expect(screen.queryByRole('article')).toBeNull()
    expect(screen.getByText('Results unavailable')).toBeTruthy()
    fireEvent.click(button('Retry'))
    expect(await screen.findByText('No recipes found')).toBeTruthy()
  })

  it('disables invalid dated destinations in both views', () => {
    mocks.user = { uid: 'cook' }
    render(route('week=2026-11-09&day=2026-11-22'))
    expect(button('Add Black Bean Soup to plan').hasAttribute('disabled')).toBe(true)
    fireEvent.click(button('Compact list'))
    expect(button('Add Black Bean Soup to plan').hasAttribute('disabled')).toBe(true)
  })

  it('returns focus on plan cancellation without writing', () => {
    openPlan()
    fireEvent.keyDown(document, { key: 'Escape' })
    expect(document.activeElement).toBe(button('Add Black Bean Soup to plan'))
    expect(mocks.place).not.toHaveBeenCalled()
  })

  it('prevents duplicate placement while pending and allows retry after denial', async () => {
    let deny!: () => void
    mocks.place.mockReturnValueOnce(new Promise((_, reject) => { deny = () => reject(new Error('denied')) }))
      .mockResolvedValueOnce({ status: 'added' })
    openPlan('unscheduled')
    const add = button('Add to Unscheduled')
    fireEvent.click(add)
    fireEvent.click(add)
    expect(mocks.place).toHaveBeenCalledOnce()
    deny()
    expect((await screen.findByRole('alert')).textContent).toContain('Try again')
    fireEvent.click(button('Add to Unscheduled'))
    expect((await screen.findByRole('link', { name: 'Return to Meal Plan' })).getAttribute('href')).toBe('/plan?week=2026-11-09')
    expect(mocks.place).toHaveBeenLastCalledWith('cook', '2026-11-09', 'soup', null, 'main', undefined)
  })

  it('requires explicit confirmation before moving a dated meal', async () => {
    mocks.place.mockResolvedValueOnce({ status: 'conflict', existing: { day: '2026-11-11' }, token: 'previous' }).mockResolvedValueOnce({ status: 'moved' })
    openPlan()
    fireEvent.click(button('Add to this day'))
    const move = await screen.findByRole('button', { name: 'Move recipe' })
    expect(mocks.place).toHaveBeenCalledOnce()
    fireEvent.click(move)
    expect(await screen.findByText('Moved successfully.')).toBeTruthy()
    expect(mocks.place).toHaveBeenLastCalledWith('cook', '2026-11-09', 'soup', '2026-11-10', 'main', 'previous')
  })
})

it.each([
  ['Tuesday, Nov 10', '2026-11-10'],
  ['Unscheduled', null],
])('offers %s directly from the listing without writing on open', async (label, day) => {
  mocks.user = { uid: 'cook' }
  mocks.place.mockResolvedValueOnce({ status: 'added' })
  render(<RecipesPage />)
  fireEvent.click(screen.getByRole('button', { name: 'Compact list' }))
  fireEvent.click(screen.getByRole('button', { name: 'Add Black Bean Soup to plan' }))
  expect(mocks.place).not.toHaveBeenCalled()
  fireEvent.click(screen.getByRole('button', { name: label! }))
  expect(await screen.findByText('Added successfully.')).toBeTruthy()
  expect(mocks.place).toHaveBeenCalledWith('cook', '2026-11-09', 'soup', day, 'main', undefined)
})

it('retires a private move confirmation on owner change', async () => {
  mocks.user = { uid: 'cook' }
  mocks.place.mockResolvedValueOnce({ status: 'conflict', existing: 'soup', token: 'previous' })
  const view = render(<RecipesPage />)
  fireEvent.click(screen.getByRole('button', { name: 'Add Black Bean Soup to plan' }))
  fireEvent.click(screen.getByRole('button', { name: 'Tuesday, Nov 10' }))
  await screen.findByRole('button', { name: 'Move recipe' })
  mocks.user = { uid: 'other' }
  view.rerender(<RecipesPage />)
  expect(screen.queryByRole('dialog')).toBeNull()
  expect(mocks.place).toHaveBeenCalledOnce()
})

describe('Listing return, preferences and ordering', () => {
  const button = (name: string) => screen.getByRole('button', { name })
  const sort = () => screen.getByRole<HTMLSelectElement>('combobox', { name: 'Sort recipes' })
  const changeSort = (value: string) => fireEvent.change(sort(), { target: { value } })
  const ids = () => screen.getAllByRole('article').map(card => card.dataset.recipeId)
  const many = () => Array.from({ length: 53 }, (_, i) => ({
    ...defaultRecipes[0], id: 'id-' + i, title: 'Recipe ' + i, cookTime: (60 - i) + ' min',
  }))
  function saveReturn() {
    mocks.recipes = many()
    window.history.replaceState({ sentinel: 'keep' }, '')
    const view = render(<RecipesPage />)
    fireEvent.click(button('Compact list'))
    fireEvent.click(button('Show more recipes'))
    fireEvent.click(button('Show more recipes'))
    const link = screen.getAllByRole('article')[50].querySelector('a')!
    link.addEventListener('click', e => e.preventDefault())
    fireEvent.click(link, { detail: 0 })
    view.unmount()
    localStorage.removeItem('mea_recipes_layout')
    return window.history.state.recipeListing
  }

  afterEach(() => {
    mocks.recipes = defaultRecipes
    mocks.extraMetas = {}
    window.history.replaceState(null, '')
    vi.restoreAllMocks()
  })

  it('hydrates a list preference without changing server output', async () => {
    localStorage.setItem('mea_recipes_layout', 'list')
    const container = document.createElement('div')
    document.body.append(container)
    container.innerHTML = renderToString(<RecipesPage />)
    expect(container.textContent).toContain('Loading recipes')
    const errors = vi.fn()
    const root = await act(async () => hydrateRoot(container, <RecipesPage />, { onRecoverableError: errors }))
    expect(container.querySelector('[data-layout]')?.getAttribute('data-layout')).toBe('list')
    expect(errors).not.toHaveBeenCalled()
    await act(async () => root.unmount())
    container.remove()
  })

  it('ignores a JSON-encoded layout and writes only the chosen raw value', () => {
    localStorage.setItem('mea_recipes_layout', '"list"')
    render(<RecipesPage />)
    expect(button('Photo grid').getAttribute('aria-pressed')).toBe('true')
    fireEvent.click(button('Compact list'))
    expect(localStorage.getItem('mea_recipes_layout')).toBe('list')
    fireEvent.click(button('Photo grid'))
    expect(localStorage.getItem('mea_recipes_layout')).toBe('grid')
  })

  it('keeps both controls usable with denied reads and writes', () => {
    const deny = () => { throw new DOMException('denied', 'SecurityError') }
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(deny)
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(deny)
    render(<RecipesPage />)
    fireEvent.click(button('Compact list'))
    changeSort('fastest')
    expect(button('Compact list').getAttribute('aria-pressed')).toBe('true')
    expect(sort().value).toBe('fastest')
  })

  it('records the keyboard anchor and restores matching layout, page size and focus', () => {
    expect(saveReturn()).toMatchObject({ count: 72, layout: 'list', recipeId: 'id-50', top: 0, offset: 0 })
    expect(window.history.state.sentinel).toBe('keep')
    render(<RecipesPage />)
    expect(ids()).toHaveLength(53)
    expect(button('Compact list').getAttribute('aria-pressed')).toBe('true')
    expect(document.activeElement?.getAttribute('href')).toBe('/recipes/id-50')
  })

  it('accepts legacy pagination and clamps the saved offset to document bounds', () => {
    const { key, count } = saveReturn()
    window.history.replaceState({ recipeListing: { key, count, offset: 3000 } }, '')
    vi.spyOn(document.documentElement, 'scrollHeight', 'get').mockReturnValue(window.innerHeight + 150)
    const scroll = vi.spyOn(window, 'scrollTo').mockImplementation(() => {})
    render(<RecipesPage />)
    expect(ids()).toHaveLength(53)
    expect(scroll).toHaveBeenCalledWith({ top: 150, behavior: 'instant' })
    expect(button('Photo grid').getAttribute('aria-pressed')).toBe('true')
  })

  it('prefers the signed anchor over offset even when the original card was partially above the viewport', () => {
    const saved = saveReturn()
    window.history.replaceState({ recipeListing: { ...saved, top: -40, offset: 520 } }, '')
    vi.spyOn(document.documentElement, 'scrollHeight', 'get').mockReturnValue(window.innerHeight + 700)
    const scroll = vi.spyOn(window, 'scrollTo').mockImplementation(() => {})
    render(<RecipesPage />)
    expect(scroll).toHaveBeenCalledWith({ top: 40, behavior: 'instant' })
  })

  it.each(['owner', 'search', 'sort', 'collection', 'destination'])('rejects a stale %s return', reason => {
    saveReturn()
    if (reason === 'owner') mocks.user = { uid: 'other' }
    if (reason === 'search') localStorage.setItem('mea_recipes_search', 'Recipe')
    if (reason === 'sort') localStorage.setItem('mea_recipes_sort', 'rating')
    const params = reason === 'destination' ? 'week=2026-11-09&day=unscheduled' : reason === 'collection' ? 'collection=favorites' : ''
    render(<SearchParamsContext.Provider value={new URLSearchParams(params)}><RecipesPage /></SearchParamsContext.Provider>)
    expect(screen.queryAllByRole('article').length).toBeLessThanOrEqual(24)
    expect(button('Photo grid').getAttribute('aria-pressed')).toBe('true')
    expect(document.activeElement?.getAttribute('href')).toBeNull()
  })

  it.each([{ count: 0 }, { count: 2.5 }, { count: Number.MAX_SAFE_INTEGER + 1 }, { offset: -10 }, { offset: Infinity }])('rejects malformed history %j', patch => {
    const saved = saveReturn()
    window.history.replaceState({ recipeListing: { ...saved, ...patch } }, '')
    render(<RecipesPage />)
    expect(ids()).toHaveLength(24)
    expect(button('Photo grid').getAttribute('aria-pressed')).toBe('true')
  })

  it('ignores independent actions and modified link clicks', async () => {
    render(<RecipesPage />)
    const link = screen.getByRole('link', { name: /Black Bean Soup/ })
    link.addEventListener('click', e => e.preventDefault())
    for (const modifier of ['ctrlKey', 'shiftKey', 'altKey', 'metaKey']) fireEvent.click(link, { [modifier]: true })
    await act(async () => fireEvent.click(button('Add Black Bean Soup to Favorites')))
    await act(async () => fireEvent.click(button('Remove Black Bean Soup from Want to Try')))
    expect(window.history.state?.recipeListing).toBeUndefined()
  })

  it.each([
    ['Mapo', ['mapo']],
    ['ragu', ['mapo']],
    ['chickpea', ['mapo']],
    ['tomatoes', ['tomato']],
    ['berry', ['maple']],
    ['cookies', ['maple']],
    ['MÉXICAN soups chickpeas', ['mapo']],
    ['mapo garlic', []],
    ['apo', []],
  ] as const)('matches every prefix across searchable fields for %s', (query, expected) => {
    mocks.recipes = [
      { ...defaultRecipes[0], id: 'mapo', title: 'Mapo Ragù', content: 'Ingredients\n1 can chickpeas\nInstructions\nStir in garlic.' },
      { ...defaultRecipes[0], id: 'maple', title: 'Maple Beans', content: 'Ingredients\nBeans\nBerries\n1 cookie\nInstructions\nServe with mapo.' },
      { ...defaultRecipes[0], id: 'tomato', title: 'Tomato Soup', content: 'Ingredients\nSalt\nInstructions\nSimmer.' },
    ]
    localStorage.setItem('mea_recipes_search', query)
    render(<RecipesPage />)
    expect(screen.queryAllByRole('article').map(card => card.dataset.recipeId)).toEqual(expected)
  })

  it('ranks title hits above ingredients until the user selects another sort', () => {
    mocks.recipes = [
      { ...defaultRecipes[0], id: 'dip', title: 'A Dip', content: 'Ingredients\nChickpeas\nInstructions\nBlend.' },
      { ...defaultRecipes[0], id: 'salad', title: 'Chickpea Salad' },
    ]
    localStorage.setItem('mea_recipes_search', 'chickpea')
    render(<RecipesPage />)
    expect(ids()).toEqual(['salad', 'dip'])
    changeSort('az')
    expect(ids()).toEqual(['dip', 'salad'])
  })

  it('labels default catalog and best-match order distinctly, retaining explicit alphabetical search', () => {
    render(<RecipesPage />)
    expect(sort().selectedOptions[0].textContent).toBe('Title A–Z')
    expect(Array.from(sort().options).filter(o => !o.hidden && o.textContent?.includes('A–Z'))).toHaveLength(1)
    const input = screen.getByRole('textbox')
    fireEvent.change(input, { target: { value: 'garlic' } })
    expect(sort().selectedOptions[0].textContent).toBe('Best match')
    changeSort('az')
    fireEvent.change(input, { target: { value: '  ' } })
    expect(sort().value).toBe('az')
    fireEvent.change(input, { target: { value: 'beans' } })
    expect(sort().selectedOptions[0].textContent).toBe('A–Z')
  })

  it('persists Fastest through remounts and accepts ISO and bare minute strings', () => {
    mocks.recipes = [{ ...defaultRecipes[0], prepTime: 'PT1H' }, { ...defaultRecipes[1], cookTime: '5' }]
    const view = render(<RecipesPage />)
    changeSort('fastest')
    expect(localStorage.getItem('mea_recipes_sort')).toBe('fastest')
    view.unmount()
    render(<RecipesPage />)
    expect(sort().value).toBe('fastest')
    expect(ids()).toEqual(['noodles', 'soup'])
    expect(screen.getByText('20 min')).toBeTruthy()
  })

  it('uses effective overrides and keeps ties and unknowns stable without mutation', () => {
    const recipe = defaultRecipes[0]
    mocks.recipes = [defaultRecipes[1], recipe, { ...recipe, id: 'zero', cookTime: '0' },
      { ...recipe, id: 'tie' }, { ...recipe, id: 'fast' }, { ...recipe, id: 'invalid', prepTime: 'soon' }]
    mocks.extraMetas = { fast: { overrides: { prepTime: '2', cookTime: '3' } } } as Record<string, RecipeMeta>
    const original = JSON.stringify([mocks.recipes, mocks.extraMetas])
    render(<RecipesPage />)
    changeSort('fastest')
    expect(ids()).toEqual(['fast', 'soup', 'tie', 'noodles', 'zero', 'invalid'])
    expect(screen.getByText('5 min')).toBeTruthy()
    expect(screen.getAllByText('Time unavailable')).toHaveLength(3)
    expect(JSON.stringify([mocks.recipes, mocks.extraMetas])).toBe(original)
  })

  it('orders the entire catalog before taking the first page', () => {
    mocks.recipes = many()
    render(<RecipesPage />)
    changeSort('fastest')
    expect(ids()).toEqual(Array.from({ length: 24 }, (_, i) => 'id-' + (52 - i)))
    fireEvent.click(button('Show more recipes'))
    expect(ids().at(-1)).toBe('id-5')
  })

  it.each([30, 45, 60])('excludes partial and boundary times under %i, keeping the effective minute below', minutes => {
    mocks.recipes = [{ ...defaultRecipes[0], cookTime: String(minutes - 10) }, defaultRecipes[1],
      { ...defaultRecipes[0], id: 'below' }, { ...defaultRecipes[0], id: 'missing-prep', prepTime: undefined }]
    mocks.extraMetas = { below: { overrides: { cookTime: String(minutes - 11) } } }
    localStorage.setItem('mea_recipes_timeFilter', String(minutes))
    localStorage.setItem('mea_recipes_sort', 'fastest')
    render(<RecipesPage />)
    expect(ids()).toEqual(['below'])
    expect(screen.queryByText('Time unavailable')).toBeNull()
  })

  it('keeps partial totals available to unrelated consumers only', () => {
    expect(getTotalTime('15 min', undefined).minutes).toBe(15)
    expect(getCompleteRecipeTime('15 min', undefined)).toBeNull()
    expect(getCompleteRecipeTime('PT1H', '5')).toEqual({ minutes: 65, display: '1 hr 5 min' })
  })

  it.each(['soon', '0 min', 'PT' + '9'.repeat(400) + 'H', 4])('rejects unusable component %s without throwing', bad => {
    expect(getCompleteRecipeTime(bad as string, '12')).toBeNull()
    expect(getCompleteRecipeTime('12', bad as string)).toBeNull()
  })

  it('keeps partial cards in Any time after a private override invalidates one component', () => {
    mocks.recipes = [...defaultRecipes, { ...defaultRecipes[0], id: 'complete' }]
    mocks.extraMetas = { soup: { overrides: { cookTime: 'later' } } }
    render(<RecipesPage />)
    changeSort('fastest')
    expect(ids()).toEqual(['complete', 'soup', 'noodles'])
    expect(screen.getAllByText('Time unavailable')).toHaveLength(2)
  })
})

describe('Discover search recovery', () => {
  const link = () => screen.queryByRole('link', { name: 'Generate from this search' })

  it('offers a fragment-only link after a nonblank empty search settles', async () => {
    mocks.user = { uid: 'owner' }
    render(<RecipesPage />)
    const input = screen.getByRole('textbox', { name: 'Search recipes and ingredients' })
    fireEvent.change(input, { target: { value: '  zzzzquinoa  ' } })
    expect(link()).toBeNull()
    await waitFor(() => expect(link()?.getAttribute('href')).toBe('/discover#generate'))
    fireEvent.change(input, { target: { value: 'soup' } })
    expect(link()).toBeNull()
    await screen.findByRole('link', { name: /Black Bean Soup/ })
    expect(link()).toBeNull()
  })

  it('keeps filter-only recovery separate from generation', () => {
    localStorage.setItem('mea_recipes_cookingMethods', '["grill"]')
    localStorage.setItem('mea_recipes_search', '   ')
    render(<RecipesPage />)
    expect(screen.getByText('Clear cooking method filter')).toBeTruthy()
    expect(link()).toBeNull()
  })

  it('exposes the guest sign-in destination without a query parameter', () => {
    localStorage.setItem('mea_recipes_search', 'zzznomatch')
    render(<RecipesPage />)
    expect(link()?.getAttribute('href')).toBe('/discover#generate')
    expect(screen.getByText('Show all recipes')).toBeTruthy()
  })

  it('does not carry a pending search across identities or retain mismatches', async () => {
    const { stageDiscoverSearch, takeDiscoverSearch } = await import('@/lib/discoverHandoff')
    stageDiscoverSearch('owner', 'soup')
    expect(takeDiscoverSearch('other')).toBeNull()
    expect(takeDiscoverSearch('owner')).toBeNull()
    stageDiscoverSearch('', 'soup')
    expect(takeDiscoverSearch('')).toBeNull()
    stageDiscoverSearch('owner', '  ')
    expect(takeDiscoverSearch('owner')).toBeNull()
  })
})

describe('RecipeCard plan control', () => {
  beforeEach(() => { mocks.user = { uid: 'member' } })

  it('keeps the ordinary week and day picker with an unscheduled option', () => {
    render(<RecipeCard recipe={defaultRecipes[0]} warm />)
    fireEvent.click(screen.getByRole('button', { name: 'Add Black Bean Soup to plan' }))
    const picker = within(screen.getByRole('dialog'))
    const week = picker.getByLabelText<HTMLSelectElement>('Plan week')
    fireEvent.change(week, { target: { value: week.options[1].value } })
    expect(week.value).toBe(week.options[1].value)
    expect(picker.getAllByRole('button', { name: /day,/ })).toHaveLength(7)
    expect(picker.getByRole('button', { name: 'Unscheduled' })).toBeTruthy()
    expect(mocks.place).not.toHaveBeenCalled()
  })

  it('omits the picker and portal while retaining detail, favorite and bookmark actions', async () => {
    const { container } = render(<RecipeCard recipe={defaultRecipes[0]} warm hidePlanPicker />)
    expect(container.querySelector('[aria-haspopup="dialog"]')).toBeNull()
    expect(document.querySelector('.listing-plan')).toBeNull()
    expect(screen.getByRole('link').getAttribute('href')).toBe('/recipes/soup')
    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Add Black Bean Soup to Favorites' })))
    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Remove Black Bean Soup from Want to Try' })))
    expect(mocks.favorite).toHaveBeenCalledWith('soup')
    expect(mocks.toggleWant).toHaveBeenCalledWith('soup')
    expect(mocks.place).not.toHaveBeenCalled()
  })

  it('recovers the placeholder after a failed photo and displays a replacement source', () => {
    const recipe = { ...defaultRecipes[0], imageURL: '/broken.jpg' }
    const { container, rerender } = render(<RecipeCard warm hidePlanPicker recipe={recipe} />)
    fireEvent.error(container.querySelector('img')!)
    expect(container.querySelector('img')).toBeNull()
    expect(container.querySelector('.recipe-card-link div[aria-hidden="true"]')).toBeTruthy()
    rerender(<RecipeCard warm hidePlanPicker recipe={{ ...recipe, imageURL: '/replacement.jpg' }} />)
    expect(container.querySelector('img')?.getAttribute('src')).toBe('/replacement.jpg')
  })
})

it.each(['collection=favorites', 'day=bad', 'week=2026-11-09&day=unscheduled', 'week=2026-11-09&day=2026-11-10&day=unscheduled'])(
  'retires the Tonight and Resume space on a scoped link (%s) without blocking search', query => {
    mocks.user = { uid: 'planner' }
    const page = (params: string) => <SearchParamsContext.Provider value={new URLSearchParams(params)}><RecipesPage /></SearchParamsContext.Provider>
    const root = render(page(''))
    expect(screen.getByRole('region', { name: 'Tonight' })).toBeTruthy()
    root.rerender(page(query))
    expect(screen.queryByRole('region', { name: 'Tonight' })).toBeNull()
    expect(screen.getByRole('textbox', { name: 'Search recipes and ingredients' })).toBeTruthy()
    expect(mocks.place).not.toHaveBeenCalled()
  },
)

describe('Recipes first-use guidance', () => {
  const route = (query: string) => <SearchParamsContext.Provider value={new URLSearchParams(query)}><RecipesPage /></SearchParamsContext.Provider>
  beforeEach(() => { mocks.recipes = [] })
  afterEach(() => { mocks.recipes = defaultRecipes })

  it('explains an empty catalog once with a primary add action and discovery', () => {
    render(<RecipesPage />)
    expect(screen.getByRole('heading', { name: 'Start your recipe collection' })).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Add your first recipe' })).toBeTruthy()
    expect(screen.getByRole('link', { name: 'Find new ideas' }).getAttribute('href')).toBe('/discover#new-ideas')
    expect(screen.queryByText('No recipes found')).toBeNull()
    expect(screen.queryByText('Try adjusting your filters')).toBeNull()
    expect(screen.queryByRole('button', { name: 'Show all recipes' })).toBeNull()
    expect(screen.queryByText(/No recipes available/)).toBeNull()
  })

  it('does not offer a misleading reset after a search against a populated catalog', () => {
    mocks.recipes = defaultRecipes
    localStorage.setItem('mea_recipes_search', 'zzznomatch')
    render(<RecipesPage />)
    expect(screen.queryByRole('heading', { name: 'Start your recipe collection' })).toBeNull()
    expect(screen.getByText('No recipes found')).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Show all recipes' })).toBeTruthy()
  })

  it('keeps the plan destination honest when there is nothing to add yet', () => {
    mocks.user = { uid: 'cook' }
    render(route('week=2026-11-09&day=2026-11-10'))
    expect(screen.getByText('There are no recipes to add to your plan yet.')).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Add your first recipe' })).toBeNull()
  })
})

describe('listing history and preference boundaries', () => {
  afterEach(() => { vi.useRealTimers(); vi.restoreAllMocks() })

  it.each([
    [21, 23, true],
    [22, 0, false],
  ] as const)('uses the local date for the 28-day cutoff on Dec %i at %i:30', async (day, hour, included) => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date(2026, 11, day, hour, 30))
    mocks.user = { uid: 'test-user' }
    mocks.getPlans.mockResolvedValueOnce([
      { weekStartISO: '2026-11-23', cookedRecipeIDs: ['soup'] },
      { weekStartISO: '2026-11-30', cookedRecipeIDs: ['noodles'] },
    ])
    localStorage.setItem('mea_recipes_history', 'cookedRecently')
    render(<RecipesPage />)
    await screen.findByRole('link', { name: /Noodles/ })
    expect(!!screen.queryByRole('link', { name: /Black Bean Soup/ })).toBe(included)
  })

  it('persists each search change without rewriting unrelated preferences', () => {
    render(<RecipesPage />)
    const write = vi.spyOn(Storage.prototype, 'setItem')
    const input = screen.getByLabelText('Search recipes and ingredients')
    fireEvent.change(input, { target: { value: 'b' } })
    fireEvent.change(input, { target: { value: 'be' } })
    expect(write.mock.calls).toEqual([['mea_recipes_search', 'b'], ['mea_recipes_search', 'be']])
  })

  it('changing sort cannot overwrite a newer search saved in another tab', () => {
    render(<RecipesPage />)
    localStorage.setItem('mea_recipes_search', 'other tab')
    fireEvent.change(screen.getByRole('combobox', { name: 'Sort recipes' }), { target: { value: 'az' } })
    expect(localStorage.getItem('mea_recipes_sort')).toBe('az')
    expect(localStorage.getItem('mea_recipes_search')).toBe('other tab')
  })
})
