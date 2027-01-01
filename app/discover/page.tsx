'use client'

import { displayRecipeTitle } from '@/lib/utils'
import { numericServings } from '@/lib/recipeServings'

import SignInPrompt from '@/components/SignInPrompt'

import { useState, useEffect, useLayoutEffect, useMemo, useCallback, useRef } from 'react'
import Link from 'next/link'
import { useAuth } from '@/lib/AuthContext'
import { useAppData } from '@/components/AppDataProvider'
import {
  createRecipe,
  getCompleteRecipeTime,
  prepareCookingStepIngredientMap,
  triggerCookingModeMappingGeneration,
} from '@/lib/recipes'
import { addToQueue, buildRecipeContent } from '@/lib/queue'
import { subscribeWeekPlan, addRecipeToWeekPlan, resolveRecipeRole, plannedRecipeIDList } from '@/lib/userdata'
import { normalizeRememberedWeekID, weekIDFromDate } from '@/lib/weekDates'
import RecipeCard from '@/components/RecipeCard'
import PlanSuggestionIngredientEvidence from '@/components/PlanSuggestionIngredientEvidence'
import RecipeImage from '@/components/RecipeImage'
import { Sparkles, Soup, RefreshCw, Loader2, Heart, CalendarDays, Compass, ClipboardList, BookOpen, ArrowUpRight, X, Wand2, Search, Plus, Save, Check, CalendarPlus } from 'lucide-react'
import type { Recipe } from '@/types/recipe'
import type { AIIngestRecipeDraft } from '@/lib/aiIngestContract'
import { suggestCookingMethods } from '@/lib/cookingMethods'
import { CookingMethodPicker } from '@/components/CookingMethodPicker'
import { AI_CACHE_ID, aiCacheKey } from '@/lib/aiConfig'
import { clearDiscoverSearch, takeDiscoverSearch } from '@/lib/discoverHandoff'
import { normalizeNoun } from '@/lib/ingredientParser'
import { RECIPE_CATEGORIES, isRecipeCategory, normalizeRecipeCategory } from '@/lib/recipeCategories'
import {
  buildRecipeIngredientProfile,
  rankRecipesByIngredientOverlap,
  type IngredientOverlapItem,
  type RecipeIngredientOverlapResult,
} from '@/lib/recipeIngredientOverlap'
import { PLAN_SUGGESTION_POLICY_VERSION, selectPlanSuggestionCandidates, type RankedPlanSuggestionCandidate } from '@/lib/planSuggestionCandidates'
import { ADDITIONAL_PLAN_MATCH_BATCH_SIZE, getAdditionalPlanMatches } from '@/lib/additionalPlanMatches'
import { setPlanSuggestionCacheEntry, touchPlanSuggestionCacheEntry } from '@/lib/planSuggestionCache'
import {
  MAX_EXISTING_RECIPE_TITLES,
  MAX_INGREDIENT_NAME_LENGTH,
  MAX_PLAN_EVIDENCE_NAMES,
  MAX_PLANNED_RECIPES,
  MAX_RECIPE_TITLE_LENGTH,
  MAX_SHARED_EVIDENCE_NAMES,
  normalizePlanSuggestionTitle,
  PLAN_SUGGESTIONS_REFRESH_MESSAGE,
  PLAN_SUGGESTIONS_REQUEST_SCHEMA,
  PLAN_SUGGESTIONS_SCHEMA,
  PLAN_SUGGESTIONS_VERSION,
  PLAN_SUGGESTIONS_VERSION_HEADER,
  serializePlanSuggestionsRequest,
  type NewPlanSuggestion,
  type PlanSuggestionMode,
  type PlanSuggestionRecipeContext,
  type PlanSuggestionsRequest,
} from '@/lib/planSuggestionsSchema'

// Older UID-scoped results could have been generated from another session's history.
const CACHE_BASE = 'mea-recommendations-cache-v2'
const NEW_CACHE_BASE = 'mea-new-suggestions-cache-v2'

interface ExistingPlanSuggestionResult {
  recipe: Recipe
  reason: string
  overlap: RecipeIngredientOverlapResult
}

interface PlanSuggestionResults {
  existing: ExistingPlanSuggestionResult[]
  new: NewPlanSuggestion[]
}

const EMPTY_PLAN_SUGGESTIONS: PlanSuggestionResults = { existing: [], new: [] }
const compareText = (a: string, b: string) => a < b ? -1 : a > b ? 1 : 0
const WEEK_SUBSCRIPTION_ERROR = 'Could not load this week’s plan. Try again.'
const ALL_INGREDIENT_MATCHES_SHOWN = 'All ingredient matches shown.'

function ingredientEvidenceNames(items: readonly IngredientOverlapItem[], limit: number): string[] {
  return items.filter(item => item.weight > 0 && item.identity.length <= MAX_INGREDIENT_NAME_LENGTH)
    .sort((a, b) => b.weight - a.weight || compareText(a.identity, b.identity))
    .slice(0, limit).map(item => item.identity)
}

function draftCookingMethods(draft: AIIngestRecipeDraft) {
  const suggestions = draft.suggestedCookingMethods ?? suggestCookingMethods(draft.instructions || [])
  return { suggestions, value: draft.cookingMethods ?? suggestions.map(({ method }) => method) }
}

interface Recommendation {
  title: string
  reason: string
}

interface RecommendationSet {
  cookAgain: Recommendation[]
  tryNew: Recommendation[]
  longTime: Recommendation[]
}

interface CacheEntry<T> {
  data: T
  timestamp: number
  identity: string
}

interface NewSuggestion {
  title: string
  cuisine: string
  category: string
  description: string
  searchQuery: string
}

type DiscoverView = 'for-you' | 'new-ideas' | 'finish-week' | 'generate'
const views = [
  ['for-you', 'For you', Heart],
  ['new-ideas', 'New ideas', Compass],
  ['finish-week', 'Finish week', CalendarDays],
  ['generate', 'Generate', Wand2],
] as const
const groups = [
  ['cookAgain', 'Cook again soon'],
  ['tryNew', 'Try something new'],
  ['longTime', 'Haven’t made in a while'],
] as const

function currentView(): DiscoverView {
  return views.find(([key]) => '#' + key === location.hash)?.[0] ?? 'for-you'
}

function isRecommendationSet(data: RecommendationSet) {
  return groups.every(([key]) => Array.isArray(data?.[key]) &&
    data[key].every(item => typeof item?.title === 'string' && typeof item.reason === 'string'))
}

function isIdeaList(data: NewSuggestion[]) {
  return Array.isArray(data) && data.every(item => typeof item?.title === 'string' && item.title.trim() &&
    (['category', 'cuisine', 'description', 'searchQuery'] as const).every(key => item[key] == null || typeof item[key] === 'string'))
}

function readCache<T>(key: string, valid: (data: T) => boolean) {
  try {
    const entry: CacheEntry<T> = JSON.parse(localStorage.getItem(key) ?? 'null')
    if (entry?.identity === AI_CACHE_ID && Number.isFinite(entry.timestamp) && valid(entry.data)) return entry
  } catch { /* A malformed or inaccessible cache is a miss. */ }
}

function cacheResults<T>(key: string, data: T | null, timestamp = Date.now()) {
  try {
    if (data !== null) {
      localStorage.setItem(key, JSON.stringify({ identity: AI_CACHE_ID, timestamp, data }))
      return
    }
  } catch { /* Remove older results if a smaller replacement still exceeds quota. */ }
  try { localStorage.removeItem(key) } catch { /* Results remain available in memory. */ }
}

// R10-11: the chooser's ingredient and time limit belong to the history entry that opened it, not
// to the component. Returning from a recipe remounts the route, so keep them in that entry's own
// `history.state`: never in the URL, storage, a request or another account's entry.
type ChooserLimit = 0 | 30 | 45
const CHOOSER_STATE_KEY = 'discoverChooser'
const DEFAULT_CHOOSER_LIMIT: ChooserLimit = 30
function readChooserMemory(uid: string | undefined): { ingredient: string; limit: ChooserLimit } | null {
  if (!uid) return null
  try {
    const saved = window.history.state?.[CHOOSER_STATE_KEY]
    if (saved?.uid === uid && typeof saved.ingredient === 'string' && [0, 30, 45].includes(saved.limit)) {
      return { ingredient: saved.ingredient, limit: saved.limit }
    }
  } catch { /* An inaccessible history state is a fresh chooser. */ }
  return null
}
function writeChooserMemory(uid: string | undefined, memory: { ingredient: string; limit: ChooserLimit } | null) {
  if (!uid) return
  try {
    const state = { ...(window.history.state ?? {}) }
    if (memory) state[CHOOSER_STATE_KEY] = { uid, ...memory }
    else delete state[CHOOSER_STATE_KEY]
    window.history.replaceState(state, '')
  } catch { /* The chooser still works without remembering. */ }
}

function Chooser({ close, catalog }: {
  close: () => void
  catalog: Map<string, { recipe: Recipe; context: PlanSuggestionRecipeContext; profile: ReturnType<typeof buildRecipeIngredientProfile> }> | undefined
}) {
  const { metas, favorites, wantToTry, recipesError, metasError } = useAppData()
  const { user } = useAuth()
  const uid = user?.uid
  const [remembered] = useState(() => readChooserMemory(uid))
  const [ingredient, setIngredient] = useState(remembered?.ingredient ?? '')
  const [limit, setLimit] = useState<ChooserLimit>(remembered?.limit ?? DEFAULT_CHOOSER_LIMIT)
  const dialog = useRef<HTMLDialogElement>(null)
  useLayoutEffect(() => {
    const el = dialog.current!
    if (el.showModal) el.showModal()
    else el.open = true
    const input = el.querySelector('input')
    input?.focus()
    // A returned comparison continues where it stopped, so type after the remembered text.
    if (input?.value) input.setSelectionRange(input.value.length, input.value.length)
    return () => el.close?.()
  }, [])
  // Keep this entry current while typing. A short delay avoids a history write on every keystroke.
  useEffect(() => {
    const timer = setTimeout(() => writeChooserMemory(uid,
      ingredient || limit !== DEFAULT_CHOOSER_LIMIT ? { ingredient, limit } : null), 250)
    return () => clearTimeout(timer)
  }, [uid, ingredient, limit])

  const terms = normalizeNoun(ingredient.trim()).split(/[^\p{L}\p{N}]+/u).filter(Boolean)
  const matches = Array.from(catalog?.values() ?? []).flatMap(({ recipe, context, profile }) => {
    const personal = metas[recipe.id]?.overrides
    const time = getCompleteRecipeTime(personal?.prepTime || recipe.prepTime, personal?.cookTime || recipe.cookTime)
    if (limit && (!time || time.minutes >= limit)) return []
    const match = ingredient.trim() && terms.length ? profile.ingredients.find(item => {
      const words = normalizeNoun(item.name).split(/[^\p{L}\p{N}]+/u)
      return terms.every(term => words.includes(term))
    }) : null
    if (ingredient.trim() && !match) return []
    const score = (favorites.has(recipe.id) ? 2 : 0) + (wantToTry.has(recipe.id) ? 1 : 0)
    const why = match?.name ?? (score >= 2 ? 'A favorite' : score ? 'Want to try' : context.category)
    return [{ recipe, context, score, why, time, image: personal?.imageURL || recipe.imageURL }]
  }).sort((a, b) => b.score - a.score)
  const choices = matches.slice(0, 3)
  const named = ingredient.trim()
  const selection = [named ? `“${named}”` : 'any ingredient', limit ? `under ${limit} min` : 'any time'].join(', ')

  return <dialog className="mea-modal discover-chooser" ref={dialog} aria-labelledby="chooser-heading"
    onCancel={event => { event.preventDefault(); close() }}
    onClick={event => { if (event.target === event.currentTarget) close() }}
    onKeyDown={event => {
      if (event.key === 'Escape') { event.preventDefault(); close() }
      if (event.key !== 'Tab') return
      const controls = event.currentTarget.querySelectorAll<HTMLElement>('button,input,a[href]')
      const first = controls[0], last = controls[controls.length - 1]
      if (document.activeElement === (event.shiftKey ? first : last)) {
        event.preventDefault()
        ;(event.shiftKey ? last : first).focus()
      }
    }}>
    <div className="mea-modal-head"><h2 id="chooser-heading">Help me choose</h2>
      <button aria-label="Close chooser" onClick={close}><X /></button>
    </div>
    <div className="discover-options">
      <p>Name an ingredient to use up and set how long you have. Matches come from your saved recipes only.</p>
      <label className="discover-search"><Search size={20} /><input type="search" aria-label="Ingredient"
        value={ingredient} placeholder="Try basil or chicken" onChange={event => setIngredient(event.target.value)} /></label>
      <div className="discover-actions">
        {([0, 30, 45] as const).map(value => <button key={value} className="discover-outline"
          aria-pressed={limit === value} onClick={() => setLimit(value)}>{value ? `Under ${value} min` : 'Any time'}</button>)}
      </div>
      <div aria-live="polite">
        {catalog && <p className="discover-selection">
          <span>{choices.length ? `Showing ${choices.length} of ${matches.length} saved ${matches.length === 1 ? 'recipe' : 'recipes'}` : 'No saved recipes'} for {selection}</span>
          {(named || limit !== 0) && <button type="button" className="discover-text"
            onClick={() => { setIngredient(''); setLimit(0) }}>Clear filters</button>}
        </p>}
        {!catalog ? <p>{recipesError || metasError ? 'Could not load your recipe collection.' : 'Loading recipes…'}</p>
          : choices.length ? choices.map(({ recipe, context, why, image, time }) =>
            <Link prefetch={false} key={recipe.id} className="discover-choice" href={`/recipes/${recipe.id}`}
              onClick={() => writeChooserMemory(uid, { ingredient, limit })}>
              <RecipeImage alt="" src={image} category={context.category ?? undefined} className="discover-thumb" />
              <span><strong>{displayRecipeTitle(context.title)}</strong><small>{[why, time?.display ?? 'Time unavailable'].filter(Boolean).join(' · ')}</small></span>
              <span>View recipe</span>
            </Link>)
          : <p>No matches. Try a different ingredient or a longer time limit.</p>}
      </div>
    </div>
  </dialog>
}

function DraftReview({ draft, disabled, onChange }: {
  draft: AIIngestRecipeDraft
  disabled: boolean
  onChange?: (draft: AIIngestRecipeDraft) => void
}) {
  const total = getCompleteRecipeTime(draft.prepTime, draft.cookTime)
  return <div className="discover-draft">
    <h3>{displayRecipeTitle(draft.title)}</h3>
    <p>{[draft.cuisine, draft.category, draft.servings && `Serves ${draft.servings}`,
      draft.prepTime && `Prep ${draft.prepTime}`, draft.cookTime && `Cook ${draft.cookTime}`,
      total && `Total ${total.display}`].filter(Boolean).join(' · ')}</p>
    {draft.description && <p>{draft.description}</p>}
    <div className="discover-directions">
      <div><h4>Ingredients</h4><ul>{draft.ingredients?.map((line, i) => <li key={i}>{line}</li>)}</ul></div>
      <div><h4>Instructions</h4><ol>{draft.instructions?.map((line, i) => <li key={i}>{line}</li>)}</ol></div>
    </div>
    {onChange && <>
      <p>Unsaved draft. Saving adds a shared recipe to My Recipes. It leaves your queue and plan unchanged.</p>
      <label>Category
        <select className="input-field" value={isRecipeCategory(draft.category) ? draft.category : ''} disabled={disabled}
          onChange={event => {
            const category = event.target.value
            if (isRecipeCategory(category)) onChange({ ...draft, category })
          }}>
          <option value="" disabled>Choose a category</option>
          {RECIPE_CATEGORIES.map(category => <option key={category}>{category}</option>)}
        </select>
      </label>
      <CookingMethodPicker {...draftCookingMethods(draft)} disabled={disabled}
        onChange={cookingMethods => onChange({ ...draft, cookingMethods })} />
    </>}
  </div>
}

function ideaTone(cuisine?: string) {
  const name = cuisine?.trim().toLowerCase()
  if (!name) return 'neutral'
  let tone = 0
  for (const letter of name) tone = (tone * 31 + letter.charCodeAt(0)) % 4
  return ['sage', 'clay', 'gold', 'plum'][tone]
}

// A different identity gets a fresh session, including all draft and request state.
export default function DiscoverPage() {
  const { user, loading } = useAuth()
  return <DiscoverSession key={loading ? 'loading' : user ? 'user:' + user.uid : 'guest'} />
}

function selectedMonday() {
  const weeks = typeof window === 'undefined' ? [] : new URLSearchParams(window.location.search).getAll('week')
  return weeks.length === 1 && normalizeRememberedWeekID(weeks[0]) === weeks[0]
    ? weeks[0] : weekIDFromDate(new Date())
}

function DiscoverSession() {
  const { user, loading: authLoading } = useAuth()
  const {
    recipes, recipesLoading, recipesError, metas, metasLoading, metasError, favorites, favoritesLoading, favoritesError, cookingHistoryLoading, cookingHistoryError,
    wantToTry, wantToTryLoading, wantToTryError,
    cookingHistory: weeks, refetchRecipes, refetchCookingHistory,
  } = useAppData()
  const [recs, setRecs] = useState<RecommendationSet | null>(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const [lastUpdated, setLastUpdated] = useState<Date | null>(null)
  const [newSuggestions, setNewSuggestions] = useState<NewSuggestion[]>([])
  const [loadingNew, setLoadingNew] = useState(false)
  const [errorNew, setErrorNew] = useState('')
  const [addingToQueue, setAddingToQueue] = useState<string | null>(null)
  const [generateQuery, setGenerateQuery] = useState('')
  const [generating, setGenerating] = useState(false)
  const [generatedRecipe, setGeneratedRecipe] = useState<AIIngestRecipeDraft | null>(null)
  const [generateError, setGenerateError] = useState('')
  const [savingGenerated, setSavingGenerated] = useState(false)
  const generateTextareaRef = useRef<HTMLTextAreaElement>(null)

  // Plan-completion suggestions state
  const [planWeek, setPlanWeek] = useState(selectedMonday)
  const [planMode, setPlanMode] = useState<PlanSuggestionMode>('both')
  const planOwner = authLoading ? null : user?.uid ?? null
  const ownerScope = useMemo(() => ({ owner: planOwner }), [planOwner])
  const weekScope = useMemo(() => ({ ...ownerScope, week: planWeek }), [ownerScope, planWeek])
  const [weekRetry, setWeekRetry] = useState({ scope: weekScope, generation: 0 })
  const retryGeneration = weekRetry.generation
  const isWeekRetry = retryGeneration > 0 && weekRetry.scope === weekScope
  const subscriptionScope = useMemo(() => ({ weekScope, retryGeneration }), [weekScope, retryGeneration])
  const [weekPlan, setWeekPlan] = useState<({ scope: typeof subscriptionScope } & (
    { status: 'loading' | 'error' } | { status: 'ready'; ids: string[] }
  )) | null>(null)
  const weekSelectRef = useRef<HTMLSelectElement>(null)
  const additionalHeadingRef = useRef<HTMLHeadingElement>(null)
  const signInMessageRef = useRef<HTMLParagraphElement>(null)
  const generateSectionRef = useRef<HTMLDivElement>(null)
  const [view, setView] = useState<DiscoverView>('for-you')
  const [choosing, setChoosing] = useState(false)
  const chooserTrigger = useRef<HTMLButtonElement>(null)
  const scrollPositions = useRef<Partial<Record<DiscoverView, number>>>({})
  const restoringChooser = useRef(false)
  const [arrival, setArrival] = useState(0)
  const [ideaQuery, setIdeaQuery] = useState('')
  const [ideaTimestamp, setIdeaTimestamp] = useState<number | null>(null)
  const [queued, setQueued] = useState('')
  const [savedId, setSavedId] = useState('')
  const [savedWeekRecipes, setSavedWeekRecipes] = useState<Array<{
    week: string; id: string; title: string; category: string; idea: string
  }>>([])
  const [planNotice, setPlanNotice] = useState('')
  const [planActionError, setPlanActionError] = useState('')

  // Session cleanup also retires requests on App Router activity deactivation.
  const requests = useRef(new Map<string, symbol>())
  useLayoutEffect(() => {
    const pending = requests.current
    setGenerating(false)
    setAddingToQueue(null)
    setSavingGenerated(false)
    return () => pending.clear()
  }, [])
  function begin(action: string) {
    if (requests.current.has(action)) return null
    const id = Symbol()
    requests.current.set(action, id)
    const current = () => requests.current.get(action) === id
    return { current, finish: () => { if (current()) requests.current.delete(action) } }
  }

  const arrive = useCallback(() => {
    setPlanWeek(selectedMonday())
    const next = currentView()
    if (choosing && location.hash !== '#choose' && next === 'for-you') restoringChooser.current = true
    if (next !== view) scrollPositions.current[view] = window.scrollY
    setChoosing(location.hash === '#choose')
    setView(next)
    setArrival(n => n + 1)
    if (location.pathname !== '/discover' || location.hash !== '#generate' || !user || authLoading) {
      clearDiscoverSearch()
      return
    }
    const text = takeDiscoverSearch(user.uid)
    if (text && !generatedRecipe && !generating) setGenerateQuery(previous => previous || text)
  }, [view, user, authLoading, generatedRecipe, generating, choosing])

  const arriveRef = useRef(arrive)
  useLayoutEffect(() => { arriveRef.current = arrive }, [arrive])
  useLayoutEffect(() => {
    if (authLoading) {
      clearDiscoverSearch()
      setView(currentView())
      return
    }
    const navigate = () => {
      if (location.pathname === '/discover') arriveRef.current()
    }
    navigate()
    window.addEventListener('hashchange', navigate)
    window.addEventListener('popstate', navigate)
    window.addEventListener('mea:generate', navigate)
    return () => {
      window.removeEventListener('hashchange', navigate)
      window.removeEventListener('popstate', navigate)
      window.removeEventListener('mea:generate', navigate)
    }
  }, [authLoading])

  useLayoutEffect(() => {
    if (!arrival || (choosing && user)) return
    if (!user) {
      signInMessageRef.current?.focus()
      return
    }
    if (restoringChooser.current) {
      restoringChooser.current = false
      chooserTrigger.current?.focus({ preventScroll: true })
      return
    }
    if (view === 'generate') {
      const prompt = generateTextareaRef.current
      const target = prompt && !prompt.disabled ? prompt : generateSectionRef.current
      target?.focus({ preventScroll: true })
    }
    const top = scrollPositions.current[view] ?? 0
    if (window.scrollY !== top) window.scrollTo({ top, behavior: 'instant' })
  }, [arrival, view, choosing, user])

  function visit(target: DiscoverView | 'choose') {
    if (location.hash !== '#' + target) window.history.pushState(null, '', '#' + target)
    arrive()
  }
  function closeChooser() {
    window.history.replaceState(null, '', '#for-you')
    restoringChooser.current = true
    setChoosing(false)
  }

  const restoreBrowseFocus = useRef(false)
  const moreMatchesButtonRef = useCallback((button: HTMLButtonElement | null) => {
    if (!button) return
    return () => { restoreBrowseFocus.current = document.activeElement === button }
  }, [])
  const activePlanRequest = useRef<AbortController | null>(null)
  const [planSuggestionsCache, setPlanSuggestionsCache] = useState(() => ({
    scope: ownerScope,
    entries: new Map<string, PlanSuggestionResults>(),
  }))
  const [planAddingRecipeId, setPlanAddingRecipeId] = useState<string | null>(null)
  const [planGeneratingFor, setPlanGeneratingFor] = useState<string | null>(null)
  const [planGeneratedRecipes, setPlanGeneratedRecipes] = useState<Record<string, AIIngestRecipeDraft>>({})
  const [planSavingFor, setPlanSavingFor] = useState<string | null>(null)
  const recommendationsCacheKey = aiCacheKey(CACHE_BASE, user?.uid || 'signed-out')
  const newSuggestionsCacheKey = aiCacheKey(NEW_CACHE_BASE, user?.uid || 'signed-out')
  // Use the existing selected-week document as the sole plan source. Live
  // updates invalidate context when an addition or removal occurs elsewhere.
  useLayoutEffect(() => {
    const { owner, week } = subscriptionScope.weekScope
    // On a client transition the router may commit the new URL after render.
    // Let arrive() reconcile it before starting any mismatched read.
    if (!owner || week !== selectedMonday()) return
    setWeekPlan({ scope: subscriptionScope, status: 'loading' })
    let active = true
    let unsubscribe: (() => void) | undefined
    const retire = () => {
      if (!active) return
      active = false
      unsubscribe?.()
    }
    const fail = () => {
      if (!active) return
      retire()
      activePlanRequest.current?.abort()
      activePlanRequest.current = null
      setWeekPlan({ scope: subscriptionScope, status: 'error' })
    }
    try {
      unsubscribe = subscribeWeekPlan(owner, week, plan => {
        if (!active) return
        const ids = [...new Set(plannedRecipeIDList(plan?.plannedRecipeIDs))]
        setWeekPlan(previous => {
          if (previous?.scope === subscriptionScope && previous.status === 'ready' && previous.ids.length === ids.length &&
              ids.every((id, index) => id === previous.ids[index])) return previous
          return { scope: subscriptionScope, status: 'ready', ids }
        })
      }, fail)
      if (!active) unsubscribe()
    } catch {
      fail()
    }
    return retire
  }, [subscriptionScope])

  const currentWeek = weekPlan?.scope === subscriptionScope ? weekPlan : null
  const currentWeekPlan = currentWeek?.status === 'ready' ? currentWeek : null
  const weekSubscriptionFailed = currentWeek?.status === 'error'
  const weekPlanLoading = !currentWeek || currentWeek.status === 'loading'
  const catalogLoading = authLoading || recipesLoading || metasLoading
  const catalogError = recipesError || metasError ? 'Could not load your recipe collection. Refresh Discover to try again.' : ''
  const catalog = useMemo(() => {
    if (!planOwner || catalogLoading || catalogError) return null
    const byId = new Map<string, {
      recipe: Recipe
      content: string
      context: PlanSuggestionRecipeContext
      profile: ReturnType<typeof buildRecipeIngredientProfile>
    }>()
    const titles = new Set<string>()
    const titleIndex = new Map<string, string>()
    for (const recipe of recipes) {
      const overrides = metas[recipe.id]?.overrides
      const content = overrides?.content || recipe.content
      const context = {
        recipeId: recipe.id,
        title: overrides?.title || recipe.title,
        cuisine: overrides?.cuisine || recipe.cuisine || '',
        category: normalizeRecipeCategory(overrides?.category ?? recipe.category, recipe.id),
      }
      if (!byId.has(recipe.id)) {
        byId.set(recipe.id, { recipe, content, context, profile: buildRecipeIngredientProfile({ ...context, content }) })
      }
      for (const title of [context.title, recipe.title]) {
        const normalized = normalizePlanSuggestionTitle(title)
        if (!normalized) continue
        titles.add(normalized)
        const previous = titleIndex.get(normalized)
        if (title.length <= MAX_RECIPE_TITLE_LENGTH && (previous === undefined || compareText(title, previous) < 0)) {
          titleIndex.set(normalized, title)
        }
      }
    }
    const existingRecipeTitles = [...titleIndex].sort(([a], [b]) => compareText(a, b))
      .slice(0, MAX_EXISTING_RECIPE_TITLES).map(([, title]) => title)
    return { byId, titles, existingRecipeTitles }
  }, [planOwner, catalogLoading, catalogError, recipes, metas])

  const planCurrentRecipes = useMemo(() => {
    if (!catalog || !currentWeekPlan) return []
    return currentWeekPlan.ids.flatMap(id => {
      const planned = catalog.byId.get(id)
      return planned ? [planned] : []
    })
  }, [catalog, currentWeekPlan])
  const plansWithMeaningfulIngredients = planCurrentRecipes.filter(({ profile }) =>
    profile.ingredients.some(ingredient => ingredient.weight > 0),
  ).length
  const planHasMeaningfulIngredients = plansWithMeaningfulIngredients > 0
  const planHasPartialIngredientEvidence = planHasMeaningfulIngredients &&
    plansWithMeaningfulIngredients < planCurrentRecipes.length
  const missingPlannedRecipe = !!catalog && !!currentWeekPlan && planCurrentRecipes.length !== currentWeekPlan.ids.length
  const planContext = useMemo(() => {
    if (!catalog || !currentWeekPlan || planCurrentRecipes.length === 0 || missingPlannedRecipe) return null
    const planned = [...planCurrentRecipes].sort((a, b) => compareText(a.context.recipeId, b.context.recipeId))
    const ranked: RankedPlanSuggestionCandidate[] = planMode === 'new' ? [] : rankRecipesByIngredientOverlap(
      planned.map(recipe => recipe.profile), [...catalog.byId.values()].map(recipe => recipe.profile),
    ).flatMap(overlap => {
      const entry = catalog.byId.get(overlap.recipeId)
      return entry ? [{ ...entry.context, overlap }] : []
    })
    const shortlist = selectPlanSuggestionCandidates(ranked, planned.map(recipe => recipe.context))
    const request: PlanSuggestionsRequest = {
      schemaVersion: PLAN_SUGGESTIONS_VERSION,
      mode: planMode,
      plannedRecipes: planned.map(({ context, profile }) => ({
        ...context,
        ingredientNames: ingredientEvidenceNames(profile.ingredients, MAX_PLAN_EVIDENCE_NAMES),
        ingredientCount: profile.ingredients.filter(item => item.weight > 0).length,
      })),
      candidates: shortlist.map(({ overlap, ...context }) => ({
        ...context,
        sharedIngredientNames: ingredientEvidenceNames(overlap.sharedIngredients, MAX_SHARED_EVIDENCE_NAMES),
        sharedIngredientCount: overlap.sharedIngredientCount,
        additionalIngredientCount: overlap.additionalIngredients.length,
        weightedOverlapScore: overlap.weightedOverlapScore,
        weightedCoverage: overlap.weightedCoverage,
      })),
      existingRecipeTitles: planMode === 'existing' ? [] : catalog.existingRecipeTitles,
    }
    // Include complete shortlisted overlaps so changes to additional ingredient
    // identities and evidence omitted from transport still retire prior results.
    const cacheKey = aiCacheKey('plan-suggestions', JSON.stringify([
      weekScope.owner, weekScope.week, PLAN_SUGGESTION_POLICY_VERSION, request,
      planned.map(recipe => recipe.content), shortlist.map(candidate => candidate.overlap),
    ]))
    return { cacheKey, request, shortlist, ranked }
  }, [catalog, currentWeekPlan, missingPlannedRecipe, planCurrentRecipes, planMode, weekScope])

  const planCacheKey = planContext?.cacheKey
  // Keep attempt identity separate from the retained key and its recipe evidence.
  const attemptScope = useMemo(() => planCacheKey === undefined ? null : Symbol(), [planCacheKey])
  const activeAttemptScope = useRef<typeof attemptScope | null>(null)
  const [planAttempt, setPlanAttempt] = useState<({ scope: typeof attemptScope; subscription: typeof subscriptionScope } & (
    { status: 'pending' | 'complete' } | { status: 'error'; error: string }
  )) | null>(null)
  useLayoutEffect(() => {
    setPlanSuggestionsCache(previous => previous.scope === ownerScope ? previous : { scope: ownerScope, entries: new Map() })
    setPlanAttempt(null)
  }, [ownerScope])

  useLayoutEffect(() => {
    activeAttemptScope.current = attemptScope
    return () => {
      activePlanRequest.current?.abort()
      activePlanRequest.current = null
      activeAttemptScope.current = null
    }
  }, [attemptScope])

  const currentAttempt = planAttempt?.scope === attemptScope ? planAttempt : null
  const planSuggesting = currentAttempt?.status === 'pending'
  const planError = (weekSubscriptionFailed ? WEEK_SUBSCRIPTION_ERROR : '') || catalogError ||
    (currentAttempt?.status === 'error' ? currentAttempt.error : '') ||
    (missingPlannedRecipe ? 'A planned recipe is missing from your collection. Update this week’s plan or refresh Discover.' : '')
  const cachedPlanSuggestions = planCacheKey && planSuggestionsCache.scope === ownerScope
    ? planSuggestionsCache.entries.get(planCacheKey) : undefined
  useEffect(() => {
    if (!planCacheKey) return
    setPlanSuggestionsCache(previous => {
      if (previous.scope !== ownerScope) return previous
      const entries = touchPlanSuggestionCacheEntry(previous.entries, planCacheKey)
      return entries === previous.entries ? previous : { ...previous, entries }
    })
  }, [ownerScope, planCacheKey])

  const planSuggestions = useMemo<PlanSuggestionResults>(() => cachedPlanSuggestions && catalog ? {
    existing: cachedPlanSuggestions.existing.map(result => {
      const current = catalog.byId.get(result.recipe.id)
      if (!current) return result
      const { title, cuisine } = current.context
      return { ...result, recipe: { ...current.recipe, title, cuisine } }
    }),
    // Check the complete current catalog even for a cache hit with the same
    // transport index, which only carries a bounded sample of titles.
    new: cachedPlanSuggestions.new.filter(suggestion => !catalog.titles.has(normalizePlanSuggestionTitle(suggestion.title))),
  } : EMPTY_PLAN_SUGGESTIONS, [cachedPlanSuggestions, catalog])

  const additionalScope = planMode !== 'new' && planHasMeaningfulIngredients ? attemptScope : null
  const [additionalBrowsing, setAdditionalBrowsing] = useState<{
    scope: symbol
    count: number
    attempt: typeof currentAttempt
    announcement: string
  } | null>(null)
  const currentBrowsing = additionalBrowsing?.scope === additionalScope ? additionalBrowsing : null
  // The AI key covers only its bounded shortlist. Always use the current
  // ranking, which also changes when recipes outside that shortlist change.
  const additionalMatches = useMemo(() => {
    if (!additionalScope || !planContext || !currentWeekPlan) return []
    const excludedIds = new Set(currentWeekPlan.ids)
    for (const { recipe } of planSuggestions.existing) excludedIds.add(recipe.id)
    return getAdditionalPlanMatches(planContext.ranked, excludedIds)
  }, [additionalScope, currentWeekPlan, planContext, planSuggestions.existing])
  const visibleAdditionalMatches = additionalMatches.slice(0, currentBrowsing?.count ?? 0)
  const canShowMoreMatches = visibleAdditionalMatches.length < additionalMatches.length
  const additionalMatchesExhausted = additionalMatches.length > 0 && !canShowMoreMatches

  useLayoutEffect(() => {
    if (canShowMoreMatches || !restoreBrowseFocus.current) return
    restoreBrowseFocus.current = false
    if (document.activeElement !== document.body) return
    const target = additionalHeadingRef.current ?? weekSelectRef.current ?? signInMessageRef.current
    target?.focus({ preventScroll: true })
  }, [canShowMoreMatches])

  const showMoreMatches = () => {
    if (!additionalScope || !canShowMoreMatches) return
    const count = Math.min(visibleAdditionalMatches.length + ADDITIONAL_PLAN_MATCH_BATCH_SIZE, additionalMatches.length)
    const revealed = count - visibleAdditionalMatches.length
    const progress = visibleAdditionalMatches.length === 0 ? '' : ` ${count} shown so far.`
    setAdditionalBrowsing({
      scope: additionalScope,
      count,
      attempt: currentAttempt,
      announcement: `${revealed} more ingredient ${revealed === 1 ? 'match' : 'matches'} shown.${progress}`,
    })
  }

  const displayedSuggestionCount = planSuggestions.existing.length + planSuggestions.new.length
  let planAnnouncement = ''
  if (weekSubscriptionFailed) planAnnouncement = 'Could not load this week’s plan. Retry is available.'
  else if (planOwner && weekPlanLoading) planAnnouncement = isWeekRetry ? 'Retrying this week’s plan.' : 'Loading this week’s plan.'
  else if (currentBrowsing && currentBrowsing.attempt === currentAttempt && visibleAdditionalMatches.length > 0) {
    planAnnouncement = currentBrowsing.announcement + (additionalMatchesExhausted ? ` ${ALL_INGREDIENT_MATCHES_SHOWN}` : '')
  } else if (planSuggesting) planAnnouncement = 'Finding recipe suggestions.'
  else if (currentAttempt?.status === 'error') planAnnouncement = 'Could not get recipe suggestions. Try again.'
  else if (currentAttempt?.status === 'complete') {
    planAnnouncement = displayedSuggestionCount === 0 ? 'No recipe suggestions found for this week.' :
      displayedSuggestionCount === 1 ? '1 recipe suggestion found.' : `${displayedSuggestionCount} recipe suggestions found.`
  } else if (currentWeekPlan && isWeekRetry && planAttempt?.subscription !== subscriptionScope) {
    planAnnouncement = 'This week’s plan is ready.'
  }

  const setPlanError = (error: string) => {
    if (activeAttemptScope.current !== attemptScope) return
    setPlanAttempt({ scope: attemptScope, subscription: subscriptionScope, status: 'error', error })
  }

  const planWeekOptions = (() => {
    const now = new Date()
    const options = [0, 1, 2, 3, 4].map(offset => {
      const d = new Date(now)
      d.setDate(d.getDate() + offset * 7)
      const wid = weekIDFromDate(d)
      const short = new Date(wid + 'T12:00:00').toLocaleDateString('en-US', { month: 'short', day: 'numeric' })
      const label = offset === 0 ? `This week (${short})` : offset === 1 ? `Next week (${short})` : short
      return { weekID: wid, label }
    })
    if (!options.some(option => option.weekID === planWeek)) {
      const label = new Date(planWeek + 'T12:00:00').toLocaleDateString('en-US', {
        month: 'short', day: 'numeric', year: 'numeric',
      })
      options.unshift({ weekID: planWeek, label })
    }
    return options
  })()

  const handlePlanSuggest = async () => {
    if (!user || !catalog || !planContext || requests.current.has('weekDraft') || activePlanRequest.current || activeAttemptScope.current !== attemptScope) return
    const { cacheKey, request, shortlist } = planContext
    const storeResults = (results: PlanSuggestionResults) => {
      setPlanSuggestionsCache(previous => previous.scope === ownerScope
        ? { ...previous, entries: setPlanSuggestionCacheEntry(previous.entries, cacheKey, results) }
        : previous)
      setPlanAttempt({ scope: attemptScope, subscription: subscriptionScope, status: 'complete' })
    }
    if (request.mode === 'existing' && shortlist.length === 0) {
      storeResults(EMPTY_PLAN_SUGGESTIONS)
      return
    }
    if (!PLAN_SUGGESTIONS_REQUEST_SCHEMA.safeParse(request).success) {
      setPlanError(request.plannedRecipes.length > MAX_PLANNED_RECIPES
        ? `Plan suggestions support up to ${MAX_PLANNED_RECIPES} recipes. Choose a week with fewer recipes.`
        : 'Some recipe details exceed the suggestion limits or are missing. Check your recipe details or try a different week.')
      return
    }
    const body = serializePlanSuggestionsRequest(request)
    if (body === null) {
      setPlanError('This plan is too large to suggest recipes. Choose a week with fewer or shorter recipe details.')
      return
    }

    const controller = new AbortController()
    activePlanRequest.current = controller
    const isCurrent = () => activeAttemptScope.current === attemptScope && activePlanRequest.current === controller
    setPlanAttempt({ scope: attemptScope, subscription: subscriptionScope, status: 'pending' })
    try {
      const token = await user.getIdToken()
      if (!isCurrent()) return
      const res = await fetch('/api/plan-suggestions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${token}` },
        body,
        signal: controller.signal,
      })
      if (!isCurrent()) return
      const data = await res.json()
      if (!isCurrent()) return
      if (!res.ok) throw new Error(typeof data?.error === 'string' ? data.error : 'Failed to get suggestions')
      if (res.headers.get(PLAN_SUGGESTIONS_VERSION_HEADER) !== String(PLAN_SUGGESTIONS_VERSION)) {
        throw new Error(PLAN_SUGGESTIONS_REFRESH_MESSAGE)
      }
      const parsed = PLAN_SUGGESTIONS_SCHEMA.safeParse(data)
      if (!parsed.success) throw new Error('Could not read recipe suggestions. Refresh Discover and try again.')

      const eligible = new Map(shortlist.map(candidate => [candidate.recipeId, candidate.overlap]))
      const existing = request.mode === 'new' ? [] : parsed.data.existing.flatMap(({ recipeId, reason }) => {
        const overlap = eligible.get(recipeId)
        const recipe = catalog.byId.get(recipeId)?.recipe
        if (!recipe || !overlap) return []
        eligible.delete(recipeId)
        return [{ recipe, reason, overlap }]
      })
      const next = { existing, new: request.mode === 'existing' ? [] : parsed.data.new }
      storeResults(next)
    } catch (e) {
      if (isCurrent()) {
        setPlanError(e instanceof Error ? e.message : 'Failed to get suggestions')
      }
    } finally {
      if (isCurrent()) activePlanRequest.current = null
    }
  }

  const planAddKey = (recipeId: string) => JSON.stringify([planOwner, planWeek, recipeId])
  const planDraftKey = (title: string) => JSON.stringify([planWeek, planMode, title])

  useLayoutEffect(() => {
    const pending = requests.current
    setPlanGeneratedRecipes({})
    setPlanGeneratingFor(null)
    setPlanSavingFor(null)
    setPlanActionError('')
    return () => { pending.delete('weekDraft') }
  }, [attemptScope, cachedPlanSuggestions])
  useLayoutEffect(() => {
    const pending = requests.current
    setPlanAddingRecipeId(null)
    setPlanNotice('')
    return () => { pending.delete('planAdd') }
  }, [weekScope])

  const handlePlanAddToWeek = async (recipeID: string) => {
    if (!user || !currentWeekPlan || currentWeekPlan.ids.includes(recipeID)) return
    const r = catalog?.byId.get(recipeID)?.recipe ?? savedWeekRecipes.find(item => item.week === planWeek && item.id === recipeID)
    if (!r || !catalog) return
    const task = begin('planAdd')
    if (!task) return
    setPlanAddingRecipeId(planAddKey(recipeID))
    setPlanActionError('')
    setPlanNotice('')
    try {
      const category = metas[r.id]?.overrides?.category ?? r.category
      await addRecipeToWeekPlan(user.uid, planWeek, recipeID, resolveRecipeRole({
        ...r, category: normalizeRecipeCategory(category, r.id) ?? category,
      }))
      if (!task.current()) return
      setWeekPlan(previous => {
        if (previous?.scope.weekScope !== weekScope || previous.status !== 'ready' || previous.ids.includes(recipeID)) return previous
        return { ...previous, ids: [...previous.ids, recipeID] }
      })
      setPlanNotice(`${displayRecipeTitle(r.title)} is on the plan for the week of ${planWeek}.`)
      try { await refetchCookingHistory() }
      catch { if (task.current()) setPlanNotice('Recipe added. Cooking history could not refresh.') }
    } catch {
      if (task.current()) setPlanActionError('Could not add the recipe to this week. Try again.')
    } finally {
      if (task.current()) setPlanAddingRecipeId(null)
      task.finish()
    }
  }

  const renderPlanMatch = ({ recipe, overlap, reason }: Omit<ExistingPlanSuggestionResult, 'reason'> & { reason?: string }) => {
    const key = planAddKey(recipe.id)
    const adding = planAddingRecipeId === key
    const added = currentWeekPlan?.ids.includes(recipe.id)
    return (
      <div key={recipe.id} className="discover-match">
        <RecipeCard warm hidePlanPicker recipe={recipe} meta={metas[recipe.id]} />
        <PlanSuggestionIngredientEvidence overlap={overlap} planHasMeaningfulIngredients={planHasMeaningfulIngredients} />
        {reason && (
          <div className="discover-reason">
            <p>AI suggestion</p>
            <p>{reason}</p>
          </div>
        )}
        <p className="discover-placement">Adds to the selected week without assigning a day.</p>
        <button
          onClick={() => handlePlanAddToWeek(recipe.id)}
          disabled={!!planAddingRecipeId || added}
          aria-busy={adding}
          className="discover-action btn-primary"
        >
          {adding ? <Loader2 size={17} className="animate-spin" /> : added ? <Check size={17} /> : <CalendarPlus size={17} />}
          {added ? 'Added!' : adding ? 'Adding…' : 'Add to plan'}
        </button>
      </div>
    )
  }

  async function generate(prompt: string, task: { current: () => boolean }): Promise<AIIngestRecipeDraft | undefined> {
    if (!user || authLoading) return
    const token = await user.getIdToken()
    if (!task.current()) return
    const res = await fetch('/api/ai-ingest', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify({ generate: prompt }),
    })
    const data = await res.json()
    if (!task.current()) return
    if (!res.ok) throw new Error(data.error || 'Failed to generate recipe')
    return data
  }

  const handlePlanGenerateNew = async (suggestion: NewPlanSuggestion) => {
    if (!user || !attemptScope || planSuggesting || activePlanRequest.current) return
    const task = begin('weekDraft')
    if (!task) return
    const key = planDraftKey(suggestion.title)
    setPlanGeneratingFor(key)
    setPlanActionError('')
    try {
      const draft = await generate(`${suggestion.title} (${suggestion.cuisine})`, task)
      if (draft && task.current()) setPlanGeneratedRecipes(prev => ({ ...prev, [key]: draft }))
    } catch (error) {
      if (task.current()) setPlanActionError(error instanceof Error ? error.message : 'Failed to generate recipe')
    } finally {
      if (task.current()) setPlanGeneratingFor(null)
      task.finish()
    }
  }

  // Both save surfaces use the same create-only transaction. A committed ID is
  // authoritative even if catalog refresh or optional enrichment later fails.
  async function saveDraft(draft: AIIngestRecipeDraft, suggestion?: NewPlanSuggestion) {
    if (!user || authLoading || (suggestion && (!attemptScope || planSuggesting || activePlanRequest.current)) || (!suggestion && savedId)) return
    const key = suggestion && planDraftKey(suggestion.title)
    const task = begin(key ? 'weekDraft' : 'direct')
    if (!task) return
    const report = key ? setPlanActionError : setGenerateError
    report('')
    if (key) setPlanSavingFor(key)
    else setSavingGenerated(true)
    try {
      const title = (draft.title || suggestion?.title || '').trim()
      const category = draft.category || suggestion?.category
      const cuisine = draft.cuisine || suggestion?.cuisine || ''
      if (!isRecipeCategory(category)) throw new Error('Choose a valid recipe category before saving.')
      if (!title) throw new Error('Generate a recipe with a title before saving.')
      const content = buildRecipeContent({
        title, cuisine, category, imageURL: draft.imageURL || '', description: draft.description || '',
        servings: draft.servings || '', prepTime: draft.prepTime || '', cookTime: draft.cookTime || '',
        ingredients: draft.ingredients || [], instructions: draft.instructions || [], sourceURL: '', status: 'pending',
      })
      const token = await user.getIdToken()
      if (!task.current()) return
      const cookingStepIngredientMap = await prepareCookingStepIngredientMap(content, token)
      if (!task.current()) return
      const servings = numericServings(draft.servings)
      const id = await createRecipe({
        ...(servings !== undefined ? { servings } : {}),
        recipeID: '', title, content, category, cuisine: cuisine.toLowerCase(), imageURL: draft.imageURL || '',
        sourceURL: '', sourceFile: '', labels: 'Recipes', cookingMethods: draftCookingMethods(draft).value,
        hasImage: draft.imageURL ? 'true' : 'false', created: new Date().toString(), modified: new Date().toString(),
        prepTime: draft.prepTime || '', cookTime: draft.cookTime || '', cookingStepIngredientMap,
      }, user.uid)
      if (!task.current()) return
      if (key && suggestion) {
        setSavedWeekRecipes(previous => [...previous, { week: planWeek, id, title, category, idea: suggestion.title }])
        setPlanGeneratedRecipes(previous => {
          const next = { ...previous }
          delete next[key]
          return next
        })
      } else {
        setSavedId(id)
      }
      const results = await Promise.allSettled([
        async () => refetchRecipes(),
        async () => triggerCookingModeMappingGeneration(id, token),
      ].map(run => run()))
      if (task.current() && results.some(result => result.status === 'rejected' || result.value === null)) {
        report('Recipe saved. Some details could not be refreshed.')
      }
    } catch (error) {
      if (task.current()) report(error instanceof Error ? error.message : 'Failed to save recipe')
    } finally {
      if (task.current()) {
        if (key) setPlanSavingFor(null)
        else setSavingGenerated(false)
      }
      task.finish()
    }
  }

  useEffect(() => {
    if (!planOwner) return
    const collection = readCache(recommendationsCacheKey, isRecommendationSet)
    if (collection) {
      setRecs(collection.data)
      setLastUpdated(new Date(collection.timestamp))
    }
    const ideas = readCache(newSuggestionsCacheKey, isIdeaList)
    if (ideas) {
      setNewSuggestions(ideas.data)
      setIdeaTimestamp(ideas.timestamp)
    }
  }, [planOwner, recommendationsCacheKey, newSuggestionsCacheKey])

  const historyReady = !authLoading && !!user && !cookingHistoryLoading && !cookingHistoryError
  const cookCounts = useMemo(() => {
    const counts: Record<string, number> = {}
    weeks.forEach(w => {
      ;(w.cookedRecipeIDs || []).forEach(id => {
        counts[id] = (counts[id] || 0) + 1
      })
    })
    return counts
  }, [weeks])

  const ratings = useMemo(() => {
    const r: Record<string, number> = {}
    Object.entries(metas).forEach(([id, m]) => { if (m.rating) r[id] = m.rating })
    return r
  }, [metas])

  // Results for a changed taste profile cannot replace a newer request.
  const preferenceKey = useMemo(() => JSON.stringify([
    recipes.map(r => [r.id, r.title, r.cuisine, metas[r.id]?.overrides?.category ?? r.category]),
    cookCounts, ratings, Array.from(favorites), catalogLoading, catalogError, cookingHistoryLoading, cookingHistoryError,
  ]), [recipes, metas, cookCounts, ratings, favorites, catalogLoading, catalogError, cookingHistoryLoading, cookingHistoryError])
  useLayoutEffect(() => {
    const pending = requests.current
    setLoading(false)
    setLoadingNew(false)
    return () => { pending.delete('recommendations'); pending.delete('refreshIdeas') }
  }, [preferenceKey])

  const handleGetSuggestions = async () => {
    if (!user || !recipes.length || !historyReady) return
    const task = begin('recommendations')
    if (!task) return
    setLoading(true)
    setError('')
    try {
      const token = await user.getIdToken()
      if (!task.current()) return
      const res = await fetch('/api/recommendations', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${token}` },
        body: JSON.stringify({
          recipes: recipes.map(r => ({
            id: r.id,
            title: r.title,
            cuisine: r.cuisine,
            category: normalizeRecipeCategory(
              metas[r.id]?.overrides?.category ?? r.category,
              r.id,
            ) ?? r.category,
          })),
          cookCounts,
          ratings,
          favorites: Array.from(favorites),
        }),
      })
      const data = await res.json()
      if (!task.current()) return
      if (!res.ok) throw new Error(data.error || 'Failed to get recommendations')
      if (!isRecommendationSet(data)) throw new Error('Could not read recommendations. Try again.')
      setRecs(data)
      const now = new Date()
      setLastUpdated(now)
      cacheResults(recommendationsCacheKey, data, now.getTime())
    } catch (error) {
      if (task.current()) setError(error instanceof Error ? error.message : 'Could not get recommendations.')
    } finally {
      if (task.current()) setLoading(false)
      task.finish()
    }
  }

  const handleGetNewSuggestions = async () => {
    if (!user || !recipes.length || !historyReady) return
    if (requests.current.has('ideas')) return
    const task = begin('refreshIdeas')
    if (!task) return
    setLoadingNew(true)
    setQueued('')
    setErrorNew('')
    try {
      const cuisineCounts: Record<string, number> = {}
      const categoryCounts: Record<string, number> = {}
      Object.entries(cookCounts).forEach(([id, count]) => {
        const r = recipes.find(r => r.id === id)
        if (r?.cuisine) cuisineCounts[r.cuisine] = (cuisineCounts[r.cuisine] || 0) + count
        if (r?.category) {
          const category = normalizeRecipeCategory(
            metas[r.id]?.overrides?.category ?? r.category,
            r.id,
          )
          if (category) categoryCounts[category] = (categoryCounts[category] || 0) + count
        }
      })
      const topCuisines = Object.entries(cuisineCounts).sort(([, a], [, b]) => b - a).slice(0, 4).map(([c]) => c)
      const topCategories = Object.entries(categoryCounts).sort(([, a], [, b]) => b - a).slice(0, 3).map(([c]) => c)
      const recentTitles = Object.entries(cookCounts)
        .sort(([, a], [, b]) => b - a).slice(0, 8)
        .map(([id]) => recipes.find(r => r.id === id)?.title).filter(Boolean)

      const token = await user.getIdToken()
      if (!task.current()) return
      const res = await fetch('/api/new-recipe-suggestions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${token}` },
        body: JSON.stringify({ topCuisines, topCategories, recentTitles }),
      })
      const data = await res.json()
      if (!task.current()) return
      if (!res.ok) throw new Error(data.error || 'Could not get ideas.')
      if (!isIdeaList(data)) throw new Error('Could not read new ideas. Try again.')
      const now = Date.now()
      setNewSuggestions(data)
      setIdeaTimestamp(now)
      cacheResults(newSuggestionsCacheKey, data, now)
    } catch (error) {
      if (task.current()) setErrorNew(error instanceof Error ? error.message : 'Could not get ideas.')
    } finally {
      if (task.current()) setLoadingNew(false)
      task.finish()
    }
  }

  const handleAddNewToQueue = async (suggestion: NewSuggestion) => {
    if (!user || authLoading || loadingNew || requests.current.has('refreshIdeas')) return
    const task = begin('ideas')
    if (!task) return
    setAddingToQueue(suggestion.title)
    setQueued('')
    setErrorNew('')
    try {
      const data = await generate(suggestion.title + ' ' + suggestion.cuisine + ' recipe', task)
      if (!data || !task.current()) return
      await addToQueue(user.uid, {
        title: data.title || suggestion.title,
        cuisine: data.cuisine || suggestion.cuisine,
        category: data.category || suggestion.category,
        imageURL: data.imageURL || '',
        description: suggestion.description,
        servings: data.servings || '',
        prepTime: data.prepTime || '',
        cookTime: data.cookTime || '',
        ingredients: data.ingredients || [],
        instructions: data.instructions || [],
        sourceURL: '',
        suggestedCookingMethods: draftCookingMethods(data).suggestions,
      })
      if (!task.current()) return
      const remaining = newSuggestions.filter(s => s.title !== suggestion.title)
      cacheResults(newSuggestionsCacheKey, remaining, ideaTimestamp ?? Date.now())
      setNewSuggestions(remaining)
      setQueued(data.title || suggestion.title)
    } catch (error) {
      if (task.current()) setErrorNew(error instanceof Error ? error.message : 'Could not add this draft. Try again.')
    } finally {
      if (task.current()) setAddingToQueue(null)
      task.finish()
    }
  }

  const handleGenerateRecipe = async () => {
    if (!user || authLoading) return
    const q = generateQuery.trim()
    if (!q) { setGenerateError('Please describe the recipe you want'); return }
    const task = begin('direct')
    if (!task) return
    setGenerating(true)
    setGenerateError('')
    try {
      const draft = await generate(q, task)
      if (draft && task.current()) {
        setGeneratedRecipe(draft)
        generateSectionRef.current?.focus({ preventScroll: true })
      }
    } catch (error) {
      if (task.current()) setGenerateError(error instanceof Error ? error.message : 'Failed to generate recipe')
    } finally {
      if (task.current()) setGenerating(false)
      task.finish()
    }
  }

  const handleGenerateAnother = () => {
    scrollPositions.current.generate = 0
    setGeneratedRecipe(null)
    setGenerateError('')
    setSavedId('')
    setArrival(n => n + 1)
  }

  const titleIndex = useMemo(() => {
    const index = new Map<string, Recipe | null>()
    for (const recipe of recipes) {
      const title = normalizePlanSuggestionTitle(recipe.title)
      if (title && recipe.id) index.set(title, index.has(title) ? null : recipe)
    }
    return index
  }, [recipes])

  if (!user) {
    return <SignInPrompt title="Discover" message="Sign in to get recommendations" messageRef={signInMessageRef} />
  }

  const filteredIdeas = newSuggestions.map((idea, index) => ({ idea, index })).filter(({ idea }) =>
    [idea.title, idea.description, idea.category, idea.cuisine].join(' ').toLowerCase().includes(ideaQuery.trim().toLowerCase()))
  const unavailable = catalogError || (catalogLoading ? 'Loading your collection…'
    : !recipes.length ? 'Add a recipe to your collection to get suggestions.'
    : cookingHistoryLoading ? 'Loading cooking history…'
    : cookingHistoryError ? 'Cooking history is unavailable. Refresh Discover to try again.' : '')
  const preferenceStatus = unavailable || (favoritesLoading ? 'Loading favorites…'
    : favoritesError ? 'Favorites are unavailable. Refresh Discover to try again.' : '')

  return (
    <div className="discover-page">
      <div className="listing-heading">
        <h1>Discover</h1>
        <Link className="discover-outline" href="/queue"><ClipboardList size={19} />Queue</Link>
      </div>
      <nav className="discover-nav" aria-label="Discover views">
        {views.map(([key, label, Icon]) => <button key={key} aria-pressed={view === key}
          onClick={() => visit(key)}><Icon size={20} />{label}</button>)}
      </nav>
      {view === 'for-you' && <section>
        <div className="discover-intro">
          <h2>From your collection</h2>
          {recs && <button className="discover-outline" disabled={loading || !!preferenceStatus}
            onClick={handleGetSuggestions}><RefreshCw size={17} />Refresh</button>}
          <p>AI picks based on your ratings, favorites and cooking history.</p>
        </div>
        <div className="discover-notice discover-help">
          <strong>Short on time or using up an ingredient?</strong>
          <button ref={chooserTrigger} className="discover-text" aria-haspopup="dialog"
            onClick={() => visit('choose')}><Search size={18} />Help me choose</button>
        </div>
        {preferenceStatus && <p role="status">{preferenceStatus}</p>}
        {error && <p role="alert">{error}</p>}
        {!recs ? <button className="btn-primary" disabled={loading || !!preferenceStatus}
          onClick={handleGetSuggestions}><Sparkles size={18} />{loading ? 'Thinking…' : 'Get Suggestions'}</button>
          : <>
            <div className="discover-actions">
              <small role="status">{loading ? 'Refreshing suggestions…' : lastUpdated && `Updated ${lastUpdated.toLocaleString()}`}</small>
              <button className="discover-text" disabled={loading} onClick={() => {
                cacheResults(recommendationsCacheKey, null)
                setRecs(null)
                setLastUpdated(null)
                setError('')
              }}>Clear suggestions</button>
            </div>
            {catalog && <div className="discover-grid">
              {groups.map(([key, title]) => <section key={key} className="discover-group">
                <h3>{title}</h3>
                {!recs[key].length && <p>No dishes in this group yet.</p>}
                {recs[key].map((rec, i) => {
                  const recipe = titleIndex.get(normalizePlanSuggestionTitle(rec.title))
                  if (!recipe) return <p key={i}>{displayRecipeTitle(rec.title)} · No unique match in your collection. Refresh suggestions.</p>
                  const meta = metas[recipe.id]
                  const rating = meta?.rating
                  const count = historyReady
                    ? new Set(weeks.filter(week => week.cookedRecipeIDs?.includes(recipe.id))
                      .map(week => week.weekID || week.weekStartISO || week)).size : 0
                  const facts = [
                    !favoritesLoading && !favoritesError && favorites.has(recipe.id) && 'One of your favorites',
                    rating && rating > 0 && rating <= 5 && `You rated this ${rating} ${rating === 1 ? 'star' : 'stars'}`,
                    !wantToTryLoading && !wantToTryError && wantToTry.has(recipe.id) && 'On your Want to Try list',
                    count === 1 ? 'Cooked during one week' : count > 1 && `Cooked during ${count} different weeks`,
                  ].filter(Boolean)
                  return <div key={recipe.id + ':' + i} className="discover-pick">
                    <RecipeCard warm compact recipe={{ ...recipe, title: meta?.overrides?.title || recipe.title }} meta={meta} />
                    <div>
                      {!!facts.length && <ul className="discover-facts" aria-label="Your activity">
                        {facts.map(fact => <li key={String(fact)}>{fact}</li>)}
                      </ul>}
                      <p><strong>AI suggestion</strong> · {rec.reason}</p>
                      <Link href={`/recipes/${recipe.id}`} className="discover-text"><BookOpen size={17} />View recipe</Link>
                    </div>
                  </div>
                })}
              </section>)}
            </div>}
          </>}
        {choosing && <Chooser catalog={catalog?.byId} close={closeChooser} />}
      </section>}

      {view === 'new-ideas' && <section>
        <div className="discover-intro">
          <h2>Find a new recipe</h2>
          {ideaTimestamp !== null && <button className="discover-outline" disabled={!!unavailable || loadingNew || !!addingToQueue}
            onClick={handleGetNewSuggestions}><RefreshCw size={17} />Refresh</button>}
          <p>Find recipe opens Google in a new tab. Add to queue generates a private draft for review.</p>
        </div>
        {unavailable && <p role="status">{unavailable}</p>}
        {ideaTimestamp === null && <button className="btn-primary" disabled={!!unavailable || loadingNew}
          onClick={handleGetNewSuggestions}><Wand2 size={18} />Suggest new recipes to try</button>}
        {loadingNew && <p role="status">Finding recipes…</p>}
        {errorNew && <p role="alert">{errorNew}</p>}
        {queued && <div className="discover-notice" role="status">
          <strong>{displayRecipeTitle(queued)} is in your private queue.</strong><Link className="discover-text" href="/queue">Review queue</Link>
        </div>}
        {ideaTimestamp !== null && <>
          <label className="discover-search"><Search size={20} />
            <input type="search" aria-label="Search new ideas" placeholder="Try tofu, pasta or Thai" value={ideaQuery}
              onChange={e => setIdeaQuery(e.target.value)} /></label>
          {!filteredIdeas.length && <div className="discover-actions" role="status">
            {newSuggestions.length ? <>No matching ideas.<button className="discover-text" onClick={() => setIdeaQuery('')}>Clear search</button></>
              : 'No suggestions left. Refresh to find more ideas.'}
          </div>}
          <div className="discover-grid">
            {filteredIdeas.map(({ idea, index }) => <article key={index + ':' + idea.title} className="discover-idea">
              <div>
                <small>
                  <span className="discover-motif" data-tone={ideaTone(idea.cuisine)} aria-hidden="true"><Soup size={22} /></span>
                  {[idea.cuisine, idea.category].filter(Boolean).join(' · ')}
                </small>
                <h3>{displayRecipeTitle(idea.title)}</h3>
                <p>{idea.description}</p>
                <div className="discover-actions">
                  <button className="discover-soft" disabled={!!addingToQueue || loadingNew} onClick={() => handleAddNewToQueue(idea)}>
                    <Plus size={17} />{addingToQueue === idea.title ? 'Generating draft…' : 'Add to queue'}
                  </button>
                  <a className="discover-text" href={`https://www.google.com/search?q=${encodeURIComponent(idea.searchQuery || idea.title + ' recipe')}`}
                    target="_blank" rel="noopener noreferrer">Find recipe <ArrowUpRight size={17} /></a>
                </div>
              </div>
            </article>)}
          </div>
        </>}
        <div className="discover-notice">Have a dish in mind?
          <button className="discover-text" onClick={() => visit('generate')}><Wand2 size={18} />Generate a recipe</button>
        </div>
      </section>}

      {view === 'finish-week' && <section>
        <div className="discover-intro">
          <h2>Complete your week</h2>
          <Link className="discover-text" href={`/plan?week=${planWeek}`}><CalendarDays size={18} />View plan</Link>
          <p>Reuse ingredients across meals. Add to plan puts a new dish in the selected week without assigning a day.</p>
        </div>
        <p role="status" aria-atomic="true" className="sr-only">{planAnnouncement}</p>

        {/* Controls */}
        <div className="space-y-3 mb-4">
          <div className="discover-panel discover-tools">
            <label>Week of<select
              aria-label="Week for plan suggestions"
              ref={weekSelectRef}
              value={planWeek}
              onChange={e => {
                const week = e.target.value
                if (normalizeRememberedWeekID(week) !== week) return
                const url = new URL(window.location.href)
                url.searchParams.set('week', week)
                window.history.pushState(null, '', url)
                setPlanWeek(week)
              }}
              className="input-field md:w-56"
            >
              {planWeekOptions.map(w => (
                <option key={w.weekID} value={w.weekID}>{w.label}</option>
              ))}
            </select></label>
            <div><strong>Suggest from</strong><div className="discover-actions">
              {([
                { v: 'existing', label: 'From my recipes' },
                { v: 'new', label: 'New recipes' },
                { v: 'both', label: 'Both' },
              ] as const).map(opt => (
                <button
                  key={opt.v}
                  onClick={() => setPlanMode(opt.v)}
                  aria-pressed={planMode === opt.v}
                  className="discover-outline"
                >
                  {opt.label}
                </button>
              ))}
            </div></div>
          </div>

          {/* Currently planned banner */}
          <div className="discover-notice">
            {planCurrentRecipes.length > 0 ? (
              <>Currently planned: <span className="text-muted">{planCurrentRecipes.map(r => displayRecipeTitle(r.context.title)).join(', ')}</span></>
            ) : !planError && (weekPlanLoading || catalogLoading) ? (
              'Loading recipes for this week…'
            ) : !planError ? (
              'No recipes planned for this week'
            ) : null}
          </div>

          {currentWeekPlan && !currentWeekPlan.ids.length && catalog &&
            <Link href={`/recipes?week=${planWeek}&day=unscheduled`} className="discover-text">
              <Plus size={18} />Choose first recipe
            </Link>}
          {planNotice && <p aria-live="polite">{planNotice}</p>}
          {planActionError && <p role="alert">{planActionError}</p>}
          {savedWeekRecipes.filter(item => item.week === planWeek).map(item => (
            <div className="discover-notice" key={item.id}>
              <strong>Saved!</strong>
              <Link className="discover-text" href={`/recipes/${item.id}`}>{displayRecipeTitle(item.title)}</Link>
              {currentWeekPlan?.ids.includes(item.id) ? <span>On this plan</span> :
                <button className="discover-soft" disabled={!currentWeekPlan || !catalog || !!planAddingRecipeId || missingPlannedRecipe}
                  onClick={() => handlePlanAddToWeek(item.id)}>Add to plan</button>}
            </div>
          ))}
          {planError && <p className="text-red-400 text-sm font-body">{planError}</p>}
          {weekSubscriptionFailed && (
            <button
              type="button"
              onClick={event => {
                if (document.activeElement === event.currentTarget) weekSelectRef.current?.focus({ preventScroll: true })
                setWeekRetry(previous => previous.generation === retryGeneration
                  ? { scope: weekScope, generation: retryGeneration + 1 }
                  : previous)
              }}
              className="btn-ghost text-xs"
            >
              Retry
            </button>
          )}

          <button
            onClick={handlePlanSuggest}
            disabled={!planContext || !!planSavingFor || !!planGeneratingFor}
            aria-disabled={planSuggesting || undefined}
            className={`btn-primary flex items-center gap-2${planSuggesting ? ' opacity-[.65]' : ''}`}
          >
            {planSuggesting ? <Loader2 size={14} className="animate-spin" /> : <Wand2 size={14} />}
            {planSuggesting ? 'Suggesting...' : 'Suggest recipes'}
          </button>
        </div>

        {/* Existing matches */}
        {(planMode === 'existing' || planMode === 'both') && planSuggestions.existing.length > 0 && (
          <div className="mt-8">
            <h3 className="font-display text-xl text-cream font-light mb-3">From your collection</h3>
            <div className="mb-3 space-y-1 font-body text-sm leading-relaxed text-muted">
              <p>Recommendations prioritize reusing fresh and substantial ingredients, such as meat, vegetables, fresh herbs and dairy, based on ingredient type, not your actual pantry stock. Seasonings and pantry products are shown as other shared ingredients.</p>
              <p>Ingredient matches compare recipe lists. Common staples are excluded. Preparation and packaging differences can affect matches.</p>
              {planHasPartialIngredientEvidence && (
                <p>Some planned recipes have no matchable non-staple ingredients. Matches use the available ingredient evidence.</p>
              )}
            </div>
            <div className="discover-matches" data-layout="grid">
              {planSuggestions.existing.map(renderPlanMatch)}
            </div>
          </div>
        )}

        {canShowMoreMatches && (
          <button type="button" ref={moreMatchesButtonRef} onClick={showMoreMatches} className="btn-ghost mt-4 border border-border">
            Show more matches
          </button>
        )}
        {visibleAdditionalMatches.length > 0 && (
          <section aria-labelledby="more-ingredient-matches" className="mt-8">
            <h3 ref={additionalHeadingRef} id="more-ingredient-matches" tabIndex={-1} className="font-display text-xl text-cream font-light mb-3">
              More ingredient matches
            </h3>
            <p className="mb-3 font-body text-sm leading-relaxed text-muted">
              Ranked by ingredient reuse. These matches are not AI recommendations.
            </p>
            <div className="discover-matches" data-layout="grid">
              {visibleAdditionalMatches.map(({ recipeId, overlap }) => {
                const entry = catalog?.byId.get(recipeId)
                if (!entry) return null
                const { title, cuisine } = entry.context
                return renderPlanMatch({ recipe: { ...entry.recipe, title, cuisine }, overlap })
              })}
            </div>
            {additionalMatchesExhausted && <p className="mt-4 font-body text-sm text-muted">{ALL_INGREDIENT_MATCHES_SHOWN}</p>}
          </section>
        )}
        {additionalScope && additionalMatches.length === 0 && (
          <p className="mt-4 font-body text-sm text-muted">No additional ingredient matches found.</p>
        )}

        {/* New ideas */}
        {(planMode === 'new' || planMode === 'both') && planSuggestions.new.length > 0 && (
          <div className="mt-8">
            <h3 className="font-display text-xl text-cream font-light mb-3">New recipe ideas</h3>
            <div className="space-y-3">
              {planSuggestions.new.map(s => {
                const key = planDraftKey(s.title)
                const gen = planGeneratedRecipes[key]
                const ingredientCount = gen?.ingredients?.length ?? 0
                const stepCount = gen?.instructions?.length ?? 0
                const generating = planGeneratingFor === key
                const saving = planSavingFor === key
                if (savedWeekRecipes.some(item => item.week === planWeek && item.idea === s.title)) return null
                return (
                  <div key={s.title} className="bg-card border border-border rounded-2xl p-4">
                    <div className="flex items-start justify-between gap-3 mb-2">
                      <h4 className="font-body font-medium text-cream text-sm">{displayRecipeTitle(s.title)}</h4>
                      <div className="flex gap-1 min-w-0">
                        {s.cuisine && <span className="tag-amber capitalize text-[10px]">{s.cuisine}</span>}
                      </div>
                    </div>
                    {s.category && <p className="text-faint text-xs font-body mb-1">{s.category}</p>}
                    {s.reason && <p className="text-muted text-xs font-body italic mb-3">&ldquo;{s.reason}&rdquo;</p>}
                    <p className="mb-2 font-body text-sm leading-snug text-muted">
                      {gen
                        ? 'Generated recipe draft — ingredient overlap not verified.'
                        : 'AI idea — ingredient overlap not yet verified.'}
                    </p>
                    {gen && (ingredientCount > 0 || stepCount > 0) && (
                      <div className="mb-3 text-xs font-body text-faint">
                        {ingredientCount} {ingredientCount === 1 ? 'ingredient' : 'ingredients'} · {stepCount} {stepCount === 1 ? 'step' : 'steps'}
                      </div>
                    )}
                    {gen && <DraftReview draft={gen} disabled={saving} onChange={updated =>
                      setPlanGeneratedRecipes(current => ({ ...current, [key]: updated }))} />}
                    <div className="flex items-center gap-2 flex-wrap">
                      {!gen && (
                        <button
                          onClick={() => handlePlanGenerateNew(s)}
                          disabled={!!planGeneratingFor || !!planSavingFor || planSuggesting}
                          className="discover-soft"
                        >
                          {generating ? <Loader2 size={11} className="animate-spin" /> : <Wand2 size={11} />}
                          {generating ? 'Generating...' : 'Generate full recipe'}
                        </button>
                      )}
                      {gen && <button onClick={() => saveDraft(gen, s)} className="btn-primary"
                        disabled={!!planGeneratingFor || !!planSavingFor || planSuggesting}>
                        {saving ? 'Saving...' : 'Save to my recipes'}
                      </button>}
                    </div>
                  </div>
                )
              })}
            </div>
          </div>
        )}

        {/* Empty state after suggesting */}
        {!planSuggesting && !planError && planContext && planSuggestions.existing.length === 0 && planSuggestions.new.length === 0 && (
          <p className="text-faint text-xs font-body mt-4">
            {cachedPlanSuggestions
              ? planMode === 'existing' && planContext.shortlist.length === 0
                ? 'No other recipes in your collection are available for this week.'
                : 'No recipe suggestions found for this week.'
              : <>Click &ldquo;Suggest recipes&rdquo; to get ideas.</>}
          </p>
        )}
      </section>}

      {view === 'generate' && <div id="generate" ref={generateSectionRef} tabIndex={-1} aria-label="Generate a Recipe">
        <div className="discover-intro">
          <h2>Generate a recipe</h2>
          <p>Describe a dish, ingredients or a time limit. Review the AI draft before saving it.</p>
        </div>
        <div className="discover-panel">
          {!generatedRecipe ? <>
            <label>What would you like to make?
              <textarea aria-label="Describe the recipe to generate" ref={generateTextareaRef} value={generateQuery}
                onChange={e => setGenerateQuery(e.target.value)} placeholder="Try a classic vegetable stir fry or a quick weeknight chicken pasta"
                rows={3} className="input-field" disabled={authLoading || generating} />
            </label>
            <div className="discover-actions discover-examples">
              {['Tofu in 20 minutes', 'Lemon chicken', 'Vegetarian soup', 'Pasta with mushrooms'].map(text =>
                <button key={text} className="discover-outline" disabled={authLoading || generating} onClick={() => {
                  setGenerateQuery(text)
                  generateTextareaRef.current?.focus()
                }}>{text}</button>)}
            </div>
            {generateError && <p role="alert">{generateError}</p>}
            <button onClick={handleGenerateRecipe} disabled={authLoading || generating} className="btn-primary">
              <Wand2 size={18} />{generating ? 'Generating…' : 'Generate Recipe'}
            </button>
            <span role="status" className="sr-only">{generating && 'Generating recipe…'}</span>
          </> : <>
            <DraftReview draft={generatedRecipe} disabled={savingGenerated} onChange={savedId ? undefined : setGeneratedRecipe} />
            {generateError && <p role="alert">{generateError}</p>}
            <div className="discover-actions">
              {savedId ? <>
                <strong role="status">Saved!</strong>
                <Link className="discover-soft" href={`/recipes/${savedId}`}>View recipe</Link>
                <Link className="discover-text" href="/recipes">View in Recipes →</Link>
              </> : <button onClick={() => saveDraft(generatedRecipe)} disabled={savingGenerated} className="btn-primary">
                <Save size={18} />{savingGenerated ? 'Saving…' : 'Save to My Recipes'}
              </button>}
              <button disabled={savingGenerated} onClick={handleGenerateAnother} className="discover-outline">Generate Another</button>
            </div>
          </>}
        </div>
      </div>}
    </div>
  )
}
