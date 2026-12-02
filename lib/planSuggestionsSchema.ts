import { z } from 'zod'
import { RECIPE_CATEGORIES } from '@/lib/recipeCategories'
import { MAX_PLAN_SUGGESTION_CANDIDATES } from '@/lib/planSuggestionCandidates'

export const PLAN_SUGGESTIONS_VERSION = 2
export const PLAN_SUGGESTIONS_VERSION_HEADER = 'X-Plan-Suggestions-Version'
export const PLAN_SUGGESTIONS_REFRESH_MESSAGE = 'Refresh Discover to use the current recipe suggestions.'
export const MAX_PLAN_SUGGESTION_BODY_BYTES = 256_000
export const MAX_PLANNED_RECIPES = 21
export const MAX_PLAN_EVIDENCE_NAMES = 40
export const MAX_SHARED_EVIDENCE_NAMES = 20
export const MAX_INGREDIENT_NAME_LENGTH = 200
export const MAX_RECIPE_TITLE_LENGTH = 300
export const MAX_EXISTING_RECIPE_TITLES = 500
const MAX_RECIPE_ID_LENGTH = 300
const MAX_CUISINE_LENGTH = 100
const MAX_INGREDIENT_COUNT = 1_000
const MAX_WEIGHTED_SCORE = 3 * MAX_INGREDIENT_COUNT
const MAX_SUGGESTIONS = 3
const MAX_REASON_LENGTH = 1_000

const nonblank = (max: number) => z.string().min(1).max(max).regex(/\S/)
const recipeId = nonblank(MAX_RECIPE_ID_LENGTH)
const title = nonblank(MAX_RECIPE_TITLE_LENGTH)
const cuisine = z.string().max(MAX_CUISINE_LENGTH)
const category = z.enum(RECIPE_CATEGORIES)
const ingredientName = nonblank(MAX_INGREDIENT_NAME_LENGTH)
const ingredientCount = z.number().int().nonnegative().max(MAX_INGREDIENT_COUNT)
const reason = z.string().max(MAX_REASON_LENGTH)
const modeSchema = z.enum(['existing', 'new', 'both'])
const recipeContextSchema = z.strictObject({ recipeId, title, cuisine, category: category.nullable() })

const plannedRecipeSchema = recipeContextSchema.extend({
  ingredientNames: z.array(ingredientName).max(MAX_PLAN_EVIDENCE_NAMES),
  ingredientCount,
}).refine(recipe => recipe.ingredientNames.length <= recipe.ingredientCount, {
  message: 'Ingredient names exceed the ingredient count.',
})

const candidateRecipeSchema = recipeContextSchema.extend({
  sharedIngredientNames: z.array(ingredientName).max(MAX_SHARED_EVIDENCE_NAMES),
  sharedIngredientCount: ingredientCount,
  additionalIngredientCount: ingredientCount,
  weightedOverlapScore: z.number().int().nonnegative().max(MAX_WEIGHTED_SCORE),
  weightedCoverage: z.number().min(0).max(1),
}).refine(recipe =>
  recipe.sharedIngredientNames.length <= recipe.sharedIngredientCount &&
  recipe.sharedIngredientCount + recipe.additionalIngredientCount <= MAX_INGREDIENT_COUNT &&
  recipe.weightedOverlapScore >= recipe.sharedIngredientCount &&
  recipe.weightedOverlapScore <= 3 * recipe.sharedIngredientCount &&
  (recipe.weightedCoverage === 0) === (recipe.sharedIngredientCount === 0) &&
  (recipe.weightedCoverage === 1) === (recipe.sharedIngredientCount > 0 && recipe.additionalIngredientCount === 0),
{ message: 'Inconsistent candidate evidence.' })

export const PLAN_SUGGESTIONS_REQUEST_SCHEMA = z.strictObject({
  schemaVersion: z.literal(PLAN_SUGGESTIONS_VERSION),
  mode: modeSchema,
  plannedRecipes: z.array(plannedRecipeSchema).min(1).max(MAX_PLANNED_RECIPES),
  candidates: z.array(candidateRecipeSchema).max(MAX_PLAN_SUGGESTION_CANDIDATES),
  existingRecipeTitles: z.array(title).max(MAX_EXISTING_RECIPE_TITLES),
}).refine(request => {
  const ids = new Set([...request.plannedRecipes, ...request.candidates].map(recipe => recipe.recipeId))
  return ids.size === request.plannedRecipes.length + request.candidates.length
}, { message: 'Recipe IDs must be unique across the plan and candidates.' })
  .refine(request => request.mode !== 'new' || request.candidates.length === 0, {
    message: 'New mode cannot include existing candidates.',
  })

const existingSuggestionSchema = z.strictObject({ recipeId, reason })
const newSuggestionSchema = z.strictObject({ title, cuisine, category, reason })

export const PLAN_SUGGESTIONS_SCHEMA = z.strictObject({
  existing: z.array(existingSuggestionSchema).max(MAX_SUGGESTIONS),
  new: z.array(newSuggestionSchema).max(MAX_SUGGESTIONS),
})

export type PlanSuggestionMode = z.infer<typeof modeSchema>
export type PlanSuggestionRecipeContext = z.infer<typeof recipeContextSchema>
export type PlannedRecipeEvidence = z.infer<typeof plannedRecipeSchema>
export type CandidateRecipeEvidence = z.infer<typeof candidateRecipeSchema>
export type PlanSuggestionsRequest = z.infer<typeof PLAN_SUGGESTIONS_REQUEST_SCHEMA>
export type ExistingPlanSuggestion = z.infer<typeof existingSuggestionSchema>
export type NewPlanSuggestion = z.infer<typeof newSuggestionSchema>
export type PlanSuggestionsResponse = z.infer<typeof PLAN_SUGGESTIONS_SCHEMA>

export function normalizePlanSuggestionTitle(title: string): string {
  return title.normalize('NFC').trim().toLowerCase().replace(/\s+/g, ' ')
}

/** Reduce expendable evidence in deterministic rounds, preserving exact IDs and scores. */
export function serializePlanSuggestionsRequest(request: PlanSuggestionsRequest): string | null {
  const encoder = new TextEncoder()
  let body = JSON.stringify(request)
  if (encoder.encode(body).byteLength <= MAX_PLAN_SUGGESTION_BODY_BYTES) return body

  let plannedNames = Math.max(...request.plannedRecipes.map(recipe => recipe.ingredientNames.length), 0)
  let sharedNames = Math.max(...request.candidates.map(recipe => recipe.sharedIngredientNames.length), 0)
  let titles = request.existingRecipeTitles.length
  while (plannedNames || sharedNames || titles) {
    plannedNames = Math.floor(plannedNames / 2)
    sharedNames = Math.floor(sharedNames / 2)
    titles = Math.floor(titles / 2)
    body = JSON.stringify({
      ...request,
      plannedRecipes: request.plannedRecipes.map(recipe => ({
        ...recipe, ingredientNames: recipe.ingredientNames.slice(0, plannedNames),
      })),
      candidates: request.candidates.map(recipe => ({
        ...recipe, sharedIngredientNames: recipe.sharedIngredientNames.slice(0, sharedNames),
      })),
      existingRecipeTitles: request.existingRecipeTitles.slice(0, titles),
    })
    if (encoder.encode(body).byteLength <= MAX_PLAN_SUGGESTION_BODY_BYTES) return body
  }
  return null
}
