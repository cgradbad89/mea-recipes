'use client'

import SignInPrompt from '@/components/SignInPrompt'

import { useState, useEffect, useLayoutEffect, useMemo, useRef, type ComponentProps, type ReactNode, type KeyboardEvent, useCallback } from 'react'
import Link from 'next/link'
import { normalizePlanned } from '@/lib/weekPlanNormalize'
import { localDateISO, weekIDFromDate } from '@/lib/weekDates'
import {
  doc, updateDoc, deleteDoc, setDoc, serverTimestamp
} from 'firebase/firestore'
import { db } from '@/lib/firebase'
import { useAuth } from '@/lib/AuthContext'
import { useAppData } from '@/components/AppDataProvider'
import {
  GROCERY_CATEGORIES,
  MANUAL_CATEGORIES,
  type GroceryCategory,
} from '@/lib/groceryCategories'
import { Check, Trash2, Sparkles, ChevronDown, ChevronUp, X, Plus, Minus, RefreshCw, Tag, Pencil, House, ListChecks, Ellipsis } from 'lucide-react'
import { getWeekPlan, rebuildGroceryFromPlan, getSavedGroceryItems, upsertSavedGroceryItem, deleteSavedGroceryItem, setGroceryItemNeedThisTrip, setSavedGroceryItemUsuallyOnHand, subscribeGroceryItems, applyGroceryCleanup, GroceryCleanupApplyError, type GroceryItem, type SavedGroceryItem } from '@/lib/userdata'
import { getRecipeById, parseRecipeContent } from '@/lib/recipes'
import { parseIngredient, parseQuantityNumber, normalizeNoun, mergeQuantities, MEASUREMENT_WORDS_RE } from '@/lib/ingredientParser'
import { prepareGroceryItem } from '@/lib/groceryItemPreparation'
import {
  USUALLY_ON_HAND_SECTION,
  buildSavedGroceryIdentityLookup,
  deriveGrocerySections,
  effectiveGroceryCategory,
  groceryIdentity,
  isUsuallyOnHand,
} from '@/lib/groceryUsuallyOnHand'
import { commitFirestoreBatches, type FirestoreBatchOperation } from '@/lib/firestoreBatch'
import LoadingErrorRetry from '@/components/LoadingErrorRetry'
import GroceryRecipeSources from '@/components/GroceryRecipeSources'
import { requestGroceryCleanup, type GroceryCleanupPlan } from '@/lib/groceryCleanup'

function getCategory(item: GroceryItem): GroceryCategory {
  return effectiveGroceryCategory(item)
}

// Measurement/countable unit vocabulary is the SHARED source in
// lib/ingredientParser (MEASUREMENT_WORDS_RE) \u2014 do not re-declare it here.
const PREP_WORDS = /^(grated|chopped|minced|diced|sliced|crushed|peeled|halved|quartered|roughly|finely|thinly|coarsely|freshly|ground|dried|frozen|cooked|raw|whole|large|medium|small|extra)\b/i

function extractIngredientName(name: string): string {
  let s = name.trim()
  // Remove leading quantities and fractions: "1", "1/2", "1-2", unicode fractions
  s = s.replace(/^[\d\s.,/\-\u00BC-\u00BE\u2150-\u215E]+/, '')
  // Remove measurement words (shared vocabulary)
  s = s.replace(MEASUREMENT_WORDS_RE, '')
  // Remove prep words (may repeat)
  let prev = ''
  while (prev !== s) {
    prev = s
    s = s.trim().replace(PREP_WORDS, '')
  }
  return s.trim() || name.trim()
}

type Shopper = NonNullable<ReturnType<typeof useAuth>['user']>
type Plan = Awaited<ReturnType<typeof getWeekPlan>>
type ReviewedRecipe = Readonly<{
  recipeID: string
  title: string
  content: string
}>
type RebuildReview = Readonly<{
  week: string
  plan: Plan
  inputs: string
  recipes: readonly (ReviewedRecipe | null)[]
}>
type RecipeInputs = Pick<ReturnType<typeof useAppData>, 'recipes' | 'metas' | 'metasLoading' | 'metasError'>
type SharedRecipe = Readonly<{ id: string; title: string; content: string }>
type ReviewContext = Readonly<{
  review: RebuildReview
  // A deferred catalog cannot tell us what removing an override would reveal.
  shared: ReadonlyMap<string, SharedRecipe>
  attempt: symbol
}>
const stale = 'The plan, list or week changed. Preview the current week again.'

function effectiveRecipe(recipe: SharedRecipe, metas: RecipeInputs['metas']): ReviewedRecipe | null {
  const overrides = metas[recipe.id]?.overrides
  const title = overrides?.title || recipe.title
  const content = overrides?.content || (recipe.content ?? '')
  if (!title || typeof title !== 'string' || typeof content !== 'string') return null
  return { recipeID: recipe.id, title, content }
}

function matchesRecipe(expected: ReviewedRecipe, recipe: SharedRecipe, metas: RecipeInputs['metas']) {
  const current = effectiveRecipe(recipe, metas)
  return current?.recipeID === expected.recipeID && current.title === expected.title && current.content === expected.content
}

function matchesReview({ review, shared }: ReviewContext, data: RecipeInputs) {
  return !data.metasLoading && !data.metasError && review.recipes.every(expected => {
    if (!expected) return true // Unavailable rows have their own warning and disable confirmation.
    const recipe = data.recipes.find(r => r.id === expected.recipeID) ?? shared.get(expected.recipeID)
    return recipe && matchesRecipe(expected, recipe, data.metas)
  })
}

function submitOnEnter(event: KeyboardEvent<HTMLFormElement>) {
  if (event.key === 'Enter' && event.target instanceof HTMLInputElement && !event.nativeEvent.isComposing) {
    event.preventDefault()
    event.currentTarget.requestSubmit()
  }
}

function GroceryDialog({ title, children, close, busy }: {
  title: string
  children: ReactNode
  close: () => void
  busy?: boolean
}) {
  const dialog = useRef<HTMLDialogElement>(null)
  useLayoutEffect(() => {
    const node = dialog.current!
    const opener = document.activeElement
    if (node.showModal) node.showModal()
    else node.open = true
    node.querySelector<HTMLElement>('.grocery-dialog-body button:not(:disabled)')?.focus()
    return () => {
      node.close?.()
      if (opener instanceof HTMLElement && opener.isConnected) opener.focus({ preventScroll: true })
    }
  }, [])
  return <dialog className="mea-modal grocery-dialog" ref={dialog} aria-label={title} aria-modal="true"
    onCancel={event => { event.preventDefault(); if (!busy) close() }}
    onKeyDown={event => {
      if (event.key === 'Escape') {
        event.preventDefault()
        event.stopPropagation()
        if (!busy) close()
      }
      if (event.key !== 'Tab') return
      const buttons = event.currentTarget.querySelectorAll<HTMLElement>('button:not(:disabled), a[href], input:not(:disabled)')
      const first = buttons[0], last = buttons[buttons.length - 1]
      if (!first || document.activeElement === (event.shiftKey ? first : last)) {
        event.preventDefault()
        const next = event.shiftKey ? last : first
        next?.focus()
      }
    }}>
    <div className="mea-modal-head"><h2>{title}</h2><button aria-label="Close" disabled={busy} onClick={close}><X /></button></div>
    <div className="grocery-dialog-body">{children}</div>
  </dialog>
}

function weekRange(week: string) {
  const date = new Date(week + 'T12:00:00')
  const format = () => date.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })
  const start = format()
  date.setDate(date.getDate() + 6)
  return { label: start + ' – ' + format(), end: localDateISO(date) }
}

function snapshotKey(items: GroceryItem[]) {
  // Subscription order is not part of a cleanup proposal's identity.
  return JSON.stringify(items.map(i => [i.id, i.name, i.quantity, i.unit, i.manualSection, i.isManual,
    i.isChecked, i.needThisTrip, i.sourceRecipeIDs]).sort(([a], [b]) => String(a).localeCompare(String(b))))
}

function planKey(plan: Plan) {
  return JSON.stringify([normalizePlanned(plan?.plannedRecipeIDs), plan?.cookedRecipeIDs ?? []])
}

// The existing local timestamp has no owner. Only redisplay a value witnessed
// in this authenticated session, never an unowned timestamp on a shared device.
const witnessedCleanup = new WeakMap<Shopper, string>()

export default function GroceryPage() {
  const { user, loading } = useAuth()
  if (loading) return <div className="grocery-page grocery-loading" role="status">Loading grocery list…</div>
  if (!user) return <SignInPrompt title="Grocery" message="Sign in to view your grocery list" />
  return <GrocerySession key={user.uid} user={user} />
}

function GrocerySession({ user }: { user: Shopper }) {
  const [error, setError] = useState('')
  if (error) return <div className="grocery-page grocery-loading">
    <LoadingErrorRetry loading={false} error={error} retry={() => setError('')}
      errorPrefix="Couldn’t load your grocery list.">{null}</LoadingErrorRetry>
  </div>
  return <ShoppingList user={user} fail={setError} />
}

function ShoppingList({ user, fail }: { user: Shopper; fail: (message: string) => void }) {
  const { metas, recipes, recipesLoading, recipesError, requestCatalog, metasError, metasLoading, refetchMetas } = useAppData()
  const live = useRef(false)
  useLayoutEffect(() => {
    live.current = true
    return () => { live.current = false }
  }, [])
  const locks = useRef(new Set<string>())
  const [pending, setPending] = useState(new Set<string>())
  async function run(key: string, action: () => Promise<void>) {
    const keys = locks.current
    if (!live.current || keys.has(key) || keys.has('bulk') || (key === 'bulk' && keys.size)) return
    keys.add(key)
    setPending(new Set(keys))
    setGroceryError('')
    setCleanupMessage('')
    try { await action() }
    finally {
      keys.delete(key)
      if (live.current) setPending(new Set(keys))
    }
  }
  const bulk = pending.has('bulk')
  const [items, setItems] = useState<GroceryItem[]>([])
  const [loading, setLoading] = useState(true)
  const [groceryError, setGroceryError] = useState('')
  const [collapsed, setCollapsed] = useState<Set<string>>(
    () => new Set([USUALLY_ON_HAND_SECTION]),
  )
  const [categoryPickerFor, setCategoryPickerFor] = useState<string | null>(null)
  const [pantry, setPantry] = useState(false)
  const [savedState, setSavedState] = useState<'loading' | 'error' | 'ready'>('loading')
  const savedVersion = useRef(0)
  const remainingButton = useRef<HTMLButtonElement>(null)
  const addInput = useRef<HTMLInputElement>(null)
  const [context, setContext] = useState<ReviewContext | null>(null)
  const review = context?.review
  const attempt = useRef<symbol | null>(null)
  const [cleanupLoading, setCleanupLoading] = useState(false)
  const [cleanupPlan, setCleanupPlan] = useState<{ uid: string; plan: GroceryCleanupPlan } | null>(null)
  const cleanupChanges = cleanupPlan?.uid === user?.uid ? cleanupPlan?.plan.changes ?? null : null
  const [cleanupMessage, setCleanupMessage] = useState('')
  const [rejectedChanges, setRejectedChanges] = useState<Set<number>>(new Set())
  const [applyingCleanup, setApplyingCleanup] = useState(false)
  const [showAddItem, setShowAddItem] = useState(false)
  const [newItemName, setNewItemName] = useState('')
  const [newItemQty, setNewItemQty] = useState('')
  const [newItemUnit, setNewItemUnit] = useState('')
  const [newItemCategory, setNewItemCategory] = useState<GroceryCategory>('Other')
  const [addingItem, setAddingItem] = useState(false)
  const [lastCleaned, setLastCleaned] = useState<Date | null>(null)
  const [savedItems, setSavedItems] = useState<SavedGroceryItem[]>([])
  const [showAutocomplete, setShowAutocomplete] = useState(false)
  const [clearSnapshot, setClearSnapshot] = useState<string | null>(null)
  const [editingItemId, setEditingItemId] = useState<string | null>(null)
  const [editingItemName, setEditingItemName] = useState('')
  const [editingItemQuantity, setEditingItemQuantity] = useState('')
  const [editingItemUnit, setEditingItemUnit] = useState('')
  const [showCheckedItems, setShowCheckedItems] = useState(false)
  const [actionsFor, setActionsFor] = useState<string | null>(null)
  const [recentlyChecked, setRecentlyChecked] = useState<Set<string>>(new Set())
  const latest = useRef(items)
  const listKey = useMemo(() => snapshotKey(items), [items])
  // Compare the catalog and personal content only during rebuild review.
  const catalog = useRef({ recipes, metas, metasLoading, metasError })
  useLayoutEffect(() => { catalog.current = { recipes, metas, metasLoading, metasError } })
  const currentInputs = useRef(listKey)
  useLayoutEffect(() => {
    latest.current = items
    currentInputs.current = listKey
  }, [items, listKey])

  // The provider already owns catalog/metadata reads. Resolve associations only
  // in memory, using the actual document ID (legacy recipeID can differ).
  const recipesByID = useMemo(() => new Map(recipes.map(recipe => [recipe.id, {
    recipeID: recipe.id,
    title: metas[recipe.id]?.overrides?.title || recipe.title,
    href: `/recipes/${encodeURIComponent(recipe.id)}`,
  }])), [recipes, metas])
  const recipeSources = useMemo(() => {
    type SourceProps = ComponentProps<typeof GroceryRecipeSources>
    const displays = new Map<string, Pick<SourceProps, 'display' | 'sourceCount'>>()
    for (const item of items) {
      const ids = new Set(Array.isArray(item.sourceRecipeIDs) ? item.sourceRecipeIDs : [])
      const references: SourceProps['display']['references'][number][] = []
      let unresolvedCount = 0
      for (const id of ids) {
        const recipe = recipesByID.get(id)
        if (recipe) references.push(recipe)
        else unresolvedCount++
      }
      displays.set(item.id, { sourceCount: ids.size, display: { references, unresolvedCount } })
    }
    return displays
  }, [items, recipesByID])
  const recipeCatalogState = recipesLoading ? 'loading' : recipesError ? 'error' : 'ready'

  const startEditItem = (item: GroceryItem) => {
    setEditingItemId(item.id)
    setEditingItemName(item.name)
    setEditingItemQuantity(item.quantity || '')
    setEditingItemUnit(item.unit || '')
  }

  const saveEditItem = async () => {
    if (!editingItemId) return
    const newName = editingItemName.trim()
    if (!newName) { cancelEditItem(); return }
    setGroceryError('')
    try {
      const ref = doc(db, 'users', user.uid, 'pantry', 'root', 'groceryItems', editingItemId)
      await updateDoc(ref, {
        name: newName,
        quantity: editingItemQuantity.trim(),
        unit: editingItemUnit.trim(),
        updatedAt: serverTimestamp(),
      })
      if (live.current) cancelEditItem()
    } catch (e) {
      if (!live.current) return
      console.error('Failed to save item:', e)
      setGroceryError('Couldn’t save the item changes — try again.')
    }
  }

  const cancelEditItem = () => {
    restoreEdit.current = !!editingItemId
    setEditingItemId(null)
    setEditingItemName('')
    setEditingItemQuantity('')
    setEditingItemUnit('')
  }

  useEffect(() => {
    let active = true
    let stop: (() => void) | undefined
    const denied = () => {
      if (!active || !live.current) return
      active = false
      live.current = false
      fail('Check your access and try again.')
    }
    try {
      stop = subscribeGroceryItems(user.uid, data => {
        if (!active || !live.current) return
        // A writer can resume before React commits this subscription update.
        currentInputs.current = snapshotKey(data)
        setItems(data)
        if (data.length) requestCatalog?.()
        setLoading(false)
      }, denied)
    } catch { denied() }
    return () => { active = false; stop?.() }
  }, [user.uid, requestCatalog, fail])

  const loadSaved = useCallback(async () => {
    const version = ++savedVersion.current
    try {
      const data = await getSavedGroceryItems(user.uid)
      if (!live.current || version !== savedVersion.current) return
      setSavedItems(data)
      setSavedState('ready')
    } catch {
      if (live.current && version === savedVersion.current) {
        setSavedItems([])
        setSavedState('error')
      }
    }
  }, [user.uid])

  useEffect(() => {
    if (!live.current) return
    void loadSaved()
    try {
      const stamp = localStorage.getItem('mea-grocery-last-cleaned')
      if (stamp && witnessedCleanup.get(user) === stamp) setLastCleaned(new Date(Number(stamp)))
    } catch { /* storage is optional */ }
  }, [loadSaved, user])

  const savedIdentityLookup = useMemo(() => buildSavedGroceryIdentityLookup(savedItems), [savedItems])
  const { categories: grouped, usuallyOnHand: usuallyOnHandItems } = useMemo(() => {
    const sections = deriveGrocerySections(items, savedItems, true)
    const compareNames = (a: GroceryItem, b: GroceryItem) =>
      extractIngredientName(a.name).toLowerCase().localeCompare(extractIngredientName(b.name).toLowerCase())
    Object.values(sections.categories).forEach(sectionItems => {
      sectionItems.sort((a, b) => {
        const checkedOrder = Number(Boolean(a.isChecked)) - Number(Boolean(b.isChecked))
        return checkedOrder || compareNames(a, b)
      })
    })
    sections.usuallyOnHand.sort(compareNames)
    return sections
  }, [items, savedItems])

  const uncheckedCount = items.filter(i => !i.isChecked).length
  const checkedCount = items.length - uncheckedCount
  const skipped = usuallyOnHandItems.filter(i => !i.isChecked).length
  const remaining = uncheckedCount - skipped
  const preferencesReady = savedState === 'ready'

  const toggleItem = async (item: GroceryItem) => {
    setGroceryError('')
    setRecentlyChecked(previous => { const next = new Set(previous); if (item.isChecked) next.delete(item.id); else next.add(item.id); return next })
    try {
      const ref = doc(db, 'users', user.uid, 'pantry', 'root', 'groceryItems', item.id)
      await updateDoc(ref, { isChecked: !item.isChecked })
    } catch {
      if (!live.current) return
      setRecentlyChecked(previous => { const next = new Set(previous); if (item.isChecked) next.add(item.id); else next.delete(item.id); return next })
      setGroceryError(`Couldn’t update “${item.name}” — try again.`)
    }
  }

  const deleteItem = async (item: GroceryItem) => {
    if (item.id.includes('/')) return
    setGroceryError('')
    try {
      await deleteDoc(doc(db, 'users', user.uid, 'pantry', 'root', 'groceryItems', item.id))
    } catch {
      if (!live.current) return
      setGroceryError(`Couldn’t delete “${item.name}” — try again.`)
    }
  }

  const updateUsuallyOnHandPreference = async (item: GroceryItem) => {
    const identity = groceryIdentity(item.name)
    if (!identity || !preferencesReady) return
    const nextValue = !isUsuallyOnHand(item, savedIdentityLookup)
    savedVersion.current++

    try {
      // Marking the durable preference means "normally have this", so clear
      // any stale trip exception first. If the preference write then fails,
      // the item remains an ordinary shopping item and no visible state is
      // corrupted.
      if (nextValue) {
        await setGroceryItemNeedThisTrip(user.uid, item.id, false)
        if (!live.current) return
        setItems(previous => previous.map(candidate =>
          candidate.id === item.id ? { ...candidate, needThisTrip: false } : candidate,
        ))
      }
      if (!latest.current.some(i => i.id === item.id && groceryIdentity(i.name) === identity)) {
        setGroceryError('This item changed. Review it before updating your preference.')
        return
      }
      const savedItem = await setSavedGroceryItemUsuallyOnHand(
        user.uid,
        item.name,
        getCategory(item),
        nextValue,
      )
      if (!live.current) return
      savedVersion.current++
      setSavedItems(previous => {
        let found = false
        const updated = previous.map(candidate => {
          if (groceryIdentity(candidate.name) !== identity) return candidate
          found = true
          return { ...candidate, usuallyOnHand: nextValue }
        })
        return found ? updated : [...updated, savedItem]
      })

      // Once the persistent preference is removed, a trip exception is inert.
      // Clear it second so a partial cleanup failure cannot put the item in the
      // wrong visible section: usuallyOnHand=false remains authoritative.
      if (!nextValue && item.needThisTrip === true) {
        try {
          await setGroceryItemNeedThisTrip(user.uid, item.id, false)
          if (!live.current) return
          setItems(previous => previous.map(candidate =>
            candidate.id === item.id ? { ...candidate, needThisTrip: false } : candidate,
          ))
        } catch (error) {
          if (!live.current) return
          console.error('Failed to clear inactive Need This Trip metadata:', error)
          setGroceryError(`“${item.name}” is no longer Usually On Hand, but its inactive trip marker couldn’t be cleared.`)
        }
      }
    } catch (error) {
      if (!live.current) return
      console.error('Failed to update Usually On Hand preference:', error)
      setGroceryError(`Couldn’t update “${item.name}” — try again.`)
    }
  }

  const updateNeedThisTrip = async (item: GroceryItem, needThisTrip: boolean) => {
    try {
      await setGroceryItemNeedThisTrip(user.uid, item.id, needThisTrip)
      if (!live.current) return
      setItems(previous => previous.map(candidate =>
        candidate.id === item.id ? { ...candidate, needThisTrip } : candidate,
      ))
    } catch (error) {
      if (!live.current) return
      console.error('Failed to update Need This Trip:', error)
      setGroceryError(`Couldn’t update “${item.name}” — try again.`)
    }
  }

  const setManualCategory = async (itemId: string, category: GroceryCategory | null) => {
    setGroceryError('')
    try {
      const ref = doc(db, 'users', user.uid, 'pantry', 'root', 'groceryItems', itemId)
      await updateDoc(ref, { manualSection: category || null })
      if (live.current) setCategoryPickerFor(null)
    } catch {
      if (!live.current) return
      setGroceryError('Couldn’t change that item’s category — try again.')
    }
  }

  async function clear(all: boolean) {
    if (all && clearSnapshot !== listKey) return
    const operations = items.filter(item => all || item.isChecked).map<FirestoreBatchOperation>(item => batch => {
      if (!live.current) throw new Error('Session ended')
      batch.delete(doc(db, 'users', user.uid, 'pantry', 'root', 'groceryItems', item.id))
    })
    try {
      await commitFirestoreBatches(db, operations)
      if (live.current) setRecentlyChecked(new Set())
    } catch {
      if (live.current) setGroceryError('Couldn’t finish clearing the list. Some items may already be removed. Review before retrying.')
    } finally {
      if (live.current) setClearSnapshot(null)
    }
  }

  const markCleanupComplete = () => {
    const now = new Date()
    setLastCleaned(now)
    witnessedCleanup.set(user, String(now.getTime()))
    // Storage availability must not turn a successful save into a retryable failure.
    try { localStorage.setItem('mea-grocery-last-cleaned', now.getTime().toString()) } catch { /* optional local history */ }
  }

  const handleAICleanup = async () => {
    if (!live.current || cleanupLoading) return
    setGroceryError('')
    setCleanupMessage('')
    if (!items.some(item => item.isChecked === false)) {
      setCleanupMessage('No items need cleanup.')
      return
    }
    const owner = user.uid
    setCleanupLoading(true)
    setRejectedChanges(new Set())
    try {
      const plan = await requestGroceryCleanup(items, async batch => {
        if (!live.current) throw new Error('Please sign in again to clean up your grocery list.')
        let token: string
        try { token = await user.getIdToken() } catch {
          throw new Error('Please sign in again to clean up your grocery list.')
        }
        if (!live.current) throw new Error('Session ended')
        let res: Response
        try {
          res = await fetch('/api/grocery-cleanup', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${token}` },
            body: JSON.stringify({ items: batch }),
          })
        } catch {
          throw new Error('Cleanup is temporarily unavailable. Please try again later.')
        }
        if (res.status === 401 || res.status === 403) {
          throw new Error('Please sign in again to clean up your grocery list.')
        }
        if (res.status === 429) throw new Error('Cleanup has reached its usage limit. Please try again later.')
        if (res.status === 422) throw new Error('The AI provider blocked this grocery cleanup request. Your grocery list was not changed.')
        let data: unknown
        try { data = await res.json() } catch {
          throw new Error('Cleanup could not be completed safely. Please try again.')
        }
        if (!res.ok) {
          if (res.status === 400 || res.status === 413) {
            const oversized = data && typeof data === 'object' && 'code' in data && data.code === 'TOO_MANY_ITEMS'
            throw new Error(oversized
              ? 'Too many items for one cleanup request. Please refresh and try again.'
              : 'Some grocery items could not be reviewed. Please check their names and quantities and try again.')
          }
          if (res.status === 502) throw new Error('Cleanup could not be completed safely. Please try again.')
          throw new Error('Cleanup is temporarily unavailable. Please try again later.')
        }
        return data
      })
      if (!live.current) return
      if (snapshotKey(plan.items) !== snapshotKey(latest.current.filter(i => !i.isChecked))) {
        setGroceryError('Your list changed. Review it and run cleanup again.')
        return
      }
      if (plan.changes.length) setCleanupPlan({ uid: owner, plan })
      else {
        setCleanupMessage('No items need cleanup.')
        markCleanupComplete()
      }
    } catch (error) {
      if (live.current) {
        setGroceryError(error instanceof Error ? error.message : 'Cleanup could not be completed safely. Please try again.')
      }
    } finally {
      if (live.current) setCleanupLoading(false)
    }
  }

  const applyCleanup = async () => {
    if (!cleanupPlan || cleanupPlan.uid !== user.uid || applyingCleanup) return
    const owner = user.uid
    setApplyingCleanup(true)
    setGroceryError('')
    setCleanupMessage('')
    try {
      if (snapshotKey(cleanupPlan.plan.items) !== snapshotKey(latest.current.filter(i => !i.isChecked))) {
        setGroceryError('Your list changed. Review it and run cleanup again.')
        return
      }
      await applyGroceryCleanup(owner, cleanupPlan.plan, rejectedChanges)
      if (!live.current) return
      markCleanupComplete()
      setCleanupMessage('Cleanup changes saved.')
    } catch (error) {
      if (live.current) {
        setGroceryError(error instanceof GroceryCleanupApplyError
          ? error.message
          : 'Cleanup changes could not be fully saved. Please review the list and run cleanup again.')
      }
    } finally {
      // A failed or partially saved plan must never be replayed against newer data.
      if (live.current) {
        setCleanupPlan(null)
        setRejectedChanges(new Set())
        setApplyingCleanup(false)
      }
    }
  }

  // Per-item AI fallback: ask the server to split ONE line the deterministic
  // parser was unsure about. Returns null on any failure so the caller keeps the
  // line as-is (never worse than today).
  const aiParseLine = async (
    line: string,
  ): Promise<{ quantity: string; unit: string; name: string } | null> => {
    if (line.length > 1000) return null
    try {
      const token = await user.getIdToken()
      if (!live.current) return null
      const res = await fetch('/api/grocery-cleanup', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ mode: 'parse-line', line }),
      })
      if (!res.ok) return null
      const data = await res.json()
      if (data && typeof data.name === 'string' && data.name.trim()) {
        return {
          quantity: typeof data.quantity === 'string' ? data.quantity : '',
          unit: typeof data.unit === 'string' ? data.unit : '',
          name: data.name.trim(),
        }
      }
      return null
    } catch {
      return null
    }
  }

  const handleAddItem = async () => {
    if (!newItemName.trim()) return
    setAddingItem(true)
    setGroceryError('')
    const typedName = newItemName.trim()
    const typedQty = newItemQty.trim()
    const typedUnit = newItemUnit.trim()
    const category = newItemCategory

    // Parse what the user left implicit. The AI fallback (impure/async, so it
    // stays here rather than in the shared pure helper) fires only when the
    // deterministic parser is unsure AND the user didn't already supply both
    // qty and unit. Its resolved result — or the untouched deterministic parse
    // when AI doesn't fire — is handed to the shared preparation pipeline via
    // parsedOverride so it is never re-parsed. Explicit qty/unit/category
    // fields (Batch 1's manual inputs) always win there.
    let parsed = parseIngredient(typedName)
    if (parsed.confidence === 'low' && !(typedQty && typedUnit)) {
      const ai = await aiParseLine(typedName)
      if (!live.current) return
      if (ai) parsed = { ...ai, confidence: 'high' }
    }
    const prepared = prepareGroceryItem({
      raw: typedName,
      parsedOverride: { quantity: parsed.quantity, unit: parsed.unit, name: parsed.name },
      quantityOverride: typedQty,
      unitOverride: typedUnit,
      categoryOverride: category,
    })
    // typedName is already guaranteed non-empty (guarded above), so prepared
    // is never null here — the fallback below is defensive only.
    const finalQuantity = prepared?.quantity ?? ''
    const finalUnit = prepared?.unit ?? ''
    const finalName = prepared?.name ?? typedName
    const noun = prepared?.normalizedName ?? normalizeNoun(finalName)

    try {
      // Conservative exact-noun merge into an existing MANUAL item only. Recipe
      // items are managed by rebuild and must not absorb manual quantities, so we
      // never merge across that boundary (a near-duplicate is safer than a lost
      // quantity). No exact match → add a new line.
      const target = latest.current.find(
        it => it.isManual && !it.id.includes('/') && normalizeNoun(it.name) === noun,
      )
      if (target) {
        const merged = mergeQuantities(
          { quantity: target.quantity || '', unit: target.unit || '' },
          { quantity: finalQuantity, unit: finalUnit },
        )
        const ref = doc(db, 'users', user.uid, 'pantry', 'root', 'groceryItems', target.id)
        await updateDoc(ref, {
          quantity: merged.quantity,
          unit: merged.unit,
          ...(target.needThisTrip === true ? { needThisTrip: true } : {}),
          updatedAt: serverTimestamp(),
        })
        // name / isChecked / manualSection and trip intent on the surviving
        // item are left intact.
      } else {
        const sanitizeId = (s: string) => s.replace(/[/\\]/g, '-').replace(/[^a-zA-Z0-9-_]/g, '-').substring(0, 80)
        const newId = sanitizeId(finalName.toLowerCase()) + '-' + Date.now()
        const ref = doc(db, 'users', user.uid, 'pantry', 'root', 'groceryItems', newId)
        await setDoc(ref, {
          id: newId,
          name: finalName,
          quantity: finalQuantity,
          unit: finalUnit,
          isChecked: false,
          isManual: true,
          manualSection: category,
          sourceRecipeIDs: [],
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        })
      }
      if (!live.current) return
      setNewItemName('')
      setNewItemQty('')
      setNewItemUnit('')
      setNewItemCategory('Other')
      setShowAddItem(false)
    } catch (e) {
      if (!live.current) return
      console.error('Add item error:', e)
      setGroceryError('Couldn’t add that item — try again.')
      return
    } finally {
      if (live.current) setAddingItem(false)
    }
    if (!live.current) return
    addInput.current?.focus({ preventScroll: true })
    void remember(finalName, category)
  }

  async function remember(name: string, category: GroceryCategory) {
    try {
      await upsertSavedGroceryItem(user.uid, name, category)
      if (live.current) await loadSaved()
    } catch {
      if (live.current) setGroceryError('The item was added, but it couldn’t be saved for quick reuse.')
    }
  }

  async function changeShortcut(saved: SavedGroceryItem, remove: boolean) {
    try {
      if (remove) {
        await deleteSavedGroceryItem(user.uid, saved.id)
        if (!live.current) return
        savedVersion.current++
        setSavedItems(previous => previous.filter(s => s.id !== saved.id))
        return
      }
      const id = saved.name.toLowerCase().replace(/[^a-z0-9_-]/g, '-').slice(0, 80) + '-' + Date.now()
      await setDoc(doc(db, 'users', user.uid, 'pantry', 'root', 'groceryItems', id), {
        id, name: saved.name, quantity: '', unit: '', isChecked: false, isManual: true,
        manualSection: saved.defaultCategory, sourceRecipeIDs: [],
        createdAt: serverTimestamp(), updatedAt: serverTimestamp(),
      })
      if (live.current) void remember(saved.name, saved.defaultCategory)
    } catch {
      if (live.current) setGroceryError(remove ? `Couldn’t remove “${saved.name}” from saved items — try again.` :
        `Couldn’t quick-add “${saved.name}” — try again.`)
    }
  }

  const toggleCollapse = (cat: string) => {
    setCollapsed(prev => {
      const next = new Set(prev)
      next.has(cat) ? next.delete(cat) : next.add(cat)
      return next
    })
  }

  const [week, setWeek] = useState(() => weekIDFromDate(new Date()))
  const changed = context && (context.review.week !== week || context.review.inputs !== listKey ||
    !matchesReview(context, { recipes, metas, metasLoading, metasError }))
  const unavailable = review?.recipes.includes(null)
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>
    function refresh() {
      clearTimeout(timer)
      const now = new Date()
      setWeek(weekIDFromDate(now))
      const tomorrow = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1)
      timer = setTimeout(refresh, tomorrow.getTime() - now.getTime())
    }
    refresh()
    window.addEventListener('focus', refresh)
    window.addEventListener('pageshow', refresh)
    document.addEventListener('visibilitychange', refresh)
    return () => {
      clearTimeout(timer)
      window.removeEventListener('focus', refresh)
      window.removeEventListener('pageshow', refresh)
      document.removeEventListener('visibilitychange', refresh)
    }
  }, [])

  function closeReview() {
    attempt.current = null
    setContext(null)
  }

  // The UID-keyed session owns both refs. A returning UID gets a new mount.
  function active(token: symbol) {
    return live.current && attempt.current === token
  }

  function ensureCurrent(token: symbol, expectedWeek: string, inputs: string) {
    if (!active(token) || weekIDFromDate(new Date()) !== expectedWeek || currentInputs.current !== inputs ||
      catalog.current.metasLoading || catalog.current.metasError) throw new Error(stale)
  }

  async function previewRebuild() {
    const token = Symbol()
    attempt.current = token
    try {
      ensureCurrent(token, week, listKey)
      const plan = await getWeekPlan(user.uid, week)
      ensureCurrent(token, week, listKey)
      if (plan && plan.weekID !== week) throw new Error(stale)

      // Resolve each document once and preserve normalized plan order, including repeats.
      const ids = normalizePlanned(plan?.plannedRecipeIDs).map(entry => entry.recipeID)
      const shared = new Map<string, SharedRecipe>()
      await Promise.all([...new Set(ids)].map(async id => {
        if (!id || typeof id !== 'string') throw new Error(stale)
        const recipe = recipes.find(r => r.id === id) ?? await getRecipeById(id)
        if (!recipe) return
        if (recipe.id !== id) throw new Error(stale)
        shared.set(id, { id, title: recipe.title, content: recipe.content })
      }))
      ensureCurrent(token, week, listKey)
      const resolved = ids.map(id => {
        const recipe = shared.get(id)
        return recipe ? effectiveRecipe(recipe, metas) : null
      })
      const next: ReviewContext = {
        attempt: token, shared, review: { week, plan, inputs: listKey, recipes: resolved },
      }
      if (!matchesReview(next, catalog.current)) throw new Error(stale)
      setContext(next)
    } catch (error) {
      if (active(token)) setGroceryError(error instanceof Error && error.message === stale ? stale :
        'Couldn’t load this week’s plan. Try the preview again.')
    }
  }

  async function confirmRebuild() {
    if (!context || !review || changed || unavailable || !active(context.attempt)) return
    const token = context.attempt
    const assertCurrent = (observed?: GroceryItem[]) => {
      ensureCurrent(token, review.week, review.inputs)
      if (!matchesReview(context, catalog.current) ||
        (observed && snapshotKey(observed) !== review.inputs)) throw new Error(stale)
    }
    try {
      assertCurrent()
      const fresh = await getWeekPlan(user.uid, review.week)
      assertCurrent()
      if ((fresh && fresh.weekID !== review.week) || planKey(fresh) !== planKey(review.plan)) throw new Error(stale)
      await rebuildGroceryFromPlan(user.uid, review.plan?.plannedRecipeIDs ?? [], async id => {
        assertCurrent()
        const recipe = await getRecipeById(id)
        assertCurrent()
        if (!recipe) return null
        const expected = review.recipes.find(row => row?.recipeID === id)
        // The writer applies the metadata passed at confirmation. Check its body
        // too if the provider published equivalent overrides during this read.
        if (!expected || !matchesRecipe(expected, recipe, catalog.current.metas) ||
          (metas[id]?.overrides?.content || recipe.content) !== expected.content) throw new Error(stale)
        return recipe
      }, parseRecipeContent, metas, assertCurrent)
      // Acknowledgement can follow the batch's own snapshot. Only check ownership now.
      if (active(token)) {
        setRecentlyChecked(new Set())
        setCleanupMessage('Recipe items rebuilt.')
      }
    } catch (error) {
      if (active(token)) setGroceryError(error instanceof Error ? error.message : 'Couldn’t rebuild the grocery list. Try again.')
    } finally {
      if (active(token)) closeReview()
    }
  }

  function selectView(all: boolean) {
    setRecentlyChecked(new Set())
    setShowCheckedItems(all)
    setActionsFor(null)
    cancelEditItem()
  }

  function dismissAdd() {
    setShowAutocomplete(false)
    setShowAddItem(false)
    setNewItemName('')
    setNewItemQty('')
    setNewItemUnit('')
    setNewItemCategory('Other')
    addInput.current?.focus()
  }

  const focusFallback = useRef<HTMLElement | null>(null)
  const editOpener = useRef<HTMLButtonElement | null>(null)
  const restoreEdit = useRef(false)
  useLayoutEffect(() => {
    if (restoreEdit.current && !editingItemId) {
      restoreEdit.current = false
      if (document.activeElement === document.body) editOpener.current?.focus({ preventScroll: true })
    }
    const old = focusFallback.current
    if (old && !old.isConnected && document.activeElement === document.body) {
      remainingButton.current?.focus({ preventScroll: true })
    }
  })

  if (loading) return <div className="grocery-page grocery-loading">
    <LoadingErrorRetry loading error={null} retry={() => {}} loadingLabel="Loading grocery list…" className="min-h-[60vh]">{null}</LoadingErrorRetry>
  </div>

  const range = weekRange(week)
  const picker = items.find(item => item.id === categoryPickerFor)
  const notice = groceryError ? <p role="alert">{groceryError}</p> : cleanupMessage && <p role="status">{cleanupMessage}</p>
  const savedNotice = !preferencesReady && (savedState === 'error'
    ? <div role="alert">Couldn’t load saved items. Showing all unchecked groceries.
      <button onClick={() => { setSavedState('loading'); void loadSaved() }}>Retry</button></div>
    : <p role="status">Loading preferences. Showing all unchecked groceries.</p>)

  function preferenceActions(item: GroceryItem) {
    const preferred = isUsuallyOnHand(item, savedIdentityLookup)
    const key = 'preference:' + groceryIdentity(item.name)
    const disabled = !preferencesReady || bulk || pending.has(key) || pending.has('item:' + item.id)
    return <>
      <button disabled={disabled} aria-pressed={preferred}
        aria-label={preferred ? `Remove ${item.name} from Usually On Hand` : `Mark ${item.name} as Usually On Hand`}
        onClick={() => void run(key, () => updateUsuallyOnHandPreference(item))}>
        <House size={17} />{preferred ? 'Remove preference' : 'Usually on hand'}
      </button>
      {preferred && <button disabled={disabled}
        aria-label={item.needThisTrip ? `Usually Have ${item.name}` : `Need ${item.name} This Trip`}
        onClick={() => void run(key, () => updateNeedThisTrip(item, !item.needThisTrip))}>
        {item.needThisTrip ? 'Usually Have This' : 'Need This Trip'}
      </button>}
    </>
  }

  const reviewing = cleanupLoading || pending.has('preview')
  function renderRow(item: GroceryItem) {
    const open = actionsFor === item.id
    const key = 'item:' + item.id
    const saving = pending.has(key) || pending.has('preference:' + groceryIdentity(item.name))
    const disabled = saving || bulk
    const recent = item.isChecked && !showCheckedItems
    const source = recipeSources.get(item.id)!
    const links = <GroceryRecipeSources ingredientName={item.name} isManual={item.isManual}
      {...source} catalogState={recipeCatalogState} />
    const editing = editingItemId === item.id
    const number = editing ? parseQuantityNumber(editingItemQuantity || '0') : null
    return <div key={item.id} className="grocery-row" aria-busy={saving}
      onKeyDown={event => {
        if (event.key !== 'Escape' || !open) return
        if (editing) cancelEditItem()
        else setActionsFor(null)
        event.currentTarget.querySelector<HTMLButtonElement>('.grocery-more')?.focus()
      }}>
      <label className="grocery-check">
        <input type="checkbox" checked={item.isChecked} aria-disabled={disabled}
          aria-label={`Mark ${item.name} ${item.isChecked ? 'unchecked' : 'checked'}`}
          onChange={() => { if (!disabled) void run(key, () => toggleItem(item)) }} />
        <span>{[item.quantity, item.unit, item.name].filter(Boolean).join(' ')}</span>
        {saving ? <small role="status">Saving…</small> : recent && <small>Undo</small>}
      </label>
      <div className="grocery-desktop">{links}</div>
      <button className="grocery-more" aria-label={`More actions for ${item.name}`} aria-expanded={open}
        onClick={() => { cancelEditItem(); setActionsFor(open ? null : item.id) }}><Ellipsis /></button>
      {open && <div className="grocery-row-actions">
        {editing ? <form onKeyDown={submitOnEnter} onSubmit={e => { e.preventDefault(); void run(key, saveEditItem) }}>
          <input autoFocus aria-label="Edit item name" placeholder="name" value={editingItemName}
            onChange={e => setEditingItemName(e.target.value)} />
          <div className="grocery-line">
            <button type="button" aria-label="Decrease quantity" disabled={number === null || number < 1}
              onClick={() => setEditingItemQuantity(String((number ?? 1) - 1))}><Minus /></button>
            <input aria-label="Edit quantity" placeholder="qty" value={editingItemQuantity} onChange={e => setEditingItemQuantity(e.target.value)} />
            <button type="button" aria-label="Increase quantity" disabled={number === null}
              onClick={() => setEditingItemQuantity(String((number ?? 0) + 1))}><Plus /></button>
            <input aria-label="Edit unit" placeholder="unit" value={editingItemUnit} onChange={e => setEditingItemUnit(e.target.value)} />
          </div>
          <button type="submit" className="grocery-primary" disabled={disabled || !editingItemName.trim()}>Save</button>
          <button type="button" onClick={cancelEditItem}>Cancel</button>
        </form> : <>
          {preferenceActions(item)}
          {!item.id.includes('/') && <>
            <button disabled={disabled} title="Edit name" aria-label={`Edit ${item.name}`} ref={editOpener} onClick={() => startEditItem(item)}><Pencil size={16} />Edit</button>
            <button disabled={disabled || reviewing} aria-label={`Change category for ${item.name}`} aria-haspopup="dialog"
              aria-expanded={categoryPickerFor === item.id} onClick={() => setCategoryPickerFor(item.id)}><Tag size={16} />Category</button>
            <button disabled={disabled} className="grocery-danger" aria-label={`Remove ${item.name}`}
              onClick={() => void run(key, () => deleteItem(item))}><Trash2 size={16} />Remove</button>
          </>}
          {!!source.sourceCount && <details className="grocery-mobile"><summary>Used in {source.sourceCount}</summary>{links}</details>}
        </>}
      </div>}
    </div>
  }

  const suggestions = showAutocomplete && newItemName.trim()
    ? savedItems.filter(s => s.name.toLowerCase().includes(newItemName.trim().toLowerCase())).slice(0, 5) : []
  const selected = (cleanupChanges?.length ?? 0) - rejectedChanges.size
  const modal = pantry || picker || cleanupChanges || review || clearSnapshot
  return <div className="grocery-page" onFocusCapture={e => { focusFallback.current = e.target }}>
    <div className="grocery-inner">
      <div className="grocery-heading">
        <h1>Grocery list</h1>
        <Link className="grocery-primary" href="/plan"><ListChecks size={19} />Review plan</Link>
      </div>
      <div className="grocery-shop">
        <p className="grocery-hint">One list for all weeks. In Plan, add ingredients from a meal or add all uncooked meals.</p>
        {!modal && notice}
        <form className="grocery-add" onSubmit={event => { event.preventDefault(); void run('add', handleAddItem) }}
          onKeyDown={event => {
            submitOnEnter(event)
            if (event.key !== 'Escape') return
            if (suggestions.length) setShowAutocomplete(false)
            else dismissAdd()
          }}>
          <div className="grocery-line">
            <div className="grocery-input" onBlur={event => {
              if (!event.currentTarget.contains(event.relatedTarget)) setShowAutocomplete(false)
            }}>
              <input ref={addInput} aria-label="Item name" placeholder="Add an item" autoComplete="off" readOnly={addingItem}
                value={newItemName} onChange={e => { setNewItemName(e.target.value); setShowAutocomplete(true) }}
                onFocus={() => setShowAutocomplete(true)} />
              {!!suggestions.length && <div className="grocery-suggestions">
                {suggestions.map(s => <button key={s.id} type="button" onMouseDown={e => e.preventDefault()}
                  onClick={() => {
                    setNewItemName(s.name)
                    setNewItemCategory(s.defaultCategory)
                    addInput.current?.focus()
                    setShowAutocomplete(false)
                  }}>{s.name} · {s.defaultCategory}</button>)}
              </div>}
            </div>
            <button className="grocery-primary" type="submit" disabled={bulk || addingItem || !newItemName.trim()}>
              <Plus size={18} />{addingItem ? 'Adding…' : 'Add'}
            </button>
          </div>
          <button className="grocery-details" type="button" aria-expanded={showAddItem}
            onClick={() => setShowAddItem(!showAddItem)}>Quantity, unit, category & saved items <ChevronDown size={15} /></button>
          {!showAddItem && (newItemQty || newItemUnit || newItemCategory !== 'Other') &&
            <p className="grocery-hint">{newItemQty} {newItemUnit} · {newItemCategory}</p>}
          {showAddItem && <div className="grocery-fields">
            <div className="grocery-line">
              <input aria-label="Quantity" value={newItemQty} onChange={e => setNewItemQty(e.target.value)} placeholder="Qty" />
              <input aria-label="Unit" value={newItemUnit} onChange={e => setNewItemUnit(e.target.value)} placeholder="Unit" />
            </div>
            <select aria-label="Item category" value={newItemCategory} onChange={e => setNewItemCategory(e.target.value as GroceryCategory)}>
              {MANUAL_CATEGORIES.map(c => <option key={c} value={c}>{c}</option>)}
            </select>
            <button type="button" onClick={dismissAdd}>Cancel</button>
            {!!savedItems.length && <><h3>Previously added · most used first</h3>
              <div className="grocery-saved">{savedItems.map(s => {
                const key = 'preference:' + groceryIdentity(s.name)
                return <div key={s.id} className="grocery-line">
                  <span>{s.name}</span>
                  <button type="button" disabled={bulk || pending.has(key)} aria-label={`Add ${s.name} to list`}
                    onClick={() => void run(key, () => changeShortcut(s, false))}><Plus size={18} /></button>
                  <button type="button" disabled={bulk || pending.has(key)} aria-label={`Remove ${s.name} from saved items`}
                    onClick={() => void run(key, () => changeShortcut(s, true))}><Trash2 size={17} /></button>
                </div>
              })}</div></>}
          </div>}
        </form>

        <div className="grocery-tools">
          <button aria-haspopup="dialog" disabled={reviewing || bulk} onClick={() => setPantry(true)}><House size={17} />Usually on hand</button>
          <button aria-disabled={cleanupLoading} disabled={!!pending.size || !items.length} onClick={handleAICleanup} aria-describedby="cleanup-scope">
            <Sparkles size={17} />{cleanupLoading ? 'Reviewing…' : 'AI clean up list'}
          </button>
        </div>
        <p className="grocery-hint" id="cleanup-scope">AI reviews all {uncheckedCount} unchecked items, including pantry and manual items. You choose what to apply.</p>
        {lastCleaned && <p className="grocery-hint">Last cleaned {lastCleaned.toLocaleString()}</p>}
        {!pantry && savedNotice}

        <div className="grocery-view-controls">
          <button ref={remainingButton} onClick={() => selectView(false)} aria-pressed={!showCheckedItems}>Remaining ({remaining})</button>
          <button onClick={() => selectView(true)} aria-pressed={showCheckedItems}>All ({items.length})</button>
        </div>
        {!items.length ? <div className="grocery-empty"><h2>List is empty</h2>Add an item above or review your plan.</div>
          : !showCheckedItems && !remaining && preferencesReady && <div className="grocery-empty" role="status">
            {skipped ? <p>Nothing left for this trip. {skipped} unchecked in Usually on hand.</p>
              : <><p>All items checked</p><button onClick={() => selectView(true)}>Show checked ({checkedCount})</button></>}
          </div>}
        {recipeCatalogState === 'error' && !!items.length && <p className="grocery-desktop">
          Recipe links are temporarily unavailable. Your grocery list is still usable.
        </p>}
        {[...GROCERY_CATEGORIES, USUALLY_ON_HAND_SECTION].map(section => {
          const staple = section === USUALLY_ON_HAND_SECTION
          if (staple && !showCheckedItems) return null
          const rows = staple ? usuallyOnHandItems : grouped[section as GroceryCategory]
          const visible = showCheckedItems ? rows : rows.filter(i => !i.isChecked || recentlyChecked.has(i.id))
          if (!visible.length) return null
          const folded = collapsed.has(section)
          return <section key={section} className="grocery-category">
            <button className="grocery-category-header" onClick={() => toggleCollapse(section)} aria-expanded={!folded}>
              <span>{section}</span> ({showCheckedItems ? rows.length : rows.filter(i => !i.isChecked).length})
              <span className="grocery-desktop" aria-hidden="true">Used In</span>
              {folded ? <ChevronDown size={16} /> : <ChevronUp size={16} />}
            </button>
            {!folded && visible.map(renderRow)}
          </section>
        })}

        <section className="grocery-maintenance" aria-label="List options">
          <h2>List options</h2>
          <p>Applies to the whole list, including hidden items. Saved items stay separate.</p>
          <div className="grocery-tools">
            {!!checkedCount && <button disabled={!!pending.size || reviewing} onClick={() => void run('bulk', () => clear(false))}>Clear checked ({checkedCount})</button>}
            {!!items.length && <button className="grocery-danger" disabled={!!pending.size || reviewing} onClick={() => setClearSnapshot(listKey)}>Clear all</button>}
          </div>
          <p>Current week · {range.label}</p>
          {metasError && <p role="alert">Couldn’t load personal recipes. <button onClick={() => void refetchMetas().catch(() => {})}>Retry</button></p>}
          <button aria-disabled={pending.has('preview')} disabled={(!pending.has('preview') && !!pending.size) || cleanupLoading || !!metasLoading || !!metasError} onClick={() => void run('preview', previewRebuild)}>
            <RefreshCw size={17} />{pending.has('preview') ? 'Loading plan…' : 'Rebuild grocery list'}
          </button>
        </section>
      </div>
    </div>

    {pantry && <GroceryDialog title="Usually on hand" close={() => setPantry(false)}>
      <p>Skip these items in Remaining. Need This Trip brings an item back without changing your preference.</p>
      {notice}{savedNotice}
      {!items.length && <p>Add an item to your list first.</p>}
      {items.map(item => <div className="grocery-choice" key={item.id}>
        <strong>{item.name}{item.isChecked && ' · Checked'}{item.needThisTrip && isUsuallyOnHand(item, savedIdentityLookup) && ' · Needed this trip'}</strong>
        {preferenceActions(item)}
      </div>)}
      <button className="grocery-primary" onClick={() => setPantry(false)}>Done</button>
    </GroceryDialog>}

    {picker && <GroceryDialog title="Change category" close={() => setCategoryPickerFor(null)}>
      {notice}
      {[...MANUAL_CATEGORIES, null].map(category => category || picker.manualSection
        ? <button key={category ?? 'auto'} className="grocery-option" aria-pressed={getCategory(picker) === category}
            disabled={pending.has('item:' + picker.id)}
            onClick={() => void run('item:' + picker.id, () => setManualCategory(picker.id, category))}>
            {category ?? 'Reset to auto'}{getCategory(picker) === category && <Check size={16} />}
          </button>
        : null)}
    </GroceryDialog>}

    {clearSnapshot && <GroceryDialog title="Clear all items?" busy={bulk} close={() => setClearSnapshot(null)}>
      <p>Remove all {items.length} active items, including checked, manual and hidden items. Saved shortcuts stay. This cannot be undone.</p>
      <button disabled={bulk} onClick={() => setClearSnapshot(null)}>Cancel</button>
      {clearSnapshot !== listKey && !bulk && <p role="alert">The list changed. Cancel and review it again.</p>}
      <button disabled={bulk || clearSnapshot !== listKey} className="grocery-danger" onClick={() => void run('bulk', () => clear(true))}>Yes, clear all</button>
    </GroceryDialog>}

    {review && <GroceryDialog title="Rebuild grocery list" busy={bulk} close={closeReview}>
      <strong>Current week · {weekRange(review.week).label}</strong>
      <p>Replace all recipe items, including items from other weeks. Rebuilt recipe items lose their checkmarks. Manual items stay unchanged.</p>
      <p>Includes cooked and unscheduled meals. Partial purchases can’t be preserved.</p>
      {!review.recipes.length && <p role="alert">This plan is empty. Rebuilding may remove all recipe items.</p>}
      {normalizePlanned(review.plan?.plannedRecipeIDs).map(({ recipeID, day }, i) =>
        <p key={i} className="grocery-choice"><strong>{review.recipes[i]?.title || 'Recipe unavailable'}</strong>
          {day && day >= review.week && day <= weekRange(review.week).end ? day : 'Unscheduled'}
          {review.plan?.cookedRecipeIDs?.includes(recipeID) && ' · Cooked'}
        </p>)}
      {unavailable && <p role="alert">Resolve unavailable recipes in Plan before rebuilding.</p>}
      {changed && !bulk && <p role="alert">{stale}</p>}
      <button disabled={bulk} onClick={closeReview}>Cancel</button>
      <button className="grocery-danger" disabled={!!pending.size || !!changed || unavailable}
        onClick={() => void run('bulk', confirmRebuild)}>{bulk ? 'Rebuilding…' : 'Rebuild'}</button>
    </GroceryDialog>}

    {cleanupPlan && cleanupChanges && <GroceryDialog title="AI Suggestions" busy={applyingCleanup} close={() => setCleanupPlan(null)}>
      <p>{selected} of {cleanupChanges.length} changes will apply</p>
      {cleanupChanges.map((change, i) => {
        const rejected = rejectedChanges.has(i)
        const originals = [change.originalIndex, ...change.mergedWith].map(index => cleanupPlan.plan.items[index])
        return <div className="grocery-choice" key={i}>
          <strong>{rejected ? 'Rejected' : change.action}</strong>
          {originals.map(row => <p key={row.id}>Was {row.quantity} {row.unit} <span className="line-through">{row.name}</span> · {getCategory(row)}</p>)}
          {change.action === 'remove' ? <p>Remove from list</p> :
            <p>Proposed {change.quantity} {change.unit} {change.name} · {change.category}</p>}
          <button disabled={applyingCleanup} aria-pressed={rejected}
            aria-label={`${rejected ? 'Restore' : 'Reject'} change for ${originals[0].name}`}
            onClick={() => setRejectedChanges(previous => {
              const next = new Set(previous)
              if (next.has(i)) next.delete(i)
              else next.add(i)
              return next
            })}>{rejected ? 'Restore' : 'Reject'}</button>
        </div>
      })}
      <button disabled={applyingCleanup} onClick={() => setCleanupPlan(null)}>Discard</button>
      <button disabled={!!pending.size || !selected} className="grocery-primary" onClick={() => void run('bulk', applyCleanup)}>
        {applyingCleanup ? 'Saving…' : 'Apply changes'}
      </button>
    </GroceryDialog>}
  </div>
}
