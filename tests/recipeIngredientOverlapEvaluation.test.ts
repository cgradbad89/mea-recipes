import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import {
  buildRecipeIngredientProfile,
  PRIORITY_INGREDIENT_WEIGHT,
  rankRecipesByIngredientOverlap,
} from '@/lib/recipeIngredientOverlap'
import development from './fixtures/ingredient-recommendations/development-v1.json'
import holdout from './fixtures/ingredient-recommendations/holdout-v1.json'
import holdoutV2 from './fixtures/ingredient-recommendations/holdout-v2.json'
import priorityPreparation from './fixtures/ingredient-recommendations/priority-preparation-v1.json'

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

const newProtected: IngredientMatchEvaluationCase[] = [
  ['can fresh sweet corn', 'fresh sweet corn'],
  ['can fresh sweet corn', 'canned sweet corn'],
  ['1 can fresh black beans', 'canned black beans'],
  ['1 can dried chickpeas', 'dried chickpeas'],
  ['fresh frozen basil', 'fresh basil'],
  ['dried fresh oregano', 'fresh oregano'],
  ['1 jar garlic', '2 cloves garlic'],
  ['pre-grated Parmesan', 'Parmesan, grated'],
  ['minced garlic', '2 cloves garlic, minced'],
  ['canned chickpeas or black beans', 'canned chickpeas'],
  ['boneless skinless chicken breast, cubed', 'boneless skin-on chicken breast'],
  ['fresh lemon juice', 'juice of 1 lemon'],
].map(([left, right], index) => ({
  id: `B${String(index + 1).padStart(2, '0')}`, left, right, expected: 'no-match',
  stratum: 'normalization-protection', rationale: 'Preserve explicit product form or abstain on conflicting/alternative evidence.',
  protectedDistinction: true, source: 'synthetic',
}))

const datasets = {
  historical: development.historicalChallenge,
  development: development.development,
  holdout: holdout.cases,
  protected: development.protected,
  holdoutV2: holdoutV2.cases,
  newProtected,
  priorityPreparation: priorityPreparation.cases,
} as Record<string, readonly IngredientMatchEvaluationCase[]>

describe('targeted priority preparation development cases', () => {
  it('preserves the pre-implementation classifications and case rationale', () => {
    expect(priorityPreparation.version).toBe('priority-preparation-v1')
    expect(createHash('sha256').update(readFileSync(new URL('./fixtures/ingredient-recommendations/priority-preparation-v1.json', import.meta.url))).digest('hex'))
      .toBe('a1641195e70b3ede521d0887c52eb1bb2b8559a249ea460b509f75eab7f53ecf')
  })

  it.each(datasets.priorityPreparation)('$id $expected · $rationale', row => {
    const [result] = evaluate([row])
    // Ambiguous controls require abstention from positive evidence.
    expect([result.matched, result.reversed]).toEqual(Array(2).fill(row.expected === 'match'))
  })
})

describe('frozen ingredient-match evaluation', () => {
  it('retains the fixture versions and the pre-implementation holdout fingerprint', () => {
    const fixture = new URL('./fixtures/ingredient-recommendations/holdout-v1.json', import.meta.url)
    expect(createHash('sha256').update(readFileSync(new URL('./fixtures/ingredient-recommendations/development-v1.json', import.meta.url))).digest('hex'))
      .toBe('bb0d1b868fbeca4e70cc35a7921096255908f499073750446b73c29fdbb586f8')
    expect(development.version).toBe('development-v1')
    expect(holdout.version).toBe('holdout-v1')
    expect(createHash('sha256').update(readFileSync(fixture)).digest('hex'))
      .toBe('236e31e1ed8e11d4aa3bb2119f28c178f54cf7cc7282867414cf437bf04de237')
  })

  it('freezes holdout v2 before normalization without claiming blinding', () => {
    expect(holdoutV2.version).toBe('holdout-v2')
    expect(holdoutV2.cases).toHaveLength(120)
    expect(createHash('sha256').update(readFileSync(new URL('./fixtures/ingredient-recommendations/holdout-v2.json', import.meta.url))).digest('hex'))
      .toBe('6005c2f055189540f2fab6550fd97ec36c406ca5b94712996fd3504087875225')
    const reference = new Set([...datasets.historical, ...datasets.development, ...datasets.holdout, ...datasets.protected].map(unorderedPairKey))
    const keys = datasets.holdoutV2.map(unorderedPairKey)
    expect(new Set(keys).size).toBe(keys.length)
    expect(keys.filter(key => reference.has(key))).toEqual([])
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
        dataset, metrics, rows: rows.map(({ id, stratum, expected, matched, reversed }) => ({ id, stratum, expected, matched, reversed })), matchedIds: rows.filter(row => row.matched).map(row => row.id),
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

  // v4 changes ranking importance only. Identity correctness must not depend on it.
  it.each(Object.entries(datasets))('gives both sides of every %s match the same positive weight and category', (_dataset, rows) => {
    const inconsistent = rows.flatMap(row => {
      const left = ingredientProfile('left', row.left), right = ingredientProfile('right', row.right)
      return rankRecipesByIngredientOverlap([left], [right])[0].sharedIngredients.flatMap(item => {
        const planned = left.ingredients.find(entry => entry.identity === item.identity)
        return item.weight > 0 && planned?.weight === item.weight && planned.category === item.category ? [] : [row.id]
      })
    })
    expect(inconsistent).toEqual([])
  })

  it('records priority and supporting weights for frozen matches without changing their labels', () => {
    const weights = new Map<number, number>()
    for (const row of Object.values(datasets).flat()) {
      for (const item of rankRecipesByIngredientOverlap(
        [ingredientProfile('left', row.left)], [ingredientProfile('right', row.right)],
      )[0].sharedIngredients) weights.set(item.weight, (weights.get(item.weight) ?? 0) + 1)
    }
    expect([...weights.keys()].every(weight => weight === 1 || weight === PRIORITY_INGREDIENT_WEIGHT)).toBe(true)
    expect(weights.get(1)).toBeGreaterThan(0)
    expect(weights.get(PRIORITY_INGREDIENT_WEIGHT)).toBeGreaterThan(0)
  })
})
