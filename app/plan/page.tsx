'use client'

import SignInPrompt from '@/components/SignInPrompt'

import { useState, useEffect, useLayoutEffect, useRef, useMemo, type ReactNode } from 'react'
import { ChevronLeft, ChevronRight, Check, X, Loader2, ShoppingCart, ArrowRightLeft, RefreshCw, Calendar, CalendarPlus, Plus, Ellipsis, ChefHat, Sparkles, BookOpen, Trash2 } from 'lucide-react'
import Link from 'next/link'
import { auth } from '@/lib/firebase'
import { matchesReview, planKey, rebuildFailure, rebuildSessionKey, RebuildConflict, reviewRebuild, type ReviewContext } from '@/lib/groceryRebuild'
import { useAuth } from '@/lib/AuthContext'
import {
  subscribeWeekPlan, weekIDFromDate, removeRecipeFromWeekPlan, getWeekPlan,
  markRecipeCooked, addRecipeIngredientsToGrocery,
  moveRecipeToWeek, saveRecipeMeta, readRebuildItems, rebuildGroceryFromPlan,
  publishSharedPlan, unpublishSharedPlan, subscribeSharedPlanPublication,
  subscribeSharedWeekPlans, addRecipeToWeekPlan,
  assignRecipeToDay, setPlannedRecipeRole, resolveRecipeRole,
  normalizePlanned, plannedRecipeIDList, saveCalendarEventIds,
  type WeekPlan, type RecipeMeta, type SharedPlanEntry, type PlannedEntry, type PlannedRole
} from '@/lib/userdata'
import { useAppData } from '@/components/AppDataProvider'
import { parseRecipeContent, getRecipeById, invalidateRecipeCache, recipeUrl } from '@/lib/recipes'
import { runCalendarPush, type CalendarOp } from '@/lib/googleCalendar'
import { logCookEvent, undoCookEvent, getTodayCookEventForRecipe } from '@/lib/consumptionLog'
import { perServingForViewer } from '@/lib/nutrition'
import StarRating from '@/components/StarRating'
import RecipeImage from '@/components/RecipeImage'
import LoadingErrorRetry from '@/components/LoadingErrorRetry'
import type { Recipe } from '@/types/recipe'
import { localDateISO, normalizeRememberedWeekID, weekIDFromDate as localMonday } from '@/lib/weekDates'

type WeekScopedState<T> = {
  uid: string
  weekID: string
  attempt: number
  data: T
  error: string
}

function getWeekDates(weekID: string): string[] {
  const dates = []
  const start = new Date(weekID + 'T12:00:00')
  for (let i = 0; i < 7; i++) {
    const d = new Date(start)
    d.setDate(start.getDate() + i)
    dates.push(localDateISO(d))
  }
  return dates
}

function formatWeekLabel(weekID: string): string {
  const start = new Date(weekID + 'T12:00:00')
  const end = new Date(weekID + 'T12:00:00')
  end.setDate(end.getDate() + 6)
  const fmt = (d: Date) => d.toLocaleDateString('en-US', {
    month: 'short', day: 'numeric', year: start.getFullYear() !== end.getFullYear() ? 'numeric' : undefined,
  })
  return `${fmt(start)} – ${fmt(end)}`
}

function addWeeks(weekID: string, delta: number): string {
  const d = new Date(weekID + 'T12:00:00')
  d.setDate(d.getDate() + delta * 7)
  return weekIDFromDate(d)
}

// Inline prompt shown when ticking "cooked": captures servings eaten so the
// cook event lands in the consumption log (Surface 2). "Just mark cooked"
// updates the plan without logging.
function CookServingsModal({
  recipeName,
  onConfirm,
  onSkip,
}: {
  recipeName: string
  onConfirm: (servingsEaten: number) => Promise<void>
  onSkip: () => Promise<void>
}) {
  const [servings, setServings] = useState('1')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const v = parseFloat(servings)
  const valid = Number.isFinite(v) && v > 0

  const run = async (fn: () => Promise<void>) => {
    setBusy(true)
    setError('')
    try { await fn() } catch { setError("Couldn't save — try again."); setBusy(false) }
  }

  return (
    <div className="bg-card border border-amber/20 rounded-xl p-4 animate-fade-in">
      <p className="text-cream text-sm font-body font-medium mb-1">
        Cooked <span className="text-amber">{recipeName}</span> — log it to today?
      </p>
      <p className="text-faint text-xs font-body mb-3">Servings you ate:</p>
      <div className="flex items-center gap-2 mb-3">
        <input
          type="number"
          min="0.25"
          step="0.25"
          inputMode="decimal"
          value={servings}
          onChange={e => setServings(e.target.value)}
          className="input-field w-24 text-sm"
          autoFocus
        />
      </div>
      {error && <p className="text-red-400 text-xs font-body mb-2">{error}</p>}
      <div className="flex gap-2">
        <button
          onClick={() => valid && run(() => onConfirm(v))}
          disabled={!valid || busy}
          className="btn-primary text-xs px-3 py-1.5 disabled:opacity-40"
        >
          {busy ? 'Saving…' : 'Log & mark cooked'}
        </button>
        <button onClick={() => run(onSkip)} disabled={busy} className="btn-ghost text-xs px-3 py-1.5">
          Just mark cooked
        </button>
      </div>
    </div>
  )
}

// Inline modal shown after marking a recipe cooked (if no existing rating)
function CookRatingModal({
  recipeName,
  onSave,
  onSkip,
  saving,
  refreshPending,
  error,
}: {
  recipeName: string
  onSave: (rating: number, note: string) => void
  onSkip: () => void
  saving: boolean
  refreshPending: boolean
  error: string
}) {
  const [rating, setRating] = useState(0)
  const [note, setNote] = useState('')

  return (
    <div className="bg-card border border-amber/20 rounded-xl p-4 animate-fade-in">
      <p className="text-cream text-sm font-body font-medium mb-3">
        How was <span className="text-amber">{recipeName}</span>?
      </p>
      <div className="mb-3">
        <StarRating value={rating} onChange={saving || refreshPending ? undefined : setRating} />
      </div>
      <textarea
        value={note}
        disabled={saving || refreshPending}
        onChange={e => setNote(e.target.value)}
        placeholder="Any notes? (optional)"
        rows={2}
        className="input-field resize-none text-sm mb-3"
      />
      <div className="flex gap-2">
        <button
          onClick={() => onSave(rating, note)}
          disabled={rating === 0 || saving}
          className="btn-primary text-xs px-3 py-1.5 disabled:opacity-40"
        >
          {refreshPending ? 'Retry refresh' : 'Save'}
        </button>
        <button onClick={onSkip} disabled={saving} className="btn-ghost text-xs px-3 py-1.5">
          Skip
        </button>
      </div>
      {error && <p role="alert" className="text-red-400 text-xs font-body mt-2">{error}</p>}
    </div>
  )
}

function CenteredOverlay({ children, onClose, label }: {
  children: ReactNode; onClose: () => void; label: string
}) {
  const dialog = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const node = dialog.current!
    if (node.showModal) node.showModal()
    else node.open = true
    return () => node.close?.()
  }, [])
  return (
    <dialog ref={dialog} aria-label={label} className="plan-prompt"
      onCancel={event => { event.preventDefault(); onClose() }}
      onClick={event => { if (event.target === event.currentTarget) onClose() }}>
      {children}
    </dialog>
  )
}

function linkedWeek() {
  if (typeof window === 'undefined') return null
  const values = new URLSearchParams(window.location.search).getAll('week')
  return values.length === 1 && normalizeRememberedWeekID(values[0]) === values[0] ? values[0] : null
}

export default function PlanPage() {
  const { user } = useAuth()
  // A client navigation can render while location still describes the previous page.
  // Resolve the incoming Monday only after the router has committed its URL.
  const [ready, setReady] = useState(false)
  useLayoutEffect(() => { setReady(true) }, [])
  if (!ready) return <div role="status">Loading meal plan…</div>
  if (!user) return <SignInPrompt title="Meal Planning" message="Sign in to plan your meals for the week and keep everything in sync across devices." />
  return <WeekSelection key={rebuildSessionKey(user)} uid={user.uid} />
}

function WeekSelection({ uid }: { uid: string }) {
  const [initial] = useState(() => {
    const week = linkedWeek()
    if (week) return week
    try { return normalizeRememberedWeekID(sessionStorage.getItem('mea_plan_last_week')) } catch { return null }
  })
  const [weekID, setWeekID] = useState(() => initial ?? weekIDFromDate(new Date()))
  const manual = useRef(false)

  function selectWeek(week: string) {
    if (normalizeRememberedWeekID(week) !== week) return
    manual.current = true
    const url = new URL(window.location.href)
    url.searchParams.set('week', week)
    url.hash = ''
    history.pushState(null, '', url)
    setWeekID(week)
  }

  useLayoutEffect(() => {
    function restore() {
      if (location.pathname !== '/plan') return
      manual.current = true
      setWeekID(linkedWeek() ?? initial ?? weekIDFromDate(new Date()))
    }
    window.addEventListener('popstate', restore)
    return () => window.removeEventListener('popstate', restore)
  }, [initial])

  useEffect(() => {
    if (initial || manual.current) return
    let active = true
    const current = weekIDFromDate(new Date())
    const next = addWeeks(current, 1)
    Promise.all([getWeekPlan(uid, current), getWeekPlan(uid, next)])
      .then(([cur, nxt]) => {
        if (active && !manual.current && !cur?.plannedRecipeIDs?.length && nxt?.plannedRecipeIDs?.length) {
          setWeekID(next)
        }
      })
      .catch(error => console.error('Default week check failed:', error))
    return () => { active = false }
  }, [initial, uid])

  useEffect(() => {
    try { sessionStorage.setItem('mea_plan_last_week', weekID) } catch {}
    // Pin the entry even for an automatic selection, so Back survives a later
    // change to session memory in Discover or on another plan visit.
    if (!manual.current && location.pathname === '/plan' && linkedWeek() !== weekID) {
      const url = new URL(location.href)
      url.searchParams.set('week', weekID)
      history.replaceState(null, '', url)
    }
  }, [weekID])

  const [today, setToday] = useState(() => localDateISO(new Date()))
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>
    const check = () => {
      clearTimeout(timer)
      const now = new Date()
      setToday(localDateISO(now))
      const midnight = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1)
      timer = setTimeout(check, midnight.getTime() - now.getTime())
    }
    check()
    document.addEventListener('visibilitychange', check)
    window.addEventListener('focus', check)
    window.addEventListener('pageshow', check)
    return () => {
      clearTimeout(timer)
      document.removeEventListener('visibilitychange', check)
      window.removeEventListener('focus', check)
      window.removeEventListener('pageshow', check)
    }
  }, [])

  const range = formatWeekLabel(weekID)
  const crossesYear = getWeekDates(weekID)[6].slice(0, 4) !== weekID.slice(0, 4)
  const currentWeek = weekIDFromDate(new Date(today + 'T12:00:00'))
  // Keep the navigation mounted for keyboard users. Retire the week's dialogs and reads together.
  return (
    <div className="plan-page"><div className="plan-page-inner">
      <header className="plan-header">
        <h1>Meal plan</h1>
        <Link href="/grocery" className="plan-review"><ShoppingCart size={18} /> Review groceries</Link>
      </header>
      <div className="plan-week-nav">
        <button onClick={() => selectWeek(addWeeks(weekID, -1))} aria-label="Previous week"><ChevronLeft size={21} /></button>
        <strong><span>{range}</span>{!crossesYear && ', ' + weekID.slice(0, 4)}</strong>
        <button onClick={() => selectWeek(addWeeks(weekID, 1))} aria-label="Next week"><ChevronRight size={21} /></button>
        <button className="plan-today" disabled={weekID === currentWeek} onClick={() => selectWeek(weekIDFromDate(new Date()))}>This week</button>
      </div>
      <SelectedWeek key={weekID} weekID={weekID} today={today} />
    </div></div>
  )
}

function SelectedWeek({ weekID, today }: { weekID: string; today: string }) {
  const { user } = useAuth()
  const uid = user?.uid
  const {
    recipes: allRecipes,
    recipesLoading: loadingRecipes,
    recipesError,
    metas,
    metasError, metasLoading,
    cookingHistoryError,
    refetchRecipes,
    refetchMetas,
    refetchCookingHistory,
  } = useAppData()
  
  const recipes = useMemo(() => {
    const map: Record<string, Recipe> = {}
    allRecipes.forEach(r => { map[r.id] = r })
    return map
  }, [allRecipes])

  const [planState, setPlanState] = useState<WeekScopedState<WeekPlan | null> | null>(null)
  const [addingToGrocery, setAddingToGrocery] = useState<string | null>(null)
  // Batch 5.2: tapping a tile opens this action sheet (replaces the inline action row
  // + the per-tile day/week dropdowns).
  const [sheetFor, setSheetFor] = useState<string | null>(null)
  const sheetRef = useRef<HTMLDivElement>(null)
  const sheetOpenerRef = useRef<HTMLElement | null>(null)
  useEffect(() => {
    if (!sheetFor) return
    const sheet = sheetRef.current
    sheet?.querySelector<HTMLButtonElement>('[data-sheet-close]')?.focus()
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') { event.preventDefault(); setSheetFor(null); return }
      if (event.key !== 'Tab' || !sheet) return
      const items = Array.from(sheet.querySelectorAll<HTMLElement>('a[href], button:not([disabled]), input:not([disabled])'))
      if (!items.length) return
      if (event.shiftKey && document.activeElement === items[0]) { event.preventDefault(); items[items.length - 1].focus() }
      else if (!event.shiftKey && document.activeElement === items[items.length - 1]) { event.preventDefault(); items[0].focus() }
    }
    document.addEventListener('keydown', onKeyDown)
    return () => { document.removeEventListener('keydown', onKeyDown); sheetOpenerRef.current?.focus() }
  }, [sheetFor])
  const [ratingPromptFor, setRatingPromptFor] = useState<string | null>(null)
  const [ratingReadbackPending, setRatingReadbackPending] = useState<string | null>(null)
  const [savingRating, setSavingRating] = useState(false)
  const ratingOwnerRef = useRef(uid)
  useLayoutEffect(() => {
    ratingOwnerRef.current = uid
    return () => { ratingOwnerRef.current = undefined }
  }, [uid])
  useEffect(() => {
    setRatingPromptFor(null)
    setRatingReadbackPending(null)
    setSavingRating(false)
  }, [uid])
  const [servingsPromptFor, setServingsPromptFor] = useState<string | null>(null)
  const [context, setReview] = useState<ReviewContext | null>(null)
  const attempt = useRef<symbol | null>(null)
  const returnFocus = useRef(false)
  const rebuildButton = useRef<HTMLButtonElement>(null)
  const cancelButton = useRef<HTMLButtonElement>(null)
  const busy = useRef(false)
  const [rebuilding, setRebuilding] = useState(false)
  const [rebuildError, setRebuildError] = useState('')
  const rebuildAlert = useRef<HTMLParagraphElement>(null)
  const [rebuildDone, setRebuildDone] = useState(false)
  const [friendPlansState, setFriendPlansState] = useState<WeekScopedState<SharedPlanEntry[]> | null>(null)
  const [addedFriendRecipe, setAddedFriendRecipe] = useState<string | null>(null)
  const [addedToGrocery, setAddedToGrocery] = useState<string | null>(null)
  const [bulkAddingGrocery, setBulkAddingGrocery] = useState(false)
  const [bulkAddResult, setBulkAddResult] = useState<string | null>(null)
  const [confirmRemoveFor, setConfirmRemoveFor] = useState<string | null>(null)
  // Batch 6 — push this week's planned days to Google Calendar (manual button only).
  const [showCalendarPush, setShowCalendarPush] = useState(false)
  const [pushTime, setPushTime] = useState('18:30') // default 6:30 PM local, re-defaults each open
  const [pushing, setPushing] = useState(false)
  const [pushResult, setPushResult] = useState<string | null>(null) // success/partial summary toast
  const [pushError, setPushError] = useState<string | null>(null)   // total-failure error, shown in the modal
  const [draggingId, setDraggingId] = useState<string | null>(null)
  const [dragOverKey, setDragOverKey] = useState<string | null>(null)
  const [planActionError, setPlanActionError] = useState('')
  const [sharedPublishError, setSharedPublishError] = useState('')
  const [publishedPlanState, setPublishedPlanState] = useState<WeekScopedState<SharedPlanEntry | null> | null>(null)
  const [sharingPlan, setSharingPlan] = useState(false)
  const [planSubscriptionAttempt, setPlanSubscriptionAttempt] = useState(0)
  const [friendPlansSubscriptionAttempt, setFriendPlansSubscriptionAttempt] = useState(0)
  const [sharedStatusSubscriptionAttempt, setSharedStatusSubscriptionAttempt] = useState(0)
  // Match at render time: an effect cleanup alone cannot hide old data on the
  // first render with a new owner/week. Null state means no snapshot yet.
  const currentPlanState = planState && planState.uid === uid && planState.weekID === weekID &&
    planState.attempt === planSubscriptionAttempt ? planState : null
  const plan = currentPlanState?.data ?? null
  const planLoading = Boolean(uid && !currentPlanState)
  const planSubscriptionError = currentPlanState?.error || ''
  const currentPublishedState = publishedPlanState && publishedPlanState.uid === uid && publishedPlanState.weekID === weekID &&
    publishedPlanState.attempt === sharedStatusSubscriptionAttempt ? publishedPlanState : null
  const publishedPlan = currentPublishedState?.data ?? null
  const sharedStatusError = currentPublishedState?.error || ''
  const currentFriendsState = friendPlansState && friendPlansState.uid === uid && friendPlansState.weekID === weekID &&
    friendPlansState.attempt === friendPlansSubscriptionAttempt ? friendPlansState : null
  const friendPlans = currentFriendsState?.data ?? []
  const friendPlansSubscriptionError = currentFriendsState?.error || ''

  // Auto-clear remove confirm after 3 seconds
  useEffect(() => {
    if (!confirmRemoveFor) return
    const timer = setTimeout(() => setConfirmRemoveFor(null), 3000)
    return () => clearTimeout(timer)
  }, [confirmRemoveFor])


  // Subscribe to week plan
  useEffect(() => {
    if (!uid) { setPlanState(null); return }
    let active = true
    const scope = { uid, weekID, attempt: planSubscriptionAttempt }
    setPlanState(null)
    const unsub = subscribeWeekPlan(uid, weekID, nextPlan => {
      if (active) setPlanState({ ...scope, data: nextPlan, error: '' })
    }, error => {
      if (active) setPlanState(previous => ({
        ...scope, data: previous?.data ?? null,
        error: error.message || 'The meal plan stopped updating',
      }))
    })
    return () => { active = false; unsub() }
  }, [uid, weekID, planSubscriptionAttempt])


  // The owner's public mirror is persistence-backed and changes only through the
  // explicit publish/update/unpublish controls below. Private plan edits stay private.
  useEffect(() => {
    if (!uid) { setPublishedPlanState(null); return }
    let active = true
    const scope = { uid, weekID, attempt: sharedStatusSubscriptionAttempt }
    setPublishedPlanState(null)
    const unsub = subscribeSharedPlanPublication(uid, weekID, nextPlan => {
      if (active) setPublishedPlanState({ ...scope, data: nextPlan, error: '' })
    }, error => {
      if (active) setPublishedPlanState(previous => ({
        ...scope, data: previous?.data ?? null,
        error: error.message || 'Shared-plan status stopped updating',
      }))
    })
    return () => { active = false; unsub() }
  }, [uid, weekID, sharedStatusSubscriptionAttempt])

  // Subscribe to friends' shared plans
  useEffect(() => {
    if (!uid) { setFriendPlansState(null); return }
    let active = true
    const scope = { uid, weekID, attempt: friendPlansSubscriptionAttempt }
    setFriendPlansState(null)
    const unsub = subscribeSharedWeekPlans(weekID, uid, nextPlans => {
      if (active) setFriendPlansState({ ...scope, data: nextPlans, error: '' })
    }, error => {
      if (active) setFriendPlansState(previous => ({
        ...scope, data: previous?.data ?? [],
        error: error.message || 'Friends’ plans stopped updating',
      }))
    })
    return () => { active = false; unsub() }
  }, [uid, weekID, friendPlansSubscriptionAttempt])

  const handleAddFriendRecipe = async (recipeID: string) => {
    if (!user) return
    const recipe = recipes[recipeID]
    setPlanActionError('')
    try {
      await addRecipeToWeekPlan(user.uid, weekID, recipeID, resolveRecipeRole(recipe && {
        ...recipe,
        category: metas[recipeID]?.overrides?.category ?? recipe.category,
      }))
      await refetchCookingHistory()
      setAddedFriendRecipe(recipeID)
      setTimeout(() => setAddedFriendRecipe(null), 1500)
    } catch {
      setPlanActionError('Couldn’t add that recipe to your plan — try again.')
    }
  }

  // ─── Derived plan state (day + role aware) ────────────────────────────────
  const weekDates = getWeekDates(weekID)
  const weekDateSet = new Set(weekDates)
  // Read-time adapter: legacy string entries normalize to Unscheduled + a role
  // derived from the recipe's category; object entries keep their stored day/role.
  const plannedEntries = normalizePlanned(
    plan?.plannedRecipeIDs,
    id => metas[id]?.overrides?.category ?? recipes[id]?.category,
  )
  const cookedSet = new Set(plan?.cookedRecipeIDs || [])
  const plannedIDList = plannedRecipeIDList(plan?.plannedRecipeIDs)
  const publishedIDList = publishedPlan?.plannedRecipeIDs || []
  const sharedPlanChanged = Boolean(publishedPlan) && (
    plannedIDList.length !== publishedIDList.length ||
    plannedIDList.some((id, index) => id !== publishedIDList[index])
  )
  const uncookedEntries = plannedEntries.filter(e => !cookedSet.has(e.recipeID))

  const handlePublishSharedPlan = async () => {
    if (!user || !plan || plannedIDList.length === 0) return
    setSharingPlan(true)
    setSharedPublishError('')
    try {
      await publishSharedPlan(
        user.uid,
        user.displayName || user.email || 'Anonymous',
        user.photoURL || '',
        weekID,
        plan.plannedRecipeIDs || [],
      )
    } catch (error) {
      console.error('Failed to publish shared plan:', error)
      setSharedPublishError('Your private plan is saved, but publishing its shared snapshot failed. Try again.')
    } finally {
      setSharingPlan(false)
    }
  }

  const handleUnpublishSharedPlan = async () => {
    if (!user || !publishedPlan) return
    setSharingPlan(true)
    setSharedPublishError('')
    try {
      await unpublishSharedPlan(user.uid, weekID)
    } catch (error) {
      console.error('Failed to unpublish shared plan:', error)
      setSharedPublishError('The shared snapshot is still published. Try unpublishing again.')
    } finally {
      setSharingPlan(false)
    }
  }

  // Mains before sides within a day for readability.
  const sortByRole = (a: PlannedEntry, b: PlannedEntry) =>
    (a.role === 'main' ? 0 : 1) - (b.role === 'main' ? 0 : 1)
  const dayBuckets = weekDates.map(date => ({
    date,
    entries: plannedEntries.filter(e => e.day === date).sort(sortByRole),
  }))
  const mainDays = dayBuckets.filter(bucket => bucket.entries.some(entry => entry.role === 'main')).length
  const currentWeek = weekDateSet.has(today)
  // Anything without a day (or a stale day outside this week) → Unscheduled.
  const unscheduledEntries = plannedEntries
    .filter(e => !e.day || !weekDateSet.has(e.day))
    .sort(sortByRole)

  // Surrounding weeks for move dropdown (2 before, 2 after)
  const surroundingWeeks = [-2, -1, 1, 2].map(delta => addWeeks(weekID, delta))
    .filter(week => normalizeRememberedWeekID(week) === week && week !== weekID)
    .map(weekID => ({ weekID, label: formatWeekLabel(weekID) }))

  // ─── Calendar push (Batch 6) ──────────────────────────────────────────────
  // Group ALL day-assigned planned entries (cooked included — a cooked meal still
  // happened that day, so re-push must not delete its event) by day; mains before
  // sides. Unscheduled (day=null / out-of-week) entries are never pushed.
  const calendarDays = weekDates
    .map(date => ({ date, entries: plannedEntries.filter(e => e.day === date).sort(sortByRole) }))
    .filter(d => d.entries.length > 0)
  const storedEventIds: Record<string, string> = plan?.calendarEventIds || {}
  // Counts for the confirm step.
  const calCreateCount = calendarDays.filter(d => !storedEventIds[d.date]).length
  const calUpdateCount = calendarDays.filter(d => !!storedEventIds[d.date]).length
  const calRemoveCount = Object.keys(storedEventIds).filter(day => !calendarDays.some(d => d.date === day)).length
  const calTotal = calCreateCount + calUpdateCount + calRemoveCount
  // Show the button when there's something to push OR stored events to clean up.
  const hasCalendarWork = calTotal > 0

  const maybePromptRating = (recipeID: string) => {
    if (!metas[recipeID]?.rating) setRatingPromptFor(recipeID)
  }

  const handleMarkCooked = async (recipeID: string, isCooked: boolean) => {
    if (!user) return
    setPlanActionError('')
    try {
      if (!isCooked) {
        await undoCookEvent(user.uid, { recipeId: recipeID, weekID })
        await refetchCookingHistory()
        return
      }
      // Tick: if a cook-event was already logged today (e.g. via Cooking Mode),
      // only update the plan — never create a duplicate log entry.
      const existing = await getTodayCookEventForRecipe(user.uid, recipeID)
      if (existing) {
        await markRecipeCooked(user.uid, weekID, recipeID, true)
        maybePromptRating(recipeID)
        return
      }
      // Otherwise capture servings eaten first; the write happens on confirm.
      setServingsPromptFor(recipeID)
    } catch {
      setPlanActionError('Couldn’t update the cooked status — try again.')
    }
  }

  const handleServingsConfirm = async (recipeID: string, servingsEaten: number) => {
    if (!user) return
    setPlanActionError('')
    try {
      // Shared cooked-capture pathway (same as Cooking Mode): plan + one log entry.
      await logCookEvent(user.uid, {
        recipeId: recipeID,
        recipeName: recipes[recipeID]?.title || recipeID,
        // Override-aware: log the per-serving macros this user actually sees.
        perServing: perServingForViewer(recipes[recipeID]?.nutrition, metas[recipeID]?.overrides?.servings),
        servingsEaten,
        weekID,
        role: resolveRecipeRole(recipes[recipeID] && {
          ...recipes[recipeID],
          category: metas[recipeID]?.overrides?.category ?? recipes[recipeID]?.category,
        }),
      })
      await refetchCookingHistory()
      setServingsPromptFor(null)
      maybePromptRating(recipeID)
    } catch (error) {
      setPlanActionError('Couldn’t log the cooked servings — try again.')
      throw error
    }
  }

  const handleServingsSkip = async (recipeID: string) => {
    if (!user) return
    setPlanActionError('')
    try {
      await markRecipeCooked(user.uid, weekID, recipeID, true)
      await refetchCookingHistory()
      setServingsPromptFor(null)
      maybePromptRating(recipeID)
    } catch (error) {
      setPlanActionError('Couldn’t mark this recipe cooked — try again.')
      throw error
    }
  }

  const handleRatingSave = async (recipeID: string, rating: number, note: string) => {
    if (!user || savingRating) return
    setPlanActionError('')
    setSavingRating(true)
    let persisted = ratingReadbackPending === recipeID
    try {
      if (!persisted) {
        const data: Partial<RecipeMeta> = { rating }
        if (note.trim()) data.note = note
        await saveRecipeMeta(user.uid, recipeID, data)
        persisted = true
        if (ratingOwnerRef.current !== uid) return
        setRatingReadbackPending(recipeID)
      }
      await refetchMetas()
      if (ratingOwnerRef.current !== uid) return
      setRatingReadbackPending(null)
      setRatingPromptFor(null)
    } catch {
      if (ratingOwnerRef.current !== uid) return
      setPlanActionError(persisted
        ? 'Rating saved, but couldn’t refresh the latest recipe data. Retry the refresh.'
        : 'Couldn’t save your rating — try again.')
    } finally {
      if (ratingOwnerRef.current === uid) setSavingRating(false)
    }
  }

  const handleRatingSkip = () => {
    if (savingRating) return
    setRatingReadbackPending(null)
    setRatingPromptFor(null)
  }

  const handleRemove = async (recipeID: string) => {
    if (!user) return
    setPlanActionError('')
    try {
      await removeRecipeFromWeekPlan(user.uid, weekID, recipeID)
      await refetchCookingHistory()
    } catch {
      setPlanActionError('Couldn’t remove that recipe from the plan — try again.')
    }
  }

  const handleMoveToWeek = async (recipeID: string, targetWeekID: string, role: PlannedRole) => {
    if (!user) return
    setSheetFor(null)
    setPlanActionError('')
    try {
      await moveRecipeToWeek(user.uid, weekID, targetWeekID, recipeID, role)
      await refetchCookingHistory()
    } catch {
      setPlanActionError('Couldn’t move that recipe to another week — try again.')
    }
  }

  // Assign (or clear) a planned entry's day. Passes the entry's current role so a
  // legacy-string upgrade keeps the role the user is looking at. Closes the sheet.
  const handleAssignDay = async (entry: PlannedEntry, day: string | null) => {
    if (!user) return
    setSheetFor(null)
    setPlanActionError('')
    try {
      await assignRecipeToDay(user.uid, weekID, entry.recipeID, day, entry.role)
      await refetchCookingHistory()
    } catch {
      setPlanActionError('Couldn’t assign that recipe to a day — try again.')
    }
  }

  // Manual main/side override (persists on the entry; re-derivation won't clobber it).
  const handleToggleRole = async (entry: PlannedEntry) => {
    if (!user) return
    setPlanActionError('')
    try {
      await setPlannedRecipeRole(user.uid, weekID, entry.recipeID, entry.role === 'main' ? 'side' : 'main')
      await refetchCookingHistory()
    } catch {
      setPlanActionError('Couldn’t change that recipe’s role — try again.')
    }
  }

  // Drop a dragged tile onto a day (or null = Unscheduled) — same write path as the
  // tap day-picker, so drag and tap stay one system. Carries the entry's role over.
  const handleDropOnDay = async (day: string | null) => {
    const id = draggingId
    setDragOverKey(null)
    setDraggingId(null)
    if (!user || !id) return
    const role = plannedEntries.find(e => e.recipeID === id)?.role
    if (!role) return
    setPlanActionError('')
    try {
      await assignRecipeToDay(user.uid, weekID, id, day, role)
      await refetchCookingHistory()
    } catch {
      setPlanActionError('Couldn’t move that recipe to the selected day — try again.')
    }
  }

  const handleAddToGrocery = async (recipeID: string) => {
    if (!user) return
    const recipe = recipes[recipeID]
    if (!recipe) {
      console.warn('Recipe not found for ID:', recipeID)
      return
    }
    setAddingToGrocery(recipeID)
    setPlanActionError('')
    try {
      const effectiveContent = metas[recipeID]?.overrides?.content || recipe.content
      const { ingredients } = parseRecipeContent(effectiveContent)
      if (!ingredients.length) {
        console.warn('No ingredients parsed for recipe:', recipe.title)
      }
      await addRecipeIngredientsToGrocery(user.uid, recipeID, ingredients)
      setAddedToGrocery(recipeID)
      setTimeout(() => setAddedToGrocery(null), 2000)
    } catch (e) {
      console.error('Failed to add ingredients to grocery:', e)
      setPlanActionError('Couldn’t add those ingredients to grocery — try again.')
    } finally {
      setAddingToGrocery(null)
    }
  }

  const catalog = { recipes: allRecipes, metas, metasError, metasLoading }
  const latest = useRef({ catalog, plan, planSubscriptionError })
  useLayoutEffect(() => { latest.current = { catalog, plan, planSubscriptionError } })
  useLayoutEffect(() => () => { attempt.current = null }, [user, weekID])
  useLayoutEffect(() => {
    if (context) cancelButton.current?.focus()
    else if (returnFocus.current && !rebuilding && !loadingRecipes && !metasLoading) {
      rebuildButton.current?.focus()
      rebuildAlert.current?.scrollIntoView?.({ block: 'center', behavior: 'instant' })
      returnFocus.current = false
    }
  }, [context, rebuilding, loadingRecipes, metasLoading])
  useEffect(() => {
    if (!rebuildDone) return
    const timer = setTimeout(() => setRebuildDone(false), 2000)
    return () => clearTimeout(timer)
  }, [rebuildDone])

  const review = context?.review
  const changed = context && (planSubscriptionError || planKey(plan) !== planKey(context.review.plan) ||
    context.localMonday !== localMonday(new Date()) || !matchesReview(context, catalog))

  function cancelReview() {
    attempt.current = null
    returnFocus.current = true
    setReview(null)
  }

  async function handleRebuildGrocery() {
    if (!user || busy.current || rebuildDone || (!plan && !review)) return
    const token = context?.attempt ?? Symbol()
    if (review && token !== attempt.current) return
    attempt.current = token
    const owns = () => attempt.current === token && auth.currentUser === user && location.pathname === '/plan' &&
      linkedWeek() === weekID
    if (!owns()) return
    const expected = planKey(review ? review.plan : plan)
    const assertCurrent = () => {
      const current = latest.current
      if (!owns() || current.planSubscriptionError || planKey(current.plan) !== expected) throw new RebuildConflict('plan')
      if (context && context.localMonday !== localMonday(new Date())) throw new RebuildConflict('plan')
      if (context && !matchesReview(context, current.catalog)) throw new RebuildConflict('recipe')
    }
    busy.current = true
    setRebuilding(true)
    setRebuildError('')
    setPlanActionError('')
    try {
      assertCurrent()
      if (!review) {
        const items = await readRebuildItems(user.uid)
        assertCurrent()
        const next = await reviewRebuild('plan', user.uid, weekID, plan, items, catalog, getRecipeById, token)
        assertCurrent()
        if (next.review.recipes.includes(null) || !matchesReview(next, latest.current.catalog)) {
          throw new RebuildConflict('recipe')
        }
        setReview(next)
      } else {
        setReview(null)
        returnFocus.current = true
        await rebuildGroceryFromPlan(review, { assertCurrent })
        if (owns()) setRebuildDone(true)
      }
    } catch (error) {
      if (!owns()) return
      returnFocus.current = true
      setReview(null)
      setRebuildError(rebuildFailure(error))
      if (error instanceof RebuildConflict && error.input === 'recipe') {
        invalidateRecipeCache()
        void refetchRecipes()
        void refetchMetas().catch(() => {})
      }
    } finally {
      busy.current = false
      if (owns()) setRebuilding(false)
    }
  }

  const handleBulkAddToGrocery = async () => {
    if (!user) return
    setBulkAddingGrocery(true)
    setBulkAddResult(null)
    setPlanActionError('')
    let addedCount = 0
    try {
      for (const entry of uncookedEntries) {
        const recipe = recipes[entry.recipeID]
        if (!recipe) continue
        const effectiveContent = metas[entry.recipeID]?.overrides?.content || recipe.content
        const { ingredients } = parseRecipeContent(effectiveContent)
        await addRecipeIngredientsToGrocery(user.uid, entry.recipeID, ingredients)
        addedCount++
      }
      setBulkAddResult(addedCount > 0 ? `Done! ${addedCount} added` : 'Already up to date')
      setTimeout(() => setBulkAddResult(null), 2000)
    } catch (e) {
      console.error('Bulk add to grocery error:', e)
      setBulkAddResult(null)
      setPlanActionError(`Couldn’t finish adding ingredients. ${addedCount} ${addedCount === 1 ? 'recipe was' : 'recipes were'} added before the error; check your grocery list before retrying.`)
    } finally {
      setBulkAddingGrocery(false)
    }
  }

  // ─── Calendar push handlers (Batch 6) ─────────────────────────────────────
  // Title + grouped description for one day's event. Headliner = the day's first main,
  // or first side if no mains. Description groups main-then-side, each line
  // "Name — <recipe URL>"; a group header appears only when that group is non-empty.
  const buildDayEvent = (entries: PlannedEntry[]) => {
    const named: { role: PlannedRole; recipe: Recipe }[] = []
    for (const e of entries) {
      const recipe = recipes[e.recipeID]
      if (recipe) named.push({ role: e.role, recipe })
    }
    const mains = named.filter(x => x.role === 'main')
    const sides = named.filter(x => x.role === 'side')
    const headliner = (mains[0] || sides[0])?.recipe
    const title = `🍽 Dinner: ${headliner?.title ?? 'Planned meals'}`
    const lines: string[] = []
    if (mains.length) {
      lines.push('Mains')
      mains.forEach(x => lines.push(`${x.recipe.title} — ${recipeUrl(x.recipe.id)}`))
    }
    if (sides.length) {
      lines.push('Sides')
      sides.forEach(x => lines.push(`${x.recipe.title} — ${recipeUrl(x.recipe.id)}`))
    }
    return { title, description: lines.join('\n') }
  }

  // Local YYYY-MM-DDTHH:MM:SS (no offset) — Google applies the supplied timeZone.
  const fmtLocalDateTime = (d: Date) => {
    const p = (n: number) => String(n).padStart(2, '0')
    return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}:00`
  }

  const buildCalendarOperations = (): CalendarOp[] => {
    const timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone
    const ops: CalendarOp[] = []
    for (const { date, entries } of calendarDays) {
      const { title, description } = buildDayEvent(entries)
      const start = new Date(`${date}T${pushTime}:00`)
      const end = new Date(start.getTime() + 60 * 60 * 1000) // 60-minute duration
      const startISO = fmtLocalDateTime(start)
      const endISO = fmtLocalDateTime(end)
      const existing = storedEventIds[date]
      if (existing) ops.push({ day: date, op: 'update', eventId: existing, title, description, startISO, endISO, timeZone })
      else ops.push({ day: date, op: 'create', title, description, startISO, endISO, timeZone })
    }
    // Emptied days: a stored id whose day no longer has recipes → delete it + drop key.
    for (const day of Object.keys(storedEventIds)) {
      if (!calendarDays.some(d => d.date === day)) {
        ops.push({ day, op: 'delete', eventId: storedEventIds[day] })
      }
    }
    return ops
  }

  const handleCalendarPush = async () => {
    if (!user || !plan) return
    setPushing(true)
    setPushError(null)
    setPushResult(null)
    try {
      const results = await runCalendarPush(weekID, buildCalendarOperations())
      // Start the next map from the prior one so partial failures keep prior truth: a
      // failed create is never added; a failed update/delete keeps its old id (the event
      // still exists on Google), so we never claim a missing event nor orphan a real one.
      const prev = plan.calendarEventIds || {}
      const next: Record<string, string> = { ...prev }
      let created = 0, updated = 0, removed = 0
      const failedDays: string[] = []
      for (const r of results) {
        if (!r.ok) { failedDays.push(r.day); continue }
        if (r.op === 'delete') { delete next[r.day]; removed++ }
        else if (r.eventId) {
          if (prev[r.day]) updated++; else created++
          next[r.day] = r.eventId
        }
      }
      await saveCalendarEventIds(user.uid, weekID, next)
      await refetchCookingHistory()
      const parts = [`Created ${created}`, `Updated ${updated}`]
      if (removed) parts.push(`Removed ${removed}`)
      let summary = parts.join(' · ')
      if (failedDays.length) {
        const labels = failedDays
          .map(d => new Date(d + 'T12:00:00').toLocaleDateString('en-US', { weekday: 'short' }))
          .join(', ')
        summary += ` · Failed: ${labels}`
      }
      setShowCalendarPush(false)
      setPushResult(summary)
      setTimeout(() => setPushResult(null), 6000)
    } catch (e: any) {
      console.error('Calendar push error:', e)
      const cancelled = e?.code === 'auth/popup-closed-by-user' ||
        e?.code === 'auth/cancelled-popup-request' ||
        /popup/i.test(e?.message || '')
      setPushError(cancelled
        ? 'Calendar access was cancelled.'
        : 'Calendar may be updated, but saving its sync status failed. Retry safely to reconcile it.')
    } finally {
      setPushing(false)
    }
  }

  // The shortcut and the sheet trigger are independent controls.
  const renderPlannedCard = (entry: PlannedEntry) => {
    const id = entry.recipeID
    const recipe = recipes[id]
    const isCooked = cookedSet.has(id)
    const overrides = metas[id]?.overrides
    const sharedTitle = recipe?.title || 'Recipe unavailable'
    const title = (recipe && overrides?.title) || sharedTitle
    const cuisine = overrides?.cuisine || recipe?.cuisine
    const content = recipe && !metasLoading && currentWeek && !isCooked
      ? parseRecipeContent(overrides?.content || recipe.content) : null
    const canStart = content && (content.ingredients.length > 0 || content.instructions?.length > 0)
    const open = (element: HTMLElement) => { sheetOpenerRef.current = element; setPlanActionError(''); setSheetFor(id) }
    return (
      <div key={id} className="plan-row">
        <div draggable
          onDragStart={e => { setDraggingId(id); e.dataTransfer.effectAllowed = 'move'; try { e.dataTransfer.setData('text/plain', id) } catch {} }}
          onDragEnd={() => { setDraggingId(null); setDragOverKey(null) }}
          onClick={e => open(e.currentTarget)}
          onKeyDown={e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); open(e.currentTarget) } }}
          role="button" tabIndex={0}
          aria-label={`${title}${isCooked ? ' — Cooked' : ''} — open actions`}
          className={`plan-meal ${isCooked ? 'is-cooked' : ''} ${draggingId === id ? 'opacity-50' : ''}`}>
          <RecipeImage src={overrides?.imageURL || recipe?.imageURL} alt=""
            category={overrides?.category ?? recipe?.category} recipeID={id}
            className="plan-meal-image" emojiClassName="text-2xl" />
          <div className="plan-meal-copy">
            <p className="plan-meal-title">{title}</p>
            <p className="plan-meal-meta">{entry.role === 'main' ? 'Main' : 'Side'}{cuisine ? ` · ${cuisine}` : ''}</p>
            {isCooked && <p className="plan-meal-cooked"><Check size={15} aria-hidden="true" /> Cooked</p>}
          </div>
          <Ellipsis size={19} aria-hidden="true" />
        </div>
        {canStart && <Link className="plan-start" href={`/recipes/${id}#cook`} aria-label={`Start cooking ${title}`}>
          <ChefHat size={20} aria-hidden="true" />
        </Link>}
      </div>
    )
  }

  const addMealLink = (day: string | null) => (
    <Link href={`/recipes?week=${weekID}&day=${day ?? 'unscheduled'}`} aria-label={day ? `Add meal for ${new Date(day + 'T12:00:00').toLocaleDateString('en-US', { weekday: 'long', month: 'short', day: 'numeric' })}` : 'Add meal to Unscheduled'} className="plan-add-meal" title="Browse recipes to add to a week">
      <Plus size={18} /> Add meal
    </Link>
  )

  // The planned entry / recipe whose action sheet is open (Batch 5.2).
  const sheetEntry = sheetFor ? (plannedEntries.find(e => e.recipeID === sheetFor) || null) : null
  const sheetRecipe = sheetEntry ? recipes[sheetEntry.recipeID] : null
  const agendaReady = !planLoading && !loadingRecipes && !planSubscriptionError && !recipesError && !metasError && !cookingHistoryError
  useEffect(() => {
    if (agendaReady && location.hash === '#plan-day-' + today) {
      document.getElementById('plan-day-' + today)?.scrollIntoView?.({ block: 'center' })
    }
  }, [agendaReady, today])

  return (
    <>
      {/* Remove from plan confirmation modal */}
      {confirmRemoveFor && (
        <CenteredOverlay label="Remove from plan?" onClose={() => setConfirmRemoveFor(null)}>
          <div
            className="bg-surface border border-border rounded-2xl p-6 max-w-sm w-full animate-fade-in"
            onClick={e => e.stopPropagation()}
          >
            <h3 className="font-display text-2xl text-cream font-light mb-2">Remove from plan?</h3>
            <p className="text-faint text-sm font-body mb-5">
              This will remove &quot;{metas[confirmRemoveFor]?.overrides?.title || recipes[confirmRemoveFor]?.title || 'this recipe'}&quot; from your week plan.
            </p>
            <div className="flex gap-2 justify-end">
              <button onClick={() => setConfirmRemoveFor(null)} className="btn-ghost text-sm">Cancel</button>
              <button
                onClick={() => { handleRemove(confirmRemoveFor); setConfirmRemoveFor(null) }}
                className="btn-primary text-sm bg-red-500 hover:bg-red-600"
              >
                Remove
              </button>
            </div>
          </div>
        </CenteredOverlay>
      )}

      {/* Tile action sheet (Batch 5.2) — bottom sheet on mobile, centered modal on
          desktop. Mirrors the LogFoodSheet shell. Every action calls an EXISTING plan
          writer (no plan logic reimplemented). */}
      {sheetEntry && (
        <div className="fixed inset-0 z-[95] flex items-end sm:items-center justify-center sm:p-4" role="dialog" aria-modal="true" aria-labelledby="plan-sheet-title">
          <div className="absolute inset-0 bg-ink/80 backdrop-blur-sm animate-fade-in" onClick={() => setSheetFor(null)} />
          <div ref={sheetRef} className="plan-sheet relative w-full sm:max-w-md bg-surface border border-border rounded-t-3xl sm:rounded-3xl max-h-[85vh] flex flex-col overflow-hidden animate-slide-up">
            {/* Header — thumbnail + name so it's clear which tile you're acting on */}
            <div className="flex items-center gap-3 p-4 border-b border-border shrink-0">
              <RecipeImage
                src={metas[sheetEntry.recipeID]?.overrides?.imageURL || sheetRecipe?.imageURL}
                alt=""
                category={metas[sheetEntry.recipeID]?.overrides?.category ?? sheetRecipe?.category}
                recipeID={sheetEntry.recipeID}
                className="w-12 h-12 rounded-lg shrink-0"
                emojiClassName="text-xl"
              />
              <div className="flex-1 min-w-0">
                <h2 id="plan-sheet-title" className="plan-sheet-title">{metas[sheetEntry.recipeID]?.overrides?.title || sheetRecipe?.title || 'Recipe unavailable'}</h2>
                <p className="plan-sheet-subtitle">{sheetEntry.day && weekDateSet.has(sheetEntry.day) ? new Date(sheetEntry.day + 'T12:00:00').toLocaleDateString('en-US', { weekday: 'long', month: 'short', day: 'numeric' }) : 'Unscheduled'} · {sheetEntry.role === 'main' ? 'Main' : 'Side'}</p>
              </div>
              <button data-sheet-close onClick={() => setSheetFor(null)} aria-label="Close" className="w-9 h-9 rounded-full flex items-center justify-center bg-card border border-border text-faint hover:text-cream transition-all shrink-0">
                <X size={16} />
              </button>
            </div>

            <div className="overflow-y-auto p-4 space-y-4">
              {planActionError && <p role="alert" className="rounded-xl px-3 py-2 text-sm">{planActionError}</p>}
              {!sheetRecipe && <button className="btn-ghost" onClick={() => void refetchRecipes().catch(() => {})}>Retry</button>}
              {/* 1. View recipe — first, since tapping the tile no longer navigates */}
              <Link
                href={`/recipes/${sheetEntry.recipeID}`}
                className="flex items-center gap-3 w-full px-3 py-2.5 rounded-xl bg-card border border-border text-cream text-sm font-body hover:border-amber/30 transition-all"
              >
                <BookOpen size={16} className="text-amber shrink-0" /> View recipe
              </Link>

              {/* 2. Assign to day (closes the sheet) */}
              <div>
                <p className="text-faint text-[10px] font-body uppercase tracking-widest mb-2 flex items-center gap-1.5"><Calendar size={11} /> Assign to day</p>
                <div className="grid grid-cols-4 gap-1.5">
                  {weekDates.map(date => {
                    const d = new Date(date + 'T12:00:00')
                    const active = sheetEntry.day === date
                    return (
                      <button
                        key={date}
                        onClick={() => handleAssignDay(sheetEntry, date)}
                        aria-pressed={active}
                        aria-label={d.toLocaleDateString('en-US', { weekday: 'long', month: 'short', day: 'numeric' })}
                        className={`px-1 py-2 rounded-lg text-xs font-body transition-colors ${active ? 'bg-amber/15 text-amber border border-amber/30' : 'bg-card border border-border text-muted hover:text-cream'}`}
                      >
                        <span className="block">{d.toLocaleDateString('en-US', { weekday: 'short' })}</span>
                        <span className="block text-[10px] text-faint">{d.getDate()}</span>
                      </button>
                    )
                  })}
                  <button
                    onClick={() => handleAssignDay(sheetEntry, null)}
                    aria-pressed={!sheetEntry.day || !weekDateSet.has(sheetEntry.day)}
                    className={`px-1 py-2 rounded-lg text-xs font-body transition-colors ${(!sheetEntry.day || !weekDateSet.has(sheetEntry.day)) ? 'bg-amber/15 text-amber border border-amber/30' : 'bg-card border border-border text-muted hover:text-cream'}`}
                  >
                    Unscheduled
                  </button>
                </div>
              </div>

              {/* 3. Main / Side (per-week override; keeps the sheet open) */}
              <div>
                <p className="text-faint text-[10px] font-body uppercase tracking-widest mb-2">Role (this week)</p>
                <div className="inline-flex rounded-lg border border-border overflow-hidden">
                  {(['main', 'side'] as const).map(r => (
                    <button
                      key={r}
                      onClick={() => { if (sheetEntry.role !== r) handleToggleRole(sheetEntry) }}
                      aria-pressed={sheetEntry.role === r}
                      className={`px-5 py-1.5 text-xs font-body capitalize transition-colors ${sheetEntry.role === r ? 'bg-amber/15 text-amber' : 'text-faint hover:text-cream'}`}
                    >
                      {r}
                    </button>
                  ))}
                </div>
              </div>

              {/* 4. Add to grocery (keeps the sheet open, shows feedback) */}
              <button
                onClick={() => handleAddToGrocery(sheetEntry.recipeID)}
                disabled={!sheetRecipe || addingToGrocery === sheetEntry.recipeID || addedToGrocery === sheetEntry.recipeID}
                className="flex items-center gap-3 w-full px-3 py-2.5 rounded-xl bg-card border border-border text-cream text-sm font-body hover:border-amber/30 transition-all disabled:opacity-70"
              >
                {addingToGrocery === sheetEntry.recipeID
                  ? <Loader2 size={16} className="animate-spin text-amber shrink-0" />
                  : addedToGrocery === sheetEntry.recipeID
                  ? <Check size={16} className="text-green-400 shrink-0" />
                  : <ShoppingCart size={16} className="text-amber shrink-0" />}
                {addedToGrocery === sheetEntry.recipeID ? 'Added to grocery' : 'Add ingredients to grocery'}
              </button>

              {/* 5. Mark cooked (closes the sheet; the servings/rating flow takes over) */}
              <button
                disabled={!sheetRecipe && !cookedSet.has(sheetEntry.recipeID)}
                onClick={() => { const rid = sheetEntry.recipeID; setSheetFor(null); handleMarkCooked(rid, !cookedSet.has(rid)) }}
                className="flex items-center gap-3 w-full px-3 py-2.5 rounded-xl bg-card border border-border text-cream text-sm font-body hover:border-green-400/30 transition-all"
              >
                <Check size={16} className="text-green-400 shrink-0" /> {cookedSet.has(sheetEntry.recipeID) ? 'Undo cooked' : 'Mark cooked'}
              </button>

              {/* 6. Move to another week (closes the sheet) */}
              <div>
                <p className="text-faint text-[10px] font-body uppercase tracking-widest mb-2 flex items-center gap-1.5"><ArrowRightLeft size={11} /> Move to another week</p>
                <div className="grid grid-cols-2 gap-1.5">
                  {surroundingWeeks.map(w => (
                    <button
                      key={w.weekID}
                      onClick={() => handleMoveToWeek(sheetEntry.recipeID, w.weekID, sheetEntry.role)}
                      className="px-2 py-2 rounded-lg text-xs font-body bg-card border border-border text-muted hover:text-cream hover:border-amber/30 transition-colors"
                    >
                      {w.label}
                    </button>
                  ))}
                </div>
              </div>

              {/* 7. Remove — destructive, separated at the bottom (closes the sheet, opens confirm) */}
              <div className="pt-3 border-t border-border/50">
                <button
                  onClick={() => { const rid = sheetEntry.recipeID; setSheetFor(null); setConfirmRemoveFor(rid) }}
                  className="flex items-center gap-3 w-full px-3 py-2.5 rounded-xl text-red-400 text-sm font-body hover:bg-red-500/10 transition-all"
                >
                  <Trash2 size={16} className="shrink-0" /> Remove from plan
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Cooked-servings prompt (centered overlay so it reads well from any column) */}
      {servingsPromptFor && recipes[servingsPromptFor] && (
        <CenteredOverlay label="Log servings" onClose={() => setServingsPromptFor(null)}>
          <CookServingsModal
            recipeName={metas[servingsPromptFor]?.overrides?.title || recipes[servingsPromptFor].title}
            onConfirm={s => handleServingsConfirm(servingsPromptFor, s)}
            onSkip={() => handleServingsSkip(servingsPromptFor)}
          />
        </CenteredOverlay>
      )}

      {/* Post-cook rating prompt */}
      {ratingPromptFor && recipes[ratingPromptFor] && (
        <CenteredOverlay label="Rate recipe" onClose={handleRatingSkip}>
          <CookRatingModal
            recipeName={metas[ratingPromptFor]?.overrides?.title || recipes[ratingPromptFor].title}
            onSave={(r, n) => handleRatingSave(ratingPromptFor, r, n)}
            onSkip={handleRatingSkip}
            saving={savingRating}
            refreshPending={ratingReadbackPending === ratingPromptFor}
            error={planActionError}
          />
        </CenteredOverlay>
      )}

      {/* Calendar push — confirm + time step (Batch 6). Push runs only on the explicit
          "Add to Calendar" click here; nothing in plan data/effects triggers a write. */}
      {showCalendarPush && (
        <CenteredOverlay label="Add this week to Calendar" onClose={() => { if (!pushing) setShowCalendarPush(false) }}>
          <div className="bg-surface border border-amber/20 rounded-2xl p-6 animate-fade-in">
            <h3 className="font-display text-2xl text-cream font-light mb-1">Add this week to Calendar</h3>
            <p className="text-faint text-sm font-body mb-4">
              Creates one event per planned day on your primary Google Calendar. Re-pushing updates the same events — it never duplicates.
            </p>

            <label htmlFor="cal-push-time" className="block text-faint text-[10px] font-body uppercase tracking-widest mb-1.5">
              Start time (each day)
            </label>
            <input
              id="cal-push-time"
              type="time"
              value={pushTime}
              onChange={e => setPushTime(e.target.value)}
              disabled={pushing}
              className="input-field w-32 text-sm mb-4"
            />

            <div className="text-sm font-body text-muted mb-4 space-y-0.5">
              {calCreateCount > 0 && <p>{calCreateCount} day-event{calCreateCount === 1 ? '' : 's'} to create</p>}
              {calUpdateCount > 0 && <p>{calUpdateCount} day-event{calUpdateCount === 1 ? '' : 's'} to update</p>}
              {calRemoveCount > 0 && (
                <p className="text-faint">{calRemoveCount} emptied-day event{calRemoveCount === 1 ? '' : 's'} to remove</p>
              )}
              {calTotal === 0 && <p className="text-faint">Nothing to push this week.</p>}
            </div>

            {pushError && <p className="text-red-400 text-xs font-body mb-3">{pushError}</p>}

            <div className="flex gap-2 justify-end">
              <button onClick={() => setShowCalendarPush(false)} disabled={pushing} className="btn-ghost text-sm">Cancel</button>
              <button
                onClick={handleCalendarPush}
                disabled={pushing || calTotal === 0}
                className="btn-primary text-sm disabled:opacity-40"
              >
                {pushing ? (
                  <span className="flex items-center gap-2"><Loader2 size={14} className="animate-spin" /> Adding…</span>
                ) : 'Add to Calendar'}
              </button>
            </div>

            <p className="text-faint/60 text-[11px] font-body mt-4">
              You&apos;ll be asked to grant Google Calendar access each time.
            </p>
          </div>
        </CenteredOverlay>
      )}

      {planActionError && !ratingPromptFor && !sheetFor && (
        <p role="alert" className="mb-4 rounded-xl border border-red-400/20 bg-red-400/5 px-4 py-3 text-red-400 text-sm font-body">
          {planActionError}
        </p>
      )}
      {sharedPublishError && (
        <p role="alert" className="mb-4 rounded-xl border border-amber/20 bg-amber/5 px-4 py-3 text-amber text-sm font-body">
          {sharedPublishError}
        </p>
      )}
      {sharedStatusError && (
        <LoadingErrorRetry
          loading={false}
          error={sharedStatusError}
          retry={() => setSharedStatusSubscriptionAttempt(attempt => attempt + 1)}
          errorPrefix="Your shared-plan status may be out of date."
          className="mb-4"
        >
          {null}
        </LoadingErrorRetry>
      )}
      <LoadingErrorRetry
        loading={loadingRecipes || planLoading}
        loadingLabel={planLoading ? 'Loading meal plan…' : 'Loading…'}
        error={planSubscriptionError || recipesError || metasError || cookingHistoryError}
        retry={() => {
          if (planSubscriptionError) setPlanSubscriptionAttempt(attempt => attempt + 1)
          else void Promise.allSettled([refetchRecipes(), refetchMetas(), refetchCookingHistory()])
        }}
        errorPrefix="Couldn’t load your meal plan data."
      >
        <>
          <section className="plan-agenda-section" aria-label="Planned meals">
            <div className="plan-progress">
              <div><strong>{mainDays} of 7 days with a main</strong><p>Find dishes that share ingredients.</p></div>
              <Link href={`/discover?week=${weekID}#finish-week`}><Sparkles size={18} /> Finish my week</Link>
            </div>
            {plannedEntries.length === 0 && <p className="plan-empty">No recipes planned this week</p>}
            <div className="plan-agenda">
              {[...dayBuckets, { date: null, entries: unscheduledEntries }].map(({ date, entries }) => {
                const day = date ? new Date(date + 'T12:00:00') : null
                const key = date ?? 'unscheduled'
                return <section id={`plan-day-${key}`} key={key}
                  onDragOver={e => { if (draggingId) { e.preventDefault(); setDragOverKey(key) } }}
                  onDragLeave={() => setDragOverKey(k => k === key ? null : k)}
                  onDrop={e => { e.preventDefault(); handleDropOnDay(date) }}
                  className={`plan-day ${!date ? 'plan-unscheduled' : ''} ${date === today ? 'is-today' : ''} ${dragOverKey === key ? 'is-drag-over' : ''}`}>
                  <div className="plan-day-heading">
                    <h3>{day ? day.toLocaleDateString('en-US', { weekday: 'long' }) : 'Unscheduled'}</h3>
                    {day && <p>{day.toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}</p>}
                    {date === today && <span>Today</span>}
                  </div>
                  <div className="plan-day-meals">
                    {entries.length ? entries.map(renderPlannedCard) : <p>No meals planned</p>}
                  </div>
                  {addMealLink(date)}
                </section>
              })}
            </div>
            {uncookedEntries.length > 0 && <button onClick={handleBulkAddToGrocery} disabled={bulkAddingGrocery} className="plan-bulk">
              {bulkAddingGrocery ? <Loader2 size={16} className="animate-spin" /> : <ShoppingCart size={16} />}
              {bulkAddResult || (bulkAddingGrocery ? 'Adding...' : 'Add all to grocery')}
            </button>}
          </section>

          <div className="max-w-3xl mx-auto">
            {/* Friends' plans section */}
            {friendPlansSubscriptionError && (
              <LoadingErrorRetry
                loading={false}
                error={friendPlansSubscriptionError}
                retry={() => setFriendPlansSubscriptionAttempt(attempt => attempt + 1)}
                errorPrefix="Friends’ plans may be out of date."
                className="mt-10"
              >
                {null}
              </LoadingErrorRetry>



            )}
            {friendPlans.filter(fp => fp.plannedRecipeIDs.length > 0).length > 0 && (
              <section className="mt-10">
                <h2 className="font-display text-xl text-cream font-light mb-4">
                  Everyone&apos;s plan this week
                </h2>
                <div className="space-y-6">
                  {friendPlans
                    .filter(fp => fp.plannedRecipeIDs.length > 0)
                    .map(fp => (
                      <div key={fp.uid}>
                        {/* Friend header */}
                        <div className="flex items-center gap-2 mb-3">
                          {fp.photoURL ? (
                            <img
                              src={fp.photoURL}
                              alt=""
                              className="w-7 h-7 rounded-full object-cover"
                              onError={e => { (e.target as HTMLImageElement).style.display = 'none' }}
                            />
                          ) : (
                            <div className="w-7 h-7 rounded-full bg-amber/20 flex items-center justify-center">
                              <span className="text-amber text-xs font-body font-bold">
                                {(fp.displayName || '?')[0].toUpperCase()}
                              </span>
                            </div>
                          )}
                          <span className="text-cream text-sm font-body font-medium">
                            {fp.displayName}
                          </span>
                        </div>
                        {/* Friend's recipes */}
                        <div className="space-y-2">
                          {fp.plannedRecipeIDs.map(rid => {
                            const recipe = recipes[rid]
                            if (!recipe) return null
                            return (
                              <div
                                key={rid}
                                className="plan-friend bg-surface border border-border rounded-xl p-3 flex items-center gap-3"
                              >
                                <RecipeImage
                                  src={metas[rid]?.overrides?.imageURL || recipe.imageURL}
                                  alt=""
                                  category={metas[rid]?.overrides?.category ?? recipe.category}
                                  recipeID={recipe.id}
                                  className="w-10 h-10 rounded-lg shrink-0"
                                  emojiClassName="text-lg"
                                />
                                <div className="flex-1 min-w-0">
                                  <p className="text-cream text-sm font-body font-medium truncate">
                                    {recipe.title}
                                  </p>
                                  <p className="text-faint text-xs font-body capitalize">{recipe.cuisine}</p>
                                </div>
                                <div className="flex items-center gap-1 shrink-0">
                                  <Link
                                    href={`/recipes/${rid}`}
                                    className="px-2.5 py-1 rounded-lg border border-border text-faint text-xs font-body hover:text-amber hover:border-amber/30 transition-all"
                                  >
                                    View
                                  </Link>
                                  <button
                                    onClick={() => handleAddFriendRecipe(rid)}
                                    className="px-2.5 py-1 rounded-lg border border-border text-faint text-xs font-body hover:text-amber hover:border-amber/30 transition-all"
                                  >
                                    {addedFriendRecipe === rid ? 'Added!' : 'Add to my plan'}
                                  </button>
                                </div>
                              </div>
                            )
                          })}
                        </div>
                      </div>
                    ))}
                </div>
              </section>
            )}
          </div>
        </>
      </LoadingErrorRetry>

      {/* Sharing is explicit: private edits never mutate the persisted public snapshot. */}
      {currentPublishedState && !sharedStatusError ? (
        <div className="plan-sharing">
          <span role="status" className="text-sm font-body text-muted">
            Shared plan: {publishedPlan
              ? sharedPlanChanged ? 'Published — private changes not shared' : 'Published'
              : 'Private'}
          </span>
          {plannedIDList.length > 0 && (
            <button
              onClick={handlePublishSharedPlan}
              disabled={sharingPlan}
              className="text-sm font-body text-faint hover:text-amber transition-colors disabled:opacity-40"
            >
              {sharingPlan && !publishedPlan ? 'Publishing…' : publishedPlan ? 'Update shared plan' : 'Publish plan'}
            </button>
          )}
          {publishedPlan && (
            <button
              onClick={handleUnpublishSharedPlan}
              disabled={sharingPlan}
              className="text-sm font-body text-faint hover:text-red-400 transition-colors disabled:opacity-40"
            >
              {sharingPlan ? 'Working…' : 'Unpublish'}
            </button>
          )}
        </div>
      ) : null}

      {/* Plan controls — rebuild grocery (existing) + add this week to calendar (Batch 6) */}
      {(plannedIDList.length > 0 || hasCalendarWork || review || rebuildError) && (
        <div className="mb-8 space-y-3">
          <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
            {plannedIDList.length > 0 && !review && (
              <button
                ref={rebuildButton}
                onClick={handleRebuildGrocery}
                aria-live="polite"
                disabled={rebuilding || metasLoading || !!metasError || !!planSubscriptionError}
                className="flex min-h-11 items-center gap-2 text-sm font-body text-faint hover:text-amber transition-colors"
              >
                {rebuilding ? <Loader2 size={14} className="animate-spin" /> : rebuildDone ? <Check size={14} className="text-green-400" /> : <RefreshCw size={14} />}
                {rebuilding ? 'Rebuilding…' : rebuildDone ? 'Done!' : 'Rebuild grocery list'}
              </button>
            )}
            {hasCalendarWork && (
              <button
                onClick={() => { setPushError(null); setPushTime('18:30'); setShowCalendarPush(true) }}
                disabled={pushing}
                className="flex items-center gap-2 text-sm font-body text-faint hover:text-amber transition-colors"
              >
                {pushing ? <Loader2 size={14} className="animate-spin" /> : pushResult ? <Check size={14} className="text-green-400" /> : <CalendarPlus size={14} />}
                {pushing ? 'Adding…' : 'Add this week to Calendar'}
              </button>
            )}
            {pushResult && <span className="text-xs font-body text-muted">{pushResult}</span>}
          </div>

          {rebuildError && (
            <p ref={rebuildAlert} role="alert" className="rounded-xl border border-red-400/20 bg-red-400/5 px-4 py-3 text-red-400 text-sm font-body">
              {rebuildError}
            </p>
          )}
          {review && (
            <div className="bg-surface border border-amber/20 rounded-xl p-4 animate-fade-in"
              onKeyDown={event => { if (event.key === 'Escape') cancelReview() }}>
              <p className="text-cream text-sm font-body mb-3">
                Replace all recipe items with ingredients for {formatWeekLabel(weekID)}, including cooked meals.
                Recipe checkmarks reset. Manual items stay unchanged.
              </p>
              {changed && <p role="alert">The week, plan or a recipe changed. Cancel and review again.</p>}
              <div className="flex gap-2">
                <button disabled={!!changed} onClick={handleRebuildGrocery} className="btn-primary min-h-11 text-xs px-3 py-1.5">Rebuild</button>
                <button ref={cancelButton} onClick={cancelReview} className="btn-ghost min-h-11 text-xs px-3 py-1.5">Cancel</button>
              </div>
            </div>
          )}
        </div>
      )}

    </>
  )
}
