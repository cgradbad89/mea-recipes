'use client'

import { useState, useEffect, useLayoutEffect, useMemo, useRef, useSyncExternalStore } from 'react'
import { clearDiscoverSearch, stageDiscoverSearch } from '@/lib/discoverHandoff'
import Fuse from 'fuse.js'
import { getCompleteRecipeTime } from '@/lib/recipes'
import { useAuth } from '@/lib/AuthContext'
import { useAppData } from '@/components/AppDataProvider'
import { localDateISO } from '@/lib/weekDates'
import { getAllWeekPlans } from '@/lib/userdata'
import Tonight from '@/components/Tonight'
import RecipeCard from '@/components/RecipeCard'
import type { SourceFilter } from '@/components/RecipeFilters'
import RecipeListingControls from '@/components/RecipeListingControls'
import AddRecipeModal from '@/components/AddRecipeModal'
import { BookOpen, Bookmark, LayoutGrid, List, Plus, X } from 'lucide-react'
import LoadingErrorRetry from '@/components/LoadingErrorRetry'
import { normalizeRecipeCategory } from '@/lib/recipeCategories'
import Link from 'next/link'
import { useSearchParams } from 'next/navigation'
import { parsePlanDestination, destinationLabel } from '@/lib/planDestination'
import { facetCookingMethods, readCookingMethods, type CookingMethod } from '@/lib/cookingMethods'

type SortOption = 'default' | 'rating' | 'mine' | 'az' | 'recent' | 'fastest'
type TimeFilter = 0 | 30 | 45 | 60
type FilterOption = 'none' | 'favorites' | 'wantToTry'
type HistoryFilter = 'none' | 'cookedRecently'

type ListingLayout = 'grid' | 'list'
type ListingReturn = {
  key: string
  count: number
  offset: number
  layout?: ListingLayout
  resume?: boolean
  recipeId?: string
  top?: number
}

function readReturn(key: string): ListingReturn | undefined {
  const entry = window.history.state?.recipeListing
  if (entry?.key !== key || !Number.isSafeInteger(entry.count) || entry.count <= 0 ||
      !Number.isFinite(entry.offset) || entry.offset < 0) return
  return {
    key, count: entry.count, offset: entry.offset,
    layout: entry.layout === 'list' || entry.layout === 'grid' ? entry.layout : undefined,
    recipeId: typeof entry.recipeId === 'string' && entry.recipeId.trim() ? entry.recipeId : undefined,
    resume: entry.resume === true,
    top: Number.isFinite(entry.top) ? entry.top : undefined,
  }
}

function SkeletonCard() {
  return (
    <div className="recipe-card">
      <div className="aspect-[4/3] skeleton" />
      <div className="p-4 space-y-2">
        <div className="h-5 skeleton rounded w-3/4" />
        <div className="h-3 skeleton rounded w-1/2" />
      </div>
    </div>
  )
}

function readLS<T>(key: string, fallback: T, parser: (v: string) => T = (v: any) => v): T {
  try {
    if (typeof window === 'undefined') return fallback
    const v = window.localStorage.getItem(key)
    if (v === null) return fallback
    return parser(v)
  } catch {
    return fallback
  }
}

// Defer reading persisted browser preferences until hydration has completed. A
// different server/client selection can otherwise leave stale ARIA attributes.
const subscribeHydration = () => () => {}
const clientSnapshot = () => true
const serverSnapshot = () => false

export default function RecipesPage() {
  const hydrated = useSyncExternalStore(subscribeHydration, clientSnapshot, serverSnapshot)
  const { user, loading: authLoading } = useAuth()
  return hydrated && !authLoading ? <RecipesContent key={user?.uid} /> : (
    <div className="recipes-listing"><div className="recipes-listing-inner" role="status">Loading recipes…</div></div>
  )
}

function RecipesContent() {
  const { user } = useAuth()
  const params = useSearchParams()
  const hasDestination = Boolean(params?.has('week') || params?.has('day'))
  const repeated = params && (params.getAll('week').length > 1 || params.getAll('day').length > 1)
  const destination = repeated ? null : parsePlanDestination(params?.get('week') ?? null, params?.get('day') ?? null)
  const {
    metas,
    recipes,
    recipesLoading: loading,
    recipesError,
    metasError, metasLoading,
    favorites, favoritesLoading, favoritesError, refetchFavorites,
    wantToTry,
    wantToTryLoading,
    wantToTryError,
    refetchWantToTry,
    refetchRecipes,
    refetchMetas,
  } = useAppData()
  // Only an uninterrupted client transition from this listing can carry text.
  useLayoutEffect(() => {
    clearDiscoverSearch()
    const cancel = () => clearDiscoverSearch()
    window.addEventListener('pagehide', cancel)
    window.addEventListener('popstate', cancel)
    document.addEventListener('click', cancel, true)
    return () => {
      if (location.pathname !== '/discover' || location.hash !== '#generate') cancel()
      window.removeEventListener('pagehide', cancel)
      window.removeEventListener('popstate', cancel)
      document.removeEventListener('click', cancel, true)
    }
  }, [user?.uid])
  const [search, setSearch] = useState(() => readLS('mea_recipes_search', ''))
  const [debouncedSearch, setDebouncedSearch] = useState(search)
  const [cuisine, setCuisine] = useState<string[]>(() => {
    const val = readLS<string>('mea_recipes_cuisine', 'All')
    if (val === 'All' || !val) return []
    if (val.startsWith('[')) {
      try {
        const parsed: unknown = JSON.parse(val)
        return Array.isArray(parsed) && parsed.every(c => typeof c === 'string' && c.trim()) ? parsed : []
      } catch {
        return []
      }
    }
    return /^[a-z ]+$/i.test(val) ? [val] : []
  })
  const [category, setCategory] = useState(() => {
    const stored = readLS('mea_recipes_category', 'All')
    return stored === 'All' ? stored : (normalizeRecipeCategory(stored) ?? 'All')
  })
  const [minRating, setMinRating] = useState(() => readLS<number>('mea_recipes_minRating', 0, v => /^[1-5]$/.test(v) ? Number(v) : 0))
  const [source, setSource] = useState<SourceFilter>(() => readLS<SourceFilter>('mea_recipes_source', 'all', v => v === 'mine' || v === 'others' ? v : 'all'))
  const [sort, setSort] = useState<SortOption>(() => readLS<SortOption>('mea_recipes_sort', 'default', v => v === 'rating' || v === 'mine' || v === 'az' || v === 'recent' || v === 'fastest' ? v : 'default'))
  const [storedFilter, setStoredFilter] = useState<FilterOption>(() => readLS<FilterOption>('mea_recipes_filter', 'none', v => v === 'favorites' || v === 'wantToTry' ? v : 'none'))
  const collection = params?.get('collection')
  const filter = collection === 'favorites' || collection === 'wantToTry' ? collection : storedFilter
  function setFilter(next: FilterOption) {
    setStoredFilter(next)
    if (collection) {
      const url = new URL(window.location.href)
      if (next === 'none') url.searchParams.delete('collection')
      else url.searchParams.set('collection', next)
      window.history.replaceState(null, '', url)
    }
  }
  const [history, setHistory] = useState<HistoryFilter>(() => readLS<HistoryFilter>('mea_recipes_history', readLS<string>('mea_recipes_filter', 'none') === 'cookedRecently' ? 'cookedRecently' : 'none', v => v === 'cookedRecently' ? v : 'none'))
  const [timeFilter, setTimeFilter] = useState<TimeFilter>(() => readLS<TimeFilter>('mea_recipes_timeFilter', 0, v => /^(30|45|60)$/.test(v) ? Number(v) as TimeFilter : 0))
  const [cookingMethods, setCookingMethods] = useState<CookingMethod[]>(() =>
    readLS<CookingMethod[]>('mea_recipes_cookingMethods', [], v => readCookingMethods(JSON.parse(v)) ?? []))
  const [showAdd, setShowAdd] = useState(false)
  const addLayer = useRef<HTMLDialogElement>(null)
  const addButtonRef = useRef<HTMLButtonElement>(null)
  const [cookedHistoryCache, setCookedHistoryCache] = useState<{ uid: string; ids: Set<string> } | null>(null)
  const cookedRecentlyIDs = user && cookedHistoryCache?.uid === user.uid ? cookedHistoryCache.ids : null
  const [loadingCooked, setLoadingCooked] = useState(false)
  const [cookedRecentlyError, setCookedRecentlyError] = useState('')
  const [cookedLoadAttempt, setCookedLoadAttempt] = useState(0)

  // Typing changes only search. Keep the other preferences independent.
  useEffect(() => {
    try { localStorage.setItem('mea_recipes_search', search) } catch {}
  }, [search])

  useEffect(() => {
    try {
      localStorage.setItem('mea_recipes_cuisine', JSON.stringify(cuisine))
      localStorage.setItem('mea_recipes_category', category)
      localStorage.setItem('mea_recipes_minRating', String(minRating))
      localStorage.setItem('mea_recipes_source', source)
      localStorage.setItem('mea_recipes_sort', sort)
      localStorage.setItem('mea_recipes_filter', filter)
      localStorage.setItem('mea_recipes_history', history)
      localStorage.setItem('mea_recipes_timeFilter', String(timeFilter))
      localStorage.setItem('mea_recipes_cookingMethods', JSON.stringify(cookingMethods))
    } catch {}
  }, [cuisine, category, minRating, source, sort, filter, history, timeFilter, cookingMethods])

  useEffect(() => {
    if (!search.trim()) {
      setDebouncedSearch('')
      return
    }
    const timer = setTimeout(() => setDebouncedSearch(search), 150)
    return () => clearTimeout(timer)
  }, [search])

  // Source filter defaults to "All recipes". It initializes from localStorage
  // (fallback 'all') above, and the user's manual choice persists per browser.
  // Signed-in users are no longer auto-switched to "Added by me" on first load.


  // Lazy load cooked recently IDs when that filter is selected
  useEffect(() => {
    if (history !== 'cookedRecently' || !user || cookedRecentlyIDs !== null) return
    let active = true
    setLoadingCooked(true)
    setCookedRecentlyError('')
    getAllWeekPlans(user.uid)
      .then(plans => {
        if (!active) return
        const fourWeeksAgo = new Date()
        fourWeeksAgo.setDate(fourWeeksAgo.getDate() - 28)
        const cutoff = localDateISO(fourWeeksAgo)
        const ids = new Set<string>()
        plans
          .filter(p => p.weekStartISO >= cutoff)
          .forEach(p => p.cookedRecipeIDs.forEach(id => ids.add(id)))
        setCookedHistoryCache({ uid: user.uid, ids })
      })
      .catch(error => {
        if (active) setCookedRecentlyError(error instanceof Error ? error.message : 'Failed to load cooking history')
      })
      .finally(() => { if (active) setLoadingCooked(false) })
    return () => { active = false }
  }, [history, user, cookedRecentlyIDs, cookedLoadAttempt])

  const fuse = useMemo(() => new Fuse(recipes, {
    keys: [
      { name: 'title', weight: 0.5 },
      { name: 'cuisine', weight: 0.2 },
      { name: 'category', weight: 0.15 },
      { name: 'content', weight: 0.15 },
    ],
    threshold: 0.35,
    includeScore: true,
  }), [recipes])

  const { recipes: filtered, counts: cookingMethodCounts } = useMemo(() => {
    const searchTerm = debouncedSearch.trim()
    const baseList = searchTerm.length >= 1
      ? fuse.search(searchTerm).map(r => r.item)
      : recipes

    const f = baseList.filter(r => {
      const matchCuisine = cuisine.length === 0 || cuisine.some(c => r.cuisine.toLowerCase() === c.toLowerCase())
      const rawCategory = metas[r.id]?.overrides?.category ?? r.category
      const matchCategory = category === 'All' || normalizeRecipeCategory(rawCategory, r.id) === category
      const recipeRating = metas[r.id]?.rating || 0
      const matchRating = !user || minRating === 0 || recipeRating >= minRating
      const matchSource = !user || source === 'all' ||
        (source === 'mine' && r.addedBy === user?.uid) ||
        (source === 'others' && r.addedBy !== user?.uid)

      // Extra filters
      if (timeFilter > 0) {
        const meta = metas[r.id]
        const prepTime = meta?.overrides?.prepTime || r.prepTime || ''
        const cookTime = meta?.overrides?.cookTime || r.cookTime || ''
        const total = getCompleteRecipeTime(prepTime, cookTime)
        if (!total || total.minutes >= timeFilter) return false
      }
      if (history === 'cookedRecently' && user) {
        // Until the history request succeeds there is no valid filtered result.
        // Never fall through to the full recipe list and mislabel it as filtered.
        if (!cookedRecentlyIDs || !cookedRecentlyIDs.has(r.id)) return false
      }
      if (filter === 'favorites' && !favorites.has(r.id)) return false
      if (filter === 'wantToTry' && !wantToTry.has(r.id)) return false

      return matchCuisine && matchCategory && matchRating && matchSource
    })

    // Sort
    const { recipes: sorted, counts } = facetCookingMethods(f, metas, cookingMethods)
    if (sort === 'fastest') {
      const durations = new Map(sorted.map(recipe => {
        const overrides = metas[recipe.id]?.overrides
        const prep = overrides?.prepTime || recipe.prepTime
        const cook = overrides?.cookTime || recipe.cookTime
        return [recipe.id, getCompleteRecipeTime(prep, cook)?.minutes ?? Infinity]
      }))
      // Stable sort retains catalog or Fuse order within each group, including unknowns.
      sorted.sort((a, b) => {
        const left = durations.get(a.id)!
        const right = durations.get(b.id)!
        return left === right ? 0 : left - right
      })
    } else if (sort === 'rating') {
      sorted.sort((a, b) => (metas[b.id]?.rating || 0) - (metas[a.id]?.rating || 0))
    } else if (sort === 'mine') {
      sorted.sort((a, b) => {
        const aIsMine = a.addedBy === user?.uid ? -1 : 1
        const bIsMine = b.addedBy === user?.uid ? -1 : 1
        return aIsMine - bIsMine
      })
    } else if (sort === 'az') {
      sorted.sort((a, b) => a.title.localeCompare(b.title))
    } else if (sort === 'recent') {
      const thirtyDaysAgo = Date.now() - 30 * 24 * 60 * 60 * 1000
      sorted.sort((a, b) => {
        const aDate = new Date(a.created).getTime()
        const bDate = new Date(b.created).getTime()
        const aRecent = aDate >= thirtyDaysAgo ? 1 : 0
        const bRecent = bDate >= thirtyDaysAgo ? 1 : 0
        if (aRecent !== bRecent) return bRecent - aRecent
        return bDate - aDate
      })
    }
    return { recipes: sorted, counts }
  }, [recipes, debouncedSearch, cuisine, category, minRating, source, metas, user, sort, filter, history, timeFilter, cookedRecentlyIDs, favorites, wantToTry, fuse, cookingMethods])

  const recent = !!user && history === 'cookedRecently'
  const error = recipesError || metasError || (recent && cookedRecentlyError)
    || (filter === 'wantToTry' && wantToTryError) || (filter === 'favorites' && favoritesError)
  const pending = !error && Boolean(loading || metasLoading || (recent && (loadingCooked || !cookedRecentlyIDs))
    || (filter === 'wantToTry' && wantToTryLoading) || (filter === 'favorites' && favoritesLoading))

  const emptySearch = !!search.trim() && search.trim() === debouncedSearch.trim() && !filtered.length && !pending && !error
  const viewKey = JSON.stringify([user?.uid, filter, search, cuisine, category, minRating, source, sort, history, timeFilter, cookingMethods, params?.toString()])
  const [page, setPage] = useState(() => readReturn(viewKey))
  const [layout, setLayout] = useState<ListingLayout>(() =>
    page?.layout ?? readLS('mea_recipes_layout', 'grid', value => value === 'list' ? 'list' : 'grid'))
  const grid = useRef<HTMLDivElement>(null)
  const restore = useRef(page)
  const visibleCount = page?.key === viewKey ? page.count : 24

  function chooseLayout(value: ListingLayout) {
    setLayout(value)
    // A later explicit choice supersedes this entry's saved layout, even on reload.
    const saved = readReturn(viewKey)
    if (saved && saved.layout !== value) {
      window.history.replaceState({ ...window.history.state, recipeListing: { ...saved, layout: value } }, '')
    }
    try { localStorage.setItem('mea_recipes_layout', value) } catch {}
  }

  // Restore once, after fonts and the router's own scroll handling. Never pull
  // someone back to a card after they start interacting with the returned page.
  useLayoutEffect(() => {
    const saved = restore.current
    if (!saved) return
    if (saved.key !== viewKey || (saved.layout && saved.layout !== layout)) {
      restore.current = undefined
      return
    }
    let cancelled = false
    let frame: number | undefined
    let observer: MutationObserver | undefined
    const inputs = ['pointerdown', 'keydown', 'wheel', 'touchstart']
    const cancel = () => {
      cancelled = true
      observer?.disconnect()
      restore.current = undefined
      for (const type of inputs) window.removeEventListener(type, cancel, true)
    }
    for (const type of inputs) window.addEventListener(type, cancel, true)

    if (!pending && !error && search.trim() === debouncedSearch.trim() && grid.current) {
      const position = () => {
        if (cancelled || !grid.current) return
        const checking = document.querySelector('[data-checking-cook]')
        if (checking) {
          // Hash verification can settle after the grid. Its result changes
          // both the target of Resume and the vertical position of every card.
          observer ??= new MutationObserver(position)
          observer.observe(checking.parentElement!, { childList: true, attributes: true, subtree: true })
          return
        }
        cancel()
        const resume = document.querySelector<HTMLAnchorElement>('a[data-resume]')
        if (saved.resume && resume && resume.dataset.resume === saved.recipeId) {
          resume.focus({ preventScroll: true })
          if (Math.abs(window.scrollY - saved.offset) > 0.5) window.scrollTo({ top: saved.offset, behavior: 'instant' })
          return
        }
        const card = Array.from(grid.current.querySelectorAll<HTMLElement>('[data-recipe-id]'))
          .find(el => el.dataset.recipeId === saved.recipeId)
        const desired = card && saved.top !== undefined
          ? window.scrollY + card.getBoundingClientRect().top - saved.top
          : saved.offset
        const max = Math.max(0, document.documentElement.scrollHeight - window.innerHeight)
        const top = Math.min(max, Math.max(0, desired))
        if (Math.abs(window.scrollY - top) > 0.5) window.scrollTo({ top, behavior: 'instant' })
        card?.querySelector<HTMLAnchorElement>('.recipe-card-link')?.focus({ preventScroll: true })
      }
      if (document.fonts) {
        void document.fonts.ready.then(() => {
          if (!cancelled) frame = requestAnimationFrame(position)
        })
      } else position()
    }
    return () => {
      cancelled = true
      observer?.disconnect()
      if (frame !== undefined) cancelAnimationFrame(frame)
      for (const type of inputs) window.removeEventListener(type, cancel, true)
    }
  }, [viewKey, layout, pending, error, search, debouncedSearch, filtered.length])

  function rememberCard(event: React.MouseEvent<HTMLDivElement>) {
    if (event.defaultPrevented || event.button !== 0 || event.ctrlKey || event.altKey || event.metaKey || event.shiftKey) return
    const link = (event.target as Element).closest<HTMLAnchorElement>('a.recipe-card-link')
    const card = link?.closest<HTMLElement>('[data-recipe-id]')
    const recipeId = card?.dataset.recipeId
    if (!link || !card || !recipeId || !event.currentTarget.contains(link) ||
        link.hasAttribute('download') || (link.target && link.target !== '_self') ||
        link.getAttribute('href') !== `/recipes/${recipeId}`) return
    const recipeListing: ListingReturn = {
      key: viewKey, count: visibleCount, offset: Math.max(0, window.scrollY),
      layout, recipeId, top: card.getBoundingClientRect().top,
    }
    window.history.replaceState({ ...window.history.state, recipeListing }, '')
  }

  function showAll() {
    setSearch(''); setFilter('none'); setCuisine([]); setCategory('All')
    document.querySelector<HTMLInputElement>('.listing-search input')?.focus()
    setMinRating(0); setSource('all'); setTimeFilter(0); setHistory('none'); setCookingMethods([])
  }

  return (
    <div className="recipes-listing" onClickCapture={event => {
      const link = (event.target as Element).closest<HTMLAnchorElement>('a[data-resume]')
      if (!link || event.button !== 0 || event.ctrlKey || event.metaKey || event.altKey || event.shiftKey) return
      const recipeListing: ListingReturn = { key: viewKey, count: visibleCount, layout,
        offset: Math.max(0, window.scrollY), recipeId: link.dataset.resume, resume: true }
      window.history.replaceState({ ...window.history.state, recipeListing }, '')
    }}>
      <div className="recipes-listing-inner">
        <header className="listing-heading">
          <h1>{destination ? 'Choose a recipe' : 'My recipes'}</h1>
          {hasDestination ? <button className="listing-filter-toggle" aria-label="Cancel destination" onClick={() => {
            const url = new URL(window.location.href)
            url.searchParams.delete('day')
            url.searchParams.delete('week')
            window.history.replaceState(null, '', url)
          }}><X size={18} />Cancel</button> : <button ref={addButtonRef} type="button" className="listing-add" onClick={() => setShowAdd(true)}><Plus size={22} aria-hidden="true" /> Add recipe</button>}
        </header>
        {hasDestination && <div className="listing-destination" role="status">
          {destination ? <><strong>Adding to {destinationLabel(destination)}</strong><Link href={`/plan?week=${destination.weekID}`}>Return to Meal Plan or change day</Link></> : <strong>Invalid plan destination. Return to Meal Plan and choose a day.</strong>}
        </div>}
        {user && !hasDestination && !collection && <Tonight />}
        <div className="listing-tools">
          <RecipeListingControls
            search={search} setSearch={setSearch} cuisine={cuisine} setCuisine={setCuisine}
            category={category} setCategory={setCategory} minRating={user ? minRating : 0} setMinRating={setMinRating}
            source={user ? source : 'all'} setSource={setSource} sort={sort} setSort={setSort}
            timeFilter={timeFilter} setTimeFilter={setTimeFilter} filter={filter} setFilter={setFilter} history={user ? history : 'none'} setHistory={setHistory}
            cookingMethodFilter={{ value: cookingMethods, onChange: setCookingMethods, counts: cookingMethodCounts }}
            signedIn={!!user} count={error ? -1 : filtered.length} total={recipes.length} loading={pending}
          />
          <div className="listing-switch" role="group" aria-label="Recipe layout">
            <button aria-label="Photo grid" aria-pressed={layout === 'grid'} onClick={() => chooseLayout('grid')}><LayoutGrid size={20} /></button>
            <button aria-label="Compact list" aria-pressed={layout === 'list'} onClick={() => chooseLayout('list')}><List size={20} /></button>
          </div>
        </div>
      {!user && filter !== 'none' && <p className="text-sm mb-3">Saved on this device</p>}
      <LoadingErrorRetry
        loading={pending}
        error={error}
        retry={() => {
          if (recipesError || metasError) void Promise.allSettled([refetchRecipes(), refetchMetas()])
          else if (recent && cookedRecentlyError) setCookedLoadAttempt(attempt => attempt + 1)
          else if (filter === 'favorites' && favoritesError) void Promise.allSettled([refetchFavorites(), refetchRecipes()])
          else if (filter === 'wantToTry' && wantToTryError) void refetchWantToTry()
        }}
        errorPrefix={recipesError || metasError ? 'Couldn’t load your recipes.'
          : recent && cookedRecentlyError ? 'Couldn’t apply the Cooked recently filter.'
          : filter === 'wantToTry' ? 'Couldn’t apply the Want to Try filter.' : 'Couldn’t load your favorites.'}
        loadingFallback={(
          <div className="listing-grid">
            {Array.from({ length: 12 }).map((_, i) => <SkeletonCard key={i} />)}
          </div>
        )}
      >
        {recipes.length === 0 ? (
          // A genuinely empty catalog has no filters to adjust. Offer the one useful first task
          // instead of a reset that cannot change the result (R10-10).
          <div className="listing-empty listing-first-use">
            <BookOpen size={40} className="mx-auto mb-4" aria-hidden="true" />
            <h2 className="font-display text-3xl mb-2">Start your recipe collection</h2>
            <p className="text-sm font-body">
              {hasDestination
                ? 'There are no recipes to add to your plan yet.'
                : 'Add a recipe from a link, pasted text or your own notes. Your plan, groceries and cooking all begin here.'}
            </p>
            <div className="listing-first-use-actions">
              {!hasDestination && <button type="button" className="listing-filter-toggle listing-first-add"
                onClick={() => setShowAdd(true)}><Plus size={20} aria-hidden="true" /> Add your first recipe</button>}
              <Link className="listing-filter-toggle" href="/discover#new-ideas">Find new ideas</Link>
            </div>
          </div>
        ) : filtered.length === 0 && !emptySearch && filter === 'favorites' && favorites.size === 0 ? (
          <div className="listing-empty"><p className="font-display text-3xl mb-2">No favorites yet</p><p>Tap the heart on a recipe to save it here.</p></div>
        ) : filtered.length === 0 && !emptySearch && filter === 'wantToTry' && wantToTry.size === 0 ? (
          <div className="listing-empty">
            <Bookmark size={40} className="mx-auto mb-4" />
            <p className="font-display text-3xl mb-2">No recipes to try yet</p>
            <p className="text-sm font-body mb-6">Tap the bookmark on any recipe to keep it in your Want to Try list</p>
            <button onClick={() => setFilter('none')} className="listing-filter-toggle">Clear Want to Try filter</button>
          </div>
        ) : filtered.length === 0 ? (
          <div className="listing-empty">
            <p className="font-display text-3xl mb-2">No recipes found</p>
            <p className="text-sm font-body">Try adjusting your filters</p>
            <button type="button" className="listing-filter-toggle" onClick={showAll}>Show all recipes</button>
            {emptySearch && <Link className="listing-filter-toggle listing-generate" href="/discover#generate"
              onNavigate={() => stageDiscoverSearch(user?.uid ?? '', debouncedSearch)}>
              Generate from this search
            </Link>}
            <Link className="listing-filter-toggle" href="/discover#new-ideas">Find new ideas</Link>
            {cookingMethods.length > 0 && <button type="button" className="listing-reset" onClick={() => setCookingMethods([])}>Clear cooking method filter</button>}
          </div>
        ) : (
          <div ref={grid} className="listing-grid" data-layout={layout}
            key={JSON.stringify([params?.get('week'), params?.get('day')])} onClickCapture={rememberCard}>
            {filtered.slice(0, visibleCount).map(recipe => (
              <RecipeCard key={recipe.id} recipe={recipe} meta={metas[recipe.id]} warm destination={destination} invalidDestination={hasDestination && !destination} />
            ))}
          </div>
        )}
        {visibleCount < filtered.length && <button type="button" className="listing-filter-toggle mx-auto my-6" onClick={() => setPage({ key: viewKey, count: visibleCount + 24, offset: 0 })}>Show more recipes</button>}
      </LoadingErrorRetry>
      {showAdd && <dialog className="mea-add-layer" role="presentation"
        ref={el => { addLayer.current = el; if (el && !el.open) el.showModal?.() }} onCancel={e => e.preventDefault()}>
        <AddRecipeModal onClose={() => { addLayer.current?.close?.(); setShowAdd(false); addButtonRef.current?.focus() }} />
      </dialog>}
      </div>
    </div>
  )
}
