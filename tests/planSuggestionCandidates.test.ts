import { describe, expect, it } from 'vitest'
import {
  MAX_OVERLAP_CANDIDATES,
  MAX_PLAN_SUGGESTION_CANDIDATES,
  MAX_VARIETY_CANDIDATES,
  PLAN_SUGGESTION_POLICY_VERSION,
  selectPlanSuggestionCandidates,
  type RankedPlanSuggestionCandidate,
} from '@/lib/planSuggestionCandidates'
import { buildRecipeIngredientProfile, rankRecipesByIngredientOverlap } from '@/lib/recipeIngredientOverlap'
import { PLAN_SUGGESTIONS_VERSION } from '@/lib/planSuggestionsSchema'

function candidate(
  recipeId: string,
  cuisine = 'Mexican',
  category: RankedPlanSuggestionCandidate['category'] = 'Sides',
): RankedPlanSuggestionCandidate {
  return {
    recipeId, cuisine, category, title: recipeId,
    overlap: {
      recipeId, title: recipeId, sharedIngredients: [], additionalIngredients: [],
      weightedOverlapScore: 0, weightedCoverage: 0, sharedIngredientCount: 0,
    },
  }
}

const plan = [candidate('planned')]
const top = Array.from({ length: 30 }, (_, rank) => candidate(`top-${rank}`))
const tail = (length: number) => Array.from({ length }, (_, rank) => candidate(`tail-${rank}`))
const ids = (selected: readonly RankedPlanSuggestionCandidate[]) => selected.map(recipe => recipe.recipeId)

describe('selectPlanSuggestionCandidates', () => {
  it('advances the scoring policy version with the version 2 transport contract', () => {
    expect(PLAN_SUGGESTION_POLICY_VERSION).toBe('ingredient-overlap-v3')
    expect(PLAN_SUGGESTIONS_VERSION).toBe(2)
  })

  it('ranks canned reuse across the full catalog before the 30 plus 10 shortlist', () => {
    const profile = (recipeId: string, line: string) => buildRecipeIngredientProfile({
      recipeId, title: recipeId, content: `INGREDIENTS\n${line}\nINSTRUCTIONS\nStir.`,
    })
    const collection = [
      profile('fresh', '2 tomatoes'),
      ...Array.from({ length: 225 }, (_, index) => profile(`catalog-${index}`, '1 cup rice')),
      profile('canned', 'canned tomatoes'),
    ]
    const ranked = rankRecipesByIngredientOverlap([profile('planned', '1 can tomatoes')], collection)
    const shortlist = selectPlanSuggestionCandidates(ranked.map(overlap => ({
      ...candidate(overlap.recipeId), overlap,
    })), plan)
    expect(ranked).toHaveLength(collection.length)
    expect(ranked.at(-1)).toMatchObject({ recipeId: 'fresh', sharedIngredientCount: 0 })
    expect(shortlist).toHaveLength(MAX_OVERLAP_CANDIDATES + MAX_VARIETY_CANDIDATES)
    expect(shortlist[0].overlap).toMatchObject({
      recipeId: 'canned', sharedIngredientCount: 1, weightedOverlapScore: 1,
    })
  })

  it('ranks the full collection before selection, including a best match past index 200', () => {
    const profile = (recipeId: string, ingredient: string) =>
      buildRecipeIngredientProfile({ recipeId, title: recipeId, content: `INGREDIENTS\n${ingredient}\n\nINSTRUCTIONS\nStir.` })
    const collection = [
      ...Array.from({ length: 224 }, (_, index) => profile(`catalog-${index}`, '1 cup rice')),
      profile('late-match', '1 lime'),
    ]
    const ranked = rankRecipesByIngredientOverlap([profile('planned', '1 lime')], collection)
    expect(ranked).toHaveLength(225)
    expect(collection[224].recipeId).toBe('late-match')
    expect(selectPlanSuggestionCandidates(ranked.map(overlap => ({
      ...candidate(overlap.recipeId), overlap,
    })), plan)[0].overlap).toMatchObject({ recipeId: 'late-match', weightedOverlapScore: 3 })
  })

  it('keeps the top 30 even if later candidates would add more variety', () => {
    const ranked = [...top, ...tail(12), candidate('diverse', 'Thai', 'Seafood')]
    expect(selectPlanSuggestionCandidates(ranked, plan).slice(0, MAX_OVERLAP_CANDIDATES)).toEqual(top)
  })

  it('selects ten additional variety slots and never exceeds forty unique recipes', () => {
    const extras = Array.from({ length: 15 }, (_, i) => candidate(`variety-${i}`, `Cuisine ${i}`))
    const result = selectPlanSuggestionCandidates([...top, ...extras], plan)
    expect(result).toHaveLength(MAX_PLAN_SUGGESTION_CANDIDATES)
    expect(result.slice(MAX_OVERLAP_CANDIDATES)).toEqual(extras.slice(0, MAX_VARIETY_CANDIDATES))
    expect(new Set(ids(result)).size).toBe(40)
  })

  it('updates represented cuisines and categories after each selection', () => {
    const sameCuisine = Array.from({ length: 10 }, (_, i) => candidate(`thai-${i}`, 'Thai', 'Sides'))
    const dual = candidate('both-new', ' thai ', 'Seafood')
    const anotherCuisine = candidate('another-cuisine', 'Greek', 'Sides')
    const anotherCategory = candidate('another-category', 'Mexican', 'Drinks')
    const result = selectPlanSuggestionCandidates([...top, ...sameCuisine, dual, anotherCuisine, anotherCategory], plan)
    expect(result).toContain(dual)
    expect(result).toContain(anotherCuisine)
    expect(result).toContain(anotherCategory)
    expect(result).not.toContain(sameCuisine[9])
    expect(result).not.toContain(sameCuisine[7])
  })

  it('uses the existing rank to break equal benefits and keeps shortlist rank order', () => {
    const sameRankBenefit = Array.from({ length: 11 }, (_, i) => candidate(`var-${i}`, `New ${i}`))
    const dual = candidate('both-new', 'Greek', 'Seafood')
    const result = selectPlanSuggestionCandidates([...top, ...sameRankBenefit, dual], plan)
    expect(result.slice(30)).toEqual([...sameRankBenefit.slice(0, 9), dual])
  })

  it('counts cuisines and categories represented in the plan and top thirty', () => {
    const ranked = [...top.slice(1), candidate('greek', 'Greek', 'Seafood'),
      ...tail(10).map(r => ({ ...r, cuisine: ' GREEK ', category: 'Seafood' as const })),
      candidate('planned-cuisine', 'Mexican', 'Sides'), candidate('new-category', 'Greek', 'Breakfast')]
    const result = ids(selectPlanSuggestionCandidates(ranked, plan))
    expect(result).toContain('new-category')
    expect(result).not.toContain('planned-cuisine')
    expect(result).not.toContain('tail-9')
  })

  it('treats blank and unknown cuisine and null category as neutral', () => {
    const ranked = [...top, ...tail(10),
      candidate('blank', '  ', null), candidate('unknown', 'UNKNOWN', null),
      candidate('category-benefit', 'unknown', 'Seafood')]
    const result = ids(selectPlanSuggestionCandidates(ranked, plan))
    expect(result).toContain('category-benefit')
    expect(result).not.toContain('blank')
    expect(result).not.toContain('unknown')
  })

  it('fills unused variety slots by rank, retaining zero-overlap recipes', () => {
    const remaining = tail(15)
    const result = selectPlanSuggestionCandidates([...top, ...remaining], plan)
    expect(result).toEqual([...top, ...remaining.slice(0, 10)])
    expect(result.every(recipe => recipe.overlap.weightedOverlapScore === 0)).toBe(true)
  })

  it('returns fewer than forty when fewer are available', () => {
    expect(selectPlanSuggestionCandidates([...top, ...tail(3)], plan)).toHaveLength(33)
    expect(selectPlanSuggestionCandidates([], plan)).toEqual([])
  })

  it('excludes planned IDs and keeps the first occurrence of each candidate ID', () => {
    const first = candidate('duplicate', 'Thai')
    expect(selectPlanSuggestionCandidates([plan[0], first, candidate('duplicate', 'Greek')], plan)).toEqual([first])
  })

  it('keeps inputs and evidence unchanged across repeated deterministic selections', () => {
    const ranked = Object.freeze([...top, ...tail(12)].map(recipe => Object.freeze(recipe)))
    const planned = Object.freeze([Object.freeze(plan[0])])
    const before = JSON.stringify([ranked, planned])
    expect(selectPlanSuggestionCandidates(ranked, planned)).toEqual(selectPlanSuggestionCandidates(ranked, planned))
    expect(JSON.stringify([ranked, planned])).toBe(before)
  })
})

it('changes cache keys from v2 while preserving the exact transport version and shortlist allocation', async () => {
  const { aiCacheKey } = await import('@/lib/aiConfig')
  const context = ['owner', 'week', { schemaVersion: PLAN_SUGGESTIONS_VERSION }]
  expect(aiCacheKey('plan-suggestions', JSON.stringify([PLAN_SUGGESTION_POLICY_VERSION, ...context])))
    .not.toBe(aiCacheKey('plan-suggestions', JSON.stringify(['ingredient-overlap-v2', ...context])))
  expect([MAX_OVERLAP_CANDIDATES, MAX_VARIETY_CANDIDATES, PLAN_SUGGESTIONS_VERSION]).toEqual([30, 10, 2])
})
