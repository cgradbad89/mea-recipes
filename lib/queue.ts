import { legacyRecipeSlug } from './utils'
import {
  collection, addDoc, getDocs, deleteDoc, deleteField, doc,
  orderBy, query, runTransaction, serverTimestamp, updateDoc, type Transaction
} from 'firebase/firestore'
import { db } from './firebase'
import {
  createRecipeInTransaction,
  invalidateRecipeCache,
  recipeIdForTitle,
  type SharedRecipeWrite,
} from './recipes'
import type { RecipeNutrition } from '@/types/recipe'
import { readCookingMethods, suggestCookingMethods, validateCookingMethods, type RecipeDraftCookingMethods } from './cookingMethods'
import { isValidCookNotes } from './cookNotes'

export interface QueuedRecipe extends RecipeDraftCookingMethods {
  id?: string
  title: string
  cuisine: string
  // Queue is a tolerant review boundary; publishing narrows this to RecipeCategory.
  category: string
  ingredients: string[]
  instructions: string[]
  imageURL: string
  sourceURL: string
  description: string
  topComments?: string[]
  cookNotes?: string
  servings: string
  prepTime: string
  cookTime: string
  // Complete, deterministic publisher nutrition captured before AI parsing.
  // Partial source metadata is intentionally not stored as a nutrition result.
  sourceNutrition?: RecipeNutrition
  status: 'pending' | 'published'
  publishedRecipeId?: string
  publishedAt?: unknown
  createdAt?: unknown
}

function queuePath(uid: string) {
  return collection(db, 'users', uid, 'recipeQueue')
}

function queueWriteFields(patch: Partial<QueuedRecipe>) {
  const { cookingMethods, cookNotes, ...fields } = patch
  if (cookNotes !== undefined && !isValidCookNotes(cookNotes)) throw new Error('Invalid Cook Notes.')
  delete fields.suggestedCookingMethods
  // Evidence is derived from the instruction rows that actually reach storage.
  // A metadata-only patch leaves the existing evidence alone.
  return {
    ...fields,
    ...(cookNotes !== undefined ? { cookNotes } : {}),
    ...(cookingMethods !== undefined ? { cookingMethods: validateCookingMethods(cookingMethods) } : {}),
    ...(fields.instructions !== undefined ? { suggestedCookingMethods: suggestCookingMethods(fields.instructions) } : {}),
  }
}

export async function addToQueue(uid: string, recipe: Omit<QueuedRecipe, 'id' | 'status' | 'createdAt'>): Promise<string> {
  const ref = await addDoc(queuePath(uid), {
    ...queueWriteFields(recipe),
    status: 'pending',
    createdAt: serverTimestamp(),
  })
  return ref.id
}

export async function getQueue(uid: string): Promise<QueuedRecipe[]> {
  const snap = await getDocs(query(queuePath(uid), orderBy('createdAt', 'desc')))
  return snap.docs.map(d => {
    const { cookingMethods, ...data } = d.data()
    const methods = readCookingMethods(cookingMethods)
    return { id: d.id, ...data, ...(methods !== undefined ? { cookingMethods: methods } : {}) } as QueuedRecipe
  })
}

export async function updateQueueItem(uid: string, id: string, data: Partial<QueuedRecipe>): Promise<void> {
  await updateDoc(doc(queuePath(uid), id), queueWriteFields(data))
}

export async function removeQueuedComments(uid: string, id: string) {
  const queueRef = doc(queuePath(uid), id)
  await runTransaction(db, async transaction => {
    const snapshot = await transaction.get(queueRef)
    if (!snapshot.exists()) throw new Error('The queue item has moved. Open the published recipe to remove its comments.')
    const item = snapshot.data()
    transaction.update(queueRef, { topComments: deleteField() })
    if (item.status === 'published' && item.publishedRecipeId) {
      transaction.set(doc(db, 'users', uid, 'recipes', 'root', 'meta', item.publishedRecipeId), { topComments: deleteField() }, { merge: true })
    }
  })
}

export async function deleteFromQueue(uid: string, id: string): Promise<void> {
  await deleteDoc(doc(queuePath(uid), id))
}

export class QueuePublicationStateError extends Error {
  readonly code = 'queue-publication-state-conflict'

  constructor(message = 'This queued recipe has an inconsistent publication state. It was left unchanged.') {
    super(message)
    this.name = 'QueuePublicationStateError'
  }
}

/**
 * Atomically create the shared recipe and mark its queue source published.
 * A retry of the same completed transition returns the original recipe ID and
 * reports `created: false`, allowing cleanup to resume without publishing or
 * enriching the recipe a second time.
 */
export async function publishQueuedRecipe(
  uid: string,
  queueId: string,
  recipe: SharedRecipeWrite,
  addedByUid: string,
): Promise<{ recipeId: string; created: boolean }> {
  const result = await runTransaction(db, transaction =>
    publishQueuedRecipeInTransaction(transaction, uid, queueId, recipe, addedByUid))

  if (result.created) invalidateRecipeCache()
  return result
}

export async function publishQueuedRecipeInTransaction(
  transaction: Transaction,
  uid: string,
  queueId: string,
  recipe: SharedRecipeWrite,
  addedByUid: string,
): Promise<{ recipeId: string; created: boolean }> {
  const targetRecipeId = recipeIdForTitle(recipe.title)
  const queueRef = doc(queuePath(uid), queueId)
  const queueSnapshot = await transaction.get(queueRef)
  if (!queueSnapshot.exists()) throw new QueuePublicationStateError('This queued recipe no longer exists.')

  const queued = queueSnapshot.data() as Partial<QueuedRecipe>
  if (queued.status === 'published') {
    const publishedRecipeId = queued.publishedRecipeId || targetRecipeId
    if (publishedRecipeId !== targetRecipeId && publishedRecipeId !== legacyRecipeSlug(recipe.title)) throw new QueuePublicationStateError()
    const recipeSnapshot = await transaction.get(doc(db, 'recipes', publishedRecipeId))
    if (!recipeSnapshot.exists()) throw new QueuePublicationStateError()
    return { recipeId: publishedRecipeId, created: false }
  }

  const recipeId = await createRecipeInTransaction(transaction, recipe, addedByUid)
  if (Array.isArray(queued.topComments) && queued.topComments.length) {
    transaction.set(doc(db, 'users', uid, 'recipes', 'root', 'meta', recipeId),
      { recipeID: recipeId, topComments: queued.topComments }, { merge: true })
  }
  transaction.update(queueRef, {
    status: 'published',
    ...(queued.topComments?.length ? { topComments: deleteField() } : {}),
    publishedRecipeId: recipeId,
    publishedAt: serverTimestamp(),
  })
  return { recipeId, created: true }
}

export function buildRecipeContent(recipe: QueuedRecipe): string {
  const lines: string[] = []
  if (recipe.sourceURL) lines.push(recipe.sourceURL, '')
  if (recipe.description) lines.push(recipe.description, '')
  if (recipe.prepTime || recipe.cookTime || recipe.servings) {
    if (recipe.prepTime) lines.push(`Prep: ${recipe.prepTime}`)
    if (recipe.cookTime) lines.push(`Cook: ${recipe.cookTime}`)
    if (recipe.servings) lines.push(`Serves: ${recipe.servings}`)
    lines.push('')
  }
  if (recipe.ingredients?.length) {
    lines.push('INGREDIENTS')
    recipe.ingredients.forEach(i => lines.push(i))
    lines.push('')
  }
  if (recipe.instructions?.length) {
    lines.push('INSTRUCTIONS')
    recipe.instructions.forEach((s, i) => {
      lines.push(`Step ${i + 1}`)
      lines.push(s)
    })
  }
  return lines.join('\n')
}
