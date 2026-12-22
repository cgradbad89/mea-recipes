import type { GroceryItem, RecipeMeta, WeekPlan } from './userdata'
import { weekIDFromDate } from './weekDates'
import { normalizePlanned } from './weekPlanNormalize'

// React may coalesce multiple auth notifications into one render. A new
// Firebase User object must still retire a previous mount with the same UID.
const sessions = new WeakMap<object, number>()
let nextSession = 0
export function rebuildSessionKey(user: { uid: string }) {
  if (!sessions.has(user)) sessions.set(user, ++nextSession)
  return user.uid + '-' + sessions.get(user)
}

type SharedRecipe = Readonly<{ id: string; title: string; content: string }>
export type ReviewedRecipe = Readonly<{ recipeID: string; title: string; content: string }>
type Inputs = {
  recipes: readonly SharedRecipe[]
  metas: Record<string, RecipeMeta>
  metasLoading?: boolean
  metasError?: string | null
}

export type GroceryRebuildReview = Readonly<{
  uid: string
  source: 'plan' | 'grocery'
  weekID: string
  plan: WeekPlan | null
  recipes: readonly (ReviewedRecipe | null)[]
  groceryItems: readonly GroceryItem[]
}>

export type GroceryRebuildGuard = {
  assertCurrent: (observed: GroceryItem[]) => void
}

export class RebuildConflict extends Error {
  constructor(readonly input: 'plan' | 'recipe' | 'list') {
    super({
      plan: 'Your meal plan changed. Review it before rebuilding.',
      recipe: 'A recipe changed. Review the updated ingredients.',
      list: 'Your grocery list changed. Review it before replacing items.',
    }[input])
  }
}

export function snapshotKey(items: readonly GroceryItem[]) {
  return JSON.stringify(items.map(i => [i.id, i.name, i.quantity, i.unit, i.manualSection, i.isManual,
    i.isChecked, i.needThisTrip, i.sourceRecipeIDs]).sort(([a], [b]) => String(a).localeCompare(String(b))))
}

export function planKey(plan: WeekPlan | null) {
  return JSON.stringify([normalizePlanned(plan?.plannedRecipeIDs), plan?.cookedRecipeIDs ?? []])
}

export function effectiveRecipe(recipe: SharedRecipe, meta?: RecipeMeta): ReviewedRecipe | null {
  const title = meta?.overrides?.title || recipe.title
  const content = meta?.overrides?.content || (recipe.content ?? '')
  if (!title || typeof title !== 'string' || typeof content !== 'string') return null
  return { recipeID: recipe.id, title, content }
}

export function matchesRecipe(expected: ReviewedRecipe, recipe: SharedRecipe, meta?: RecipeMeta) {
  const current = effectiveRecipe(recipe, meta)
  return current?.recipeID === expected.recipeID && current.title === expected.title && current.content === expected.content
}

export type ReviewContext = {
  review: GroceryRebuildReview
  // Retain the shared values a removed override would reveal on a cold catalog.
  shared: ReadonlyMap<string, SharedRecipe>
  attempt: symbol
  localMonday: string
}

export function matchesReview({ review, shared }: ReviewContext, data: Inputs) {
  return !data.metasLoading && !data.metasError && review.recipes.every(expected => {
    if (!expected) return true // Unavailable rows disable confirmation separately.
    const recipe = data.recipes.find(r => r.id === expected.recipeID) ?? shared.get(expected.recipeID)
    return recipe && matchesRecipe(expected, recipe, data.metas[recipe.id])
  })
}

export async function reviewRebuild(
  source: GroceryRebuildReview['source'], uid: string, weekID: string, plan: WeekPlan | null,
  items: GroceryItem[], data: Inputs, load: (id: string) => Promise<SharedRecipe | null>, attempt: symbol,
): Promise<ReviewContext> {
  const localMonday = weekIDFromDate(new Date())
  if (plan && plan.weekID !== weekID) throw new RebuildConflict('plan')
  const plannedRecipeIDs = normalizePlanned(plan?.plannedRecipeIDs)
  const snapshot = plan && { ...plan, plannedRecipeIDs, cookedRecipeIDs: [...(plan.cookedRecipeIDs ?? [])] }
  const groceryItems = items.map(i => ({ ...i, sourceRecipeIDs: i.sourceRecipeIDs?.slice() }))
  const ids = plannedRecipeIDs.map(entry => entry.recipeID)
  const shared = new Map<string, SharedRecipe>()
  await Promise.all([...new Set(ids)].map(async id => {
    if (!id || typeof id !== 'string' || id.includes('/')) throw new RebuildConflict('recipe')
    const recipe = data.recipes.find(r => r.id === id) ?? await load(id)
    if (!recipe) return
    if (recipe.id !== id) throw new RebuildConflict('recipe')
    shared.set(id, { id, title: recipe.title, content: recipe.content })
  }))
  const recipes = ids.map(id => {
    const recipe = shared.get(id)
    return recipe ? effectiveRecipe(recipe, data.metas[id]) : null
  })
  return { attempt, localMonday, shared, review: { source, uid, weekID, plan: snapshot, recipes, groceryItems } }
}

export function rebuildFailure(error: unknown) {
  if (error instanceof RebuildConflict) return error.message
  if (error instanceof Error && 'code' in error && error.code === 'grocery-rebuild-aborted') return error.message
  return 'Couldn’t confirm the rebuild. Check the grocery list and review again.'
}
