import { describe, expect, it } from 'vitest'
import { ADDITIONAL_PLAN_MATCH_BATCH_SIZE, getAdditionalPlanMatches } from '@/lib/additionalPlanMatches'
import type { RankedPlanSuggestionCandidate } from '@/lib/planSuggestionCandidates'
import type { IngredientOverlapItem } from '@/lib/recipeIngredientOverlap'

const avocado = { identity: 'avocado', name: 'avocado', category: 'Produce', weight: 3 } as const
const soy = { identity: 'soy sauce', name: 'soy sauce', category: 'Sauces & Condiments', weight: 1 } as const
const salt = { identity: 'salt', name: 'salt', category: 'Spices & Seasonings', weight: 0 } as const

function candidate(recipeId: string, sharedIngredients: IngredientOverlapItem[] = [avocado]): RankedPlanSuggestionCandidate {
  return {
    recipeId, title: recipeId, cuisine: '', category: null,
    overlap: {
      recipeId, title: recipeId, sharedIngredients, additionalIngredients: [],
      sharedIngredientCount: sharedIngredients.filter(item => item.weight > 0).length,
      weightedOverlapScore: sharedIngredients.reduce((score, item) => score + item.weight, 0),
      weightedCoverage: 1,
    },
  }
}

describe('additional plan match selection', () => {
  it('returns an empty candidate pool', () => {
    expect(getAdditionalPlanMatches([], new Set())).toEqual([])
  })

  it('preserves the supplied priority-first order, including ties', () => {
    const ranked = [candidate('z'), candidate('b'), candidate('a', [soy])]
    expect(getAdditionalPlanMatches(ranked, new Set())).toEqual(ranked)
  })

  it('keeps supporting-only matches', () => {
    const supporting = candidate('supporting', [soy])
    expect(getAdditionalPlanMatches([supporting], new Set())).toEqual([supporting])
  })

  it('requires positive shared evidence even if a candidate has an unmatched ingredient or a staple', () => {
    const noOverlap = candidate('no-overlap', [])
    noOverlap.overlap.additionalIngredients = [avocado]
    expect(getAdditionalPlanMatches([noOverlap, candidate('staple', [salt])], new Set())).toEqual([])
  })

  it('excludes planned IDs using exact identity', () => {
    const other = candidate('planned-variation')
    expect(getAdditionalPlanMatches([candidate('planned'), other], new Set(['planned']))).toEqual([other])
  })

  it('excludes all displayed AI picks even when they have positive overlap', () => {
    const other = candidate('other')
    expect(getAdditionalPlanMatches([candidate('ai-a'), other, candidate('ai-b')], new Set(['ai-a', 'ai-b']))).toEqual([other])
  })

  it('keeps only the first eligible occurrence of each exact ID irrespective of title', () => {
    const first = candidate('one')
    const sameTitle = { ...candidate('two'), title: first.title }
    expect(getAdditionalPlanMatches([first, sameTitle, candidate('one', [soy])], new Set())).toEqual([first, sameTitle])
  })

  it('retains matches beyond forty and leaves batching to the caller', () => {
    const ranked = Array.from({ length: 45 }, (_, index) => candidate(`match-${index + 1}`))
    expect(ADDITIONAL_PLAN_MATCH_BATCH_SIZE).toBe(3)
    expect(getAdditionalPlanMatches(ranked, new Set())).toEqual(ranked)
  })

  it('is deterministic over frozen input and never mutates the exclusion set', () => {
    const first = Object.freeze(candidate('a'))
    const excluded = new Set(['excluded'])
    const ranked = Object.freeze([first, candidate('excluded')])
    expect(getAdditionalPlanMatches(ranked, excluded)).toEqual([first])
    expect(getAdditionalPlanMatches(ranked, excluded)).toEqual([first])
    expect([...excluded]).toEqual(['excluded'])
  })

  it('returns the original complete overlap evidence', () => {
    const mixed = candidate('mixed', [avocado, soy])
    mixed.overlap.additionalIngredients = [{ ...avocado, identity: 'broccoli', name: 'broccoli' }]
    expect(getAdditionalPlanMatches([mixed], new Set())[0].overlap).toBe(mixed.overlap)
  })
})
