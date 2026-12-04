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
export const PLAN_SUGGESTION_POLICY_VERSION = 'ingredient-overlap-v5'
/** Minimum priority-matching candidates before they become the AI's primary pool. */
export const MIN_PRIMARY_PRIORITY_CANDIDATES = 3

/**
 * Prompt-only evidence derived from existing schema-v2 fields. Positive shared
 * weights are restricted to 1 (supporting) and 3 (priority), so
 * priority = (weightedOverlapScore - sharedIngredientCount) / 2.
 * Returns null when submitted evidence is inconsistent with that relationship.
 */
export function derivedIngredientPriority(candidate: {
  sharedIngredientCount: number
  weightedOverlapScore: number
}): { priorityIngredientMatches: number; supportingIngredientMatches: number } | null {
  const { sharedIngredientCount: count, weightedOverlapScore: score } = candidate
  const difference = score - count
  if (!Number.isInteger(difference) || difference < 0 || difference % 2 !== 0 || difference / 2 > count) return null
  const priorityIngredientMatches = difference / 2
  return { priorityIngredientMatches, supportingIngredientMatches: count - priorityIngredientMatches }
}

const UNKNOWN_CUISINES = new Set(['', 'unknown', 'other', 'unspecified', 'n/a', 'none'])

function normalizedCuisine(cuisine: string): string {
  return cuisine.trim().toLowerCase().replace(/\s+/g, ' ')
}

/**
 * Prompt-side primary pool size: when at least this many shortlisted candidates
 * have priority matches, the AI is told to choose existing suggestions from them.
 */
export function hasPrimaryPriorityPool(candidates: readonly { sharedIngredientCount: number; weightedOverlapScore: number }[]): boolean {
  return candidates.filter(candidate => (derivedIngredientPriority(candidate)?.priorityIngredientMatches ?? 0) > 0)
    .length >= MIN_PRIMARY_PRIORITY_CANDIDATES
}

/**
 * Bounded shortlist from the complete priority-first ranking (v4): the first 30
 * eligible ranked candidates plus up to ten cuisine/category variety picks from
 * the rest, emitted in ranking order. Because ranking is priority-first, every
 * priority-matching candidate (up to 30) occupies the leading overlap slots;
 * supporting-only and zero-overlap candidates fill only the remaining capacity.
 * A strict priority-only pool was evaluated and rejected (Prompt 4D.1): it
 * removed strong complementary meals whose real reuse the exact-identity engine
 * cannot see. The full local ranking is never truncated.
 */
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
