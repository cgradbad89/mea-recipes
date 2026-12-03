import type { RankedPlanSuggestionCandidate } from './planSuggestionCandidates'

export const ADDITIONAL_PLAN_MATCH_BATCH_SIZE = 3

export function getAdditionalPlanMatches(
  ranked: readonly RankedPlanSuggestionCandidate[],
  excludedRecipeIds: ReadonlySet<string>,
): RankedPlanSuggestionCandidate[] {
  const seen = new Set(excludedRecipeIds)
  return ranked.filter(candidate => {
    if (seen.has(candidate.recipeId) || !candidate.overlap.sharedIngredients.some(item => item.weight > 0)) return false
    seen.add(candidate.recipeId)
    return true
  })
}
