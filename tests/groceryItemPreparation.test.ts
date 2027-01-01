import { describe, expect, it } from 'vitest'
import { formatGroceryAmount } from '@/lib/groceryAmounts'
import { prepareGroceryItem, prepareRecipeGroceryItems } from '@/lib/groceryItemPreparation'

// ─── Phase 16 — shared helper unit tests ─────────────────────────────────────
describe('prepareGroceryItem — standard parsing', () => {
  it('parses quantity/unit/name and computes normalizedName + category', () => {
    const prepared = prepareGroceryItem({ raw: '2 cups rice' })
    expect(prepared).toEqual({
      quantity: '2',
      unit: 'cups',
      name: 'rice',
      normalizedName: 'rice',
      category: 'Pantry & Dry Goods',
      confidence: 'high',
    })
  })
})

describe('prepareGroceryItem — no-quantity item', () => {
  it('accepts a plain noun phrase with no quantity', () => {
    const prepared = prepareGroceryItem({ raw: 'garlic' })
    expect(prepared?.quantity).toBe('')
    expect(prepared?.unit).toBe('')
    expect(prepared?.name).toBe('garlic')
  })
})

describe('prepareGroceryItem — automatic category', () => {
  it('categorizes black pepper as Spices & Seasonings with no override', () => {
    const prepared = prepareGroceryItem({ raw: 'black pepper' })
    expect(prepared?.category).toBe('Spices & Seasonings')
  })
})

describe('prepareGroceryItem — category override', () => {
  it('an explicit override always wins over automatic categorization', () => {
    const prepared = prepareGroceryItem({ raw: 'oat milk', categoryOverride: 'Dairy & Eggs' })
    expect(prepared?.category).toBe('Dairy & Eggs')
    // Sanity: automatic classification really would differ, proving the override fired.
    const auto = prepareGroceryItem({ raw: 'oat milk' })
    expect(auto?.category).toBe('Beverages')
  })
})

describe('prepareGroceryItem — subheader rejection', () => {
  it('rejects a known shared ingredient subheader when rejectContentArtifacts is set', () => {
    expect(prepareGroceryItem({ raw: 'For the sauce:', rejectContentArtifacts: true })).toBeNull()
  })

  it('does NOT reject a subheader when rejectContentArtifacts is unset (manual-add behavior)', () => {
    expect(prepareGroceryItem({ raw: 'For the sauce:' })).not.toBeNull()
  })
})

describe('prepareGroceryItem — URL rejection', () => {
  it('rejects a complete explicit URL when rejectContentArtifacts is set', () => {
    expect(prepareGroceryItem({ raw: 'https://example.com', rejectContentArtifacts: true })).toBeNull()
  })

  it('does NOT reject a URL when rejectContentArtifacts is unset', () => {
    expect(prepareGroceryItem({ raw: 'https://example.com' })).not.toBeNull()
  })
})

describe('prepareGroceryItem — empty input/name', () => {
  it('rejects an empty raw string', () => {
    expect(prepareGroceryItem({ raw: '' })).toBeNull()
  })

  it('rejects a whitespace-only raw string', () => {
    expect(prepareGroceryItem({ raw: '   ' })).toBeNull()
  })
})

describe('prepareGroceryItem — Other category', () => {
  it('accepts a legitimate unmatched grocery noun as Other, not invalid', () => {
    const prepared = prepareGroceryItem({ raw: 'birthday candles' })
    expect(prepared).not.toBeNull()
    expect(prepared?.category).toBe('Other')
  })
})

// ─── Phase 19/20 — before/after equivalence against captured golden fixtures ─
// These expected values were captured by literally re-running the PRE-REFACTOR
// addRecipeIngredientsToGrocery (lib/userdata.ts) and handleAddItem
// (app/grocery/page.tsx) logic against the same inputs, NOT derived from this
// helper. See docs/audits/shared-grocery-preparation-pipeline-2026-08-23.md.
describe('prepareGroceryItem — recipe-path equivalence (before/after)', () => {
  const cases: [string, { rejected: true } | {
    rejected: false; quantity: string; unit: string; name: string; normalizedName: string; category: string
  }][] = [
    ['2 cups chicken broth', { rejected: false, quantity: '2', unit: 'cups', name: 'chicken broth', normalizedName: 'chicken broth', category: 'Pantry & Dry Goods' }],
    ['8 tbsp chicken broth', { rejected: false, quantity: '8', unit: 'tbsp', name: 'chicken broth', normalizedName: 'chicken broth', category: 'Pantry & Dry Goods' }],
    ['garlic', { rejected: false, quantity: '', unit: '', name: 'garlic', normalizedName: 'garlic', category: 'Produce' }],
    ['black pepper', { rejected: false, quantity: '', unit: '', name: 'black pepper', normalizedName: 'black pepper', category: 'Spices & Seasonings' }],
    ['1 can chickpeas', { rejected: false, quantity: '1', unit: 'can', name: 'chickpeas', normalizedName: 'chickpea', category: 'Pantry & Dry Goods' }],
    ['1 cup flour', { rejected: false, quantity: '1', unit: 'cup', name: 'flour', normalizedName: 'flour', category: 'Pantry & Dry Goods' }],
    ['2 tbsp olive oil', { rejected: false, quantity: '2', unit: 'tbsp', name: 'olive oil', normalizedName: 'olive oil', category: 'Sauces & Condiments' }],
    ['For the sauce:', { rejected: true }],
    ['https://example.com', { rejected: true }],
    ['- 2 cups flour', { rejected: false, quantity: '2', unit: 'cups', name: 'flour', normalizedName: 'flour', category: 'Pantry & Dry Goods' }],
    ['6 4 ears shucked corn', { rejected: false, quantity: '', unit: '', name: '6 4 ears shucked corn', normalizedName: '6 4 ear shucked corn', category: 'Produce' }],
    ['2 cups', { rejected: false, quantity: '', unit: '', name: '2 cups', normalizedName: '2 cup', category: 'Other' }],
    ['', { rejected: true }],
    ['   ', { rejected: true }],
  ]

  it.each(cases)('matches captured pre-refactor output for %j', (raw, expected) => {
    const prepared = prepareGroceryItem({ raw, rejectContentArtifacts: true })
    if (expected.rejected) {
      expect(prepared).toBeNull()
    } else {
      expect(prepared).not.toBeNull()
      expect(prepared?.quantity).toBe(expected.quantity)
      expect(prepared?.unit).toBe(expected.unit)
      expect(prepared?.name).toBe(expected.name)
      expect(prepared?.normalizedName).toBe(expected.normalizedName)
      expect(prepared?.category).toBe(expected.category)
    }
  })
})

describe('prepareGroceryItem — manual-path equivalence (before/after)', () => {
  it('plain noun, no quantity', () => {
    const prepared = prepareGroceryItem({
      raw: 'rice',
      parsedOverride: { quantity: '', unit: '', name: 'rice' },
      quantityOverride: '',
      unitOverride: '',
      categoryOverride: 'Other',
    })
    expect(prepared).toEqual({ quantity: '', unit: '', name: 'rice', normalizedName: 'rice', category: 'Other', confidence: 'high' })
  })

  it('inline quantity/unit parsed from the typed name', () => {
    const prepared = prepareGroceryItem({
      raw: '1 lb ground beef',
      parsedOverride: { quantity: '1', unit: 'lb', name: 'ground beef' },
      quantityOverride: '',
      unitOverride: '',
      categoryOverride: 'Other',
    })
    expect(prepared).toEqual({ quantity: '1', unit: 'lb', name: 'ground beef', normalizedName: 'ground beef', category: 'Other', confidence: 'high' })
  })

  it('explicit quantity/unit fields on a plain name', () => {
    const prepared = prepareGroceryItem({
      raw: 'ground beef',
      parsedOverride: { quantity: '', unit: '', name: 'ground beef' },
      quantityOverride: '8',
      unitOverride: 'oz',
      categoryOverride: 'Other',
    })
    expect(prepared).toEqual({ quantity: '8', unit: 'oz', name: 'ground beef', normalizedName: 'ground beef', category: 'Other', confidence: 'high' })
  })

  it('category override (oat milk → Dairy & Eggs, not auto Beverages)', () => {
    const prepared = prepareGroceryItem({
      raw: 'oat milk',
      parsedOverride: { quantity: '', unit: '', name: 'oat milk' },
      quantityOverride: '',
      unitOverride: '',
      categoryOverride: 'Dairy & Eggs',
    })
    expect(prepared?.category).toBe('Dairy & Eggs')
  })

  it('AI-resolved ambiguous line (doubled quantity) is used directly, never re-parsed', () => {
    const prepared = prepareGroceryItem({
      raw: '6 4 ears shucked corn',
      parsedOverride: { quantity: '6', unit: 'ears', name: 'shucked corn' },
      quantityOverride: '',
      unitOverride: '',
      categoryOverride: 'Other',
    })
    expect(prepared).toEqual({ quantity: '6', unit: 'ears', name: 'shucked corn', normalizedName: 'shucked corn', category: 'Other', confidence: 'high' })
  })

  it('ambiguous line with BOTH explicit fields already given (AI never fires) falls back to the full typed text as name', () => {
    const prepared = prepareGroceryItem({
      raw: '6 4 ears shucked corn',
      parsedOverride: { quantity: '', unit: '', name: '6 4 ears shucked corn' }, // low-confidence parse, AI skipped by caller
      quantityOverride: '1',
      unitOverride: 'ears',
      categoryOverride: 'Other',
    })
    expect(prepared).toEqual({
      quantity: '1', unit: 'ears', name: '6 4 ears shucked corn', normalizedName: '6 4 ear shucked corn', category: 'Other', confidence: 'high',
    })
  })

  it('explicit fields win over an inline quantity/unit in the typed name', () => {
    const prepared = prepareGroceryItem({
      raw: '2 cups sugar',
      parsedOverride: { quantity: '2', unit: 'cups', name: 'sugar' },
      quantityOverride: '5',
      unitOverride: 'tbsp',
      categoryOverride: 'Pantry & Dry Goods',
    })
    expect(prepared).toEqual({ quantity: '5', unit: 'tbsp', name: 'sugar', normalizedName: 'sugar', category: 'Pantry & Dry Goods', confidence: 'high' })
  })
})

// ─── Manual-add never rejects on subheader/URL/empty-parsed-name grounds ─────
describe('prepareGroceryItem — manual/recipe safeguard asymmetry', () => {
  it('a manual "line" that looks like a subheader or URL is never rejected', () => {
    expect(prepareGroceryItem({ raw: 'Notes:' })).not.toBeNull()
    expect(prepareGroceryItem({ raw: 'https://example.com' })).not.toBeNull()
  })
})

describe('recipe purchase identities', () => {
  it.each([
    [['3 garlic cloves, minced', '4 cloves garlic, peeled and chopped'], '7', 'cloves', 'garlic'],
    [['2 tablespoons butter, divided', '1 tablespoon butter'], '3', 'tablespoons', 'butter'],
    [['1 onion, chopped', '1 onion, thinly sliced'], '2', '', 'onion'],
    [['4 scallions, thinly sliced, for garnish'], '4', '', 'scallions'],
    [['2 large white onions, peeled and sliced'], '2', '', 'large white onions'],
    [['1 clove garlic', '6 garlic cloves'], '7', 'cloves', 'garlic'],
    [['1 garlic clove'], '1', 'clove', 'garlic'],
    [['1 cup butter, divided', '200 g butter'], '1 cup + 200 g', '', 'butter'],
    [['1 cup noodles, or rice noodles'], '1', 'cup', 'noodles, or rice noodles'],
    [['3 cloves garlic, minced', '1 garlic clove, crushed'], '4', 'cloves', 'garlic'],
    [['1 tablespoon butter, melted', '2 tablespoons butter, softened'], '3', 'tablespoons', 'butter'],
    [['1 cup green onions, sliced, plus more for garnish'], '1', 'cup', 'green onions'],
    [['1 can black beans, rinsed and drained'], '1', 'can', 'black beans'],
    [['2 cloves garlic, smashed'], '2', 'cloves', 'garlic'],
    [['1 cup flour, plus more'], '1', 'cup', 'flour'],
    [['1 cup rice, plus more for serving'], '1', 'cup', 'rice'],
    [['1 teaspoon salt, plus more to taste'], '1', 'teaspoon', 'salt'],
    [['1 cup green onions, sliced, plus more for sandwiches'], '1', 'cup', 'green onions, sliced, plus more for sandwiches'],
  ])('prepares %j as a purchase', (lines, quantity, unit, name) => {
    const items = prepareRecipeGroceryItems(lines)
    expect(items).toEqual([expect.objectContaining({ quantity, unit, name })])
  })

  it.each([
    ['red onion', 'white onion'],
    ['fresh ginger', 'ground ginger'],
    ['soy sauce', 'low-sodium soy sauce'],
    ['diced tomatoes', 'tomatoes'],
    ['pork', 'ground pork'],
    ['garlic', 'garlic powder'],
    ['ground cloves', 'garlic'],
    ['cloves', 'garlic'],
    ['onion, sliced for sandwiches', 'onion'],
    ['crushed red pepper', 'red pepper'],
    ['crushed tomatoes', 'tomatoes'],
  ])('keeps %s and %s separate', (first, second) => {
    expect(prepareRecipeGroceryItems([first, second]).map(item => item.name)).toEqual([first, second])
  })

  it('keeps crushed red pepper spice purchased by the spoonful separate from a whole pepper', () => {
    expect(prepareRecipeGroceryItems(['1 teaspoon red pepper, crushed', '1 red pepper'])).toEqual([
      expect.objectContaining({ name: 'crushed red pepper', normalizedName: 'crushed red pepper', quantity: '1', unit: 'teaspoon', category: 'Spices & Seasonings' }),
      expect.objectContaining({ name: 'red pepper', normalizedName: 'red pepper', quantity: '1', unit: '', category: 'Produce' }),
    ])
  })

  it('leaves unknown clauses and leading purchase qualifiers intact', () => {
    expect(prepareRecipeGroceryItems(['1 cup crushed tomatoes, plus more for another dish'])).toEqual([
      expect.objectContaining({ name: 'crushed tomatoes, plus more for another dish' }),
    ])
  })

  it('leaves the shared manual and recommendation preparation unchanged', () => {
    expect(prepareGroceryItem({ raw: '3 garlic cloves, minced' })).toMatchObject({
      name: 'garlic cloves, minced', unit: '', quantity: '3',
    })
    expect(prepareGroceryItem({ raw: '1 tablespoon butter, melted' })).toMatchObject({
      name: 'butter, melted', unit: 'tablespoon', quantity: '1',
    })
  })
})

describe('garlic counted in cloves', () => {
  it.each([
    [['3 cloves garlic', '1 medium clove garlic, finely minced (about 1 teaspoon)'], '4 cloves garlic'],
    [['3 cloves garlic', '2 large cloves garlic, (minced)'], '5 cloves garlic'],
    [['3 cloves garlic', '5 cloves garlic, pressed or minced (about 1 tablespoon)'], '8 cloves garlic'],
    [['2 large garlic cloves'], '2 cloves garlic'],
    [['1 head garlic'], '1 head garlic'],
    [['3 cloves black garlic'], '3 cloves black garlic'],
    [['1 small clove of garlic', '3 small cloves garlic, minced or pressed'], '4 cloves garlic'],
    [['1 large garlic clove, pressed (about 5 grams)', '1 clove garlic (about 1 oz)'], '2 cloves garlic'],
    [['1 clove minced garlic', '2 garlic cloves (pressed or minced)'], '3 cloves garlic'],
    [['2 cloves garlic, grated on a Microplane or minced'], '2 cloves garlic'],
    [['1 clove garlic (large), minced'], '1 clove garlic'],
  ])('displays %j as %s', (lines, expected) => {
    const items = prepareRecipeGroceryItems(lines)
    expect(items).toHaveLength(1)
    expect(formatGroceryAmount(items[0]) + ' ' + items[0].name).toBe(expected)
  })

  it.each([
    '1 head garlic', '3 cloves black garlic', '2 large elephant garlic cloves',
    '1 teaspoon garlic powder', '1 tablespoon garlic paste', '2 cloves garlic paste',
    '1 medium clove garlic or shallot', '2 large garlic cloves (or shallot)',
    '1 clove garlic, pressed or 1 teaspoon garlic paste', '2 cloves garlic, minced or onion',
    '1 cup minced garlic', '1 large garlic',
  ])('keeps %s separate from plain cloves', line => {
    const items = prepareRecipeGroceryItems(['1 clove garlic', line])
    expect(items.map(item => formatGroceryAmount(item) + ' ' + item.name)).toEqual(['1 clove garlic', line])
  })
})

describe('approximate shopping weights', () => {
  const chicken = '2 chicken breasts (about 1 pound)'
  it.each([
    [[chicken], chicken],
    [[chicken, chicken], '4 chicken breasts (about 2 pounds)'],
    [[chicken, '1 chicken breasts'], '3 chicken breasts'],
    [['1 chicken breasts', chicken], '3 chicken breasts'],
    [[chicken, '1 chicken breasts', chicken], '5 chicken breasts'],
    [['1 medium head cauliflower (about 2 ½ pounds)'], '1 medium head cauliflower (about 2 ½ pounds)'],
    [['1 medium yellow onion, chopped (about 1 cup)'], '1 medium yellow onion'],
    [['1 fillet (about 8 ounces)', '1 fillet (about 1 pound)'], '2 fillet (about 1 1/2 pounds)'],
    [['1 bag kale (about 500 g)', '1 bag kale (about 1 kg)'], '2 bag kale (about 1.5 kg)'],
    [['1 bag kale (about ½ pound)', '1 bag kale (about 8 oz)'], '2 bag kale (about 1 pound)'],
    [['2 carrots, chopped (about 5 oz)', '1 carrot (about 3 oz)'], '3 carrots (about 8 oz)'],
    [['1 bunch parsley (about 1 ounce)'], '1 bunch fresh parsley (about 1 ounce)'],
    [['2 cloves garlic (about 5 g)', '1 garlic clove (about 1 ounce)'], '3 cloves garlic'],
  ])('prepares %j with only complete weight totals', (lines, expected) => {
    const items = prepareRecipeGroceryItems(lines)
    expect(items).toHaveLength(1)
    expect(formatGroceryAmount(items[0]) + ' ' + items[0].name).toBe(expected)
  })

  it.each(['pound', 'lb', 'lbs', 'ounce', 'oz', 'gram', 'g', 'kilogram', 'kg'])('keeps %s as purchase information', unit => {
    const name = `chicken breasts (about 1 ${unit})`
    expect(prepareRecipeGroceryItems(['2 ' + name])).toMatchObject([{ name, normalizedName: 'chicken breast' }])
  })

  it.each(['cup', 'tsp', 'tablespoon', 'mL', 'L', 'quart', 'pt', 'gal'])('drops %s as a volume equivalent', unit => {
    expect(prepareRecipeGroceryItems([`1 onion, chopped (about 1 ${unit})`])).toMatchObject([{ name: 'onion' }])
  })
})

describe('trailing grocery notes', () => {
  it.each([
    [['3 cloves garlic', '2 garlic cloves, minced (about 1 tablespoon)'], '5 cloves garlic'],
    [['2 cloves garlic (minced)'], '2 cloves garlic'],
    [['1 medium yellow onion, chopped (about 1 cup)'], '1 medium yellow onion'],
    [['2 teaspoons kosher salt (such as Diamond Crystal)'], '2 teaspoons kosher salt (such as Diamond Crystal)'],
    [['2 garlic cloves (peeled and minced) (approx. ½ tbsp)'], '2 cloves garlic'],
    [['1 teaspoon red pepper (crushed)'], '1 teaspoon crushed red pepper'],
    [['1 onion (or shallot)'], '1 onion (or shallot)'],
    [['1 can tomatoes (14 ounce)'], '1 can tomatoes (14 ounce)'],
    [['1 can tomatoes (14 ounce), drained (about 1 1/2 cups)'], '1 can tomatoes (14 ounce)'],
    [['1 onion (about 1 cup or shallot)'], '1 onion (about 1 cup or shallot)'],
    [['1 onion (Vidalia)'], '1 onion (Vidalia)'],
    [['1 bunch basil (Thai)'], '1 bunch basil (Thai)'],
    [['1 teaspoon oregano (such as Example Brand)'], '1 teaspoon oregano (such as Example Brand)'],
    [['1 bunch parsley (14 ounce)'], '1 bunch parsley (14 ounce)'],
  ])('cleans only preparation and equivalent notes for %j', (lines, expected) => {
    const items = prepareRecipeGroceryItems(lines)
    expect(items).toHaveLength(1)
    expect(formatGroceryAmount(items[0]) + ' ' + items[0].name).toBe(expected)
  })
})

describe('herb and ginger purchase counts', () => {
  it.each([
    [['4 (4-inch) sprigs fresh rosemary'], '4 sprigs fresh rosemary'],
    [['4 (4-inch) sprigs fresh rosemary', '1 teaspoon fresh rosemary'], '4 sprigs + 1 teaspoon fresh rosemary'],
    [['2 large sprigs thyme'], '2 sprigs fresh thyme'],
    [['1 large bunch parsley'], '1 bunch fresh parsley'],
    [['1 (1-inch) piece fresh ginger'], '1 piece fresh ginger'],
    [['8 fresh sage leaves'], '8 leaves fresh sage'],
    [['10 large basil leaves'], '10 leaves fresh basil'],
    [['4 sprigs rosemary', '1 sprig rosemary'], '5 sprigs fresh rosemary'],
    [['2 stems mint', '1 stem mint'], '3 stems fresh mint'],
    [['1 small handful of mint leaves'], '1 handful fresh mint'],
    [['2 sage leaves', '1 sage leaf'], '3 leaves fresh sage'],
  ])('keeps the count for %j in Produce', (lines, display) => {
    const items = prepareRecipeGroceryItems(lines)
    expect(items).toMatchObject([{ category: 'Produce' }])
    expect(formatGroceryAmount(items[0]) + ' ' + items[0].name).toBe(display)
  })

  it.each([
    ['large bunch parsley', 'fresh parsley', ''],
    ['1 cup basil leaves', 'fresh basil', 'cup'],
    ['1 flat-leaf parsley', 'fresh flat-leaf parsley', ''],
    ['1 fresh sage, stems discarded', 'fresh sage', ''],
    ['2-inch piece of fresh ginger', 'fresh ginger', ''],
    ['2 fresh thyme sprigs or 1 teaspoon dried thyme', 'fresh thyme sprigs or 1 teaspoon dried thyme', ''],
  ])('does not invent a count for %s', (raw, name, unit) => {
    expect(prepareRecipeGroceryItems([raw])).toMatchObject([{ name, unit }])
  })
})

describe('grocery forms before aggregation', () => {
  it.each([
    ['1 teaspoon parsley', 'dried parsley', 'Spices & Seasonings'],
    ['1/4 cup parsley, chopped', 'fresh parsley', 'Produce'],
    ['oregano', 'dried oregano', 'Spices & Seasonings'],
    ['1 teaspoon oregano, chopped', 'fresh oregano', 'Produce'],
    ['1 teaspoon ground ginger', 'ground ginger', 'Spices & Seasonings'],
    ['1 teaspoon ginger, minced', 'fresh ginger', 'Produce'],
    ['2 tsp ginger', 'fresh ginger', 'Produce'],
    ['1/4 cup garlic powder', 'garlic powder', 'Spices & Seasonings'],
    ['3 fresh thyme sprigs or 1 teaspoon dried thyme', 'fresh thyme sprigs or 1 teaspoon dried thyme', 'Produce'],
    ['1 tsp dried basil or 1 cup fresh basil', 'dried basil or 1 cup fresh basil', 'Spices & Seasonings'],
    ['1 tbsp ginger (fresh, not dried)', 'fresh ginger', 'Produce'],
    ['1 cup rubbed sage', 'dried sage', 'Spices & Seasonings'],
    ['1 tsp fresh fresh basil', 'fresh basil', 'Produce'],
    ['1 tsp powdered ginger', 'ground ginger', 'Spices & Seasonings'],
    ['1 cup tarragon', 'fresh tarragon', 'Produce'],
    ['2 sprigs marjoram', 'fresh marjoram', 'Produce'],
    ['2 bay leaves', 'bay leaves', 'Spices & Seasonings'],
    ['1 tsp grated garlic', 'grated garlic', 'Produce'],
    ['1 tsp chopped parsley and basil', 'chopped parsley and basil', 'Produce'],
  ])('%s', (line, name, category) => {
    expect(prepareRecipeGroceryItems([line])).toMatchObject([{ name, category }])
  })

  it('uses defaults for tablespoons and limits the teaspoon signal to herbs', () => {
    for (const herb of ['oregano', 'thyme', 'rosemary', 'sage', 'tarragon', 'marjoram']) {
      expect(prepareRecipeGroceryItems(['1 tbsp ' + herb])[0].name).toBe('dried ' + herb)
    }
    for (const herb of ['parsley', 'cilantro', 'basil', 'mint', 'dill', 'chives']) {
      expect(prepareRecipeGroceryItems(['1 tbsp ' + herb, '1 tsp ' + herb]).map(i => i.name))
        .toEqual(['fresh ' + herb, 'dried ' + herb])
    }
  })

  it('folds equivalent wording while preserving alternatives and distinct products', () => {
    expect(prepareRecipeGroceryItems(['1 basil', '1 basil leaves', '1 fresh basil', '1 dried basil',
      '1 fresh or dried basil', 'basil pesto', 'basil paste', 'basil sauce', 'pickled ginger', 'ginger powder']))
      .toMatchObject([{ name: 'fresh basil', quantity: '1 + 1 leaves + 1' }, { name: 'dried basil' },
        { name: 'fresh or dried basil' }, { name: 'basil pesto' }, { name: 'basil paste' },
        { name: 'basil sauce' }, { name: 'pickled ginger' }, { name: 'ginger powder' }])
  })

  it.each(['fennel seed', 'ground mustard', 'powdered mustard', 'dried red chilies', 'pasilla peppers',
    'mulato peppers', 'guajillo chili peppers', 'seasoning blend', 'Italian seasoning herb blend',
    'nigella seeds', 'poppy seeds', 'fenugreek seeds', 'powdered saffron soaked in milk',
    'annatto powder', 'cardamon pods', 'hatch powder', 'mushroom seasoning', 'chaat masala',
    'dried Italian herbs', 'amchur', 'curry', 'fennel powder', "za’atar spice",
  ])('shelves %s with spices', name => {
    expect(prepareRecipeGroceryItems(['1 tbsp ' + name])[0].category).toBe('Spices & Seasonings')
  })
})

it('preserves a trailing herb measure when the name becomes explicit', () => {
  expect(prepareRecipeGroceryItems(['Basil 1 tsp', '1 tsp dried basil'])).toMatchObject([
    { name: 'dried basil', quantity: '2', unit: 'tsp', category: 'Spices & Seasonings' },
  ])
})
