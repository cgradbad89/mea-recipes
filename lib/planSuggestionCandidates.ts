import type { RecipeIngredientOverlapResult } from './recipeIngredientOverlap'
import type { RecipeCategory } from './recipeCategories'

export interface PlanSuggestionCandidateMetadata {
  recipeId: string
  title: string
  cuisine: string
  category: RecipeCategory | null
}

export interface RankedPlanSuggestionCandidate extends PlanSuggestionCandidateMetadata {
  overlap: RecipeIngredientOverlapResult
}

// Initial tuning parameters. Apply only after scoring the full collection.
export const MAX_OVERLAP_CANDIDATES = 30
export const MAX_VARIETY_CANDIDATES = 10
export const MAX_PLAN_SUGGESTION_CANDIDATES = 40
export const PLAN_SUGGESTION_POLICY_VERSION = 'ingredient-overlap-v3'

const UNKNOWN_CUISINES = new Set(['', 'unknown', 'other', 'unspecified', 'n/a', 'none'])

function normalizedCuisine(cuisine: string): string {
  return cuisine.trim().toLowerCase().replace(/\s+/g, ' ')
}

export function selectPlanSuggestionCandidates(
  ranked: readonly RankedPlanSuggestionCandidate[],
  planned: readonly PlanSuggestionCandidateMetadata[],
): RankedPlanSuggestionCandidate[] {
  const seen = new Set(planned.map(recipe => recipe.recipeId))
  const eligible = ranked.filter(candidate => {
    if (seen.has(candidate.recipeId)) return false
    seen.add(candidate.recipeId)
    return true
  })

  const overlap = eligible.slice(0, MAX_OVERLAP_CANDIDATES)
  const remaining = eligible.slice(MAX_OVERLAP_CANDIDATES)
    .map(candidate => ({ candidate, cuisine: normalizedCuisine(candidate.cuisine) }))
  const selected = new Set(overlap.map(candidate => candidate.recipeId))
  const cuisines = new Set<string>()
  const categories = new Set<RecipeCategory>()
  const represent = (recipe: PlanSuggestionCandidateMetadata, cuisine: string) => {
    if (!UNKNOWN_CUISINES.has(cuisine)) cuisines.add(cuisine)
    if (recipe.category) categories.add(recipe.category)
  }
  for (const recipe of [...planned, ...overlap]) represent(recipe, normalizedCuisine(recipe.cuisine))

  for (let slot = 0; slot < MAX_VARIETY_CANDIDATES && remaining.length > 0; slot++) {
    let bestIndex = 0
    let bestBenefit = -1
    for (const [index, { candidate, cuisine }] of remaining.entries()) {
      const benefit = Number(!UNKNOWN_CUISINES.has(cuisine) && !cuisines.has(cuisine))
        + Number(candidate.category !== null && !categories.has(candidate.category))
      if (benefit > bestBenefit) {
        bestIndex = index
        bestBenefit = benefit
      }
      if (benefit === 2) break
    }
    const [{ candidate, cuisine }] = remaining.splice(bestIndex, 1)
    selected.add(candidate.recipeId)
    represent(candidate, cuisine)
  }

  return eligible.filter(candidate => selected.has(candidate.recipeId))
}
