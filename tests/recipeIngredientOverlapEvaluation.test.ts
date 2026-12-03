import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { buildRecipeIngredientProfile, rankRecipesByIngredientOverlap } from '@/lib/recipeIngredientOverlap'
import development from './fixtures/ingredient-recommendations/development-v1.json'
import holdout from './fixtures/ingredient-recommendations/holdout-v1.json'

interface IngredientMatchEvaluationCase {
  id: string
  left: string
  right: string
  expected: 'match' | 'no-match' | 'ambiguous'
  stratum: string
  rationale: string
  protectedDistinction: boolean
  source: 'historical-audit' | 'catalog-derived' | 'synthetic'
}

function ingredientProfile(recipeId: string, line: string) {
  return buildRecipeIngredientProfile({
    recipeId, title: recipeId, content: `INGREDIENTS\n${line}\nINSTRUCTIONS\nServe.`,
  })
}

function evaluate(rows: readonly IngredientMatchEvaluationCase[]) {
  return rows.map(row => {
    const left = ingredientProfile('left', row.left)
    const right = ingredientProfile('right', row.right)
    const matched = rankRecipesByIngredientOverlap([left], [right])[0].sharedIngredientCount > 0
    const reversed = rankRecipesByIngredientOverlap([right], [left])[0].sharedIngredientCount > 0
    return { ...row, matched, reversed }
  })
}

function summarize(rows: ReturnType<typeof evaluate>) {
  const counts = { tp: 0, fp: 0, tn: 0, fn: 0, protectedFailures: 0, excluded: 0 }
  for (const row of rows) {
    if (row.expected === 'ambiguous') {
      counts.excluded++
      continue
    }
    if (row.expected === 'match') {
      if (row.matched) counts.tp++
      else counts.fn++
    } else if (row.matched) {
      counts.fp++
      if (row.protectedDistinction) counts.protectedFailures++
    } else {
      counts.tn++
    }
  }
  const { tp, fp, fn } = counts
  return {
    ...counts,
    precision: tp + fp ? tp / (tp + fp) : null,
    recall: tp + fn ? tp / (tp + fn) : null,
    f1: 2 * tp + fp + fn ? 2 * tp / (2 * tp + fp + fn) : null,
  }
}

function unorderedPairKey({ left, right }: { left: string; right: string }) {
  return [left, right].map(line => line.trim().toLowerCase()).sort().join('\0')
}

const datasets = {
  historical: development.historicalChallenge,
  development: development.development,
  holdout: holdout.cases,
  protected: development.protected,
} as Record<string, readonly IngredientMatchEvaluationCase[]>

describe('frozen ingredient-match evaluation', () => {
  it('retains the fixture versions and the pre-implementation holdout fingerprint', () => {
    const fixture = new URL('./fixtures/ingredient-recommendations/holdout-v1.json', import.meta.url)
    expect(development.version).toBe('development-v1')
    expect(holdout.version).toBe('holdout-v1')
    expect(createHash('sha256').update(readFileSync(fixture)).digest('hex'))
      .toBe('236e31e1ed8e11d4aa3bb2119f28c178f54cf7cc7282867414cf437bf04de237')
  })

  it('keeps holdout pairs distinct from one another and the reference pairs in either direction', () => {
    const allRows = Object.values(datasets).flat()
    expect(new Set(allRows.map(row => row.id)).size).toBe(allRows.length)
    const reference = new Set([...datasets.historical, ...datasets.development, ...datasets.protected].map(unorderedPairKey))
    const holdoutKeys = datasets.holdout.map(unorderedPairKey)
    expect(new Set(holdoutKeys).size).toBe(holdoutKeys.length)
    expect(holdoutKeys.filter(key => reference.has(key))).toEqual([])
  })

  it.each(Object.entries(datasets))('measures %s independently through positive-weight ranking', (dataset, cases) => {
    const rows = evaluate(cases)
    const metrics = summarize(rows)
    expect(rows.filter(row => row.matched !== row.reversed).map(row => row.id)).toEqual([])
    expect(metrics.tp + metrics.fp + metrics.tn + metrics.fn + metrics.excluded).toBe(cases.length)
    if (process.env.MEA_INGREDIENT_EVALUATION_REPORT === '1') {
      console.info('INGREDIENT_EVALUATION', JSON.stringify({
        dataset, metrics, matchedIds: rows.filter(row => row.matched).map(row => row.id),
      }))
    }
  })

  it('preserves every previously supported historical match', () => {
    const matched = new Set(evaluate(datasets.historical).filter(row => row.matched).map(row => row.id))
    const lost = development.historicalChallenge.filter(row => row.baselineMatched && !matched.has(row.id))
    expect(lost.map(row => row.id)).toEqual([])
  })

  it.each(Object.entries(datasets))('keeps definitive non-matches distinct in %s', (_dataset, rows) => {
    const failures = evaluate(rows).filter(row => row.expected === 'no-match' && (row.matched || row.reversed))
    expect(failures.map(row => row.id)).toEqual([])
  })
})
