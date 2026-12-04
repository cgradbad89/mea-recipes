import { describe, expect, it } from 'vitest'
import priorityPreparation from './fixtures/ingredient-recommendations/priority-preparation-v1.json'
import {
  COMMON_STAPLE_IDENTITIES,
  PERISHABLE_PRIORITY_CATEGORIES,
  buildRecipeIngredientProfile,
  PRIORITY_INGREDIENT_WEIGHT,
  SUPPORTING_INGREDIENT_RULES,
  SUPPORTING_INGREDIENT_WEIGHT,
  ingredientOverlapWeight,
  priorityIngredientCount,
  rankRecipesByIngredientOverlap,
  supportingIngredientRule,
  type IngredientOverlapItem,
  type IngredientOverlapProfile,
} from '@/lib/recipeIngredientOverlap'

// ─── Fixtures ────────────────────────────────────────────────────────────────

function recipeContent(
  ingredients: string[],
  opts: { description?: string; instructions?: string[]; url?: string } = {},
): string {
  return [
    opts.url ?? 'https://example.com/recipe',
    opts.description ?? 'A dependable weeknight dinner with plenty of flavor.',
    'INGREDIENTS',
    ...ingredients,
    'INSTRUCTIONS',
    ...(opts.instructions ?? ['Combine everything in a large pan and cook until done.']),
  ].join('\n')
}

function profile(recipeId: string, ingredients: string[], title = `Recipe ${recipeId}`): IngredientOverlapProfile {
  return buildRecipeIngredientProfile({ recipeId, title, content: recipeContent(ingredients) })
}

function identities(p: { ingredients: IngredientOverlapItem[] }): string[] {
  return p.ingredients.map(i => i.identity)
}

function ids(items: IngredientOverlapItem[]): string[] {
  return items.map(i => i.identity)
}

function deepFreeze<T>(value: T): T {
  if (value && typeof value === 'object') {
    Object.values(value as object).forEach(deepFreeze)
    Object.freeze(value)
  }
  return value
}

describe('priority preparation evidence', () => {
  it('deduplicates prepared and plain products with stable category, weight and authored display', () => {
    const pork = priorityPreparation.cases[0].left
    const cucumber = priorityPreparation.cases[21].left
    const planned = profile('plan', [pork, '1 lb boneless pork shoulder', cucumber, '1 Persian cucumber'])
    expect(planned.ingredients).toEqual([
      { identity: 'boneless pork shoulder', name: 'boneless pork shoulder, cut into two or three pieces', category: 'Meat & Seafood', weight: 3 },
      { identity: 'persian cucumber', name: 'Persian cucumbers, smashed and torn into rough pieces', category: 'Produce', weight: 3 },
    ])
    const [result] = rankRecipesByIngredientOverlap([planned], [profile('candidate', [
      priorityPreparation.cases[0].right, priorityPreparation.cases[22].right,
    ])])
    expect(priorityIngredientCount(result)).toBe(2)
    expect(result.weightedOverlapScore).toBe(6)
  })

  it('retains the full alternative evidence from the archived plan cucumber line', () => {
    expect(profile('plan', [priorityPreparation.cases[34].left]).ingredients).toEqual([{
      identity: 'persian cucumber thinly sliced or about 4 cup sliced cucumber',
      name: 'Persian cucumbers, thinly sliced (or about 4 cups sliced cucumbers)',
      category: 'Produce',
      weight: 3,
    }])
  })
})

// Representative scoring example used in docs/ingredient-aware-recommendations.md.
const TACOS = profile('tacos', [
  '1 lb chicken thighs',
  '1 red onion',
  '1 bunch cilantro',
  '2 limes',
  '8 corn tortillas',
  '1 tsp cumin',
  'Kosher salt',
  '2 tbsp olive oil',
])
const BURRITO_BOWL = profile('burrito-bowl', [
  'For the chicken:',
  '1 lb chicken thighs',
  'Kosher salt',
  'For the bowls:',
  '1 cup rice',
  '1 can black beans',
  '1 bunch cilantro',
  '1 lime',
])
const AGLIO_OLIO = profile('aglio-olio', ['1 lb spaghetti', '6 cloves garlic', '1/2 cup olive oil', 'salt'])
const STAPLES_ONLY = profile('staples-only', ['salt', '1 cup water', '2 tbsp olive oil'])
const CUMIN_RICE = profile('cumin-rice', ['1 tsp cumin', '1 cup rice'])

// ─── Ingredient extraction ───────────────────────────────────────────────────

describe('buildRecipeIngredientProfile — extraction', () => {
  it('parses quantity and unit and uses the prepared normalizedName as identity', () => {
    const p = profile('r1', ['1 lb chicken thighs'])
    expect(p).toEqual({
      recipeId: 'r1',
      title: 'Recipe r1',
      ingredients: [{ identity: 'chicken thigh', name: 'chicken thighs', category: 'Meat & Seafood', weight: 3 }],
    })
  })

  it('normalizes singular and plural forms to one identity', () => {
    expect(identities(profile('a', ['2 Red Onions', '3 tomatoes', '2 carrots'])))
      .toEqual(identities(profile('b', ['1 red onion', '1 tomato', '1 carrot'])))
  })

  it('normalizes case', () => {
    expect(identities(profile('a', ['CILANTRO', '1 cup Greek Yogurt']))).toEqual(['cilantro', 'greek yogurt'])
  })

  it('deduplicates repeated identities within a recipe, keeping the first occurrence', () => {
    const p = profile('r', ['2 cloves garlic', '1 red onion', '3 cloves garlic', '1 Red Onion'])
    expect(identities(p)).toEqual(['garlic', 'red onion'])
    expect(p.ingredients[1].name).toBe('red onion')
  })

  it('excludes ingredient subheaders across multiple subsections and keeps their items', () => {
    const p = profile('r', [
      'For the marinade:',
      '1 lb chicken thighs',
      '**Sauce**',
      '1 cup Greek yogurt',
      'Toppings',
      '1 bunch cilantro',
      'For the salad',
      '2 cups spinach',
    ])
    expect(identities(p)).toEqual(['chicken thigh', 'greek yogurt', 'cilantro', 'spinach'])
  })

  it('excludes source URLs and URLs inside the ingredient span', () => {
    const p = profile('r', ['https://example.com/salsa-recipe', '2 tomatoes', 'http://example.com/x'])
    expect(identities(p)).toEqual(['tomato'])
  })

  it('ignores blank and whitespace-only lines', () => {
    const content = 'INGREDIENTS\n\n   \n2 tomatoes\n\t\n1 red onion\n\nINSTRUCTIONS\nChop everything and toss well together.'
    expect(identities(buildRecipeIngredientProfile({ recipeId: 'r', title: 't', content })))
      .toEqual(['tomato', 'red onion'])
  })

  it('never reads instructions or description text', () => {
    const p = buildRecipeIngredientProfile({
      recipeId: 'r',
      title: 'Salmon and Shrimp Feast',
      content: recipeContent(['2 cups rice'], {
        description: 'Serve alongside grilled salmon fillets and shrimp for a crowd.',
        instructions: ['Add 1 lb shrimp and the salmon to the pan and cook for five minutes.'],
      }),
    })
    expect(identities(p)).toEqual(['rice'])
  })

  it('excludes lines the parser resolves with low confidence', () => {
    expect(identities(profile('r', ['6 4 ears shucked corn', '4 ears corn']))).toEqual(['corn'])
  })

  it('excludes measurement-only lines but keeps an ingredient whose name is a unit word', () => {
    expect(identities(profile('r', ['2 cups', '1 to 2 tbsp', '1 tsp cloves', '1 cup rice'])))
      .toEqual(['clove', 'rice'])
  })

  it('returns an empty profile for empty and malformed content without throwing', () => {
    const build = (content: unknown) =>
      buildRecipeIngredientProfile({ recipeId: 'x', title: 'X', content: content as string }).ingredients
    expect(build('')).toEqual([])
    expect(build('just some prose about chicken and tomatoes')).toEqual([])
    expect(build(undefined)).toEqual([])
    expect(build(null)).toEqual([])
    expect(build(42)).toEqual([])
    // Two top-level ingredient headings are ambiguous to parseRecipeContent.
    expect(build('INGREDIENTS\n1 lb chicken\nINGREDIENTS\n2 tomatoes\nINSTRUCTIONS\nCook it all up together now.')).toEqual([])
  })

  it('uses only the effective content supplied by the caller (no title inference)', () => {
    const shared = 'INGREDIENTS\n1 lb chicken breasts\n2 carrots\nINSTRUCTIONS\nSimmer gently for twenty minutes.'
    const override = 'INGREDIENTS\n1 lb chickpeas\n2 carrots\nINSTRUCTIONS\nSimmer gently for twenty minutes.'
    const a = buildRecipeIngredientProfile({ recipeId: 'soup', title: 'Chicken Soup', content: shared })
    const b = buildRecipeIngredientProfile({ recipeId: 'soup', title: 'Chicken Soup', content: override })
    expect(identities(a)).toEqual(['chicken breast', 'carrot'])
    expect(identities(b)).toEqual(['chickpea', 'carrot'])
    expect(identities(b)).not.toContain('chicken')
  })
})

// ─── Ingredient identity ─────────────────────────────────────────────────────

describe('ingredient identity — purchase distinctions are preserved', () => {
  function sharedBetween(a: string[], b: string[]): string[] {
    const [result] = rankRecipesByIngredientOverlap([profile('plan', a)], [profile('cand', b)])
    return ids(result.sharedIngredients)
  }

  it('keeps fresh and frozen distinct', () => {
    expect(sharedBetween(['1 cup peas', '2 cups spinach'], ['1 cup frozen peas', '1 cup frozen spinach'])).toEqual([])
    expect(sharedBetween(['1 cup frozen peas'], ['2 cups frozen peas'])).toEqual(['frozen pea'])
  })

  it('keeps fresh and dried herbs distinct, with different categories and weights', () => {
    const p = profile('r', ['fresh basil', '1 tsp dried basil', '1 tbsp fresh oregano', '1 tsp dried oregano'])
    expect(p.ingredients.map(i => [i.identity, i.category, i.weight])).toEqual([
      ['fresh basil', 'Produce', 3],
      ['dried basil', 'Spices & Seasonings', 1],
      ['fresh oregano', 'Produce', 3],
      ['dried oregano', 'Spices & Seasonings', 1],
    ])
    expect(sharedBetween(['fresh basil'], ['1 tsp dried basil'])).toEqual([])
  })

  it('keeps distinct meat cuts distinct', () => {
    expect(sharedBetween(
      ['1 lb chicken thighs', '1 lb pork shoulder', '1 lb ground beef'],
      ['1 lb chicken breasts', '1 lb pork tenderloin', '1 lb beef chuck'],
    )).toEqual([])
  })

  it('keeps distinct grocery product forms distinct', () => {
    expect(sharedBetween(
      ['pineapple', '2 tomatoes', '1 cup milk', '2 lemons'],
      ['pineapple juice', '1 tbsp tomato paste', '1 cup oat milk', '1 cup coconut milk'],
    )).toEqual([])
  })

  it('never matches by substring', () => {
    expect(sharedBetween(['1 onion', 'pepper', 'oil', '1 cup cheese'], ['1 red onion', '1 bell pepper', 'sesame oil', '1 cup cream cheese'])).toEqual([])
    // Prompt 4B: explicit preparation now shares the verified garlic identity.
    expect(sharedBetween(['2 cloves garlic, minced'], ['3 cloves garlic'])).toEqual(['garlic'])
  })

  it('identifies staples by exact normalized identity only', () => {
    expect(COMMON_STAPLE_IDENTITIES.size).toBe(10)
    expect([...COMMON_STAPLE_IDENTITIES].sort()).toEqual([
      'black pepper', 'canola oil', 'extra virgin olive oil', 'ground black pepper', 'kosher salt',
      'olive oil', 'salt', 'sea salt', 'vegetable oil', 'water',
    ])
    const p = profile('r', [
      'Kosher salt', '1 tsp sea salt', 'extra virgin olive oil', '1 cup water', 'ground black pepper',
      'extra-virgin olive oil', 'garlic salt', 'salt and pepper to taste', 'sesame oil', 'sparkling water',
    ])
    expect(p.ingredients.map(i => [i.identity, i.weight])).toEqual([
      ['kosher salt', 0], ['sea salt', 0], ['extra virgin olive oil', 0], ['water', 0], ['ground black pepper', 0],
      // garlic salt: not a staple; the EXISTING classifier ties garlic/salt and picks Produce.
      // The v4 garlic supporting rule corrects its recommendation weight without changing category.
      ['extra-virgin olive oil', 1], ['garlic salt', 1], ['salt and pepper to taste', 1], ['sesame oil', 1], ['sparkling water', 1],
    ])
  })
})

// ─── Weighting and scoring ───────────────────────────────────────────────────

describe('weighting policy', () => {
  it('declares exactly the four perishable-priority grocery categories', () => {
    expect([...PERISHABLE_PRIORITY_CATEGORIES]).toEqual(['Produce', 'Meat & Seafood', 'Dairy & Eggs', 'Bakery & Bread'])
  })

  it('weights perishable-priority categories at 3', () => {
    const p = profile('r', ['2 carrots', '1 lb shrimp', '2 eggs', '1 baguette'])
    expect(p.ingredients.map(i => [i.category, i.weight])).toEqual([
      ['Produce', 3], ['Meat & Seafood', 3], ['Dairy & Eggs', 3], ['Bakery & Bread', 3],
    ])
  })

  it('weights every other category at 1', () => {
    const p = profile('r', [
      '1 cup rice', '1 tbsp tomato paste', '1 tbsp soy sauce', '1 tsp cumin',
      '1 cup walnuts', '1 cup orange juice', '1 cup tempeh',
    ])
    expect(p.ingredients.map(i => [i.category, i.weight])).toEqual([
      ['Pantry & Dry Goods', 1], ['Canned & Jarred', 1], ['Sauces & Condiments', 1], ['Spices & Seasonings', 1],
      ['Nuts, Seeds & Nut Butters', 1], ['Beverages', 1], ['Other', 1],
    ])
  })

  it('gives staples weight 0 regardless of category', () => {
    expect(ingredientOverlapWeight('water', 'Beverages')).toBe(0)
    expect(ingredientOverlapWeight('salt', 'Produce')).toBe(0)
    expect(ingredientOverlapWeight('salt mix', 'Spices & Seasonings')).toBe(1)
    expect(ingredientOverlapWeight('cabbage', 'Produce')).toBe(3)
  })

  it('keeps zero-weight staples in the profile for traceability', () => {
    expect(TACOS.ingredients.filter(i => i.weight === 0).map(i => i.identity)).toEqual(['kosher salt', 'olive oil'])
  })
})

describe('rankRecipesByIngredientOverlap — scoring', () => {
  const [bowl] = rankRecipesByIngredientOverlap([TACOS], [BURRITO_BOWL])

  it('computes the weighted overlap score from unique shared candidate weights', () => {
    expect(ids(bowl.sharedIngredients)).toEqual(['chicken thigh', 'cilantro', 'lime'])
    expect(bowl.sharedIngredientCount).toBe(3)
    // v4: chicken thigh 3 + cilantro 3 + lime (citrus, supporting) 1
    expect(bowl.weightedOverlapScore).toBe(7)
  })

  it('computes weighted coverage against all positive candidate weights', () => {
    // shared 3+3+1 / (3 chicken + 1 rice + 1 black bean + 3 cilantro + 1 lime) = 7/9
    expect(bowl.weightedCoverage).toBeCloseTo(7 / 9, 12)
  })

  it('reports exact additional ingredient evidence, excluding staples', () => {
    expect(ids(bowl.additionalIngredients)).toEqual(['rice', 'canned black bean'])
    expect(bowl.additionalIngredients.every(i => i.weight > 0)).toBe(true)
  })

  it('returns zero coverage when the denominator is zero', () => {
    const results = rankRecipesByIngredientOverlap(
      [TACOS],
      [STAPLES_ONLY, buildRecipeIngredientProfile({ recipeId: 'empty', title: 'Empty', content: '' })],
    )
    for (const r of results) {
      expect(r.weightedOverlapScore).toBe(0)
      expect(r.weightedCoverage).toBe(0)
      expect(r.sharedIngredients).toEqual([])
      expect(r.additionalIngredients).toEqual([])
    }
  })

  it('counts an ingredient shared with several planned recipes once', () => {
    const planA = profile('pa', ['1 lb chicken thighs', '2 limes'])
    const planB = profile('pb', ['1 lb chicken thighs', '1 bunch cilantro'])
    const planC = profile('pc', ['2 lb chicken thighs'])
    const [r] = rankRecipesByIngredientOverlap([planA, planB, planC], [profile('c', ['1 lb chicken thighs', '1 cup rice'])])
    expect(r.weightedOverlapScore).toBe(3)
    expect(r.sharedIngredientCount).toBe(1)
    expect(r.weightedCoverage).toBeCloseTo(3 / 4, 12)
  })

  it('counts repeated candidate lines once, including hand-built duplicate profile items', () => {
    const fromContent = profile('c', ['1 lb chicken thighs', 'For the sauce:', '1/2 lb chicken thighs', '2 chicken thighs'])
    expect(identities(fromContent)).toEqual(['chicken thigh'])
    const dupItem: IngredientOverlapItem = { identity: 'chicken thigh', name: 'chicken thighs', category: 'Meat & Seafood', weight: 3 }
    const handBuilt: IngredientOverlapProfile = { recipeId: 'h', title: 'H', ingredients: [dupItem, { ...dupItem }, { ...dupItem }] }
    const results = rankRecipesByIngredientOverlap([TACOS], [fromContent, handBuilt])
    for (const r of results) {
      expect(r.weightedOverlapScore).toBe(3)
      expect(r.sharedIngredientCount).toBe(1)
      expect(r.weightedCoverage).toBe(1)
    }
  })

  it('never creates meaningful overlap from staples alone', () => {
    const plan = profile('p', ['Kosher salt', '2 tbsp olive oil', '1 cup water', 'black pepper'])
    const [r] = rankRecipesByIngredientOverlap([plan], [profile('c', ['kosher salt', '1/4 cup olive oil', 'water', 'black pepper', '1 cup rice'])])
    expect(r.sharedIngredients).toEqual([])
    expect(r.sharedIngredientCount).toBe(0)
    expect(r.weightedOverlapScore).toBe(0)
    expect(ids(r.additionalIngredients)).toEqual(['rice'])
  })

  it('ignores zero-weight or empty-identity items in hand-built planned profiles', () => {
    const plan: IngredientOverlapProfile = {
      recipeId: 'p',
      title: 'P',
      ingredients: [
        { identity: 'lemon', name: 'lemon', category: 'Produce', weight: 0 },
        { identity: '', name: '', category: 'Other', weight: 1 },
      ],
    }
    const [r] = rankRecipesByIngredientOverlap([plan], [profile('c', ['2 lemons'])])
    expect(r.weightedOverlapScore).toBe(0)
    expect(ids(r.additionalIngredients)).toEqual(['lemon'])
  })
})

// ─── Candidate ranking ───────────────────────────────────────────────────────

describe('rankRecipesByIngredientOverlap — ranking', () => {
  it('ranks the representative example deterministically', () => {
    const results = rankRecipesByIngredientOverlap([TACOS], [STAPLES_ONLY, AGLIO_OLIO, CUMIN_RICE, BURRITO_BOWL])
    expect(results.map(r => [r.recipeId, r.weightedOverlapScore, r.sharedIngredientCount])).toEqual([
      ['burrito-bowl', 7, 3],
      ['cumin-rice', 1, 1],
      ['aglio-olio', 0, 0],
      ['staples-only', 0, 0],
    ])
    expect(results[1].weightedCoverage).toBe(0.5)
    expect(ids(results[2].additionalIngredients)).toEqual(['spaghetti', 'garlic'])
  })

  it('excludes candidates already present in the plan by recipe ID', () => {
    const results = rankRecipesByIngredientOverlap([TACOS, CUMIN_RICE], [TACOS, BURRITO_BOWL, CUMIN_RICE])
    expect(results.map(r => r.recipeId)).toEqual(['burrito-bowl'])
  })

  it('scores only the first occurrence of a duplicate candidate ID', () => {
    const first = profile('dup', ['1 cup rice'], 'First')
    const second = profile('dup', ['1 lb chicken thighs', '2 limes'], 'Second')
    const results = rankRecipesByIngredientOverlap([TACOS], [first, second])
    expect(results).toHaveLength(1)
    expect(results[0].title).toBe('First')
    expect(results[0].weightedOverlapScore).toBe(0)
  })

  it('retains zero-overlap candidates', () => {
    const results = rankRecipesByIngredientOverlap([TACOS], [AGLIO_OLIO])
    expect(results).toHaveLength(1)
    expect(results[0]).toMatchObject({ recipeId: 'aglio-olio', weightedOverlapScore: 0, weightedCoverage: 0, sharedIngredientCount: 0 })
  })

  it('handles an empty planned list: everything is additional, ordered by recipe ID', () => {
    const results = rankRecipesByIngredientOverlap([], [CUMIN_RICE, BURRITO_BOWL, AGLIO_OLIO])
    expect(results.map(r => r.recipeId)).toEqual(['aglio-olio', 'burrito-bowl', 'cumin-rice'])
    expect(results.every(r => r.weightedOverlapScore === 0 && r.sharedIngredients.length === 0)).toBe(true)
    expect(ids(results[1].additionalIngredients)).toEqual(['chicken thigh', 'rice', 'canned black bean', 'cilantro', 'lime'])
  })

  it('handles an empty candidate list', () => {
    expect(rankRecipesByIngredientOverlap([TACOS], [])).toEqual([])
    expect(rankRecipesByIngredientOverlap([], [])).toEqual([])
  })

  it('breaks ties by priority count, coverage, shared count, then ascending recipe ID by code unit', () => {
    const plan = profile('p', ['1 lb chicken thighs', '2 avocados', '1 cup rice', '1 tsp cumin', '1 tbsp soy sauce'])
    const results = rankRecipesByIngredientOverlap([plan], [
      profile('z-low-coverage', ['1 lb chicken thighs', '2 carrots']), // P1, 3, 3/6, 1
      profile('y-full-coverage', ['1 lb chicken thighs']), // P1, 3, 1, 1
      profile('x-more-shared', ['1 cup rice', '1 tsp cumin', '1 tbsp soy sauce']), // P0, 3, 1, 3
      profile('b', ['2 avocados']), // P1, 3, 1, 1
      profile('B', ['2 avocados']), // P1, 3, 1, 1  ('B' < 'b' < 'y…')
      profile('10', ['2 avocados']), // '10' < '9' by code unit
      profile('9', ['2 avocados']),
    ])
    expect(results.map(r => r.recipeId)).toEqual(['10', '9', 'B', 'b', 'y-full-coverage', 'z-low-coverage', 'x-more-shared'])
  })

  it('does not mutate inputs and returns independent result items', () => {
    const planned = deepFreeze([structuredClone(TACOS)])
    const candidates = deepFreeze([structuredClone(BURRITO_BOWL), structuredClone(AGLIO_OLIO), structuredClone(BURRITO_BOWL)])
    const before = JSON.stringify({ planned, candidates })
    const results = rankRecipesByIngredientOverlap(planned, candidates)
    expect(JSON.stringify({ planned, candidates })).toBe(before)

    results[0].sharedIngredients[0].identity = 'mutated'
    results[0].additionalIngredients.push({ identity: 'x', name: 'x', category: 'Other', weight: 1 })
    expect(candidates[0].ingredients[0].identity).toBe('chicken thigh')
    expect(candidates[0].ingredients).toHaveLength(BURRITO_BOWL.ingredients.length)

    const input = deepFreeze({ recipeId: 'r', title: 'T', content: recipeContent(['2 limes']) })
    expect(() => buildRecipeIngredientProfile(input)).not.toThrow()
  })

  it('produces identical results on repeated execution and for permuted candidate order', () => {
    const candidates = [STAPLES_ONLY, AGLIO_OLIO, CUMIN_RICE, BURRITO_BOWL]
    const first = rankRecipesByIngredientOverlap([TACOS], candidates)
    for (let i = 0; i < 5; i += 1) {
      expect(rankRecipesByIngredientOverlap([TACOS], candidates)).toEqual(first)
    }
    expect(rankRecipesByIngredientOverlap([TACOS], [...candidates].reverse())).toEqual(first)
    expect(buildRecipeIngredientProfile({ recipeId: 'tacos', title: 'Recipe tacos', content: recipeContent([
      '1 lb chicken thighs', '1 red onion', '1 bunch cilantro', '2 limes', '8 corn tortillas', '1 tsp cumin', 'Kosher salt', '2 tbsp olive oil',
    ]) })).toEqual(TACOS)
  })

  it('evaluates a representative 600-recipe synthetic catalog without truncation', () => {
    const pool = [
      '1 lb chicken thighs', '1 lb pork shoulder', '1 lb shrimp', '2 carrots', '1 red onion', '2 cups spinach',
      '1 bunch cilantro', '2 limes', '1 cup Greek yogurt', '8 corn tortillas', '1 cup rice', '1 lb spaghetti',
      '1 tsp cumin', '1 tbsp soy sauce', '1 cup walnuts', '1 tbsp tomato paste', 'Kosher salt', '2 tbsp olive oil',
    ]
    const catalog = Array.from({ length: 600 }, (_, n) => {
      const lines = ['For the main:']
      for (let k = 0; k < 6; k += 1) lines.push(pool[(n * 7 + k * 5) % pool.length])
      lines.push('For serving:', pool[(n * 3) % pool.length], 'https://example.com/garnish')
      return buildRecipeIngredientProfile({
        recipeId: `syn-${String(n).padStart(4, '0')}`,
        title: `Synthetic ${n}`,
        content: recipeContent(lines),
      })
    })
    const planned = catalog.slice(0, 3)
    const results = rankRecipesByIngredientOverlap(planned, catalog)

    expect(results).toHaveLength(597)
    expect(new Set(results.map(r => r.recipeId)).size).toBe(597)
    expect(results.some(r => planned.some(p => p.recipeId === r.recipeId))).toBe(false)
    for (let i = 1; i < results.length; i += 1) {
      const a = results[i - 1]
      const b = results[i]
      const order = (priorityIngredientCount(b) - priorityIngredientCount(a)) ||
        (b.weightedOverlapScore - a.weightedOverlapScore) ||
        (b.weightedCoverage - a.weightedCoverage) ||
        (b.sharedIngredientCount - a.sharedIngredientCount) ||
        (a.recipeId < b.recipeId ? -1 : 1)
      expect(order).toBeLessThan(0)
    }
    for (const r of results) {
      expect(r.weightedCoverage).toBeGreaterThanOrEqual(0)
      expect(r.weightedCoverage).toBeLessThanOrEqual(1)
      expect(r.sharedIngredientCount).toBe(r.sharedIngredients.length)
      expect(r.weightedOverlapScore).toBe(r.sharedIngredients.reduce((sum, i) => sum + i.weight, 0))
    }
    expect(results.some(r => r.weightedOverlapScore > 0)).toBe(true)
  })
})

describe('recommendation canned tomato forms', () => {
  it('does not recommend canned tomatoes as shared fresh produce (audit IR-01)', () => {
    const [result] = rankRecipesByIngredientOverlap(
      [profile('plan', ['2 tomatoes'])], [profile('candidate', ['1 can tomatoes'])],
    )
    expect(result).toMatchObject({ sharedIngredientCount: 0, weightedOverlapScore: 0 })
  })

  it.each([
    ['1 can tomatoes', 'canned tomatoes', 'canned tomato'],
    ['2 cans tomatoes', '1 can tomatoes', 'canned tomato'],
    ['1 can of tomatoes', 'canned tomatoes', 'canned tomato'],
    ['1 can diced tomatoes', 'canned diced tomatoes', 'canned diced tomato'],
    ['1 (14 oz) can diced tomatoes', 'canned diced tomatoes', 'canned diced tomato'],
    ['- 2 (14-ounce) cans of diced tomatoes', 'canned diced tomatoes', 'canned diced tomato'],
    ['1(400 g) can crushed tomatoes', '2 cans crushed tomatoes', 'canned crushed tomato'],
    ['1 (28 oz.) can whole peeled plum tomatoes', 'canned whole peeled plum tomatoes', 'canned whole peeled plum tomato'],
    ['1 can fire-roasted diced tomatoes', 'canned fire-roasted diced tomatoes', 'canned fire-roasted diced tomato'],
  ])('shares %s and %s at weight one', (left, right, identity) => {
    const [result] = rankRecipesByIngredientOverlap([profile('plan', [left])], [profile('candidate', [right])])
    expect(result).toMatchObject({
      sharedIngredients: [{ identity, category: 'Canned & Jarred', weight: 1 }],
      sharedIngredientCount: 1, weightedOverlapScore: 1, weightedCoverage: 1,
    })
  })

  it.each([
    ['1 can tomatoes', '2 fresh tomatoes'],
    ['canned diced tomatoes', 'fresh diced tomatoes'],
    ['1 can whole peeled tomatoes', 'canned crushed tomatoes'],
    ['1 can fire-roasted tomatoes', '1 can tomatoes'],
    ['1 can diced fire-roasted tomatoes', '1 can diced tomatoes'],
    ['1 can diced tomatoes', '1 (15-ounce) can diced tomatoes with green chiles'],
    ['1 can tomatoes', 'dried tomatoes'],
    ['1 can tomatoes', 'frozen tomatoes'],
  ])('keeps %s and %s distinct', (left, right) => {
    const [result] = rankRecipesByIngredientOverlap([profile('plan', [left])], [profile('candidate', [right])])
    expect(result.sharedIngredients).toEqual([])
    expect(result.additionalIngredients).toHaveLength(1)
  })

  it.each([
    ['1 (14 packs) can tomatoes', 'canned tomatoes'],
    ['1 (14 oz) can crushed or diced tomatoes', 'canned crushed tomatoes'],
    ['1 (14 oz or 400 g) can diced tomatoes', 'canned diced tomatoes'],
    ['1 can fresh tomatoes', 'fresh tomatoes'],
  ])('retains the distinguishing text in %s', (left, right) => {
    const a = profile('plan', [left])
    const b = profile('candidate', [right])
    // Prompt 4B abstains on contradictory source evidence, preserving 4A safety.
    if (/\bfresh\b/.test(left)) {
      expect(a.ingredients).toEqual([])
      expect(rankRecipesByIngredientOverlap([a], [b])[0].sharedIngredientCount).toBe(0)
      return
    }
    expect(a.ingredients).toHaveLength(1)
    expect(a.ingredients[0].identity).toContain('can')
    expect(a.ingredients[0].identity).not.toBe(b.ingredients[0].identity)
  })

  it('retains fresh Produce evidence and deduplicates canned equivalents in ingredient order', () => {
    const result = profile('mixed', [
      '2 fresh tomatoes', '1 (14 oz) can diced tomatoes', 'canned diced tomatoes', '2 cans of diced tomatoes',
    ])
    expect(result.ingredients).toEqual([
      { identity: 'fresh tomato', name: 'fresh tomatoes', category: 'Produce', weight: 3 },
      { identity: 'canned diced tomato', name: 'canned diced tomatoes', category: 'Canned & Jarred', weight: 1 },
    ])
  })

  it('counts canned evidence once and uses its corrected weight in coverage', () => {
    const [result] = rankRecipesByIngredientOverlap(
      [profile('plan-a', ['1 can tomatoes']), profile('plan-b', ['canned tomatoes'])],
      [profile('candidate', ['2 cans tomatoes', 'canned tomatoes', '2 tomatoes', '1 tsp kosher salt'])],
    )
    expect(result).toMatchObject({
      sharedIngredients: [{ name: 'canned tomatoes', weight: 1 }],
      additionalIngredients: [{ name: 'tomatoes', weight: 3 }],
      sharedIngredientCount: 1, weightedOverlapScore: 1, weightedCoverage: 1 / 4,
    })
  })

  it('preserves heading, URL, measurement-only and staple guards around canned evidence', () => {
    const p = profile('plan', [
      'For the tomatoes:', 'https://example.com/canned-tomatoes', '2 cups', '1 can',
      '1 can tomatoes', '1 tsp salt',
    ])
    expect(p.ingredients.map(({ identity, weight }) => [identity, weight])).toEqual([
      ['canned tomato', 1], ['salt', 0],
    ])
  })

  it('keeps ordinary packaging compatible with the same fresh chicken cut', () => {
    const [result] = rankRecipesByIngredientOverlap(
      [profile('plan', ['1 package chicken breasts'])], [profile('candidate', ['2 chicken breasts'])],
    )
    expect(result.sharedIngredients).toEqual([
      { identity: 'chicken breast', name: 'chicken breasts', category: 'Meat & Seafood', weight: 3 },
    ])
  })
})

// Prompt 4B development cases: each positive family has adjacent negative controls.
describe('recommendation-only conservative normalization', () => {
  const positivePairs = [
    ['4 cloves garlic', '2 garlic cloves, finely chopped'],
    ['4 cloves garlic', '1 head garlic, grated'],
    ['4 cloves garlic', '½ head of garlic, peeled'],
    ['4 cloves garlic', '1 tablespoon garlic; grated'],
    ['fresh basil', '1 cup fresh basil leaves, torn'],
    ['fresh basil', 'Chopped fresh basil, for serving'],
    ['cilantro', '¼ cup cilantro, chopped'],
    ['1 egg', '2 large eggs, lightly beaten'],
    ['1 egg', '2 whole eggs, beaten'],
    ['Parmesan', '½ cup freshly grated Parmesan cheese'],
    ['Parmesan', '1 cup Parmesan, grated'],
    ['1 lemon', 'juice of 1 lemon'],
    ['2 lemons', '2 tablespoons fresh lemon juice (from about ½ lemon)'],
    ['2 limes', '1 lime, zested and juiced'],
    ['2 scallions', '3 green onions, thinly sliced'],
    ['1 red onion', '½ red onion, finely diced'],
    ['2 avocados', '1 avocado, sliced'],
    ['1 lb boneless, skinless chicken breasts', '2 lb boneless skinless chicken breasts, cubed'],
    ['canned chickpeas', 'one 14-ounce can chickpeas, drained'],
    ['1 can black beans', '1 15 oz can black beans, rinsed and drained'],
    ['canned coconut milk', '1 14 ounce can coconut milk'],
    ['canned diced tomatoes', '1 15 oz can diced tomatoes'],
    ['200 g button mushrooms', '1 (250 g) package button mushrooms'],
    ['200 g sharp cheddar\n1 cup frozen corn kernels', '1 (8 oz) block sharp cheddar\n1 (24 oz) bag frozen corn kernels'],
  ]
  it.each(positivePairs)('safely shares %s with %s in both directions', (left, right) => {
    const a = profile('a', left.split('\n')), b = profile('b', right.split('\n'))
    const forward = rankRecipesByIngredientOverlap([a], [b])[0]
    const reverse = rankRecipesByIngredientOverlap([b], [a])[0]
    expect(forward.sharedIngredientCount).toBeGreaterThan(0)
    expect(forward.weightedOverlapScore).toBe(reverse.weightedOverlapScore)
    expect(ids(forward.sharedIngredients)).toEqual(ids(reverse.sharedIngredients))
    for (const item of forward.sharedIngredients) {
      expect(a.ingredients.find(row => row.identity === item.identity)).toMatchObject({ category: item.category, weight: item.weight })
    }
  })

  it.each([
    ['2 garlic cloves, minced', 'minced garlic'],
    ['2 garlic cloves', 'jarred minced garlic'],
    ['2 garlic cloves', 'garlic paste\ngarlic powder\ngarlic salt\nblack garlic\nroasted garlic'],
    ['fresh basil, chopped', 'basil\nfrozen basil\ndried basil\nbasil pesto'],
    ['cilantro, chopped', 'fresh cilantro\ncilantro paste'],
    ['eggs, beaten', 'egg whites\negg yolks\nliquid eggs\npowdered eggs\nduck eggs'],
    ['Parmesan, grated', 'pre-grated Parmesan\npowdered Parmesan\nsmoked Parmesan\nlow-fat Parmesan\nParmesan rind'],
    ['sharp cheddar', 'shredded sharp cheddar'],
    ['1 yellow onion, diced', 'red onion\npickled yellow onion\nfrozen diced yellow onion'],
    ['1 lemon, juiced', 'lemon juice\nbottled lemon juice\npurchased lemon zest\nlemon extract\nlemon concentrate'],
    ['1 lime, juiced', '1 lemon, juiced'],
    ['boneless skinless chicken thighs, cubed', 'bone-in skinless chicken thighs\nboneless skin-on chicken thighs\nboneless skinless chicken breasts'],
    ['90% lean ground beef\n90/10 ground beef', '80% lean ground beef\n80/20 ground beef\nbeef steak'],
    ['fresh salmon fillet, cubed', 'frozen salmon fillet\nsmoked salmon fillet\ncooked salmon fillet'],
    ['1 can black beans, rinsed', 'dried black beans\nrefried black beans\nfresh black beans'],
    ['canned coconut milk', 'light canned coconut milk\ncoconut cream\nfresh coconut milk'],
    ['1 (250 g) package button mushrooms', '1 (250 g) jar button mushrooms'],
    ['1 can tomatoes', '1 can whole tomatoes\n1 can diced tomatoes\n1 can tomato sauce'],
  ])('protects %s from %s', (left, right) => {
    const a = profile('a', left.split('\n')), b = profile('b', right.split('\n'))
    expect(rankRecipesByIngredientOverlap([a], [b])[0].sharedIngredientCount).toBe(0)
    expect(rankRecipesByIngredientOverlap([b], [a])[0].sharedIngredientCount).toBe(0)
  })

  it('abstains on contradictory can/fresh, can/dried and fresh/frozen descriptions', () => {
    expect(profile('a', ['1 can fresh sweet corn', '1 can fresh tomatoes', '1 can dried chickpeas', 'fresh frozen basil']).ingredients).toEqual([])
    const a = profile('a', ['1 can fresh sweet corn'])
    for (const line of ['fresh sweet corn', 'canned sweet corn', '1 can sweet corn']) {
      expect(rankRecipesByIngredientOverlap([a], [profile('b', [line])])[0].sharedIngredientCount).toBe(0)
    }
  })
  it('keeps compound ingredients and optional alternatives out of whole-food equivalence', () => {
    const a = profile('a', ['garlic butter', 'fresh basil or cilantro, chopped', 'eggs or egg whites', '1 can diced or crushed tomatoes'])
    const b = profile('b', ['garlic', 'fresh basil', 'egg', 'canned diced tomatoes'])
    expect(rankRecipesByIngredientOverlap([a], [b])[0].sharedIngredientCount).toBe(0)
  })
  it('deduplicates normalized aliases after identity construction, preserving first display wording', () => {
    const p = profile('a', ['2 garlic cloves, minced', '3 cloves garlic', '1 head garlic, grated'])
    expect(p.ingredients).toEqual([{ identity: 'garlic', name: 'garlic cloves, minced', category: 'Produce', weight: 1 }])
  })
  it('keeps alias triples transitive without collapsing different purchase forms', () => {
    const p = profile('a', ['Parmesan', 'grated Parmesan', 'Parmesan cheese, grated', 'pre-grated Parmesan'])
    expect(identities(p)).toEqual(['parmesan', 'pre-grated parmesan'])
    const herbs = profile('b', ['scallions', 'green onions', 'green onions, chopped', 'green onion powder'])
    expect(identities(herbs)).toEqual(['scallion', 'green onion powder'])
  })
  it('keeps score, coverage and categories independent of equivalent line order', () => {
    const lines = ['1 head garlic, grated', '2 cloves garlic', 'grated Parmesan', 'Parmesan cheese', 'rice']
    const planned = profile('p', ['garlic', 'Parmesan'])
    const first = rankRecipesByIngredientOverlap([planned], [profile('a', lines)])[0]
    const reversed = rankRecipesByIngredientOverlap([planned], [profile('a', lines.toReversed())])[0]
    // garlic is supporting (1), Parmesan priority (3), rice supporting (1).
    for (const r of [first, reversed]) expect(r).toMatchObject({ sharedIngredientCount: 2, weightedOverlapScore: 4, weightedCoverage: 4 / 5 })
  })
  it('preserves accurate source display while correcting explicit package display', () => {
    const p = profile('a', ['1 lemon, juiced', '1 (15 oz) can black beans, rinsed'])
    expect(p.ingredients.map(i => i.name)).toEqual(['lemon, juiced', 'canned black beans, rinsed'])
  })
  it('retains artifact, measurement-only and unrelated low-confidence guards', () => {
    expect(identities(profile('a', ['For the sauce:', 'https://example.com/food', '2 cups', '6 4 ears corn', '2 cloves garlic']))).toEqual(['garlic'])
  })
  it('remains deterministic and immutable with source-aware package and preparation evidence', () => {
    const input = deepFreeze({ recipeId: 'a', title: 'A', content: recipeContent(['1 15 oz can black beans', '2 garlic cloves, minced']) })
    const before = JSON.stringify(input)
    expect(buildRecipeIngredientProfile(input)).toEqual(buildRecipeIngredientProfile(input))
    expect(JSON.stringify(input)).toBe(before)
  })
})


it('preserves a historical red-onion match across preparation punctuation variants', () => {
  const lines = ['½ red onion, thinly sliced', '1/4 cup red onion thinly sliced', '1 red onion; thinly sliced']
  for (const left of lines) for (const right of lines) {
    const result = rankRecipesByIngredientOverlap([profile('a', [left])], [profile('b', [right])])[0]
    // The identity match is preserved; v4 ranks ordinary onions as supporting (weight 1).
    expect(result).toMatchObject({ sharedIngredientCount: 1, weightedOverlapScore: 1, weightedCoverage: 1 })
    expect(ids(result.sharedIngredients)).toEqual(['red onion'])
  }
})

// ─── v4 meaningful-reuse priority policy (Prompt 4D.1) ───────────────────────

const weightOf = (line: string) => {
  const [item] = profile('w', [line]).ingredients
  return item ? [item.identity, item.weight] : null
}

describe('v4 ingredient priority classification', () => {
  it('exports the priority and supporting weights and every bounded rule name', () => {
    expect([PRIORITY_INGREDIENT_WEIGHT, SUPPORTING_INGREDIENT_WEIGHT]).toEqual([3, 1])
    expect(SUPPORTING_INGREDIENT_RULES.map(rule => rule.name)).toEqual([
      'preserved-form', 'ground-spice', 'garlic', 'onion', 'long-storage-produce', 'citrus', 'butter',
      'shelf-stable-bread', 'broth', 'anchovy',
    ])
  })

  it.each([
    ['1 lb pork shoulder', 'pork shoulder'], ['1 lb chicken thighs', 'chicken thigh'], ['1 lb shrimp', 'shrimp'],
    ['1/2 head green cabbage', 'green cabbage'], ['1 head broccoli', 'broccoli'], ['8 oz cremini mushrooms', 'cremini mushroom'],
    ['5 oz baby spinach', 'baby spinach'], ['1 bunch kale', 'kale'], ['2 scallions', 'scallion'], ['3 green onions', 'scallion'],
    ['1 bunch cilantro', 'cilantro'], ['1 cup fresh basil', 'fresh basil'], ['2 tbsp fresh thyme', 'fresh thyme'],
    ['1/4 cup fresh dill', 'fresh dill'], ['1 cup heavy cream', 'heavy cream'], ['1 cup sour cream', 'sour cream'],
    ['4 oz feta cheese', 'feta cheese'], ['1 cup shredded cheddar cheese', 'shredded cheddar cheese'],
    ['1 cup whole milk', 'whole milk'], ['2 carrots', 'carrot'], ['1 avocado', 'avocado'], ['1 baguette', 'baguette'],
  ])('keeps substantial perishable %s as a priority ingredient', (line, identity) => {
    expect(weightOf(line)).toEqual([identity, 3])
  })

  it.each([
    ['3 cloves garlic', 'garlic', 'garlic'], ['1 tsp garlic salt', 'garlic salt', 'garlic'],
    ['1 tbsp minced garlic', 'minced garlic', 'garlic'], ['1 tbsp ginger garlic paste', 'ginger garlic paste', 'garlic'],
    ['1 yellow onion', 'yellow onion', 'onion'], ['1 red onion', 'red onion', 'onion'], ['2 shallots', 'shallot', 'onion'],
    ['1 tbsp grated fresh ginger', 'grated fresh ginger', 'long-storage-produce'],
    ['2 russet potatoes', 'russet potato', 'long-storage-produce'], ['1 sweet potato', 'sweet potato', 'long-storage-produce'],
    ['1 lemon', 'lemon', 'citrus'], ['2 tbsp lime juice', 'lime juice', 'citrus'],
    ['2 tbsp butter', 'butter', 'butter'], ['2 tbsp unsalted butter', 'unsalted butter', 'butter'],
    ['1 cup frozen peas', 'frozen pea', 'preserved-form'], ['1 tsp dried oregano', 'dried oregano', 'preserved-form'],
    ['1 tsp dried chives', 'dried chive', 'preserved-form'], ['1 tsp dried Italian herbs', 'dried italian herb', 'preserved-form'],
    ['1 tsp ground sage', 'ground sage', 'ground-spice'], ['1 cup crushed tortilla chips', 'crushed tortilla chip', 'shelf-stable-bread'],
    ['1/2 cup panko breadcrumbs', 'panko breadcrumb', 'shelf-stable-bread'], ['1 cup cream of mushroom soup', 'cream of mushroom soup', 'broth'],
    ['2 anchovy fillets', 'anchovy fillet', 'anchovy'],
  ])('demotes %s to a supporting ingredient', (line, identity, rule) => {
    const [item] = profile('w', [line]).ingredients
    expect([item.identity, item.weight]).toEqual([identity, 1])
    expect(supportingIngredientRule(item.identity, item.category)).toBe(rule)
  })

  it.each([
    ['2 tbsp soy sauce'], ['1 tbsp rice vinegar'], ['1 tbsp sesame oil'], ['1 tsp honey'], ['1 tbsp sesame seeds'],
    ['1 can black beans'], ['1 cup rice'], ['8 oz spaghetti'], ['1 tsp cumin'], ['4 cups chicken broth'],
  ])('keeps pantry and seasoning %s supporting', line => {
    expect(weightOf(line)?.[1]).toBe(1)
  })

  it('preserves the fresh and dried herb, fresh and frozen, fresh and canned and garlic distinctions', () => {
    const lines = ['1 cup fresh basil', '1 tsp dried basil', '1 cup peas', '1 cup frozen peas', '2 tomatoes',
      '1 can diced tomatoes', '3 cloves garlic', '1 tsp garlic salt', '1 tsp garlic powder']
    expect(profile('d', lines).ingredients.map(i => [i.identity, i.weight])).toEqual([
      ['fresh basil', 3], ['dried basil', 1], ['pea', 3], ['frozen pea', 1], ['tomato', 3],
      ['canned diced tomato', 1], ['garlic', 1], ['garlic salt', 1], ['garlic powder', 1],
    ])
    expect(rankRecipesByIngredientOverlap([profile('a', ['3 cloves garlic'])], [profile('b', ['1 tsp garlic salt'])])[0]
      .sharedIngredientCount).toBe(0)
  })

  it('keeps meat cuts and product forms distinct while weighting each fresh cut as priority', () => {
    const cuts = profile('m', ['1 lb pork shoulder', '1 lb pork tenderloin', '1 lb chicken breast', '1 lb chicken thighs'])
    expect(cuts.ingredients.map(i => [i.identity, i.weight])).toEqual([
      ['pork shoulder', 3], ['pork tenderloin', 3], ['chicken breast', 3], ['chicken thigh', 3],
    ])
    expect(rankRecipesByIngredientOverlap([profile('a', ['1 lb pork shoulder'])], [profile('b', ['1 lb pork tenderloin'])])[0]
      .sharedIngredientCount).toBe(0)
  })

  it('gives every equivalent spelling of one identity the same weight', () => {
    for (const lines of [
      ['4 cloves garlic', '2 garlic cloves, finely chopped', '1 head garlic, grated', '1 tablespoon garlic; grated'],
      ['2 scallions', '3 green onions, thinly sliced', 'green onions, chopped'],
      ['1 cup fresh basil leaves, torn', 'Chopped fresh basil, for serving', 'fresh basil'],
      ['1 lemon', 'juice of 1 lemon', '2 tablespoons fresh lemon juice (from about ½ lemon)'],
      ['200 g sharp cheddar', '1 (8 oz) block sharp cheddar'],
    ]) {
      const weights = lines.map(line => profile('e', [line]).ingredients[0])
      expect(new Set(weights.map(item => item.identity)).size).toBe(1)
      expect(new Set(weights.map(item => item.weight)).size).toBe(1)
    }
  })

  it('never promotes an ambiguous or non-priority category form', () => {
    expect(ingredientOverlapWeight('fresh chinese wheat noodle', 'Pantry & Dry Goods')).toBe(1)
    expect(ingredientOverlapWeight('kimchi', 'Sauces & Condiments')).toBe(1)
    expect(ingredientOverlapWeight('fresh herb', 'Other')).toBe(1)
    expect(ingredientOverlapWeight('salt', 'Produce')).toBe(0)
    expect(ingredientOverlapWeight('butter lettuce', 'Produce')).toBe(3)
    expect(ingredientOverlapWeight('garlic chive', 'Produce')).toBe(3)
    expect(ingredientOverlapWeight('ground beef', 'Meat & Seafood')).toBe(3)
  })
})

describe('v4 priority-first ranking', () => {
  const PORK_PLAN = profile('plan', [
    '2 lb pork shoulder', '1/2 head green cabbage', '1 bunch fresh cilantro', '1 cup heavy cream', '1 lb chicken thighs',
    '1 head broccoli', '3 cloves garlic', '2 tbsp soy sauce', '1 tbsp rice vinegar', '1 tbsp sesame oil', '1 tsp honey',
    '1 tbsp sesame seeds', '1 lemon', '1 yellow onion',
  ])
  const rank = (...candidates: IngredientOverlapProfile[]) =>
    rankRecipesByIngredientOverlap([PORK_PLAN], candidates).map(r => r.recipeId)
  const SEASONING_HEAVY = profile('a-seasoning-heavy', [
    '1 garlic clove, grated', '2 tbsp soy sauce', '1 tbsp rice vinegar', '1 tbsp sesame oil', '1 tsp honey', '1 tbsp sesame seeds',
  ])

  it('ranks two substantial matches ahead of six seasoning and pantry matches (owner example)', () => {
    const b = profile('b-pork-cabbage', ['1 lb pork shoulder', '2 cups shredded green cabbage', '1/2 head green cabbage'])
    const [first, second] = rankRecipesByIngredientOverlap([PORK_PLAN], [SEASONING_HEAVY, b])
    expect(first).toMatchObject({ recipeId: 'b-pork-cabbage', sharedIngredientCount: 2, weightedOverlapScore: 6 })
    expect(second).toMatchObject({ recipeId: 'a-seasoning-heavy', sharedIngredientCount: 6, weightedOverlapScore: 6 })
    expect(priorityIngredientCount(first)).toBe(2)
    expect(priorityIngredientCount(second)).toBe(0)
  })

  it('ranks one priority match ahead of more supporting score', () => {
    expect(rank(SEASONING_HEAVY, profile('b-pork', ['1 lb pork shoulder']))).toEqual(['b-pork', 'a-seasoning-heavy'])
  })

  it.each([
    ['fresh herb', '1 bunch fresh cilantro'],
    ['dairy', '1 cup heavy cream'],
    ['meat', '1 lb chicken thighs'],
    ['produce', '1 head broccoli'],
  ])('ranks a single %s match ahead of the seasoning-heavy candidate', (_kind, line) => {
    expect(rank(SEASONING_HEAVY, profile('b-match', [line, '1 cup farro']))[0]).toBe('b-match')
  })

  it('does not treat dried herbs, garlic, onions or citrus as priority evidence', () => {
    const supportingProduce = profile('a-supporting-produce', ['3 cloves garlic', '1 yellow onion', '1 lemon', '1 tsp dried cilantro'])
    const result = rankRecipesByIngredientOverlap([PORK_PLAN], [supportingProduce])[0]
    expect(result.sharedIngredientCount).toBe(3)
    expect(priorityIngredientCount(result)).toBe(0)
    expect(rank(supportingProduce, profile('b-cilantro', ['1 bunch fresh cilantro']))[0]).toBe('b-cilantro')
  })

  it('orders by priority count, then score, so supporting matches remain secondary evidence', () => {
    const twoPriority = profile('b-two', ['1 lb pork shoulder', '1 head broccoli'])
    const onePriorityMoreSupport = profile('c-one-plus', ['1 lb pork shoulder', '2 tbsp soy sauce', '1 tsp honey', '1 tbsp sesame oil'])
    const onePriority = profile('d-one', ['1 lb pork shoulder'])
    expect(rank(onePriority, onePriorityMoreSupport, twoPriority, SEASONING_HEAVY))
      .toEqual(['b-two', 'c-one-plus', 'd-one', 'a-seasoning-heavy'])
  })

  it('keeps supporting-only and zero-overlap candidates available when no priority match exists', () => {
    const zero = profile('z-zero', ['1 cup farro'])
    const fewer = profile('c-fewer-supporting', ['2 tbsp soy sauce'])
    const results = rankRecipesByIngredientOverlap([PORK_PLAN], [zero, fewer, SEASONING_HEAVY])
    expect(results.map(r => r.recipeId)).toEqual(['a-seasoning-heavy', 'c-fewer-supporting', 'z-zero'])
    expect(results.every(r => priorityIngredientCount(r) === 0)).toBe(true)
  })

  it('counts distinct priority identities once, even for hand-built duplicate items', () => {
    const pork = { identity: 'pork shoulder', name: 'pork shoulder', category: 'Meat & Seafood' as const, weight: 3 as const }
    const result = rankRecipesByIngredientOverlap([PORK_PLAN], [{ recipeId: 'dup', title: 'Dup', ingredients: [pork, { ...pork, name: 'Pork' }] }])[0]
    expect(result.sharedIngredientCount).toBe(1)
    expect(priorityIngredientCount(result)).toBe(1)
    expect(priorityIngredientCount({ sharedIngredients: [pork, { ...pork }] })).toBe(1)
  })

  it('breaks equal priority, score, coverage and count ties by recipe ID and is order-independent', () => {
    const candidates = ['b', 'a', 'C'].map(id => profile(id, ['1 lb pork shoulder']))
    expect(rank(...candidates)).toEqual(['C', 'a', 'b'])
    expect(rank(...[...candidates].reverse())).toEqual(['C', 'a', 'b'])
  })
})
