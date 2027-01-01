import { parsePlanDestination } from './planDestination'
import {
  collection,
  doc,
  getDocs,
  getDocsFromServer,
  getDoc,
  setDoc,
  deleteDoc,
  updateDoc,
  query,
  orderBy,
  serverTimestamp,
  DocumentData,
  onSnapshot,
  Unsubscribe,
  deleteField,
  runTransaction } from 'firebase/firestore'
import { db } from './firebase'
import { parseRecipeContent } from './recipeContent'
import {
  matchesRecipe, planKey, RebuildConflict, snapshotKey,
  type GroceryRebuildGuard, type GroceryRebuildReview, type ReviewedRecipe,
} from './groceryRebuild'
import { validateCookingMethods, type RecipeCookingMethodOverride } from './cookingMethods'
import {
  normalizePersistedGroceryCategory,
  type GroceryCategory,
} from './groceryCategories'
import { normalizeNoun, mergeQuantities } from './ingredientParser'
import { prepareRecipeGroceryItems } from './groceryItemPreparation'
import { bareProduct, groceryForm } from './groceryForms'
import { savedPreferenceIdentity } from './groceryUsuallyOnHand'
import { purchaseIdentity } from './groceryPurchaseIdentity'
import {
  commitFirestoreBatches,
  FIRESTORE_SAFE_BATCH_SIZE,
  type FirestoreBatchOperation,
} from './firestoreBatch'
import { deriveRoleFromCategory, isPlannedRole, normalizePlanned, type PlannedRole, type PlannedEntry, type PlannedElement } from './weekPlanNormalize'
export { deriveRoleFromCategory, normalizePlannedEntry, normalizePlanned, type PlannedRole, type PlannedEntry, type PlannedElement } from './weekPlanNormalize'
import {
  buildGroceryCleanupGroups,
  type GroceryCleanupGroup,
  type GroceryCleanupPlan,
} from './groceryCleanup'
export { weekIDFromDate } from './weekDates'

// ─── Favorites ────────────────────────────────────────────────────────────────
// users/{uid}/recipes/root/favorites/{recipeID}

export function favoritesPath(uid: string) {
  return collection(db, 'users', uid, 'recipes', 'root', 'favorites')
}

export async function getFavoriteIDs(uid: string): Promise<Set<string>> {
  const snap = await getDocs(favoritesPath(uid))
  return new Set(snap.docs.map(d => d.id))
}

export function subscribeFavorites(
  uid: string,
  cb: (ids: Set<string>) => void,
  onError?: (error: Error) => void,
): Unsubscribe {
  return onSnapshot(favoritesPath(uid), snap => {
    cb(new Set(snap.docs.map(d => d.id)))
  }, onError)
}

export async function addFavorite(uid: string, recipeID: string): Promise<void> {
  await setDoc(doc(favoritesPath(uid), recipeID), { updatedAt: serverTimestamp() })
}

export async function removeFavorite(uid: string, recipeID: string): Promise<void> {
  await deleteDoc(doc(favoritesPath(uid), recipeID))
}

// ─── Want to Try ─────────────────────────────────────────────────────────────
// users/{uid}/recipes/root/wantToTry/{recipeID}

export function wantToTryPath(uid: string) {
  return collection(db, 'users', uid, 'recipes', 'root', 'wantToTry')
}

export async function getWantToTryIDs(uid: string): Promise<Set<string>> {
  const snap = await getDocs(wantToTryPath(uid))
  return new Set(snap.docs.map(d => d.id))
}

export function subscribeWantToTry(
  uid: string,
  cb: (ids: Set<string>) => void,
  onError?: (error: Error) => void,
): Unsubscribe {
  return onSnapshot(wantToTryPath(uid), snap => {
    cb(new Set(snap.docs.map(d => d.id)))
  }, onError)
}

export async function addWantToTry(uid: string, recipeID: string): Promise<void> {
  await setDoc(doc(wantToTryPath(uid), recipeID), { updatedAt: serverTimestamp() })
}

export async function removeWantToTry(uid: string, recipeID: string): Promise<void> {
  await deleteDoc(doc(wantToTryPath(uid), recipeID))
}

// ─── Recipe Meta (notes + ratings) ───────────────────────────────────────────
// users/{uid}/recipes/root/meta/{recipeID}

export interface RecipeMeta {
  topComments?: string[]
  recipeID?: string
  note?: string
  rating?: number
  updatedAt?: unknown
  overrides?: RecipeCookingMethodOverride & {
    title?: string
    cuisine?: string
    category?: string
    content?: string
    imageURL?: string
    prepTime?: string
    cookTime?: string
  }
}

export function metaPath(uid: string) {
  return collection(db, 'users', uid, 'recipes', 'root', 'meta')
}

function sanitizeMetaID(recipeID: string): string {
  return recipeID.replace(/\//g, '_').replace(/\s+/g, '-')
}

export async function getRecipeMeta(uid: string, recipeID: string): Promise<RecipeMeta | null> {
  const snap = await getDoc(doc(metaPath(uid), sanitizeMetaID(recipeID)))
  if (!snap.exists()) return null
  return snap.data() as RecipeMeta
}

/**
 * Atomically patch private metadata. Omitted fields are preserved; an own
 * overrides: undefined (or legacy runtime null) resets the whole map. Within a
 * supplied map, own undefined values clear only those fields. Never send an
 * empty map: Firestore would overwrite the existing map even with merge: true.
 */
export async function saveRecipeMeta(uid: string, recipeID: string, meta: Partial<RecipeMeta>): Promise<void> {
  const data: DocumentData = Object.fromEntries(
    Object.entries(meta).filter(([key, value]) => key !== 'overrides' && value !== undefined),
  )
  if (Object.prototype.hasOwnProperty.call(meta, 'overrides')) {
    if (meta.overrides == null) {
      data.overrides = deleteField()
    } else {
      const entries = Object.entries(meta.overrides)
      if (entries.length > 0) {
        data.overrides = Object.fromEntries(entries.map(([key, value]) => {
          if (value === undefined) return [key, deleteField()]
          return [key, key === 'cookingMethods' ? validateCookingMethods(value) : value]
        }))
      }
    }
  }
  data.recipeID = recipeID
  data.updatedAt = serverTimestamp()
  await setDoc(doc(metaPath(uid), sanitizeMetaID(recipeID)), data, { merge: true })
}

// ─── Week Plans ───────────────────────────────────────────────────────────────
// users/{uid}/pantry/root/weekPlans/{weekID}

/**
 * Resolve the role to use when ADDING a recipe to a plan (Batch 5.1): an explicit
 * `recipe.defaultRole` wins; otherwise fall back to the category-derived default.
 * A per-week planned-entry override (setPlannedRecipeRole) still wins over this for
 * that week's specific instance. Used by every addRecipeToWeekPlan call site.
 */
export function resolveRecipeRole(
  recipe: {
    id?: string
    recipeID?: string
    defaultRole?: PlannedRole | null
    category?: string | null
  } | null | undefined,
): PlannedRole {
  const d = recipe?.defaultRole
  return isPlannedRole(d)
    ? d
    : deriveRoleFromCategory(recipe?.category, recipe?.id || recipe?.recipeID)
}

function elementRecipeID(el: PlannedElement): string {
  return typeof el === 'string' ? el : el.recipeID
}

/** Recipe IDs from a planned array (legacy or new), order-preserving. */
export function plannedRecipeIDList(planned: PlannedElement[] | undefined): string[] {
  return (planned || []).map(elementRecipeID)
}

export interface WeekPlan {
  weekID: string
  weekStartISO: string
  plannedRecipeIDs: PlannedElement[]
  cookedRecipeIDs: string[]
  // Batch 6 — Google Calendar push. Maps an ISO day (YYYY-MM-DD) in this week to the
  // Google Calendar event ID the app created for that day's meals. Drives idempotent
  // re-push: a present id → UPDATE that event; absent → CREATE; a key whose day no
  // longer has recipes → DELETE then drop the key. The app ONLY ever updates/deletes
  // event ids stored here — never a calendar search. Survives reads unchanged because
  // WeekPlan is read as raw `snap.data()` (getWeekPlan/subscribeWeekPlan have no field
  // whitelist; normalizePlanned only touches plannedRecipeIDs[]).
  calendarEventIds?: Record<string, string>
  updatedAt?: unknown
}

export function weekPlansPath(uid: string) {
  return collection(db, 'users', uid, 'pantry', 'root', 'weekPlans')
}

export async function getWeekPlan(uid: string, weekID: string): Promise<WeekPlan | null> {
  const snap = await getDoc(doc(weekPlansPath(uid), weekID))
  if (!snap.exists()) return null
  return snap.data() as WeekPlan
}

export function subscribeWeekPlan(
  uid: string,
  weekID: string,
  cb: (plan: WeekPlan | null) => void,
  onError?: (error: Error) => void,
): Unsubscribe {
  return onSnapshot(doc(weekPlansPath(uid), weekID), snap => {
    cb(snap.exists() ? (snap.data() as WeekPlan) : null)
  }, onError)
}

export async function getAllWeekPlans(uid: string): Promise<WeekPlan[]> {
  const snap = await getDocs(weekPlansPath(uid))
  return snap.docs.map(d => d.data() as WeekPlan).sort((a, b) => b.weekID.localeCompare(a.weekID))
}

// Elements are objects now, so arrayUnion/arrayRemove no longer work on planned[]
// (they compare by deep value). Every planned writer is read-modify-write and
// leaves untouched elements EXACTLY as stored (legacy strings stay strings until
// the user acts on that specific recipe) — maximally lossless, no role/day churn.
export async function addRecipeToWeekPlan(
  uid: string,
  weekID: string,
  recipeID: string,
  role: PlannedRole = 'main',
): Promise<void> {
  const ref = doc(weekPlansPath(uid), weekID)
  await runTransaction(db, async tx => {
    const snap = await tx.get(ref)
    if (!snap.exists()) {
      tx.set(ref, {
        weekID,
        weekStartISO: weekID,
        plannedRecipeIDs: [{ recipeID, day: null, role }],
        cookedRecipeIDs: [],
        updatedAt: serverTimestamp(),
      })
      return
    }
    const plan = snap.data() as WeekPlan
    const planned = plan.plannedRecipeIDs || []
    // Idempotent (replaces arrayUnion's dedupe): if already planned in any shape,
    // leave it untouched so an existing day/role is preserved.
    if (planned.some(el => elementRecipeID(el) === recipeID)) return
    tx.update(ref, {
      plannedRecipeIDs: [...planned, { recipeID, day: null, role }],
      updatedAt: serverTimestamp(),
    })
  })
}

/** Atomically add, or explicitly move the exact placement the user reviewed. */
export async function addRecipeToDestination(uid: string, weekID: string, recipeID: string, day: string | null, role: PlannedRole, expected?: string): Promise<{ status: 'added' | 'moved' | 'already' | 'conflict'; existing?: PlannedElement; token?: string }> {
  if (!parsePlanDestination(weekID, day ?? 'unscheduled')) throw new Error('Invalid plan destination')
  const ref = doc(weekPlansPath(uid), weekID)
  return runTransaction(db, async tx => {
    const snap = await tx.get(ref)
    const plan = snap.exists() ? snap.data() as WeekPlan : null
    const planned = plan?.plannedRecipeIDs || []
    const existing = planned.find(el => elementRecipeID(el) === recipeID)
    if (existing) {
      const currentDay = typeof existing === 'string' ? null : existing.day ?? null
      if (currentDay === day) return { status: 'already' as const }
      const token = JSON.stringify(existing)
      if (expected !== token) return { status: 'conflict' as const, existing, token }
      const next = planned.map(el => elementRecipeID(el) === recipeID
        ? { ...(typeof el === 'string' ? { recipeID, role } : el), day } : el)
      tx.update(ref, { plannedRecipeIDs: next, updatedAt: serverTimestamp() })
      return { status: 'moved' as const }
    }
    // A reviewed placement was removed concurrently: do not recreate it silently.
    if (expected !== undefined) return { status: 'conflict' as const }
    const entry = { recipeID, day, role }
    if (plan) tx.update(ref, { plannedRecipeIDs: [...planned, entry], updatedAt: serverTimestamp() })
    else tx.set(ref, { weekID, weekStartISO: weekID, plannedRecipeIDs: [entry], cookedRecipeIDs: [], updatedAt: serverTimestamp() })
    return { status: 'added' as const }
  })
}

export async function removeRecipeFromWeekPlan(uid: string, weekID: string, recipeID: string): Promise<void> {
  const ref = doc(weekPlansPath(uid), weekID)
  await runTransaction(db, async tx => {
    const snap = await tx.get(ref)
    if (!snap.exists()) return
    const plan = snap.data() as WeekPlan
    const planned = (plan.plannedRecipeIDs || []).filter(el => elementRecipeID(el) !== recipeID)
    tx.update(ref, { plannedRecipeIDs: planned, updatedAt: serverTimestamp() })
  })
}

export async function moveRecipeToWeek(
  uid: string,
  fromWeekID: string,
  toWeekID: string,
  recipeID: string,
  fallbackRole: PlannedRole = 'main',
): Promise<void> {
  const fromRef = doc(weekPlansPath(uid), fromWeekID)
  const toRef = doc(weekPlansPath(uid), toWeekID)
  await runTransaction(db, async tx => {
    const fromSnap = await tx.get(fromRef)
    const toSnap = await tx.get(toRef)
    // Carry the entry's role across; the day resets to null — the target week has
    // different dates, so an old ISO day is meaningless there (lands Unscheduled).
    let role: PlannedRole = fallbackRole
    let fromPlanned: PlannedElement[] = []
    if (fromSnap.exists()) {
      fromPlanned = (fromSnap.data() as WeekPlan).plannedRecipeIDs || []
      const moving = fromPlanned.find(el => elementRecipeID(el) === recipeID)
      if (moving && typeof moving !== 'string' && isPlannedRole(moving.role)) role = moving.role
    }
    const remaining = fromPlanned.filter(el => elementRecipeID(el) !== recipeID)
    tx.update(fromRef, { plannedRecipeIDs: remaining, updatedAt: serverTimestamp() })

    const moved: PlannedEntry = { recipeID, day: null, role }
    if (!toSnap.exists()) {
      tx.set(toRef, { weekID: toWeekID, weekStartISO: toWeekID, plannedRecipeIDs: [moved], cookedRecipeIDs: [], updatedAt: serverTimestamp() })
    } else {
      const toPlanned = (toSnap.data() as WeekPlan).plannedRecipeIDs || []
      const next = toPlanned.some(el => elementRecipeID(el) === recipeID) ? toPlanned : [...toPlanned, moved]
      tx.update(toRef, { plannedRecipeIDs: next, updatedAt: serverTimestamp() })
    }
  })
}

/**
 * Set or clear a planned entry's `day` (null = Unscheduled). Preserves the entry's
 * role and upgrades a legacy string entry to the object shape; `fallbackRole` is
 * used only when upgrading a legacy string (whose role can't be derived here). If
 * the recipe isn't in the plan yet it is appended on that day.
 */
export async function assignRecipeToDay(
  uid: string,
  weekID: string,
  recipeID: string,
  day: string | null,
  fallbackRole: PlannedRole = 'main',
): Promise<void> {
  const ref = doc(weekPlansPath(uid), weekID)
  await runTransaction(db, async tx => {
    const snap = await tx.get(ref)
    if (!snap.exists()) return
    const plan = snap.data() as WeekPlan
    const planned = plan.plannedRecipeIDs || []
    let found = false
    const next: PlannedElement[] = planned.map(el => {
      if (elementRecipeID(el) !== recipeID) return el
      found = true
      const role = typeof el !== 'string' && isPlannedRole(el.role) ? el.role : fallbackRole
      const entry: PlannedEntry = { recipeID, day, role }
      if (typeof el !== 'string' && el.slot !== undefined) entry.slot = el.slot
      return entry
    })
    if (!found) next.push({ recipeID, day, role: fallbackRole })
    tx.update(ref, { plannedRecipeIDs: next, updatedAt: serverTimestamp() })
  })
}

/**
 * Manual main/side override for a planned entry. Persisted ON the entry, so the
 * read-time role derivation never clobbers a user's choice. Preserves the entry's
 * day; upgrades a legacy string entry to the object shape.
 */
export async function setPlannedRecipeRole(
  uid: string,
  weekID: string,
  recipeID: string,
  role: PlannedRole,
): Promise<void> {
  const ref = doc(weekPlansPath(uid), weekID)
  await runTransaction(db, async tx => {
    const snap = await tx.get(ref)
    if (!snap.exists()) return
    const plan = snap.data() as WeekPlan
    const planned = plan.plannedRecipeIDs || []
    const next: PlannedElement[] = planned.map(el => {
      if (elementRecipeID(el) !== recipeID) return el
      const day = typeof el === 'string' ? null : (el.day ?? null)
      const entry: PlannedEntry = { recipeID, day, role }
      if (typeof el !== 'string' && el.slot !== undefined) entry.slot = el.slot
      return entry
    })
    tx.update(ref, { plannedRecipeIDs: next, updatedAt: serverTimestamp() })
  })
}

/**
 * Persist the per-day Google Calendar event-id map after a push (Batch 6). The CALLER
 * computes the COMPLETE next map from the push results (adds created ids, keeps updated
 * ids, drops removed days) and passes it whole; this writer replaces the field so a
 * removed day-key actually disappears — a deep-merge `setDoc({merge:true})` would leave
 * stale keys behind, hence `updateDoc`. The plan doc always exists when pushing (it has
 * recipes), so updateDoc is safe. This performs NO calendar I/O — only the Firestore write.
 */
export async function saveCalendarEventIds(
  uid: string,
  weekID: string,
  calendarEventIds: Record<string, string>,
): Promise<void> {
  const ref = doc(weekPlansPath(uid), weekID)
  await updateDoc(ref, { calendarEventIds, updatedAt: serverTimestamp() })
}

// ─── Shared Week Plans ───────────────────────────────────────────────────────
// sharedWeekPlans/{weekID}/users/{uid}

export interface SharedPlanEntry {
  uid: string
  displayName: string
  photoURL: string
  plannedRecipeIDs: string[]
  updatedAt?: unknown
}

export async function publishSharedPlan(
  uid: string,
  displayName: string,
  photoURL: string,
  weekID: string,
  plannedRecipeIDs: PlannedElement[]
): Promise<void> {
  await setDoc(
    doc(db, 'sharedWeekPlans', weekID, 'users', uid),
    // The shared mirror stays a flat string[] of recipe IDs — friends only see
    // WHICH recipes you planned, never your private day/role assignments. This keeps
    // the SharedPlanEntry schema (and the Friends' UI) unchanged.
    { uid, displayName, photoURL, plannedRecipeIDs: plannedRecipeIDList(plannedRecipeIDs), updatedAt: serverTimestamp() }
  )
}

/** Delete only the authenticated caller's published mirror for one week. */
export async function unpublishSharedPlan(uid: string, weekID: string): Promise<void> {
  await deleteDoc(doc(db, 'sharedWeekPlans', weekID, 'users', uid))
}

/**
 * Observe whether this user has explicitly published a snapshot for the week.
 * Private plan writes never call publishSharedPlan, so this document changes
 * only through the explicit publish/update/unpublish controls.
 */
export function subscribeSharedPlanPublication(
  uid: string,
  weekID: string,
  cb: (plan: SharedPlanEntry | null) => void,
  onError?: (error: Error) => void,
): Unsubscribe {
  return onSnapshot(
    doc(db, 'sharedWeekPlans', weekID, 'users', uid),
    snap => cb(snap.exists() ? (snap.data() as SharedPlanEntry) : null),
    onError,
  )
}

export function subscribeSharedWeekPlans(
  weekID: string,
  currentUid: string,
  cb: (plans: SharedPlanEntry[]) => void,
  onError?: (error: Error) => void,
): Unsubscribe {
  return onSnapshot(
    collection(db, 'sharedWeekPlans', weekID, 'users'),
    snap => {
      cb(
        snap.docs
          .map(d => d.data() as SharedPlanEntry)
          .filter(p => p.uid !== currentUid)
      )
    },
    onError,
  )
}

// ─── Grocery Items ────────────────────────────────────────────────────────────
// users/{uid}/pantry/root/groceryItems/{docId}
// Isolation: grocery data is per-user — all reads/writes are scoped to the
// authenticated user's uid passed from useAuth(). Each user only ever
// reads/writes their own subcollection path.

export interface GroceryItem {
  id: string
  name: string
  quantity: string
  unit: string
  isChecked: boolean
  isManual: boolean
  sourceRecipeIDs: string[]
  manualSection?: GroceryCategory
  needThisTrip?: boolean
  createdAt?: unknown
  updatedAt?: unknown
}

/**
 * Grocery items are fully isolated per user via the Firestore path
 * users/{uid}/pantry/root/groceryItems. Each user only reads and writes
 * their own items. No sharing occurs between users.
 */
export function groceryPath(uid: string) {
  return collection(db, 'users', uid, 'pantry', 'root', 'groceryItems')
}

function sanitizeDocId(id: string): string {
  return id.replace(/[/\\]/g, '-').replace(/[^a-zA-Z0-9-_]/g, '-').substring(0, 100)
}

function recipeGroceryDocumentID(identity: string, suffix = 0): string {
  const base = sanitizeDocId(identity)
  if (suffix === 0) return base
  const ending = `-recipe${suffix === 1 ? '' : `-${suffix}`}`
  // Retain the collision suffix even when the normalized identity is long.
  return `${base.slice(0, 100 - ending.length)}${ending}`
}

export function subscribeGroceryItems(
  uid: string,
  cb: (items: GroceryItem[]) => void,
  onError?: (error: Error) => void,
): Unsubscribe {
  return onSnapshot(groceryPath(uid), snap => {
    const items = snap.docs.map(d => readGroceryItem(d.id, d.data()))
    items.sort((a, b) => {
      if (a.isChecked !== b.isChecked) return a.isChecked ? 1 : -1
      return a.name.localeCompare(b.name)
    })
    cb(items)
  }, onError)
}

// Subscription and cleanup conflict checks must see the same compatibility
// projection. The document ID always wins over a stale legacy stored `id`.
function readGroceryItem(id: string, raw: DocumentData): GroceryItem {
  const data = raw as Omit<GroceryItem, 'manualSection'> & { manualSection?: unknown }
  return {
    ...data,
    id,
    ...(data.manualSection == null ? {} : {
      manualSection: normalizePersistedGroceryCategory(data.manualSection, data.name, data),
    }),
  } as GroceryItem
}

type GroceryCleanupApplyErrorCode =
  | 'grocery-cleanup-conflict'
  | 'grocery-cleanup-invalid-plan'
  | 'grocery-cleanup-save-failed'

/** A sanitized failure with an explicit count of confirmed committed chunks. */
export class GroceryCleanupApplyError extends Error {
  constructor(
    readonly code: GroceryCleanupApplyErrorCode,
    readonly committedBatches = 0,
    readonly committedWrites = 0,
  ) {
    const reason = code === 'grocery-cleanup-conflict'
      ? 'The grocery list changed while cleanup was being reviewed.'
      : code === 'grocery-cleanup-invalid-plan'
        ? 'Cleanup could not be completed safely.'
        : 'Cleanup changes could not be fully saved.'
    super(committedBatches > 0
      ? `${reason} Some changes were saved before cleanup stopped. Review the current list and run cleanup again.`
      : code === 'grocery-cleanup-save-failed'
        ? `${reason} No completed save was confirmed. Review the current list and run cleanup again.`
        : `${reason} No cleanup changes were saved. Run cleanup again on the current list.`)
    this.name = 'GroceryCleanupApplyError'
  }
}

function sameGrocerySnapshotValue(left: unknown, right: unknown): boolean {
  if (Object.is(left, right)) return true
  if (left == null || right == null || typeof left !== 'object' || typeof right !== 'object') return false
  if (left instanceof Date || right instanceof Date) {
    return left instanceof Date && right instanceof Date && left.getTime() === right.getTime()
  }
  // Timestamp, GeoPoint, Bytes and DocumentReference retain their SDK equality
  // semantics; timestamps must not be reduced to lossy millisecond strings.
  if ('isEqual' in left && typeof left.isEqual === 'function') {
    return left.isEqual(right) === true
  }
  if (Array.isArray(left) || Array.isArray(right)) {
    return Array.isArray(left) && Array.isArray(right) && left.length === right.length &&
      left.every((value, index) => sameGrocerySnapshotValue(value, right[index]))
  }
  const leftRecord = left as Record<string, unknown>
  const rightRecord = right as Record<string, unknown>
  const keys = Object.keys(leftRecord)
  return keys.length === Object.keys(rightRecord).length && keys.every(key =>
    Object.prototype.hasOwnProperty.call(rightRecord, key) &&
      sameGrocerySnapshotValue(leftRecord[key], rightRecord[key]),
  )
}

/**
 * Apply an approved snapshot plan under users/{uid}/pantry/root/groceryItems.
 * Every unchecked document is preflighted against the server before any write;
 * each affected document is checked again inside its committing transaction.
 * Merge groups are indivisible, including across the 450-write chunk boundary.
 * A later chunk failure throws GroceryCleanupApplyError with committed counts;
 * the caller must request a fresh plan, never replay the stale one automatically.
 */
export async function applyGroceryCleanup(
  uid: string,
  plan: GroceryCleanupPlan,
  rejectedIndices?: ReadonlySet<number>,
): Promise<void> {
  let committedBatches = 0
  let committedWrites = 0
  try {
    const originalByID = new Map(plan.items.map(item => [item.id, item]))
    if (originalByID.size !== plan.items.length || plan.items.some(item =>
      typeof item.id !== 'string' || !item.id || item.id.includes('/') || item.isChecked !== false,
    )) throw new GroceryCleanupApplyError('grocery-cleanup-invalid-plan')

    let groups: GroceryCleanupGroup[]
    try {
      groups = buildGroceryCleanupGroups(plan, rejectedIndices)
    } catch {
      throw new GroceryCleanupApplyError('grocery-cleanup-invalid-plan')
    }
    if (groups.length === 0) return
    const chunks: GroceryCleanupGroup[][] = []
    let chunk: GroceryCleanupGroup[] = []
    let writes = 0
    const affectedIDs = new Set<string>()
    for (const group of groups) {
      if (group.items.length < 1 || group.items.length > FIRESTORE_SAFE_BATCH_SIZE ||
          group.items.some(item => affectedIDs.has(item.id) || !originalByID.has(item.id))) {
        throw new GroceryCleanupApplyError('grocery-cleanup-invalid-plan')
      }
      for (const item of group.items) affectedIDs.add(item.id)
      if (writes + group.items.length > FIRESTORE_SAFE_BATCH_SIZE) {
        chunks.push(chunk)
        chunk = []
        writes = 0
      }
      chunk.push(group)
      writes += group.items.length
    }
    if (chunk.length) chunks.push(chunk)

    const current = await getDocsFromServer(groceryPath(uid))
    const eligible = current.docs
      .map(snapshot => readGroceryItem(snapshot.id, snapshot.data()))
      .filter(item => item.isChecked === false)
    if (eligible.length !== plan.items.length || eligible.some(item =>
      !sameGrocerySnapshotValue(item, originalByID.get(item.id)),
    )) throw new GroceryCleanupApplyError('grocery-cleanup-conflict')

    for (const groupsInChunk of chunks) {
      await runTransaction(db, async tx => {
        // Firestore transactions require every read to precede every write.
        const items = groupsInChunk.flatMap(group => group.items)
        const refs = new Map(items.map(item => [item.id, doc(groceryPath(uid), item.id)]))
        const snapshots = await Promise.all(items.map(item => tx.get(refs.get(item.id)!)))
        for (let index = 0; index < items.length; index++) {
          const snapshot = snapshots[index]
          const original = originalByID.get(items[index].id)
          if (!snapshot.exists() || !sameGrocerySnapshotValue(
            readGroceryItem(snapshot.id, snapshot.data()), original,
          )) throw new GroceryCleanupApplyError('grocery-cleanup-conflict')
        }

        for (const { items: members, change } of groupsInChunk) {
          const survivor = members[0]
          const survivorRef = refs.get(survivor.id)!
          if (change.action === 'remove') {
            tx.delete(survivorRef)
            continue
          }
          const patch: DocumentData = {
            name: change.name,
            quantity: change.quantity,
            unit: change.unit,
            manualSection: change.category,
            updatedAt: serverTimestamp(),
          }
          if (change.action === 'merge') {
            patch.sourceRecipeIDs = [...new Set(members.flatMap(item => item.sourceRecipeIDs || []))]
            if (members.some(item => item.needThisTrip === true)) patch.needThisTrip = true
          }
          tx.update(survivorRef, patch)
          for (const peer of members.slice(1)) tx.delete(refs.get(peer.id)!)
        }
      })
      committedBatches++
      committedWrites += groupsInChunk.reduce((count, group) => count + group.items.length, 0)
    }
  } catch (error) {
    throw new GroceryCleanupApplyError(
      error instanceof GroceryCleanupApplyError ? error.code : 'grocery-cleanup-save-failed',
      committedBatches,
      committedWrites,
    )
  }
}

export async function addGroceryItem(uid: string, item: Omit<GroceryItem, 'id' | 'createdAt' | 'updatedAt'>): Promise<void> {
  const id = sanitizeDocId(item.name.toLowerCase())
  await setDoc(doc(groceryPath(uid), id), {
    ...item,
    id,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  }, { merge: true })
}

export async function toggleGroceryItem(uid: string, itemId: string, checked: boolean): Promise<void> {
  await updateDoc(doc(groceryPath(uid), itemId), {
    isChecked: checked,
    updatedAt: serverTimestamp(),
  })
}

/**
 * Set the temporary exception for one active grocery item. This partial write
 * deliberately cannot change the durable SavedGroceryItem preference or any
 * quantity, category, source, or checked-state fields.
 */
export async function setGroceryItemNeedThisTrip(
  uid: string,
  itemId: string,
  needThisTrip: boolean,
): Promise<void> {
  await updateDoc(doc(groceryPath(uid), itemId), {
    needThisTrip,
    updatedAt: serverTimestamp(),
  })
}

export async function deleteGroceryItem(uid: string, itemId: string): Promise<void> {
  await deleteDoc(doc(groceryPath(uid), itemId))
}

export async function clearCheckedGroceryItems(uid: string): Promise<void> {
  const snap = await getDocs(groceryPath(uid))
  const operations = snap.docs
    .filter(item => (item.data() as GroceryItem).isChecked)
    .map<FirestoreBatchOperation>(item => batch => batch.delete(item.ref))
  await commitFirestoreBatches(db, operations)
}

export async function clearAllGroceryItems(uid: string): Promise<void> {
  const snap = await getDocs(groceryPath(uid))
  const operations = snap.docs.map<FirestoreBatchOperation>(item => batch => batch.delete(item.ref))
  await commitFirestoreBatches(db, operations)
}

// ─── Saved Grocery Items ─────────────────────────────────────────────────────
// users/{uid}/pantry/root/savedGroceryItems/{itemId}

export interface SavedGroceryItem {
  id: string
  name: string
  defaultCategory: GroceryCategory
  timesUsed: number
  lastUsed: unknown
  usuallyOnHand?: boolean
}

export function savedGroceryItemsPath(uid: string) {
  return collection(db, 'users', uid, 'pantry', 'root', 'savedGroceryItems')
}

export async function getSavedGroceryItems(uid: string): Promise<SavedGroceryItem[]> {
  const snap = await getDocs(savedGroceryItemsPath(uid))
  return snap.docs.map(d => {
    const data = d.data() as Omit<SavedGroceryItem, 'defaultCategory' | 'usuallyOnHand'> & {
      defaultCategory: unknown
      usuallyOnHand?: unknown
    }
    return {
      ...data,
      defaultCategory: normalizePersistedGroceryCategory(data.defaultCategory, data.name),
      usuallyOnHand:
        data.usuallyOnHand === true ? true :
        data.usuallyOnHand === false ? false :
        undefined,
    }
  })
    .sort((a, b) => b.timesUsed - a.timesUsed)
}

async function savedGroceryDocumentsForIdentity(uid: string, name: string, identityForName = normalizeNoun) {
  const identity = identityForName(name)
  if (!identity) return []
  const snap = await getDocs(savedGroceryItemsPath(uid))
  return snap.docs.filter(savedDocument => {
    const data = savedDocument.data() as { name?: unknown }
    return typeof data.name === 'string' && identityForName(data.name) === identity
  })
}

export async function upsertSavedGroceryItem(
  uid: string,
  name: string,
  category: GroceryCategory
): Promise<void> {
  name = groceryForm({ name })?.name ?? name
  const existingMatches = await savedGroceryDocumentsForIdentity(uid, name)
  const existing = existingMatches.sort((a, b) => a.id.localeCompare(b.id))[0]
  if (existing) {
    const data = existing.data() as SavedGroceryItem
    const ref = doc(savedGroceryItemsPath(uid), existing.id)
    await updateDoc(ref, {
      timesUsed: (typeof data.timesUsed === 'number' ? data.timesUsed : 0) + 1,
      lastUsed: serverTimestamp(),
      defaultCategory: category,
    })
  } else {
    const id = sanitizeDocId(name.toLowerCase())
    const ref = doc(savedGroceryItemsPath(uid), id)
    await setDoc(ref, {
      id,
      name: name.trim(),
      defaultCategory: category,
      timesUsed: 1,
      lastUsed: serverTimestamp(),
    })
  }
}

/**
 * Persist the reusable Usually On Hand preference for one exact normalized
 * grocery identity. Existing saved metadata is untouched. When historical
 * raw-name IDs produced duplicate documents for the same normalized identity,
 * every exact match receives the same preference so reads stay deterministic.
 * Creating preference-only identity memory starts at zero uses; marking an
 * item is not itself a grocery use and must not inflate frequency ranking.
 */
export async function setSavedGroceryItemUsuallyOnHand(
  uid: string,
  name: string,
  category: GroceryCategory,
  usuallyOnHand: boolean,
): Promise<SavedGroceryItem> {
  name = groceryForm({ name })?.name ?? name
  const existingMatches = await savedGroceryDocumentsForIdentity(uid, name, savedPreferenceIdentity)

  if (existingMatches.length > 0) {
    await Promise.all(existingMatches.map(savedDocument =>
      updateDoc(doc(savedGroceryItemsPath(uid), savedDocument.id), { usuallyOnHand }),
    ))
    const first = existingMatches.sort((a, b) => a.id.localeCompare(b.id))[0]
    const data = first.data() as SavedGroceryItem
    return { ...data, id: data.id || first.id, usuallyOnHand }
  }

  const trimmedName = name.trim()
  const id = sanitizeDocId(trimmedName.toLowerCase())
  const lastUsed = serverTimestamp()
  const savedItem: SavedGroceryItem = {
    id,
    name: trimmedName,
    defaultCategory: category,
    timesUsed: 0,
    lastUsed,
    usuallyOnHand,
  }
  await setDoc(doc(savedGroceryItemsPath(uid), id), savedItem)
  return savedItem
}

export async function deleteSavedGroceryItem(uid: string, itemId: string): Promise<void> {
  await deleteDoc(doc(savedGroceryItemsPath(uid), itemId))
}

// ─── Rebuild grocery from plan ───────────────────────────────────────────────
export class GroceryRebuildSafetyError extends Error {
  readonly code = 'grocery-rebuild-aborted'

  constructor(message: string) {
    super(message)
    this.name = 'GroceryRebuildSafetyError'
  }
}

export async function readRebuildItems(uid: string) {
  const snap = await getDocsFromServer(groceryPath(uid))
  return snap.docs.map(d => readGroceryItem(d.id, d.data()))
}

function prepareReplacement(
  items: readonly GroceryItem[], recipes: readonly ReviewedRecipe[], parseContent: typeof parseRecipeContent,
) {
  const overriddenRecipeIdentities = new Set<string>()
  const sections = new Map<string, GroceryCategory>()
  const manualDocumentIDs = new Set<string>()
  const existingAutoDocuments = items.filter(data => {
    if (data.isManual) {
      manualDocumentIDs.add(data.id)
      return false
    }
    const identity = purchaseIdentity(data).normalizedName
    if (identity && data.needThisTrip) overriddenRecipeIdentities.add(identity)
    if (identity && data.manualSection && !sections.has(identity)) sections.set(identity, data.manualSection)
    return true
  })

  const desiredByIdentity = new Map<string, GroceryItem>()
  for (const { recipeID, title, content: effectiveContent } of recipes) {
    let ingredients: string[]
    try {
      const parsed = parseContent(effectiveContent)
      if (!Array.isArray(parsed.ingredients)) throw new Error('Ingredient parser returned an invalid result')
      ingredients = parsed.ingredients
    } catch (error) {
      throw new GroceryRebuildSafetyError(
        `Rebuild stopped because "${title || recipeID}" could not be parsed. Your grocery list was not changed.`,
      )
    }

    const preparedItems = prepareRecipeGroceryItems(ingredients)
    for (const prepared of preparedItems) {
      const { quantity, unit, name, normalizedName: identity } = prepared
      const existing = desiredByIdentity.get(identity)
      if (existing) {
        if (existing.sourceRecipeIDs.includes(recipeID)) continue
        const merged = mergeQuantities(
          { quantity: existing.quantity, unit: existing.unit },
          { quantity, unit },
        )
        const purchase = purchaseIdentity({ ...existing, ...merged })
        existing.quantity = purchase.quantity
        existing.unit = purchase.unit
        existing.sourceRecipeIDs = [...existing.sourceRecipeIDs, recipeID]
      } else {
        desiredByIdentity.set(identity, {
          id: '',
          name,
          quantity,
          unit,
          isChecked: false,
          isManual: false,
          sourceRecipeIDs: [recipeID],
          ...(sections.has(identity) ? { manualSection: sections.get(identity) } : {}),
          ...(overriddenRecipeIdentities.has(identity) ? { needThisTrip: true } : {}),
        })
      }
    }
    if (preparedItems.length === 0) {
      throw new GroceryRebuildSafetyError(
        `Rebuild stopped because "${title || recipeID}" had no usable ingredients. Your grocery list was not changed.`,
      )
    }
  }

  // Allocate deterministic recipe-item IDs without ever targeting a surviving
  // manual document, even when a manual item has the same normalized name.
  const reservedDocumentIDs = new Set(manualDocumentIDs)
  for (const [identity, item] of desiredByIdentity) {
    let suffix = 0
    let id = recipeGroceryDocumentID(identity)
    while (!id || reservedDocumentIDs.has(id)) {
      suffix++
      id = recipeGroceryDocumentID(identity, suffix)
    }
    item.id = id
    reservedDocumentIDs.add(id)
  }

  const desiredIDs = new Set([...desiredByIdentity.values()].map(item => item.id))
  const staleAutoDocuments = existingAutoDocuments.filter(item => !desiredIDs.has(item.id))
  const writeCount = staleAutoDocuments.length + desiredByIdentity.size
  if (writeCount > FIRESTORE_SAFE_BATCH_SIZE) {
    throw new GroceryRebuildSafetyError(
      `Rebuild needs ${writeCount} writes, above the safe atomic limit of ${FIRESTORE_SAFE_BATCH_SIZE}. Your grocery list was not changed.`,
    )
  }

  return { staleAutoDocuments, desired: [...desiredByIdentity.values()], writeCount }
}

// The Web SDK cannot query a collection in a transaction. Inventory detects
// earlier additions, but only explicit document reads acquire preconditions.
// Never expand the set of writes to include an unreviewed row on retry.
export async function rebuildGroceryFromPlan(
  review: GroceryRebuildReview,
  guard: GroceryRebuildGuard,
  parseContent = parseRecipeContent,
): Promise<void> {
  const { uid, weekID, plan, recipes, groceryItems } = review
  const ids = plannedRecipeIDList(plan?.plannedRecipeIDs)
  const expectedList = snapshotKey(groceryItems)
  const expectedPlan = planKey(plan)
  if (ids.length !== recipes.length || (plan && plan.weekID !== weekID)) throw new RebuildConflict('plan')
  const path = groceryPath(uid)
  await runTransaction(db, async tx => {
    const observed = await readRebuildItems(uid)
    guard.assertCurrent(observed)
    if (snapshotKey(observed) !== expectedList) throw new RebuildConflict('list')

    const current = (await tx.get(doc(weekPlansPath(uid), weekID))).data() as WeekPlan | undefined
    if ((current && current.weekID !== weekID) || planKey(current ?? null) !== expectedPlan) {
      throw new RebuildConflict('plan')
    }
    const checked = await Promise.all(ids.map(async (id, index) => {
      const expected = recipes[index]
      if (!expected || id !== expected.recipeID || !id || id.includes('/')) {
        throw new GroceryRebuildSafetyError('A planned recipe could not be loaded. Review the plan and try again.')
      }
      const [shared, personal] = await Promise.all([
        tx.get(doc(db, 'recipes', id)), tx.get(doc(metaPath(uid), sanitizeMetaID(id))),
      ])
      const raw = shared.data()
      if (!raw) throw new GroceryRebuildSafetyError('A planned recipe could not be loaded. Review the plan and try again.')
      if (!matchesRecipe(expected, {
        id: shared.id, title: raw.title, content: raw.content,
      }, personal.data())) throw new RebuildConflict('recipe')
      return expected
    }))
    const { desired, staleAutoDocuments, writeCount } = prepareReplacement(groceryItems, checked, parseContent)
    guard.assertCurrent(observed)
    if (!writeCount) return

    // Include even absent destinations. A concurrent create must fail the
    // exists(false) precondition, just as edits fail an update-time check.
    const targets = new Set([...groceryItems, ...desired].map(item => item.id))
    const snapshots = await Promise.all([...targets].map(id => tx.get(doc(path, id))))
    const actual = snapshots.flatMap(snap => snap.exists() ? [readGroceryItem(snap.id, snap.data())] : [])
    if (snapshotKey(actual) !== expectedList) throw new RebuildConflict('list')
    guard.assertCurrent(observed)
    for (const item of staleAutoDocuments) tx.delete(doc(path, item.id))
    for (const item of desired) {
      tx.set(doc(path, item.id), {
        ...item,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      })
    }
    // No await between the final check and handing the callback back to Firestore.
    guard.assertCurrent(observed)
  })
}

// ─── Add recipe ingredients to grocery ───────────────────────────────────────
// Each ingredient line is parsed into {quantity, unit, name} at write time (the
// grocery-add boundary — recipe storage is untouched) via the shared, pure
// ingredientParser. New items merge by EXACT normalized noun into existing
// RECIPE-sourced (non-manual) items only:
//   • manual items are never touched here, so the rebuild invariant holds
//     (rebuild deletes recipe-sourced items and re-adds them; manual quantities
//     must never get folded into a recipe item or they'd be lost on rebuild);
//   • already-contributed recipes are skipped so re-adding the same recipe (or a
//     repeated "Add to grocery") stays idempotent.
// The deterministic parser handles recipe lines without any AI call; a rare
// low-confidence/ambiguous line is stored verbatim in `name` (status quo — never
// worse). The single-line AI fallback is reserved for the interactive manual-add
// path, not this bulk path.
export async function addRecipeIngredientsToGrocery(
  uid: string,
  recipeID: string,
  ingredients: string[]
): Promise<void> {
  const preparedItems = prepareRecipeGroceryItems(ingredients)
  if (preparedItems.length === 0) return
  const identities = new Set(preparedItems.map(item => item.normalizedName))
  const path = groceryPath(uid)
  // The web SDK cannot query inside a transaction. Discover legacy document IDs
  // here, then re-read their values inside the transaction. Missing deterministic
  // destinations are also read there so overlapping creates conflict and retry.
  const snap = await getDocs(groceryPath(uid))
  // A legacy bare row may have lost a preparation cue (e.g. chopped oregano)
  // or combined both forms. Do not count those recipe sources a second time.
  const countedBare = new Set<string>()
  const legacyIDs = snap.docs
    .filter(item => {
      const data = item.data() as GroceryItem
      if (data.isManual) return false
      const product = bareProduct(data.name)
      if (product && data.sourceRecipeIDs?.includes(recipeID)) countedBare.add(product)
      return identities.has(purchaseIdentity(data).normalizedName)
    })
    .map(item => item.id)

  await runTransaction(db, async tx => {
    // All state belongs to this attempt; a retry recomputes quantity/source merges.
    const byID = new Map<string, GroceryItem | null>()
    const byNoun = new Map<string, string[]>()
    const readItem = async (id: string): Promise<GroceryItem | null> => {
      if (byID.has(id)) return byID.get(id)!
      const current = await tx.get(doc(path, id))
      const data = current.exists() ? current.data() as GroceryItem : null
      byID.set(id, data)
      return data
    }
    for (const id of legacyIDs) {
      const data = await readItem(id)
      if (!data || data.isManual) continue
      const noun = purchaseIdentity(data).normalizedName
      if (noun) byNoun.set(noun, [...(byNoun.get(noun) ?? []), id])
    }

    const writes: Array<{ id: string; data: DocumentData; isNew: boolean }> = []
    for (const { quantity, unit, name, normalizedName: noun } of preparedItems) {
      if (countedBare.size && countedBare.has(name.replace(/^(fresh|dried|ground) /, ''))) continue
      const matches = byNoun.get(noun) ?? []
      let id = matches.find(match => byID.get(match)?.isChecked !== true) ?? matches[0]
      let data = id ? byID.get(id) : null
      if (!id) {
        const identity = noun || `${recipeID}-${name.toLowerCase().slice(0, 40)}`
        let suffix = 0
        id = recipeGroceryDocumentID(identity)
        data = id ? await readItem(id) : null
        // Never target manual data or an unrelated identity, even if sanitized
        // IDs collide. Every occupied candidate is read transactionally.
        while (!id || (data && (data.isManual || purchaseIdentity(data).normalizedName !== noun))) {
          id = recipeGroceryDocumentID(identity, ++suffix)
          data = await readItem(id)
        }
      }

      if (data) {
        // Legacy preparation variants can leave several rows with this identity.
        // Check every row before adding a recipe contribution. Rebuild can safely
        // replace the old duplicate rows from their original recipe content.
        const matchingRows = matches.length ? matches : [id]
        const alreadyAdded = matchingRows.some(match => byID.get(match)?.sourceRecipeIDs?.includes(recipeID))
        for (const match of matchingRows) {
          const row = byID.get(match)!
          const purchase = purchaseIdentity(row)
          const add = match === id && !alreadyAdded
          const merged = add
            ? purchaseIdentity({ ...purchase, ...mergeQuantities(purchase, { quantity, unit }) })
            : purchase
          // Retain ambiguous historical source evidence until a rebuild can split it.
          if (bareProduct(row.name) && purchaseIdentity({ ...merged, name: row.name }).normalizedName === noun) {
            merged.name = row.name
          }
          if (!add && merged.name === row.name && merged.unit === row.unit) continue
          const patch = {
            name: merged.name, quantity: merged.quantity, unit: merged.unit,
            ...(add ? { sourceRecipeIDs: [...(row.sourceRecipeIDs || []), recipeID], isChecked: false } : {}),
            updatedAt: serverTimestamp(),
          }
          writes.push({ id: match, data: patch, isNew: false })
        }
      } else {
        const item: GroceryItem = {
          id, name, quantity, unit, isChecked: false, isManual: false,
          sourceRecipeIDs: [recipeID],
        }
        writes.push({ id, isNew: true, data: {
          ...item, createdAt: serverTimestamp(), updatedAt: serverTimestamp(),
        } })
        byID.set(id, item)
      }
    }

    // Firestore requires every read (including collision candidates) before writes.
    for (const write of writes) {
      if (write.isNew) tx.set(doc(path, write.id), write.data)
      else tx.update(doc(path, write.id), write.data)
    }
  })
}
