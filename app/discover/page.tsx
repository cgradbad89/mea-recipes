'use client'

import SignInPrompt from '@/components/SignInPrompt'

import { useState, useEffect, useLayoutEffect, useMemo, useCallback, useRef } from 'react'
import Link from 'next/link'
import { useAuth } from '@/lib/AuthContext'
import { useAppData } from '@/components/AppDataProvider'
import {
  createRecipe,
  getTotalTime,
  computeAndStoreNutrition,
  prepareCookingStepIngredientMap,
  triggerCookingModeMappingGeneration,
} from '@/lib/recipes'
import { addToQueue, buildRecipeContent } from '@/lib/queue'
import { subscribeWeekPlan, weekIDFromDate, addRecipeToWeekPlan, resolveRecipeRole, plannedRecipeIDList } from '@/lib/userdata'
import RecipeCard from '@/components/RecipeCard'
import PlanSuggestionIngredientEvidence from '@/components/PlanSuggestionIngredientEvidence'
import RecipeImage from '@/components/RecipeImage'
import { Sparkles, RefreshCw, Loader2, Star, ChefHat, Compass, Clock, Wand2, Search, Plus, Save, Check, CalendarPlus, ListChecks } from 'lucide-react'
import type { Recipe } from '@/types/recipe'
import type { AIIngestRecipeDraft } from '@/lib/aiIngestContract'
import { suggestCookingMethods } from '@/lib/cookingMethods'
import { CookingMethodPicker } from '@/components/CookingMethodPicker'
import { AI_CACHE_ID, aiCacheKey } from '@/lib/aiConfig'
import { isRecipeCategory, normalizeRecipeCategory } from '@/lib/recipeCategories'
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

const CACHE_BASE = 'mea-recommendations-cache'
const NEW_CACHE_BASE = 'mea-new-suggestions-cache'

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

function RecipeRecommendationCard({
  rec, recipe, meta,
}: {
  rec: Recommendation
  recipe?: Recipe
  meta?: { rating?: number; overrides?: { category?: string } }
}) {
  if (!recipe) return null
  return (
    <Link href={`/recipes/${recipe.id}`} className="group flex gap-4 items-start p-4 bg-card rounded-2xl border border-border hover:border-amber/30 transition-all duration-200">
      <div className="w-16 h-16 rounded-xl overflow-hidden bg-surface shrink-0">
        <RecipeImage
          src={recipe.imageURL}
          alt={recipe.title}
          category={meta?.overrides?.category ?? recipe.category}
          recipeID={recipe.id}
          className="w-full h-full group-hover:scale-105 transition-transform duration-300"
          emojiClassName="text-2xl"
        />
      </div>
      <div className="flex-1 min-w-0">
        <h3 className="font-body font-medium text-cream text-sm leading-snug mb-1 group-hover:text-amber transition-colors line-clamp-1">{recipe.title}</h3>
        <p className="text-faint text-xs font-body leading-relaxed line-clamp-2">{rec.reason}</p>
        <div className="flex items-center gap-2 mt-1.5">
          {recipe.cuisine && <span className="text-faint text-xs font-body capitalize">{recipe.cuisine}</span>}
          {meta?.rating && (
            <span className="flex items-center gap-0.5 text-amber text-xs">
              <Star size={10} fill="currentColor" />{meta.rating}
            </span>
          )}
        </div>
      </div>
    </Link>
  )
}

function Section({ title, icon: Icon, color, items, recipes, metas }: {
  title: string
  icon: any
  color: string
  items: Recommendation[]
  recipes: Recipe[]
  metas: Record<string, any>
}) {
  const recipeMap = useMemo(() => {
    const map: Record<string, Recipe> = {}
    recipes.forEach(r => { map[r.title.toLowerCase()] = r })
    return map
  }, [recipes])

  const matched = items
    .map(rec => ({
      rec,
      recipe: recipeMap[rec.title.toLowerCase()] ||
        recipes.find(r => r.title.toLowerCase().includes(rec.title.toLowerCase().slice(0, 15)))
    }))
    .filter(({ recipe }) => recipe)

  if (!matched.length) return null

  return (
    <div>
      <div className="flex items-center gap-2.5 mb-4">
        <div className={`w-8 h-8 rounded-xl flex items-center justify-center ${color}`}>
          <Icon size={15} className="text-ink" />
        </div>
        <h2 className="font-display text-2xl text-cream font-light">{title}</h2>
      </div>
      <div className="space-y-3">
        {matched.map(({ rec, recipe }) => (
          <RecipeRecommendationCard key={rec.title} rec={rec} recipe={recipe} meta={recipe ? metas[recipe.id] : undefined} />
        ))}
      </div>
    </div>
  )
}

export default function DiscoverPage() {
  const { user, loading: authLoading } = useAuth()
  const {
    recipes, recipesLoading, recipesError, metas, metasLoading, metasError, favorites,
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
  const [genNutritionPhase, setGenNutritionPhase] = useState(false)
  const [savedGenerated, setSavedGenerated] = useState(false)
  const generateTextareaRef = useRef<HTMLTextAreaElement>(null)

  // Plan-completion suggestions state
  const [planWeek, setPlanWeek] = useState<string>(() => weekIDFromDate(new Date()))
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
  useEffect(() => {
    if (authLoading) return
    function focusGenerate() {
      if (window.location.hash !== '#generate') return
      const prompt = generateTextareaRef.current
      const target = !user ? signInMessageRef.current
        : prompt && !prompt.disabled ? prompt : generateSectionRef.current
      target?.focus({ preventScroll: true })
      ;(user ? generateSectionRef.current : target)?.scrollIntoView?.({ block: 'start' })
    }
    focusGenerate()
    window.addEventListener('hashchange', focusGenerate)
    window.addEventListener('mea:generate', focusGenerate)
    return () => {
      window.removeEventListener('hashchange', focusGenerate)
      window.removeEventListener('mea:generate', focusGenerate)
    }
  }, [authLoading, user])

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
  const [planAddedRecipeIds, setPlanAddedRecipeIds] = useState<Set<string>>(new Set())
  const [planGeneratingFor, setPlanGeneratingFor] = useState<string | null>(null)
  const [planGeneratedRecipes, setPlanGeneratedRecipes] = useState<Record<string, AIIngestRecipeDraft>>({})
  const [planSavingFor, setPlanSavingFor] = useState<string | null>(null)
  const [planNutritionFor, setPlanNutritionFor] = useState<string | null>(null)
  const [planSavedFor, setPlanSavedFor] = useState<Set<string>>(new Set())

  const recommendationsCacheKey = aiCacheKey(CACHE_BASE, user?.uid || 'signed-out')
  const newSuggestionsCacheKey = aiCacheKey(NEW_CACHE_BASE, user?.uid || 'signed-out')
  // Use the existing selected-week document as the sole plan source. Live
  // updates invalidate context when an addition or removal occurs elsewhere.
  useLayoutEffect(() => {
    const { owner, week } = subscriptionScope.weekScope
    if (!owner) return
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
    return [0, 1, 2, 3, 4].map(offset => {
      const d = new Date(now)
      d.setDate(d.getDate() + offset * 7)
      const wid = weekIDFromDate(d)
      const short = new Date(wid + 'T12:00:00').toLocaleDateString('en-US', { month: 'short', day: 'numeric' })
      const label = offset === 0 ? `This week (${short})` : offset === 1 ? `Next week (${short})` : short
      return { weekID: wid, label }
    })
  })()

  const handlePlanSuggest = async () => {
    if (!user || !catalog || !planContext || activePlanRequest.current || activeAttemptScope.current !== attemptScope) return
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
  const planDraftKey = (title: string) => JSON.stringify([planOwner, title])

  const handlePlanAddToWeek = async (recipeID: string) => {
    if (!user) return
    const key = planAddKey(recipeID)
    setPlanAddingRecipeId(key)
    try {
      const r = recipes.find(r => r.id === recipeID)
      await addRecipeToWeekPlan(user.uid, planWeek, recipeID, resolveRecipeRole(r && {
        ...r,
        category: normalizeRecipeCategory(
          metas[r.id]?.overrides?.category ?? r.category,
          r.id,
        ) ?? (metas[r.id]?.overrides?.category ?? r.category),
      }))
      setWeekPlan(previous => {
        if (previous?.scope.weekScope !== weekScope || previous.status !== 'ready' || previous.ids.includes(recipeID)) return previous
        return { ...previous, ids: [...previous.ids, recipeID] }
      })
      await refetchCookingHistory()
      setPlanAddedRecipeIds(prev => new Set(prev).add(key))
      setTimeout(() => {
        setPlanAddedRecipeIds(prev => {
          const next = new Set(prev)
          next.delete(key)
          return next
        })
      }, 2000)
    } catch (e) {
      console.error('Add to plan failed:', e)
    } finally {
      setPlanAddingRecipeId(previous => previous === key ? null : previous)
    }
  }

  const renderPlanMatch = ({ recipe, overlap, reason }: Omit<ExistingPlanSuggestionResult, 'reason'> & { reason?: string }) => {
    const key = planAddKey(recipe.id)
    const adding = planAddingRecipeId === key
    const added = planAddedRecipeIds.has(key)
    return (
      <div key={recipe.id} className="min-w-0 space-y-2">
        <RecipeCard recipe={recipe} meta={metas[recipe.id]} />
        <PlanSuggestionIngredientEvidence overlap={overlap} planHasMeaningfulIngredients={planHasMeaningfulIngredients} />
        {reason && (
          <div className="rounded-lg bg-card px-3 py-2 font-body text-sm leading-snug text-muted [overflow-wrap:anywhere]">
            <p className="mb-1 text-xs font-semibold text-cream">AI suggestion</p>
            <p>{reason}</p>
          </div>
        )}
        <button
          onClick={() => handlePlanAddToWeek(recipe.id)}
          disabled={adding || added}
          className={`w-full flex items-center justify-center gap-2 text-xs font-body font-semibold px-3 py-2 rounded-lg transition-all ${
            added
              ? 'bg-green-500/10 text-green-400 border border-green-400/30'
              : 'bg-amber/10 text-amber border border-amber/20 hover:bg-amber/20'
          }`}
        >
          {adding ? <Loader2 size={12} className="animate-spin" /> : added ? <Check size={12} /> : <CalendarPlus size={12} />}
          {added ? 'Added!' : 'Add to plan'}
        </button>
      </div>
    )
  }

  const handlePlanGenerateNew = async (suggestion: { title: string; cuisine: string; category: string }) => {
    if (!user) return
    const key = planDraftKey(suggestion.title)
    setPlanGeneratingFor(key)
    try {
      const token = await user.getIdToken()
      const res = await fetch('/api/ai-ingest', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${token}` },
        body: JSON.stringify({ generate: `${suggestion.title} (${suggestion.cuisine})` }),
      })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error || 'Failed to generate')
      setPlanGeneratedRecipes(prev => ({ ...prev, [key]: data }))
    } catch (e) {
      console.error('Generate failed:', e)
    } finally {
      setPlanGeneratingFor(previous => previous === key ? null : previous)
    }
  }

  const handlePlanSaveNew = async (suggestion: { title: string; cuisine: string; category: string }) => {
    if (!user) return
    const key = planDraftKey(suggestion.title)
    const gen = planGeneratedRecipes[key]
    if (!gen) return
    setPlanSavingFor(key)
    try {
      const category = gen.category || suggestion.category || ''
      if (!isRecipeCategory(category)) {
        throw new Error('Choose a valid recipe category before saving.')
      }
      const content = buildRecipeContent({
        title: gen.title || suggestion.title,
        cuisine: gen.cuisine || suggestion.cuisine || '',
        category,
        imageURL: gen.imageURL || '',
        description: gen.description || '',
        servings: gen.servings || '',
        prepTime: gen.prepTime || '',
        cookTime: gen.cookTime || '',
        ingredients: gen.ingredients || [],
        instructions: gen.instructions || [],
        sourceURL: '',
        status: 'pending',
      })
      const token = await user.getIdToken()
      const cookingStepIngredientMap = await prepareCookingStepIngredientMap(content, token)
      const recipeId = await createRecipe({
        recipeID: '',
        title: (gen.title || suggestion.title).trim(),
        content,
        category,
        cuisine: (gen.cuisine || suggestion.cuisine || '').toLowerCase(),
        imageURL: gen.imageURL || '',
        sourceURL: '',
        sourceFile: '',
        labels: 'Recipes',
        cookingMethods: draftCookingMethods(gen).value,
        hasImage: gen.imageURL ? 'true' : 'false',
        created: new Date().toString(),
        modified: new Date().toString(),
        prepTime: gen.prepTime || '',
        cookTime: gen.cookTime || '',
        cookingStepIngredientMap,
      }, user.uid)
      // Auto-nutrition + Cooking Mode mapping generation — both timeout-guarded,
      // never-throwing, and run concurrently so neither blocks the save nor
      // waits on the other (Implementation 6, Phase 6/7).
      setPlanNutritionFor(key)
      await Promise.allSettled([
        refetchRecipes(),
        computeAndStoreNutrition(recipeId, token),
        triggerCookingModeMappingGeneration(recipeId, token),
      ])
      setPlanSavedFor(prev => new Set(prev).add(key))
    } catch (e) {
      console.error('Save failed:', e)
      setPlanError(e instanceof Error ? e.message : 'Failed to save recipe')
    } finally {
      setPlanSavingFor(previous => previous === key ? null : previous)
      setPlanNutritionFor(previous => previous === key ? null : previous)
    }
  }

  useEffect(() => {
    setRecs(null)
    setLastUpdated(null)
    if (!user) return
    try {
      const cached = localStorage.getItem(recommendationsCacheKey)
      if (cached) {
        const entry: CacheEntry<RecommendationSet> = JSON.parse(cached)
        if (entry.identity === AI_CACHE_ID) {
          setRecs(entry.data)
          setLastUpdated(new Date(entry.timestamp))
        }
      }
    } catch {}
  }, [user, recommendationsCacheKey])

  // Load new suggestions cache
  useEffect(() => {
    setNewSuggestions([])
    if (!user) return
    try {
      const cached = localStorage.getItem(newSuggestionsCacheKey)
      if (cached) {
        const entry: CacheEntry<NewSuggestion[]> = JSON.parse(cached)
        if (entry.identity === AI_CACHE_ID) setNewSuggestions(entry.data)
      }
    } catch {}
  }, [user, newSuggestionsCacheKey])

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

  const handleGetSuggestions = useCallback(async () => {
    if (!user || !recipes.length) return
    setLoading(true)
    setError('')
    try {
      const token = await user.getIdToken()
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
      if (!res.ok) throw new Error(data.error || 'Failed to get recommendations')
      setRecs(data)
      const now = new Date()
      setLastUpdated(now)
      localStorage.setItem(recommendationsCacheKey, JSON.stringify({
        data,
        timestamp: now.getTime(),
        identity: AI_CACHE_ID,
      } satisfies CacheEntry<RecommendationSet>))
    } catch (e: any) {
      setError(e.message || 'Something went wrong')
    } finally {
      setLoading(false)
    }
  }, [user, recipes, metas, cookCounts, ratings, favorites, recommendationsCacheKey])

  const handleGetNewSuggestions = async () => {
    if (!user || !recipes.length) return
    setLoadingNew(true)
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
      const res = await fetch('/api/new-recipe-suggestions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${token}` },
        body: JSON.stringify({ topCuisines, topCategories, recentTitles }),
      })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error || 'Failed')
      const newData = Array.isArray(data) ? data : []
      setNewSuggestions(newData)
      localStorage.setItem(newSuggestionsCacheKey, JSON.stringify({
        data: newData,
        timestamp: Date.now(),
        identity: AI_CACHE_ID,
      } satisfies CacheEntry<NewSuggestion[]>))
    } catch (e: any) {
      setErrorNew(e.message || 'Something went wrong')
    } finally {
      setLoadingNew(false)
    }
  }

  const handleAddNewToQueue = async (suggestion: NewSuggestion) => {
    if (!user) return
    setAddingToQueue(suggestion.title)
    try {
      // Generate full recipe + try to find an image via search
      const token = await user.getIdToken()
      const res = await fetch('/api/ai-ingest', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${token}` },
        body: JSON.stringify({ generate: suggestion.title + ' ' + suggestion.cuisine + ' recipe' }),
      })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error || 'Failed')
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
      setNewSuggestions(prev => prev.filter(s => s.title !== suggestion.title))
    } catch (e: any) {
      setErrorNew(e.message)
    } finally {
      setAddingToQueue(null)
    }
  }

  const handleGenerateRecipe = async () => {
    if (!user) return
    const q = generateQuery.trim()
    if (!q) { setGenerateError('Please describe the recipe you want'); return }
    setGenerating(true)
    setGenerateError('')
    setGeneratedRecipe(null)
    setSavedGenerated(false)
    try {
      const token = await user.getIdToken()
      const res = await fetch('/api/ai-ingest', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${token}` },
        body: JSON.stringify({ generate: q }),
      })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error || 'Failed to generate recipe')
      setGeneratedRecipe(data)
    } catch (e: any) {
      setGenerateError(e?.message || 'Failed to generate recipe')
    } finally {
      setGenerating(false)
    }
  }

  const handleSaveGenerated = async () => {
    if (!user || !generatedRecipe) return
    setSavingGenerated(true)
    setGenerateError('')
    try {
      const category = generatedRecipe.category || ''
      if (!isRecipeCategory(category)) {
        throw new Error('Choose a valid recipe category before saving.')
      }
      const content = buildRecipeContent({
        title: generatedRecipe.title || '',
        cuisine: generatedRecipe.cuisine || '',
        category,
        imageURL: generatedRecipe.imageURL || '',
        description: generatedRecipe.description || '',
        servings: generatedRecipe.servings || '',
        prepTime: generatedRecipe.prepTime || '',
        cookTime: generatedRecipe.cookTime || '',
        ingredients: generatedRecipe.ingredients || [],
        instructions: generatedRecipe.instructions || [],
        sourceURL: '',
        status: 'pending',
      })
      const token = await user.getIdToken()
      const cookingStepIngredientMap = await prepareCookingStepIngredientMap(content, token)
      const recipeId = await createRecipe({
        recipeID: '',
        title: (generatedRecipe.title || 'Untitled Recipe').trim(),
        content,
        category,
        cuisine: (generatedRecipe.cuisine || '').toLowerCase(),
        imageURL: generatedRecipe.imageURL || '',
        sourceURL: '',
        sourceFile: '',
        labels: 'Recipes',
        cookingMethods: draftCookingMethods(generatedRecipe).value,
        hasImage: generatedRecipe.imageURL ? 'true' : 'false',
        created: new Date().toString(),
        modified: new Date().toString(),
        prepTime: generatedRecipe.prepTime || '',
        cookTime: generatedRecipe.cookTime || '',
        cookingStepIngredientMap,
      }, user.uid)
      // Auto-nutrition + Cooking Mode mapping generation — both timeout-guarded,
      // never-throwing, and run concurrently so neither blocks the save nor
      // waits on the other (Implementation 6, Phase 6/7).
      setGenNutritionPhase(true)
      try {
        await Promise.allSettled([
          refetchRecipes(),
          computeAndStoreNutrition(recipeId, token),
          triggerCookingModeMappingGeneration(recipeId, token),
        ])
      } finally {
        setGenNutritionPhase(false)
      }
      setSavedGenerated(true)
    } catch (e: any) {
      setGenerateError(e?.message || 'Failed to save recipe')
    } finally {
      setSavingGenerated(false)
    }
  }

  const handleGenerateAnother = () => {
    setGeneratedRecipe(null)
    setGenerateError('')
    setSavedGenerated(false)
    setTimeout(() => generateTextareaRef.current?.focus(), 50)
  }

  if (!user) {
    return <SignInPrompt title="Discover" message="Sign in to get recommendations" messageRef={signInMessageRef} />
  }

  return (
    <div className="p-6 max-w-2xl mx-auto">
      <div className="mb-8">
        <h1 className="font-display text-5xl text-cream font-light tracking-tight mb-1">Discover</h1>
        <p className="text-faint text-sm font-body">AI suggestions based on your cooking history and taste</p>
      </div>

      {/* ── From your collection ── */}
      {!recs ? (
        <div className="flex flex-col items-center py-16 gap-6 border border-border rounded-2xl bg-surface">
          <div className="w-16 h-16 rounded-2xl bg-amber/10 flex items-center justify-center">
            <Sparkles size={28} className="text-amber" />
          </div>
          <div className="text-center">
            <p className="font-display text-2xl text-cream font-light mb-2">What should I cook?</p>
            <p className="text-faint text-sm font-body max-w-xs">
              AI will look at your history, ratings, and favorites to suggest recipes from your collection.
            </p>
          </div>
          {error && <p className="text-red-400 text-sm font-body">{error}</p>}
          <button
            onClick={handleGetSuggestions}
            disabled={loading || !recipes.length}
            className="btn-primary flex items-center gap-2 px-6"
          >
            {loading ? <Loader2 size={16} className="animate-spin" /> : <Sparkles size={16} />}
            {loading ? 'Thinking...' : 'Get Suggestions'}
          </button>
        </div>
      ) : (
        <>
          <div className="flex items-center justify-between mb-6 text-faint text-xs font-body">
            {lastUpdated && (
              <span>Updated {lastUpdated.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</span>
            )}
            <button
              onClick={() => { localStorage.removeItem(recommendationsCacheKey); setRecs(null); setLastUpdated(null) }}
              className="flex items-center gap-1.5 hover:text-cream transition-colors ml-auto"
            >
              <RefreshCw size={11} /> Refresh suggestions
            </button>
          </div>

          {error && <p className="text-red-400 text-sm font-body mb-4">{error}</p>}

          <div className="space-y-10">
            <Section title="Cook Again Soon" icon={ChefHat} color="bg-amber" items={recs.cookAgain} recipes={recipes} metas={metas} />
            <Section title="Try Something New" icon={Compass} color="bg-emerald-500" items={recs.tryNew} recipes={recipes} metas={metas} />
            <Section title="Haven't Made In A While" icon={Clock} color="bg-violet-500" items={recs.longTime} recipes={recipes} metas={metas} />
          </div>

          <div className="mt-12 flex justify-center">
            <button onClick={handleGetSuggestions} disabled={loading} className="btn-ghost flex items-center gap-2">
              {loading ? <Loader2 size={14} className="animate-spin" /> : <Sparkles size={14} />}
              {loading ? 'Getting new suggestions...' : 'Get new suggestions'}
            </button>
          </div>
        </>
      )}

      {/* ── Discover brand new recipes ── */}
      <div className="mt-16 pt-10 border-t border-border">
        <div className="mb-4">
          <h2 className="font-display text-2xl text-cream font-light flex items-center gap-2">
            <Wand2 size={20} className="text-amber" />
            Discover New Recipes
          </h2>
          <p className="text-faint text-xs font-body mt-1">
            Recipes outside your collection — add any to your queue to import
          </p>
        </div>

        {newSuggestions.length === 0 ? (
          <div>
            {errorNew && <p className="text-red-400 text-sm font-body mb-3">{errorNew}</p>}
            <button
              onClick={handleGetNewSuggestions}
              disabled={loadingNew}
              className="btn-ghost flex items-center gap-2 border border-border hover:border-amber/30"
            >
              {loadingNew ? <Loader2 size={14} className="animate-spin" /> : <Wand2 size={14} />}
              {loadingNew ? 'Finding recipes...' : 'Suggest new recipes to try'}
            </button>
          </div>
        ) : (
          <div className="space-y-3">
            {errorNew && <p className="text-red-400 text-sm font-body">{errorNew}</p>}
            {newSuggestions.map(suggestion => (
              <div key={suggestion.title} className="flex gap-4 items-start p-4 bg-card rounded-2xl border border-border">
                <div className="flex-1 min-w-0">
                  <div className="flex items-start justify-between gap-2 mb-1">
                    <h3 className="font-body font-medium text-cream text-sm">{suggestion.title}</h3>
                    <span className="text-faint text-xs font-body capitalize shrink-0">{suggestion.cuisine}</span>
                  </div>
                  <p className="text-faint text-xs font-body leading-relaxed mb-3">{suggestion.description}</p>
                  <div className="flex items-center gap-2 flex-wrap">
                    <button
                      onClick={() => handleAddNewToQueue(suggestion)}
                      disabled={addingToQueue === suggestion.title}
                      className="flex items-center gap-1.5 text-xs font-body px-3 py-1.5 rounded-lg bg-amber/10 text-amber border border-amber/20 hover:bg-amber/20 transition-colors"
                    >
                      {addingToQueue === suggestion.title ? <Loader2 size={11} className="animate-spin" /> : <Plus size={11} />}
                      Add to queue
                    </button>
                    <a
                      href={`https://www.google.com/search?q=${encodeURIComponent(suggestion.searchQuery || suggestion.title + ' recipe')}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="flex items-center gap-1.5 text-xs font-body px-3 py-1.5 rounded-lg border border-border text-faint hover:text-cream transition-colors"
                    >
                      <Search size={11} />
                      Find recipe
                    </a>
                  </div>
                </div>
              </div>
            ))}
            <button
              onClick={() => { setNewSuggestions([]); localStorage.removeItem(newSuggestionsCacheKey); handleGetNewSuggestions() }}
              disabled={loadingNew}
              className="btn-ghost flex items-center gap-2 text-xs mt-2"
            >
              {loadingNew ? <Loader2 size={12} className="animate-spin" /> : <RefreshCw size={12} />}
              Suggest different recipes
            </button>
          </div>
        )}
      </div>

      {/* ── Complete your week plan ── */}
      <div className="mt-12 pt-10 border-t border-border">
        <div className="mb-4">
          <h2 className="font-display text-2xl text-cream font-light flex items-center gap-2">
            <ListChecks size={20} className="text-amber" />
            Complete your week plan
          </h2>
          <p className="mt-1 font-body text-sm leading-relaxed text-muted">
            Find recipes that share ingredients with your planned meals, with AI suggestions for variety and complementary flavors.
          </p>
        </div>
        <p role="status" aria-atomic="true" className="sr-only">{planAnnouncement}</p>

        {!user ? (
          <p className="text-faint text-sm font-body">Sign in to use AI plan suggestions.</p>
        ) : (
          <>
            {/* Controls */}
            <div className="space-y-3 mb-4">
              <div className="flex flex-col md:flex-row gap-3 md:items-center">
                <select
                  aria-label="Week for plan suggestions"
                  ref={weekSelectRef}
                  value={planWeek}
                  onChange={e => setPlanWeek(e.target.value)}
                  className="input-field md:w-56"
                >
                  {planWeekOptions.map(w => (
                    <option key={w.weekID} value={w.weekID}>{w.label}</option>
                  ))}
                </select>
                <div className="flex flex-wrap gap-2">
                  {([
                    { v: 'existing', label: 'From my recipes' },
                    { v: 'new', label: 'New recipes' },
                    { v: 'both', label: 'Both' },
                  ] as const).map(opt => (
                    <button
                      key={opt.v}
                      onClick={() => setPlanMode(opt.v)}
                      aria-pressed={planMode === opt.v}
                      className={`text-xs px-3 py-1.5 rounded-lg font-body font-medium transition-all border ${
                        planMode === opt.v
                          ? 'bg-amber text-ink border-amber'
                          : 'bg-card text-faint border-border hover:border-amber/20 hover:text-muted'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>

              {/* Currently planned banner */}
              <div className="text-xs font-body text-faint">
                {planCurrentRecipes.length > 0 ? (
                  <>Currently planned: <span className="text-muted">{planCurrentRecipes.map(r => r.context.title).join(', ')}</span></>
                ) : !planError && (weekPlanLoading || catalogLoading) ? (
                  'Loading recipes for this week…'
                ) : !planError ? (
                  'No recipes planned for this week'
                ) : null}
              </div>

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
                disabled={!planContext}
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
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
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
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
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
                    const saved = planSavedFor.has(key)
                    return (
                      <div key={s.title} className="bg-card border border-border rounded-2xl p-4">
                        <div className="flex items-start justify-between gap-3 mb-2">
                          <h4 className="font-body font-medium text-cream text-sm">{s.title}</h4>
                          <div className="flex gap-1 shrink-0">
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
                        {gen && !saved && <CookingMethodPicker {...draftCookingMethods(gen)} disabled={saving}
                          onChange={cookingMethods => setPlanGeneratedRecipes(current => ({
                            ...current, [key]: { ...current[key], cookingMethods },
                          }))} />}
                        <div className="flex items-center gap-2 flex-wrap">
                          {!gen && (
                            <button
                              onClick={() => handlePlanGenerateNew(s)}
                              disabled={generating}
                              className="flex items-center gap-1.5 text-xs font-body px-3 py-1.5 rounded-lg bg-amber/10 text-amber border border-amber/20 hover:bg-amber/20 transition-colors"
                            >
                              {generating ? <Loader2 size={11} className="animate-spin" /> : <Wand2 size={11} />}
                              {generating ? 'Generating...' : 'Generate full recipe'}
                            </button>
                          )}
                          {gen && !saved && (
                            <button
                              onClick={() => handlePlanSaveNew(s)}
                              disabled={saving}
                              className="flex items-center gap-1.5 text-xs font-body px-3 py-1.5 rounded-lg bg-amber text-ink font-semibold hover:bg-amber-glow transition-colors"
                            >
                              {saving ? <Loader2 size={11} className="animate-spin" /> : <Save size={11} />}
                              {planNutritionFor === key ? 'Nutrition…' : saving ? 'Saving...' : 'Save to my recipes'}
                            </button>
                          )}
                          {saved && (
                            <span className="flex items-center gap-1.5 text-xs font-body px-3 py-1.5 rounded-lg bg-green-500/10 text-green-400 border border-green-400/30">
                              <Check size={11} /> Saved!
                            </span>
                          )}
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
          </>
        )}
      </div>

      {/* ── Generate a Recipe ── */}
      <div id="generate" ref={generateSectionRef} tabIndex={-1} aria-label="Generate a Recipe" className="mt-12 pt-10 border-t border-border">
        <div className="mb-4">
          <h2 className="font-display text-2xl text-cream font-light flex items-center gap-2">
            <Wand2 size={20} className="text-amber" />
            Generate a Recipe
          </h2>
          <p className="text-faint text-xs font-body mt-1">
            Describe exactly what you want and AI will create a recipe for you.
          </p>
        </div>

        {!generatedRecipe ? (
          <div className="space-y-3">
            <textarea
              aria-label="Describe the recipe to generate"
              ref={generateTextareaRef}
              value={generateQuery}
              onChange={e => setGenerateQuery(e.target.value)}
              placeholder="e.g. a classic vegetable stir fry, a spicy Mexican vegetarian soup, a quick weeknight chicken pasta..."
              rows={3}
              className="input-field resize-none"
              disabled={generating}
            />
            {generateError && <p className="text-red-400 text-sm font-body">{generateError}</p>}
            <button
              onClick={handleGenerateRecipe}
              disabled={generating}
              className="btn-primary flex items-center gap-2"
            >
              {generating ? <Loader2 size={14} className="animate-spin" /> : <Wand2 size={14} />}
              {generating ? 'Generating...' : 'Generate Recipe'}
            </button>
          </div>
        ) : (
          <div className="bg-surface border border-border rounded-2xl p-5 space-y-4 animate-fade-in">
            <div>
              <h3 className="font-display text-3xl text-cream font-light leading-tight mb-2">{generatedRecipe.title}</h3>
              <div className="flex flex-wrap gap-2">
                {generatedRecipe.cuisine && <span className="tag-amber capitalize">{generatedRecipe.cuisine}</span>}
                {generatedRecipe.category && <span className="tag">{generatedRecipe.category}</span>}
                {generatedRecipe.prepTime && (
                  <span className="tag flex items-center gap-1"><Clock size={10} /> Prep {generatedRecipe.prepTime}</span>
                )}
                {generatedRecipe.cookTime && (
                  <span className="tag flex items-center gap-1"><Clock size={10} /> Cook {generatedRecipe.cookTime}</span>
                )}
                {(() => {
                  const total = getTotalTime(generatedRecipe.prepTime, generatedRecipe.cookTime)
                  return total.minutes > 0 ? (
                    <span className="tag-amber flex items-center gap-1"><Clock size={10} /> Total {total.display}</span>
                  ) : null
                })()}
              </div>
            </div>

            {generatedRecipe.description && (
              <p className="text-muted font-body text-sm leading-relaxed border-l-2 border-amber/30 pl-4 italic">
                {generatedRecipe.description}
              </p>
            )}

            {generatedRecipe.ingredients?.length > 0 && (
              <div>
                <p className="text-faint text-xs font-body uppercase tracking-widest mb-2">
                  Ingredients ({generatedRecipe.ingredients.length})
                </p>
                <ul className="space-y-1.5 max-h-48 overflow-y-auto pr-2">
                  {generatedRecipe.ingredients.map((ing: string, i: number) => (
                    <li key={i} className="text-muted text-sm font-body flex items-start gap-2">
                      <span className="w-1 h-1 rounded-full bg-amber mt-2 shrink-0" />
                      {ing}
                    </li>
                  ))}
                </ul>
              </div>
            )}

            {generatedRecipe.instructions?.length > 0 && (
              <div>
                <p className="text-faint text-xs font-body uppercase tracking-widest mb-2">
                  Instructions ({generatedRecipe.instructions.length} steps)
                </p>
                <ol className="space-y-3 max-h-48 overflow-y-auto pr-2">
                  {generatedRecipe.instructions.map((step: string, i: number) => (
                    <li key={i} className="flex gap-3">
                      <span className="font-display text-xl text-amber/60 font-light leading-none mt-0.5 w-5 shrink-0">{i + 1}</span>
                      <p className="text-sm font-body text-muted leading-relaxed">{step}</p>
                    </li>
                  ))}
                </ol>
              </div>
            )}

            {generateError && <p className="text-red-400 text-sm font-body">{generateError}</p>}

            {!savedGenerated && <CookingMethodPicker {...draftCookingMethods(generatedRecipe)} disabled={savingGenerated}
              onChange={cookingMethods => setGeneratedRecipe(current => current && { ...current, cookingMethods })} />}
            {savedGenerated ? (
              <div className="flex items-center gap-3 pt-2 border-t border-border">
                <Check size={16} className="text-green-400" />
                <span className="text-green-400 text-sm font-body">Saved!</span>
                <Link href="/recipes" className="text-amber text-sm font-body hover:underline">
                  View in Recipes →
                </Link>
                <div className="flex-1" />
                <button onClick={handleGenerateAnother} className="btn-ghost text-xs">
                  Generate Another
                </button>
              </div>
            ) : (
              <div className="flex gap-2 pt-2 border-t border-border">
                <button
                  onClick={handleSaveGenerated}
                  disabled={savingGenerated}
                  className="btn-primary flex items-center gap-2"
                >
                  {savingGenerated ? <Loader2 size={14} className="animate-spin" /> : <Save size={14} />}
                  {genNutritionPhase ? 'Calculating nutrition…' : savingGenerated ? 'Saving…' : 'Save to My Recipes'}
                </button>
                <button onClick={handleGenerateAnother} className="btn-ghost">
                  Generate Another
                </button>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  )
}
