'use client'

import SignInPrompt from '@/components/SignInPrompt'

import { useState, useEffect, useLayoutEffect, useMemo, useRef, type ComponentProps, type CSSProperties } from 'react'
import Link from 'next/link'
import { createPortal } from 'react-dom'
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
import { ShoppingCart, Check, Trash2, Loader2, Sparkles, ChevronDown, ChevronUp, X, CheckCheck, Plus, Minus, RefreshCw, Tag, Pencil, House } from 'lucide-react'
import { weekIDFromDate, getWeekPlan, rebuildGroceryFromPlan, getSavedGroceryItems, upsertSavedGroceryItem, deleteSavedGroceryItem, setGroceryItemNeedThisTrip, setSavedGroceryItemUsuallyOnHand, subscribeGroceryItems, applyGroceryCleanup, GroceryCleanupApplyError, type GroceryItem, type SavedGroceryItem } from '@/lib/userdata'
import { getRecipeById, parseRecipeContent } from '@/lib/recipes'
import { parseIngredient, normalizeNoun, mergeQuantities, MEASUREMENT_WORDS_RE } from '@/lib/ingredientParser'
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

const CATEGORY_EMOJI: Record<GroceryCategory, string> = {
  'Produce': '🥦',
  'Meat & Seafood': '🥩',
  'Dairy & Eggs': '🧀',
  'Bakery & Bread': '🍞',
  'Pantry & Dry Goods': '🍚',
  'Canned & Jarred': '🥫',
  'Sauces & Condiments': '🫙',
  'Spices & Seasonings': '🌶️',
  'Nuts, Seeds & Nut Butters': '🥜',
  'Beverages': '🧃',
  'Other': '🛒',
}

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

export default function GroceryPage() {
  const { user } = useAuth()
  const { metas, recipes, recipesLoading, recipesError, requestCatalog } = useAppData()
  const [items, setItems] = useState<GroceryItem[]>([])
  const [loading, setLoading] = useState(true)
  const [snapshotOwner, setSnapshotOwner] = useState<string | null>(null)
  const [subscriptionError, setSubscriptionError] = useState('')
  const [subscriptionAttempt, setSubscriptionAttempt] = useState(0)
  const [groceryError, setGroceryError] = useState('')
  const [collapsed, setCollapsed] = useState<Set<string>>(
    () => new Set([USUALLY_ON_HAND_SECTION]),
  )
  const [categoryPickerFor, setCategoryPickerFor] = useState<string | null>(null)
  // Viewport-fixed coords for the category menu — it's portaled to <body> so the
  // category tile's overflow-hidden can't clip it (small tiles cut it off before).
  const [pickerStyle, setPickerStyle] = useState<CSSProperties | null>(null)
  const categoryTriggerRef = useRef<HTMLButtonElement | null>(null)
  const categoryMenuRef = useRef<HTMLDivElement | null>(null)
  const [cleanupLoading, setCleanupLoading] = useState(false)
  const [cleanupPlan, setCleanupPlan] = useState<{ uid: string; plan: GroceryCleanupPlan } | null>(null)
  const cleanupChanges = cleanupPlan?.uid === user?.uid ? cleanupPlan?.plan.changes ?? null : null
  const [cleanupMessage, setCleanupMessage] = useState('')
  const cleanupOwner = useRef(user?.uid)
  useLayoutEffect(() => { cleanupOwner.current = user?.uid; }, [user?.uid])
  const [rejectedChanges, setRejectedChanges] = useState<Set<number>>(new Set())
  const [applyingCleanup, setApplyingCleanup] = useState(false)
  const [showAddItem, setShowAddItem] = useState(false)
  const [newItemName, setNewItemName] = useState('')
  const [newItemQty, setNewItemQty] = useState('')
  const [newItemUnit, setNewItemUnit] = useState('')
  const [newItemCategory, setNewItemCategory] = useState<GroceryCategory>('Other')
  const [addingItem, setAddingItem] = useState(false)
  const [showRebuildConfirm, setShowRebuildConfirm] = useState(false)
  const [rebuilding, setRebuilding] = useState(false)
  const [rebuildDone, setRebuildDone] = useState(false)
  const [lastCleaned, setLastCleaned] = useState<Date | null>(null)
  const [savedItems, setSavedItems] = useState<SavedGroceryItem[]>([])
  const [showAutocomplete, setShowAutocomplete] = useState(false)
  const [confirmClearAll, setConfirmClearAll] = useState(false)
  const [editingItemId, setEditingItemId] = useState<string | null>(null)
  const [editingItemName, setEditingItemName] = useState('')
  const [editingItemQuantity, setEditingItemQuantity] = useState('')
  const [editingItemUnit, setEditingItemUnit] = useState('')
  const [showCheckedItems, setShowCheckedItems] = useState(false)
  const [actionsFor, setActionsFor] = useState<string | null>(null)
  const [recentlyChecked, setRecentlyChecked] = useState<Set<string>>(new Set())
  const [updatingUsuallyOnHand, setUpdatingUsuallyOnHand] = useState<Set<string>>(new Set())
  const [updatingNeedThisTrip, setUpdatingNeedThisTrip] = useState<Set<string>>(new Set())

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
    if (!user || !editingItemId) return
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
      cancelEditItem()
    } catch (e) {
      console.error('Failed to save item:', e)
      setGroceryError('Couldn’t save the item changes — try again.')
    }
  }

  const cancelEditItem = () => {
    setEditingItemId(null)
    setEditingItemName('')
    setEditingItemQuantity('')
    setEditingItemUnit('')
  }

  useEffect(() => {
    if (!confirmClearAll) return
    const timer = setTimeout(() => setConfirmClearAll(false), 5000)
    return () => clearTimeout(timer)
  }, [confirmClearAll])

  useEffect(() => {
    setItems([])
    setSnapshotOwner(null)
    setRecentlyChecked(new Set())
    setCleanupPlan(null)
    setRejectedChanges(new Set())
    setCleanupMessage('')
    if (!user) { setLoading(false); setSubscriptionError(''); return }
    setLoading(true)
    setSubscriptionError('')
    let active = true
    const owner = user.uid
    const unsub = subscribeGroceryItems(owner, data => {
      if (!active) return
      setSnapshotOwner(owner)
      setItems(data)
      if (data.length) requestCatalog?.()
      setLoading(false)
      setSubscriptionError('')
    }, error => {
      if (!active) return
      setSnapshotOwner(owner)
      setSubscriptionError(error.message || 'The grocery list stopped updating')
      setLoading(false)
    })
    return () => { active = false; unsub() }
  }, [user, subscriptionAttempt, requestCatalog])

  useEffect(() => {
    const stored = localStorage.getItem('mea-grocery-last-cleaned')
    if (stored) setLastCleaned(new Date(parseInt(stored)))
  }, [])

  useEffect(() => {
    if (!user) return
    getSavedGroceryItems(user.uid).then(setSavedItems).catch(e => {
      console.error('Failed to load saved grocery items:', e)
      setGroceryError('Couldn’t load your previously added items.')
    })
  }, [user])

  const savedIdentityLookup = useMemo(
    () => buildSavedGroceryIdentityLookup(savedItems),
    [savedItems],
  )

  const { categories: grouped, usuallyOnHand: usuallyOnHandItems } = useMemo(() => {
    const visible = items.filter(item => showCheckedItems || !item.isChecked || recentlyChecked.has(item.id))
    const sections = deriveGrocerySections(visible, savedItems, true)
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
  }, [items, savedItems, showCheckedItems, recentlyChecked])

  const uncheckedCount = items.filter(i => !i.isChecked).length
  const checkedCount = items.filter(i => i.isChecked).length
  const visibleItemCount = items.filter(item => showCheckedItems || !item.isChecked || recentlyChecked.has(item.id)).length

  const toggleItem = async (item: GroceryItem) => {
    if (!user) return
    setGroceryError('')
    setRecentlyChecked(previous => { const next = new Set(previous); if (item.isChecked) next.delete(item.id); else next.add(item.id); return next })
    try {
      const ref = doc(db, 'users', user.uid, 'pantry', 'root', 'groceryItems', item.id)
      await updateDoc(ref, { isChecked: !item.isChecked })
    } catch {
      setRecentlyChecked(previous => { const next = new Set(previous); if (item.isChecked) next.add(item.id); else next.delete(item.id); return next })
      setGroceryError(`Couldn’t update “${item.name}” — try again.`)
    }
  }

  const deleteItem = async (item: GroceryItem) => {
    if (!user || item.id.includes('/')) return
    setGroceryError('')
    try {
      await deleteDoc(doc(db, 'users', user.uid, 'pantry', 'root', 'groceryItems', item.id))
    } catch {
      setGroceryError(`Couldn’t delete “${item.name}” — try again.`)
    }
  }

  const updateUsuallyOnHandPreference = async (item: GroceryItem) => {
    if (!user) return
    const identity = groceryIdentity(item.name)
    if (!identity || updatingUsuallyOnHand.has(identity)) return
    const nextValue = !isUsuallyOnHand(item, savedIdentityLookup)
    setGroceryError('')
    setUpdatingUsuallyOnHand(previous => new Set(previous).add(identity))

    try {
      // Marking the durable preference means "normally have this", so clear
      // any stale trip exception first. If the preference write then fails,
      // the item remains an ordinary shopping item and no visible state is
      // corrupted.
      if (nextValue) {
        await setGroceryItemNeedThisTrip(user.uid, item.id, false)
        setItems(previous => previous.map(candidate =>
          candidate.id === item.id ? { ...candidate, needThisTrip: false } : candidate,
        ))
      }
      const savedItem = await setSavedGroceryItemUsuallyOnHand(
        user.uid,
        item.name,
        getCategory(item),
        nextValue,
      )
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
          setItems(previous => previous.map(candidate =>
            candidate.id === item.id ? { ...candidate, needThisTrip: false } : candidate,
          ))
        } catch (error) {
          console.error('Failed to clear inactive Need This Trip metadata:', error)
          setGroceryError(`“${item.name}” is no longer Usually On Hand, but its inactive trip marker couldn’t be cleared.`)
        }
      }
    } catch (error) {
      console.error('Failed to update Usually On Hand preference:', error)
      setGroceryError(`Couldn’t update “${item.name}” — try again.`)
    } finally {
      setUpdatingUsuallyOnHand(previous => {
        const next = new Set(previous)
        next.delete(identity)
        return next
      })
    }
  }

  const updateNeedThisTrip = async (item: GroceryItem, needThisTrip: boolean) => {
    if (!user || updatingNeedThisTrip.has(item.id)) return
    setGroceryError('')
    setUpdatingNeedThisTrip(previous => new Set(previous).add(item.id))
    try {
      await setGroceryItemNeedThisTrip(user.uid, item.id, needThisTrip)
      setItems(previous => previous.map(candidate =>
        candidate.id === item.id ? { ...candidate, needThisTrip } : candidate,
      ))
    } catch (error) {
      console.error('Failed to update Need This Trip:', error)
      setGroceryError(`Couldn’t update “${item.name}” — try again.`)
    } finally {
      setUpdatingNeedThisTrip(previous => {
        const next = new Set(previous)
        next.delete(item.id)
        return next
      })
    }
  }

  // Dismiss the category menu on scroll/resize/Escape or a click outside it — the
  // menu is position:fixed (portaled), so it must close rather than float away.
  useEffect(() => {
    if (!categoryPickerFor) return
    const close = () => setCategoryPickerFor(null)
    categoryMenuRef.current?.querySelector<HTMLButtonElement>('button')?.focus()
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.stopPropagation(); close(); categoryTriggerRef.current?.focus() } }
    const onPointer = (e: Event) => {
      if (!(e.target as HTMLElement).closest?.('[data-cat-picker]')) close()
    }
    window.addEventListener('scroll', close, true)
    window.addEventListener('resize', close)
    window.addEventListener('keydown', onKey)
    window.addEventListener('pointerdown', onPointer, true)
    return () => {
      window.removeEventListener('scroll', close, true)
      window.removeEventListener('resize', close)
      window.removeEventListener('keydown', onKey)
      window.removeEventListener('pointerdown', onPointer, true)
    }
  }, [categoryPickerFor])

  const setManualCategory = async (itemId: string, category: GroceryCategory | null) => {
    if (!user) return
    setGroceryError('')
    try {
      const ref = doc(db, 'users', user.uid, 'pantry', 'root', 'groceryItems', itemId)
      await updateDoc(ref, { manualSection: category || null })
      setCategoryPickerFor(null)
    } catch {
      setGroceryError('Couldn’t change that item’s category — try again.')
    }
  }

  const clearChecked = async () => {
    if (!user) return
    setGroceryError('')
    try {
      const operations = items
        .filter(item => item.isChecked)
        .map<FirestoreBatchOperation>(item => batch => {
          batch.delete(doc(db, 'users', user.uid, 'pantry', 'root', 'groceryItems', item.id))
        })
      await commitFirestoreBatches(db, operations)
    } catch {
      setGroceryError('Couldn’t clear the checked items — try again.')
    }
  }

  const clearAll = async () => {
    if (!user) return
    setGroceryError('')
    try {
      const operations = items.map<FirestoreBatchOperation>(item => batch => {
        batch.delete(doc(db, 'users', user.uid, 'pantry', 'root', 'groceryItems', item.id))
      })
      await commitFirestoreBatches(db, operations)
      setConfirmClearAll(false)
    } catch {
      setGroceryError('Couldn’t clear the grocery list — try again.')
    }
  }

  const markCleanupComplete = () => {
    const now = new Date()
    setLastCleaned(now)
    // Storage availability must not turn a successful save into a retryable failure.
    try { localStorage.setItem('mea-grocery-last-cleaned', now.getTime().toString()) } catch { /* optional local history */ }
  }

  const handleAICleanup = async () => {
    if (!user || cleanupLoading) return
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
        if (cleanupOwner.current !== owner) throw new Error('Please sign in again to clean up your grocery list.')
        let token: string
        try { token = await user.getIdToken() } catch {
          throw new Error('Please sign in again to clean up your grocery list.')
        }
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
      if (cleanupOwner.current !== owner) return
      if (plan.changes.length) setCleanupPlan({ uid: owner, plan })
      else {
        setCleanupMessage('No items need cleanup.')
        markCleanupComplete()
      }
    } catch (error) {
      if (cleanupOwner.current === owner) {
        setGroceryError(error instanceof Error ? error.message : 'Cleanup could not be completed safely. Please try again.')
      }
    } finally {
      setCleanupLoading(false)
    }
  }

  const applyCleanup = async () => {
    if (!user || !cleanupPlan || cleanupPlan.uid !== user.uid || applyingCleanup) return
    const owner = user.uid
    setApplyingCleanup(true)
    setGroceryError('')
    setCleanupMessage('')
    try {
      await applyGroceryCleanup(owner, cleanupPlan.plan, rejectedChanges)
      if (cleanupOwner.current !== owner) return
      markCleanupComplete()
      setCleanupMessage('Cleanup changes saved.')
    } catch (error) {
      if (cleanupOwner.current === owner) {
        setGroceryError(error instanceof GroceryCleanupApplyError
          ? error.message
          : 'Cleanup changes could not be fully saved. Please review the list and run cleanup again.')
      }
    } finally {
      // A failed or partially saved plan must never be replayed against newer data.
      setCleanupPlan(null)
      setRejectedChanges(new Set())
      setApplyingCleanup(false)
    }
  }

  // Per-item AI fallback: ask the server to split ONE line the deterministic
  // parser was unsure about. Returns null on any failure so the caller keeps the
  // line as-is (never worse than today).
  const aiParseLine = async (
    line: string,
  ): Promise<{ quantity: string; unit: string; name: string } | null> => {
    if (!user) return null
    try {
      const token = await user.getIdToken()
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
    if (!user || !newItemName.trim()) return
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
      const target = items.find(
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
      setNewItemName('')
      setNewItemQty('')
      setNewItemUnit('')
      setNewItemCategory('Other')
      setShowAddItem(false)
    } catch (e) {
      console.error('Add item error:', e)
      setGroceryError('Couldn’t add that item — try again.')
      return
    } finally {
      setAddingItem(false)
    }
    // Save the cleaned item name to savedGroceryItems in the background — must
    // not block form flow.
    upsertSavedGroceryItem(user.uid, finalName, category)
      .then(() => getSavedGroceryItems(user.uid))
      .then(setSavedItems)
      .catch(e => {
        console.error('Failed to save grocery item to saved list:', e)
        setGroceryError('The item was added, but it couldn’t be saved for quick reuse.')
      })
  }

  const toggleCollapse = (cat: string) => {
    setCollapsed(prev => {
      const next = new Set(prev)
      next.has(cat) ? next.delete(cat) : next.add(cat)
      return next
    })
  }

  const handleRebuildGrocery = async () => {
    if (!user) return
    setRebuilding(true)
    setShowRebuildConfirm(false)
    setGroceryError('')
    try {
      const currentWeekID = weekIDFromDate(new Date())
      const plan = await getWeekPlan(user.uid, currentWeekID)
      const recipeIDs = plan?.plannedRecipeIDs || []
      await rebuildGroceryFromPlan(user.uid, recipeIDs, getRecipeById, parseRecipeContent, metas)
      setRebuildDone(true)
      setTimeout(() => setRebuildDone(false), 2000)
    } catch (error) {
      setGroceryError(error instanceof Error ? error.message : 'Couldn’t rebuild the grocery list. Try again.')
    } finally {
      setRebuilding(false)
    }
  }

  if (!user) {
    return <SignInPrompt title="Grocery" message="Sign in to view your grocery list" />
  }

  if (loading || snapshotOwner !== user.uid || subscriptionError) {
    return (
      <div className="grocery-page grocery-loading">
      <LoadingErrorRetry
        loading={loading || snapshotOwner !== user.uid}
        error={subscriptionError}
        retry={() => setSubscriptionAttempt(attempt => attempt + 1)}
        loadingLabel="Loading grocery list…"
        errorPrefix="Couldn’t load your grocery list."
        className="min-h-[60vh]"
      >
        {null}
      </LoadingErrorRetry>
      </div>
    )
  }

  return (
    <div className="grocery-page"><div className="grocery-inner">
      {/* Header */}
      <div className="flex items-start justify-between mb-6">
        <div>
          <h1 className="font-display text-5xl text-cream font-light tracking-tight mb-1">Grocery</h1>
          <p className="text-faint text-sm font-body">
            {uncheckedCount} item{uncheckedCount !== 1 ? 's' : ''} remaining
            {checkedCount > 0 && ` · ${checkedCount} checked`}
          </p>
        </div>

      </div>

      {(groceryError || cleanupMessage) && (
        <p role={groceryError ? 'alert' : 'status'} className={`text-xs font-body mb-4 rounded-xl border px-3 py-2 ${groceryError ? 'text-red-400 border-red-400/20 bg-red-400/5' : 'text-cream border-border bg-surface'}`}>
          {groceryError || cleanupMessage}
        </p>
      )}

      {/* Add Item button + form */}
      <div className="mb-4">
        {showAddItem ? (
          <div className="bg-surface border border-border rounded-2xl p-4 space-y-3">
            <p className="text-faint text-xs font-body uppercase tracking-widest">Add Item</p>
            <div className="grocery-entry-fields flex gap-2">
              <input
                aria-label="Quantity"
                value={newItemQty}
                onChange={e => setNewItemQty(e.target.value)}
                placeholder="Qty"
                className="input-field w-20 shrink-0"
              />
              <input
                aria-label="Unit"
                value={newItemUnit}
                onChange={e => setNewItemUnit(e.target.value)}
                onKeyDown={e => e.key === 'Enter' && handleAddItem()}
                placeholder="Unit"
                className="input-field w-20 shrink-0"
              />
              <div className="relative flex-1">
                <input
                  aria-label="Item name"
                  value={newItemName}
                  onChange={e => {
                    setNewItemName(e.target.value)
                    setShowAutocomplete(e.target.value.length > 0)
                  }}
                  onKeyDown={e => e.key === 'Enter' && handleAddItem()}
                  onBlur={() => setTimeout(() => setShowAutocomplete(false), 150)}
                  onFocus={() => newItemName.length > 0 && setShowAutocomplete(true)}
                  placeholder="Item name"
                  className="input-field w-full"
                  autoFocus
                />
                {showAutocomplete && newItemName.length > 0 && (() => {
                  const matches = savedItems
                    .filter(s => s.name.toLowerCase().includes(newItemName.toLowerCase()))
                    .slice(0, 5)
                  if (!matches.length) return null
                  return (
                    <div className="absolute left-0 right-0 top-full mt-1 z-30 bg-surface border border-border rounded-xl shadow-lg overflow-hidden">
                      {matches.map(s => (
                        <button
                          key={s.id}
                          onMouseDown={e => {
                            e.preventDefault()
                            setNewItemName(s.name)
                            setNewItemCategory(s.defaultCategory)
                            setShowAutocomplete(false)
                          }}
                          className="w-full flex items-center gap-2 px-3 py-2 text-sm font-body text-cream hover:bg-card transition-colors"
                        >
                          <span>{CATEGORY_EMOJI[s.defaultCategory]}</span>
                          <span className="truncate">{s.name}</span>
                        </button>
                      ))}
                    </div>
                  )
                })()}
              </div>
            </div>
            <select
              aria-label="Item category"
              value={newItemCategory}
              onChange={e => setNewItemCategory(e.target.value as GroceryCategory)}
              className="input-field w-full"
            >
              {MANUAL_CATEGORIES.map(c => (
                <option key={c} value={c}>{CATEGORY_EMOJI[c]} {c}</option>
              ))}
            </select>
            <div className="flex gap-2">
              <button onClick={() => setShowAddItem(false)} className="btn-ghost flex-1 text-xs">Cancel</button>
              <button
                onClick={handleAddItem}
                disabled={addingItem || !newItemName.trim()}
                className="btn-primary flex-1 text-xs flex items-center justify-center gap-1.5"
              >
                {addingItem ? <Loader2 size={12} className="animate-spin" /> : <Plus size={12} />}
                Add to list
              </button>
            </div>

            {/* Previously added saved items */}
            {savedItems.length > 0 && (
              <div>
                <p className="text-faint text-xs font-body uppercase tracking-widest mb-2">Previously added</p>
                <div className="max-h-48 overflow-y-auto space-y-1">
                  {savedItems.map(s => (
                    <div key={s.id} className="flex items-center gap-2 px-2 py-1.5 rounded-lg hover:bg-card/50 transition-colors">
                      <span className="text-cream text-sm font-body flex-1 truncate">{s.name}</span>
                      <span className="text-sm shrink-0">{CATEGORY_EMOJI[s.defaultCategory]}</span>
                      <button
                        onClick={async () => {
                          if (!user) return
                          setGroceryError('')
                          try {
                            const sanitizeId = (str: string) => str.replace(/[/\\]/g, '-').replace(/[^a-zA-Z0-9-_]/g, '-').substring(0, 80)
                            const quickId = sanitizeId(s.name.toLowerCase()) + '-' + Date.now()
                            const ref = doc(db, 'users', user.uid, 'pantry', 'root', 'groceryItems', quickId)
                            await setDoc(ref, {
                              id: quickId,
                              name: s.name,
                              quantity: '',
                              unit: '',
                              isChecked: false,
                              isManual: true,
                              manualSection: s.defaultCategory,
                              sourceRecipeIDs: [],
                              createdAt: serverTimestamp(),
                              updatedAt: serverTimestamp(),
                            })
                          } catch (e) {
                            console.error('Quick-add error:', e)
                            setGroceryError(`Couldn’t quick-add “${s.name}” — try again.`)
                            return
                          }
                          upsertSavedGroceryItem(user.uid, s.name, s.defaultCategory)
                            .then(() => getSavedGroceryItems(user.uid))
                            .then(setSavedItems)
                            .catch(e => {
                              console.error('Failed to update saved item:', e)
                              setGroceryError('The item was added, but its saved shortcut couldn’t be refreshed.')
                            })
                        }}
                        className="text-amber hover:text-amber/80 transition-colors shrink-0 p-1"
                        title="Add to list" aria-label={`Add ${s.name} to list`}
                      >
                        <Plus size={14} />
                      </button>
                      <button
                        onClick={async () => {
                          if (!user) return
                          setGroceryError('')
                          try {
                            await deleteSavedGroceryItem(user.uid, s.id)
                            setSavedItems(prev => prev.filter(i => i.id !== s.id))
                          } catch (e) {
                            console.error('Failed to delete saved item:', e)
                            setGroceryError(`Couldn’t remove “${s.name}” from saved items — try again.`)
                          }
                        }}
                        className="text-faint hover:text-red-400 transition-colors shrink-0 p-1"
                        title="Remove from saved" aria-label={`Remove ${s.name} from saved items`}
                      >
                        <Trash2 size={12} />
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        ) : (
          <button
            onClick={() => setShowAddItem(true)}
            className="grocery-add"
          >
            <Plus size={18} />
            Add item manually
          </button>
        )}
      </div>

      <div className="grocery-view-controls">
        <button onClick={() => { setRecentlyChecked(new Set()); setShowCheckedItems(false) }} aria-pressed={!showCheckedItems}>Remaining</button>
        <button onClick={() => { setRecentlyChecked(new Set()); setShowCheckedItems(true) }} aria-pressed={showCheckedItems}>All ({items.length})</button>
      </div>

      {/* Empty state */}
      {items.length === 0 && (
        <div className="text-center py-20 border border-border rounded-2xl">
          <ShoppingCart size={40} className="text-faint mx-auto mb-4" />
          <p className="font-display text-2xl text-faint font-light mb-2">List is empty</p>
          <p className="text-faint text-sm font-body">Add recipes to your meal plan to populate your grocery list</p>
          <Link href="/plan" className="btn-ghost mt-3 inline-flex">Open Meal Plan</Link>
        </div>
      )}

      {items.length > 0 && visibleItemCount === 0 && (
        <div className="text-center py-16 border border-border rounded-2xl">
          <CheckCheck size={36} className="text-faint mx-auto mb-4" />
          <p className="font-display text-2xl text-faint font-light mb-2">All items checked</p>
          <button
            onClick={() => setShowCheckedItems(true)}
            className="btn-ghost inline-flex items-center gap-1.5 text-xs"
          >
            <ChevronDown size={13} />
            Show checked ({checkedCount})
          </button>
        </div>
      )}

      {recipeCatalogState === 'error' && items.length > 0 && (
        <p className="hidden lg:block mb-4 text-xs font-body text-muted">
          Recipe links are temporarily unavailable. Your grocery list is still usable.
        </p>
      )}

      {/* Grouped items */}
      <div className="space-y-4">
        {[...GROCERY_CATEGORIES, USUALLY_ON_HAND_SECTION].map(section => {
          const isUsuallyOnHandSection = section === USUALLY_ON_HAND_SECTION
          const catItems = isUsuallyOnHandSection
            ? usuallyOnHandItems
            : grouped[section as GroceryCategory]
          if (!catItems.length) return null
          const isCollapsed = collapsed.has(section)
          const checkedInCat = catItems.filter(i => i.isChecked).length

          return (
            <div key={section} className="bg-surface border border-border rounded-2xl overflow-hidden">
              {/* Category header */}
              <button
                onClick={() => toggleCollapse(section)}
                aria-expanded={!isCollapsed}
                className="grocery-category-header w-full flex items-center justify-between px-4 py-3 hover:bg-card/50 transition-colors"
              >
                <div className="flex items-center gap-2.5">
                  {isUsuallyOnHandSection
                    ? <House size={16} className="text-amber" />
                    : <span className="text-base">{CATEGORY_EMOJI[section as GroceryCategory]}</span>}
                  <span className="font-body font-medium text-cream text-sm">
                    {isUsuallyOnHandSection
                      ? `${USUALLY_ON_HAND_SECTION} (${catItems.length})`
                      : section}
                  </span>
                  {!isUsuallyOnHandSection && (
                    <span className="text-faint text-xs font-body">
                      {showCheckedItems && checkedInCat > 0 ? `${checkedInCat}/${catItems.length}` : catItems.length}
                    </span>
                  )}
                </div>
                <span className="flex items-center justify-end lg:justify-between lg:w-56 xl:w-72 shrink-0">
                  <span aria-hidden="true" className="hidden lg:inline font-body text-xs text-muted">Used In</span>
                  {isCollapsed ? <ChevronDown size={14} className="text-faint" /> : <ChevronUp size={14} className="text-faint" />}
                </span>
              </button>

              {/* Items */}
              {!isCollapsed && (
                <div className="divide-y divide-border/50">
                  {catItems.map(item => (
                    <div
                      key={item.id}
                      className="grocery-row flex items-center gap-3 px-4 py-3 transition-colors"
                    >
                      {/* Checkbox */}
                      <button
                        onClick={() => toggleItem(item)}
                        aria-label={item.isChecked ? `Mark ${item.name} unchecked` : `Mark ${item.name} checked`}
                        aria-pressed={item.isChecked}
                        className={`grocery-check rounded-full border flex items-center justify-center shrink-0 transition-all ${
                          item.isChecked
                            ? 'bg-amber border-amber'
                            : 'border-border hover:border-amber/50'
                        }`}
                      >
                        {item.isChecked && <Check size={11} className="text-ink" />}
                      </button>

                      {/* Name (edit mode or display mode) */}
                      {editingItemId === item.id ? (
                        <div className="flex-1 flex items-center gap-1.5 min-w-0">
                          <input
                            value={editingItemQuantity}
                            onChange={e => setEditingItemQuantity(e.target.value)}
                            onKeyDown={e => {
                              if (e.key === 'Enter') saveEditItem()
                              else if (e.key === 'Escape') cancelEditItem()
                            }}
                            placeholder="qty"
                            className="w-12 shrink-0 bg-card border border-amber/30 rounded-lg px-1.5 py-1 text-sm font-body text-cream outline-none focus:border-amber/60"
                          />
                          <input
                            value={editingItemUnit}
                            onChange={e => setEditingItemUnit(e.target.value)}
                            onKeyDown={e => {
                              if (e.key === 'Enter') saveEditItem()
                              else if (e.key === 'Escape') cancelEditItem()
                            }}
                            placeholder="unit"
                            className="w-16 shrink-0 bg-card border border-amber/30 rounded-lg px-1.5 py-1 text-sm font-body text-cream outline-none focus:border-amber/60"
                          />
                          <input
                            value={editingItemName}
                            onChange={e => setEditingItemName(e.target.value)}
                            onKeyDown={e => {
                              if (e.key === 'Enter') saveEditItem()
                              else if (e.key === 'Escape') cancelEditItem()
                            }}
                            placeholder="name"
                            autoFocus
                            className="flex-1 min-w-0 bg-card border border-amber/30 rounded-lg px-2 py-1 text-sm font-body text-cream outline-none focus:border-amber/60"
                          />
                          <button
                            onClick={saveEditItem}
                            className="text-green-400 hover:text-green-300 transition-colors shrink-0 p-1"
                            title="Save"
                          >
                            <Check size={12} />
                          </button>
                          <button
                            onClick={cancelEditItem}
                            className="text-faint hover:text-cream transition-colors shrink-0 p-1"
                            title="Cancel"
                          >
                            <X size={12} />
                          </button>
                        </div>
                      ) : (
                        <div className="flex-1 min-w-0">
                          <p className={`text-sm font-body ${item.isChecked ? 'text-faint line-through' : 'text-cream'}`}>
                            {item.quantity && item.unit
                              ? `${item.quantity} ${item.unit} ${item.name}`
                              : item.quantity
                              ? `${item.quantity} ${item.name}`
                              : item.name}
                          </p>
                        </div>
                      )}

                      <button className="grocery-more" aria-label={`More actions for ${item.name}`} aria-expanded={actionsFor === item.id}
                        onClick={() => setActionsFor(actionsFor === item.id ? null : item.id)}
                        onKeyDown={e => { if (e.key === 'Escape') { setActionsFor(null); e.currentTarget.focus() } }}>•••</button>
                      <div className={`grocery-row-actions ${actionsFor === item.id ? 'is-open' : ''}`} onKeyDown={e => {
                        if (e.key === 'Escape') { setActionsFor(null); (e.currentTarget.previousElementSibling as HTMLElement | null)?.focus() }
                      }}>
                      {/* Persistent ingredient preference */}
                      {editingItemId !== item.id && (
                        <button
                          onClick={() => { void updateUsuallyOnHandPreference(item) }}
                          disabled={updatingUsuallyOnHand.has(groceryIdentity(item.name))}
                          aria-label={
                            isUsuallyOnHand(item, savedIdentityLookup)
                              ? `Remove ${item.name} from Usually On Hand`
                              : `Mark ${item.name} as Usually On Hand`
                          }
                          title={
                            isUsuallyOnHand(item, savedIdentityLookup)
                              ? 'Remove from Usually On Hand'
                              : 'Mark as Usually On Hand'
                          }
                          className={`transition-colors shrink-0 p-1 disabled:opacity-40 ${
                            isUsuallyOnHand(item, savedIdentityLookup)
                              ? 'text-amber hover:text-amber/80'
                              : 'text-faint hover:text-amber'
                          }`}
                        >
                          {updatingUsuallyOnHand.has(groceryIdentity(item.name))
                            ? <Loader2 size={12} className="animate-spin" />
                            : <House size={12} />}
                        </button>
                      )}

                      {/* Temporary active-list exception. It is available only
                          while the durable Usually On Hand preference is true. */}
                      {editingItemId !== item.id && isUsuallyOnHand(item, savedIdentityLookup) && (
                        <button
                          onClick={() => { void updateNeedThisTrip(item, item.needThisTrip !== true) }}
                          disabled={updatingNeedThisTrip.has(item.id)}
                          aria-label={
                            item.needThisTrip === true
                              ? `Usually Have ${item.name}`
                              : `Need ${item.name} This Trip`
                          }
                          className="shrink-0 rounded-lg border border-amber/20 px-2 py-1 text-[10px] font-body text-amber hover:bg-amber/10 transition-colors disabled:opacity-40"
                        >
                          {updatingNeedThisTrip.has(item.id)
                            ? <Loader2 size={11} className="animate-spin" />
                            : item.needThisTrip === true ? 'Usually Have This' : 'Need This Trip'}
                        </button>
                      )}

                      {/* Edit button */}
                      {editingItemId !== item.id && !item.id.includes('/') && (
                        <button
                          onClick={() => startEditItem(item)}
                          className="text-faint hover:text-amber transition-colors shrink-0 p-1"
                          title="Edit name" aria-label={`Edit ${item.name}`}
                        >
                          <Pencil size={12} />
                        </button>
                      )}

                      {/* Delete button */}
                      {editingItemId !== item.id && !item.id.includes('/') && (
                        <button
                          onClick={() => deleteItem(item)}
                          aria-label={`Remove ${item.name}`}
                          className="text-faint hover:text-red-400 transition-colors shrink-0 p-1"
                        >
                          <Minus size={12} />
                        </button>
                      )}

                      {/* Category picker trigger */}
                      <div className="relative shrink-0" data-cat-picker>
                        <button
                          onClick={(e) => {
                            if (categoryPickerFor === item.id) {
                              setCategoryPickerFor(null)
                            } else {
                              categoryTriggerRef.current = e.currentTarget
                              const rect = e.currentTarget.getBoundingClientRect()
                              const right = Math.max(8, window.innerWidth - rect.right)
                              setPickerStyle(
                                rect.top > window.innerHeight / 2
                                  ? { right, bottom: window.innerHeight - rect.top + 6, maxHeight: Math.max(120, rect.top - 12) }
                                  : { right, top: rect.bottom + 6, maxHeight: Math.max(120, window.innerHeight - rect.bottom - 12) },
                              )
                              setCategoryPickerFor(item.id)
                            }
                          }}
                          className="text-faint hover:text-muted transition-colors text-xs font-body flex items-center gap-1"
                          title="Change category" aria-label={`Change category for ${item.name}`} aria-expanded={categoryPickerFor === item.id}
                        >
                          <Tag size={11} />
                        </button>

                        {/* Category picker dropdown — portaled to <body> and
                            viewport-fixed so the tile's overflow-hidden never clips it */}
                        {categoryPickerFor === item.id && pickerStyle && createPortal(
                          <div
                            data-cat-picker
                            ref={categoryMenuRef}
                            onKeyDown={e => { if (e.key === 'Escape') { e.stopPropagation(); setCategoryPickerFor(null); categoryTriggerRef.current?.focus() } }}
                            style={pickerStyle}
                            className="grocery-category-menu fixed z-[80] bg-surface border border-border rounded-xl shadow-lg w-52 max-w-[calc(100vw-2rem)] overflow-y-auto max-h-[75vh]"
                          >
                            <p className="text-faint text-xs font-body px-3 py-2 border-b border-border uppercase tracking-widest">Category</p>
                            {MANUAL_CATEGORIES.map(cat => (
                              <button
                                key={cat}
                                onClick={() => { void setManualCategory(item.id, cat); categoryTriggerRef.current?.focus() }}
                                aria-pressed={getCategory(item) === cat}
                                className={`w-full flex items-center gap-2.5 px-3 py-2 text-xs font-body hover:bg-card transition-colors ${
                                  getCategory(item) === cat ? 'text-amber' : 'text-muted'
                                }`}
                              >
                                <span>{CATEGORY_EMOJI[cat]}</span>
                                {cat}
                              </button>
                            ))}
                            {item.manualSection && (
                              <button
                                onClick={() => { void setManualCategory(item.id, null); categoryTriggerRef.current?.focus() }}
                                className="w-full flex items-center gap-2 px-3 py-2 text-xs font-body text-faint hover:text-red-400 hover:bg-card transition-colors border-t border-border"
                              >
                                <X size={11} /> Reset to auto
                              </button>
                            )}
                          </div>,
                          document.body,
                        )}
                      </div>
                      <GroceryRecipeSources
                        ingredientName={item.name}
                        isManual={item.isManual}
                        {...recipeSources.get(item.id)!}
                        catalogState={recipeCatalogState}
                      />
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )
        })}
      </div>
      <section className="grocery-maintenance" aria-label="List options">
        <h2>List options</h2>
        <div className="grocery-maintenance-buttons">
          {checkedCount > 0 && (
            <button onClick={clearChecked} className="btn-ghost flex items-center gap-1.5 text-xs">
              <CheckCheck size={13} />Clear checked
            </button>
          )}
          {items.length > 0 && !confirmClearAll && (
            <button onClick={() => setConfirmClearAll(true)} className="btn-ghost flex items-center gap-1.5 text-xs text-faint hover:text-red-400">
              <Trash2 size={13} />Clear all
            </button>
          )}
          {confirmClearAll && (
            <div className="flex items-center gap-2 bg-red-500/10 border border-red-500/20 rounded-xl px-3 py-2">
              <span className="text-red-400 text-xs font-body">Are you sure? This cannot be undone.</span>
              <button onClick={() => { void clearAll() }} className="text-red-400 text-xs font-body font-semibold hover:text-red-300">
                Yes, clear all
              </button>
              <button onClick={() => setConfirmClearAll(false)} className="text-faint text-xs font-body hover:text-cream">Cancel</button>
            </div>
          )}
        </div>
      {/* Rebuild grocery from plan */}
      {showRebuildConfirm ? (
        <div className="bg-surface border border-amber/20 rounded-xl p-4 mb-6 animate-fade-in">
          <p className="text-cream text-sm font-body mb-3">
            This will remove recipe-sourced items and re-add fresh ingredients from this week&apos;s planned recipes. Your manually added items will be kept.
          </p>
          <div className="flex gap-2">
            <button onClick={handleRebuildGrocery} className="btn-primary text-xs px-3 py-1.5">Rebuild</button>
            <button onClick={() => setShowRebuildConfirm(false)} className="btn-ghost text-xs px-3 py-1.5">Cancel</button>
          </div>
        </div>
      ) : (
        <button
          onClick={() => rebuildDone ? null : setShowRebuildConfirm(true)}
          disabled={rebuilding}
          className="flex items-center gap-2 text-sm font-body text-faint hover:text-amber transition-colors mb-6"
        >
          {rebuilding ? <Loader2 size={14} className="animate-spin" /> : rebuildDone ? <Check size={14} className="text-green-400" /> : <RefreshCw size={14} />}
          {rebuilding ? 'Rebuilding…' : rebuildDone ? 'Done!' : 'Rebuild grocery list'}
        </button>
      )}

      {/* AI Cleanup button */}
      {items.length > 0 && !cleanupChanges && (
        <div className="mb-6 space-y-1">
          <button
            onClick={handleAICleanup}
            disabled={cleanupLoading}
            className="w-full flex items-center justify-center gap-2 py-2.5 rounded-xl border border-amber/20 bg-amber/5 text-amber text-sm font-body hover:bg-amber/10 transition-colors"
          >
            {cleanupLoading ? <Loader2 size={14} className="animate-spin" /> : <Sparkles size={14} />}
            {cleanupLoading ? 'AI is reviewing your list...' : 'AI Clean Up List'}
          </button>
          {lastCleaned && (
            <p className="text-faint text-xs font-body">
              Last cleaned {lastCleaned.toLocaleDateString('en-US', { month: 'short', day: 'numeric' })} at {lastCleaned.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
            </p>
          )}
        </div>
      )}

      {/* Cleanup diff view */}
      {cleanupChanges && (
        <div className="mb-6 bg-surface border border-amber/20 rounded-2xl overflow-hidden">
          <div className="px-4 py-3 border-b border-border flex items-center justify-between">
            <div>
              <p className="text-cream text-sm font-body font-medium">AI Suggestions</p>
              <p className="text-faint text-xs font-body mt-0.5">
                {cleanupChanges.length - rejectedChanges.size} of {cleanupChanges.length} changes will apply
              </p>
            </div>
            <button onClick={() => { setCleanupPlan(null); setRejectedChanges(new Set()) }} className="text-faint hover:text-cream">
              <X size={16} />
            </button>
          </div>
          <div className="max-h-72 overflow-y-auto divide-y divide-border">
            {cleanupChanges.map((change, i) => {
              const original = cleanupPlan?.plan.items[change.originalIndex]
              const isRejected = rejectedChanges.has(i)
              return (
                <div key={i} className={`px-4 py-2.5 flex items-center gap-3 ${isRejected ? 'opacity-40 line-through' : change.action === 'remove' ? 'opacity-50' : ''}`}>
                  <span className={`text-xs font-body px-1.5 py-0.5 rounded font-medium shrink-0 ${
                    change.action === 'remove' ? 'bg-red-500/10 text-red-400' :
                    change.action === 'merge' ? 'bg-violet-500/10 text-violet-400' :
                    change.action === 'normalize' ? 'bg-amber/10 text-amber' :
                    'bg-card text-faint'
                  }`}>
                    {change.action}
                  </span>
                  <div className="flex-1 min-w-0">
                    {original && (
                      <p className="text-faint text-xs font-body line-through truncate">{original.name}</p>
                    )}
                    {change.action !== 'remove' && (
                      <p className="text-cream text-xs font-body truncate">{change.name}</p>
                    )}
                  </div>
                  {change.action !== 'remove' && (
                    <span className="text-faint text-xs font-body shrink-0">{change.category}</span>
                  )}
                  <button
                    onClick={() => {
                      setRejectedChanges(prev => {
                        const next = new Set(prev)
                        if (next.has(i)) next.delete(i)
                        else next.add(i)
                        return next
                      })
                    }}
                    className={`shrink-0 p-1 rounded transition-colors ${
                      isRejected ? 'text-amber hover:text-amber-glow' : 'text-faint hover:text-red-400'
                    }`}
                    title={isRejected ? 'Restore this change' : 'Reject this change'}
                    aria-label={`${isRejected ? 'Restore' : 'Reject'} change for ${original?.name || change.name}`}
                    aria-pressed={isRejected}
                  >
                    <X size={12} />
                  </button>
                </div>
              )
            })}
          </div>
          <div className="px-4 py-3 border-t border-border flex gap-2">
            <button onClick={() => { setCleanupPlan(null); setRejectedChanges(new Set()) }} className="btn-ghost text-xs flex-1">Discard</button>
            <button
              onClick={applyCleanup}
              disabled={applyingCleanup || rejectedChanges.size === cleanupChanges.length}
              className="btn-primary text-xs flex-1 flex items-center justify-center gap-1.5"
            >
              {applyingCleanup ? <Loader2 size={12} className="animate-spin" /> : <Check size={12} />}
              Apply changes
            </button>
          </div>
        </div>
      )}

      </section>
    </div></div>
  )
}
