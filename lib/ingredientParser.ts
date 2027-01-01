// ─── Unit-aware ingredient line parser ───────────────────────────────────────
//
// Pure, deterministic, and FIREBASE-FREE so it is safe to import from both the
// browser (app/grocery/page.tsx, lib/userdata.ts) and server API routes
// (app/api/grocery-cleanup/route.ts). It splits a single raw ingredient line
// into { quantity, unit, name } at the grocery-ADD boundary only — it does NOT
// touch how recipes store their ingredients.
//
// This module is the SINGLE SOURCE OF TRUTH for measurement/unit vocabulary.
// extractIngredientName() in the grocery page and the single-line AI-parse
// fallback in the grocery-cleanup route both reference the lists/helpers here —
// do not duplicate the vocabulary elsewhere.

export interface ParsedIngredient {
  quantity: string
  unit: string
  name: string
  /**
   * 'high' — parsed confidently (or stored verbatim as a plain noun phrase).
   * 'low'  — the line has an ambiguous quantity structure the deterministic
   *          parser will not guess at (e.g. a doubled quantity like
   *          "6 4 ears shucked corn"); the caller may invoke the AI fallback.
   */
  confidence: 'high' | 'low'
}

export interface QtyUnit {
  quantity: string
  unit: string
}

// MEASUREMENT units (volume / weight): quantities in the same measurement unit
// can be summed on merge ("2 cups" + "1 cup" = "3 cups"), and quantities in
// DIFFERENT-but-compatible measurement units (same dimension) can be converted
// and summed ("1 cup" + "8 tbsp" = "1 1/2 cups" — see convertQuantity/mergeQuantities
// below). Each canonical key maps to the surface spellings we recognise, its
// measurement dimension ('volume' | 'mass'), and its conversion factor into that
// dimension's base unit (mL for volume, g for mass) — a single base unit avoids
// an O(n²) pairwise conversion table. Single-letter abbreviations are limited to
// the unambiguous metric ones (g, l) that recipes actually use.
//
// Volume factors: US customary units use the exact US-cooking relationships
// (1 tbsp = 3 tsp, 1 cup = 16 tbsp, 1 pt = 2 cups, 1 qt = 2 pt, 1 gal = 4 qt)
// scaled off the exact US teaspoon-to-mL constant (4.92892159375 mL); metric
// units use 1 L = 1000 mL. This also yields the correct practical US↔metric
// cross-system conversions (e.g. 1 US cup = 236.5882365 mL) without a separate
// table. Mass factors: 1 kg = 1000 g, 1 mg = 0.001 g, 1 oz = 28.349523125 g,
// 1 lb = 16 oz = 453.59237 g — standard exact conversion constants.
type MeasurementDimension = 'volume' | 'mass'

interface MeasurementUnitDefinition {
  family: 'US volume' | 'US weight' | 'metric volume' | 'metric weight'
  /** Integer scale within the family (tsp, oz, mL or mg). */
  size: number
  dimension: MeasurementDimension
  /** Multiply a quantity in this unit by `toBase` to get the dimension's base unit. */
  toBase: number
  variants: string[]
}

const TSP_TO_ML = 4.92892159375

function measurement(
  family: MeasurementUnitDefinition['family'], size: number, variants: string[],
): MeasurementUnitDefinition {
  const dimension = family.endsWith('volume') ? 'volume' : 'mass'
  const base = { 'US volume': TSP_TO_ML, 'metric volume': 1, 'US weight': 28.349523125, 'metric weight': 0.001 }
  return { family, size, dimension, toBase: size * base[family], variants }
}

const MEASUREMENT_UNITS: Record<string, MeasurementUnitDefinition> = {
  teaspoon:   measurement('US volume', 1, ['teaspoon', 'teaspoons', 'tsp', 'tsps']),
  tablespoon: measurement('US volume', 3, ['tablespoon', 'tablespoons', 'tbsp', 'tbsps', 'tbs']),
  cup:        measurement('US volume', 48, ['cup', 'cups']),
  pint:       measurement('US volume', 96, ['pint', 'pints', 'pt']),
  quart:      measurement('US volume', 192, ['quart', 'quarts', 'qt']),
  gallon:     measurement('US volume', 768, ['gallon', 'gallons', 'gal']),
  milliliter: measurement('metric volume', 1, ['milliliter', 'milliliters', 'millilitre', 'millilitres', 'ml']),
  liter:      measurement('metric volume', 1000, ['liter', 'liters', 'litre', 'litres', 'l']),

  milligram:  measurement('metric weight', 1, ['milligram', 'milligrams', 'mg']),
  gram:       measurement('metric weight', 1000, ['gram', 'grams', 'g']),
  kilogram:   measurement('metric weight', 1000000, ['kilogram', 'kilograms', 'kg']),
  ounce:      measurement('US weight', 1, ['ounce', 'ounces', 'oz']),
  pound:      measurement('US weight', 16, ['pound', 'pounds', 'lb', 'lbs']),
}

// Back-compat view used elsewhere in this file (unit vocabulary lookups don't
// need the dimension/factor metadata).
const MEASUREMENT_UNIT_GROUPS: Record<string, string[]> = Object.fromEntries(
  Object.entries(MEASUREMENT_UNITS).map(([canon, def]) => [canon, def.variants]),
)

// COUNTABLE units: the unit IS the countable noun ("1 can black beans" → "can",
// "4 ears shucked corn" → "ears"). Kept DISTINCT from measurements so they are
// preserved as the unit instead of being stripped/mistaken for a measurement —
// this is the fix for the "1 black beans" (dropped "can") artifact.
const COUNTABLE_UNIT_GROUPS: Record<string, string[]> = {
  can:     ['can', 'cans'],
  jar:     ['jar', 'jars'],
  bag:     ['bag', 'bags'],
  box:     ['box', 'boxes'],
  package: ['package', 'packages', 'pkg', 'pkgs', 'pack', 'packs'],
  bunch:   ['bunch', 'bunches'],
  head:    ['head', 'heads'],
  clove:   ['clove', 'cloves'],
  ear:     ['ear', 'ears'],
  stalk:   ['stalk', 'stalks'],
  slice:   ['slice', 'slices'],
  piece:   ['piece', 'pieces'],
  sprig:   ['sprig', 'sprigs'],
  stick:   ['stick', 'sticks'],
  bottle:  ['bottle', 'bottles'],
  loaf:    ['loaf', 'loaves'],
}

// Purchase-only counts. Keep the extra pairs out of the shared parser's
// leading-unit vocabulary so recipe text still splits exactly as before.
export const HERB_COUNTS = [
  COUNTABLE_UNIT_GROUPS.sprig, COUNTABLE_UNIT_GROUPS.bunch, COUNTABLE_UNIT_GROUPS.piece,
  ['stem', 'stems'], ['leaf', 'leaves'], ['handful', 'handfuls'],
]

// All recognised unit surface spellings (measurement + countable).
export const ALL_UNIT_WORDS: string[] = [
  ...Object.values(MEASUREMENT_UNIT_GROUPS).flat(),
  ...Object.values(COUNTABLE_UNIT_GROUPS).flat(),
]

// Anchored "leading unit word" regex for the grocery page's sort helper
// (extractIngredientName). Longest-first so e.g. "tablespoons" wins over "tbs".
export const MEASUREMENT_WORDS_RE = new RegExp(
  '^(' +
    [...ALL_UNIT_WORDS].sort((a, b) => b.length - a.length).join('|') +
  ')\\b',
  'i',
)

const UNICODE_FRACTIONS: Record<string, number> = {
  '¼': 0.25, '½': 0.5, '¾': 0.75,
  '⅓': 1 / 3, '⅔': 2 / 3,
  '⅕': 0.2, '⅖': 0.4, '⅗': 0.6, '⅘': 0.8,
  '⅙': 1 / 6, '⅚': 5 / 6,
  '⅛': 0.125, '⅜': 0.375, '⅝': 0.625, '⅞': 0.875,
  '⅐': 1 / 7, '⅑': 1 / 9, '⅒': 0.1,
}

// Character class for unicode vulgar fractions (BMP — no `u` flag needed).
const FRAC = '[\\u00BC-\\u00BE\\u2150-\\u215E]'

// Leading-quantity matcher. Order matters: mixed/range forms must be tried
// before the plain integer/fraction forms so they win.
const LEADING_QTY_RE = new RegExp(
  '^\\s*(' +
    '\\d+\\s+\\d+\\s*/\\s*\\d+' +                              // mixed ascii:   "1 1/2"
    '|\\d+\\s*' + FRAC +                                       // mixed unicode: "1½" / "1 ½"
    '|\\d+(?:\\.\\d+)?\\s*(?:-|–|—|to)\\s*\\d+(?:\\.\\d+)?' +  // range:         "1-2" / "1 to 2"
    '|\\d+\\s*/\\s*\\d+' +                                     // fraction:      "1/2"
    '|\\d+\\.\\d+' +                                           // decimal:       "1.5"
    '|\\d+' +                                                  // integer:       "3"
    '|' + FRAC +                                               // unicode alone: "½"
  ')',
)

/**
 * Canonical key for a unit surface spelling, prefixed by family so a
 * measurement unit can never be "compatible" with a countable one.
 * Returns null for an unrecognised/empty unit.
 */
export function unitCanonical(unit: string): string | null {
  if (!unit) return null
  const u = unit.toLowerCase().replace(/\.+$/, '').trim()
  if (!u) return null
  for (const [canon, variants] of Object.entries(MEASUREMENT_UNIT_GROUPS)) {
    if (variants.includes(u)) return 'M:' + canon
  }
  for (const [canon, variants] of Object.entries(COUNTABLE_UNIT_GROUPS)) {
    if (variants.includes(u)) return 'C:' + canon
  }
  return null
}

/** True if `unit` is a recognised measurement or countable unit. */
export function isKnownUnit(unit: string): boolean {
  return unitCanonical(unit) !== null
}

/**
 * Full measurement metadata (dimension + base-unit factor) for a unit surface
 * spelling, or null when `unit` is empty, unrecognised, or a COUNTABLE unit
 * (can, jar, clove, …) rather than a measurement. Internal to this module's
 * conversion logic — `unitCanonical`'s public string-key contract is unchanged.
 */
function measurementDefinition(unit: string): MeasurementUnitDefinition | null {
  if (!unit) return null
  const u = unit.toLowerCase().replace(/\.+$/, '').trim()
  if (!u) return null
  for (const def of Object.values(MEASUREMENT_UNITS)) {
    if (def.variants.includes(u)) return def
  }
  return null
}

/** The measurement dimension ('volume' | 'mass') for a unit, or null if not a measurement unit. */
export function measurementDimension(unit: string): MeasurementDimension | null {
  return measurementDefinition(unit)?.dimension ?? null
}

/**
 * Convert `quantity` from `fromUnit` to `toUnit`. Pure, deterministic, never
 * throws. Returns:
 *  - the unchanged quantity when both units share the same canonical unit;
 *  - the converted number when both units are measurement units in the same
 *    dimension (volume↔volume or mass↔mass);
 *  - `null` for cross-dimension pairs, unknown units, countable units, or a
 *    non-finite/invalid `quantity`.
 * No ingredient/food identity is considered here — this is pure unit math.
 */
export function convertQuantity(quantity: number, fromUnit: string, toUnit: string): number | null {
  if (!Number.isFinite(quantity)) return null

  const fromCanon = unitCanonical(fromUnit)
  const toCanon = unitCanonical(toUnit)
  if (fromCanon !== null && fromCanon === toCanon) return quantity

  const fromDef = measurementDefinition(fromUnit)
  const toDef = measurementDefinition(toUnit)
  if (!fromDef || !toDef) return null
  if (fromDef.dimension !== toDef.dimension) return null

  const result = (quantity * fromDef.toBase) / toDef.toBase
  return Number.isFinite(result) ? result : null
}

const SINGULAR_EXCEPTIONS = new Set([
  'asparagus', 'bass', 'bison', 'bread', 'cheese', 'couscous', 'deer', 'fish',
  'hummus', 'molasses', 'moose', 'oats', 'rice', 'salmon', 'series', 'sheep',
  'shrimp', 'species', 'squid', 'tuna', 'watercress',
])

const IRREGULAR_FOOD_PLURALS: Record<string, string> = {
  halves: 'half',
  knives: 'knife',
  leaves: 'leaf',
  loaves: 'loaf',
  potatoes: 'potato',
  tomatoes: 'tomato',
}

/** Conservative food-aware singularizer used only for grocery identity keys. */
export function singularizeFoodWord(word: string): string {
  if (!word || SINGULAR_EXCEPTIONS.has(word)) return word
  if (IRREGULAR_FOOD_PLURALS[word]) return IRREGULAR_FOOD_PLURALS[word]
  if (word.length > 4 && word.endsWith('ies')) return `${word.slice(0, -3)}y`
  if (word.length > 4 && word.endsWith('oes')) return word.slice(0, -2)
  if (word.length > 4 && /(?:ches|shes|xes|zes)$/.test(word)) return word.slice(0, -2)
  if (word.length > 3 && word.endsWith('s') && !/(?:ss|us|is)$/.test(word)) return word.slice(0, -1)
  return word
}

/**
 * Normalise a noun phrase for exact grocery merge comparison: lowercase, strip
 * punctuation/articles, singularize food words, and collapse whitespace.
 * Modifiers remain intact — "red onion" still does not collapse to "onion".
 */
export function normalizeNoun(name: string): string {
  return (name || '')
    .toLowerCase()
    .replace(/[.,;:!?()'"`]/g, ' ')
    .replace(/\b(?:a|an|the)\b/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .split(' ')
    .map(singularizeFoodWord)
    .join(' ')
}

/**
 * Parse a SIMPLE quantity string to a number for summing. Returns null for
 * ranges, side-by-side compounds ("2 cups + 3 tbsp"), or anything non-numeric.
 */
export function parseQuantityNumber(q: string): number | null {
  const s = (q || '').trim()
  if (!s) return null
  if (s.includes('+')) return null
  if (/\d\s*(?:-|–|—|to)\s*\d/.test(s)) return null // range

  let m = s.match(/^(\d+)\s+(\d+)\s*\/\s*(\d+)$/) // mixed ascii "1 1/2"
  if (m) return finite(parseInt(m[1], 10) + parseInt(m[2], 10) / parseInt(m[3], 10))

  m = s.match(new RegExp('^(\\d+)\\s*(' + FRAC + ')$')) // mixed unicode "1½"
  if (m) return finite(parseInt(m[1], 10) + (UNICODE_FRACTIONS[m[2]] ?? NaN))

  m = s.match(/^(\d+)\s*\/\s*(\d+)$/) // fraction "1/2"
  if (m) return finite(parseInt(m[1], 10) / parseInt(m[2], 10))

  if (UNICODE_FRACTIONS[s] !== undefined) return UNICODE_FRACTIONS[s] // "½"

  if (/^\d+(?:\.\d+)?$/.test(s)) return finite(parseFloat(s)) // integer/decimal

  return null
}

function finite(n: number): number | null {
  return Number.isFinite(n) ? n : null
}

function formatNumber(n: number): string {
  if (!Number.isFinite(n)) return ''
  return String(Math.round(n * 100) / 100)
}

function joinQtyUnit(qu: QtyUnit): string {
  return [(qu.quantity || '').trim(), (qu.unit || '').trim()].filter(Boolean).join(' ')
}

// Grocery arithmetic only. Keep the shared numeric parser (including its
// treatment of ranges, Unicode and malformed input) independent of storage.
export interface GroceryFraction { n: bigint; d: bigint }

function reduce(n: bigint, d: bigint): GroceryFraction {
  let a = n
  let b = d
  while (b) [a, b] = [b, a % b]
  return { n: n / a, d: d / a }
}

export function groceryFraction(quantity: string): GroceryFraction | null {
  if (!Number.isFinite(parseQuantityNumber(quantity))) return null
  // Separate a joined mixed number before decomposing the vulgar fraction.
  const value = quantity.trim().replace(/[¼-¾⅐-⅞]/g, glyph => ' ' + glyph.normalize('NFKC').replace('⁄', '/')).trim()
  if (value.includes('/')) {
    const [left, denominator] = value.split('/')
    const [part, whole = '0'] = left.trim().split(/\s+/).reverse()
    const d = BigInt(denominator)
    return reduce(BigInt(whole) * d + BigInt(part), d)
  }
  const [whole, digits = ''] = value.split('.')
  return reduce(BigInt(whole + digits), BigInt('1' + '0'.repeat(digits.length)))
}

export function mixedNumber({ n, d }: GroceryFraction): string {
  const whole = n / d
  const remainder = n % d
  if (!remainder) return String(whole)
  return (whole ? whole + ' ' : '') + remainder + '/' + d
}

// A reduced denominator with any prime factor besides 2 or 5 has no
// terminating decimal representation. Preserve the fraction in that case.
function exactDecimalOrFraction(value: GroceryFraction): string {
  const { n, d } = value
  let divisor = d
  for (const factor of [BigInt(2), BigInt(5)]) {
    while (divisor % factor === BigInt(0)) divisor /= factor
  }
  if (divisor !== BigInt(1)) return mixedNumber(value)
  let result = String(n / d)
  let remainder = n % d
  if (remainder) result += '.'
  while (remainder) {
    remainder *= BigInt(10)
    result += String(remainder / d)
    remainder %= d
  }
  return result
}

export function groceryMeasurement(unit: string) {
  const canonical = unitCanonical(unit)
  if (!canonical?.startsWith('M:')) return null
  const key = canonical.slice(2)
  const { family, size } = MEASUREMENT_UNITS[key]
  return { key, family, size: BigInt(size) }
}

const KITCHEN_DENOMINATORS = new Set([2, 3, 4, 8, 16].map(BigInt))

function usNumber(value: GroceryFraction): string {
  return KITCHEN_DENOMINATORS.has(value.d) ? mixedNumber(value) : exactDecimalOrFraction(value)
}

/** Keep the original notation of simple fractions, including Unicode. */
export function groceryQuantity(quantity: string, unit: string): string {
  if (!groceryMeasurement(unit)?.family.startsWith('US')) return quantity
  const value = groceryFraction(quantity)
  if (!value || (!quantity.includes('.') && KITCHEN_DENOMINATORS.has(value.d))) return quantity
  return usNumber(value)
}

/** Single-unit display only. Round the exact ratio half up, including ties like 1.005. */
export function formatUSQuantity(value: GroceryFraction): string {
  if (value.d === BigInt(1) || KITCHEN_DENOMINATORS.has(value.d)) return mixedNumber(value)
  const hundredths = BigInt(100)
  const rounded = (value.n * hundredths + value.d / BigInt(2)) / value.d
  return exactDecimalOrFraction({ n: rounded, d: hundredths })
}

export function stepGroceryQuantity(quantity: string, unit: string, step: -1 | 1): string | null {
  const value = groceryFraction(quantity || '0')
  if (!value) return null
  const n = value.n + BigInt(step) * value.d
  if (n < 0) return null
  const result = { n, d: value.d }
  if (groceryMeasurement(unit)?.family.startsWith('US')) return usNumber(result)
  return quantity.includes('.') ? exactDecimalOrFraction(result) : mixedNumber(result)
}

/** Sum in the larger input unit, retaining the existing spelling on ties. */
export function sumGroceryMeasures(left: QtyUnit, right: QtyUnit): QtyUnit | null {
  const a = groceryMeasurement(left.unit)
  const b = groceryMeasurement(right.unit)
  if (!a || !b || a.family !== b.family) return null
  const x = groceryFraction(left.quantity)
  const y = groceryFraction(right.quantity)
  if (!x || !y) return null
  const size = a.size >= b.size ? a.size : b.size
  const total = reduce(x.n * a.size * y.d + y.n * b.size * x.d, x.d * y.d * size)
  return {
    quantity: a.family.startsWith('US') ? usNumber(total) : exactDecimalOrFraction(total),
    unit: a.size >= b.size ? left.unit : right.unit,
  }
}

/** Exact measurement totals within a family. Keep the legacy directional
 * conversion for US/metric mixes and list incompatible amounts side by side. */
export function mergeQuantities(existing: QtyUnit, incoming: QtyUnit): QtyUnit {
  const eQ = (existing.quantity || '').trim()
  const iQ = (incoming.quantity || '').trim()
  const eU = (existing.unit || '').trim()
  const iU = (incoming.unit || '').trim()

  // Nothing to combine on one side → keep whatever quantity we do have.
  if (!eQ && !iQ) return { quantity: '', unit: eU || iU }
  if (!iQ) return { quantity: eQ, unit: eU }
  if (!eQ) return { quantity: iQ, unit: iU }

  const exact = sumGroceryMeasures({ quantity: eQ, unit: eU }, { quantity: iQ, unit: iU })
  if (exact) return exact

  const eNum = parseQuantityNumber(eQ)
  const iNum = parseQuantityNumber(iQ)
  const eCanon = unitCanonical(eU)
  const iCanon = unitCanonical(iU)
  const sameUnit = (eCanon !== null && eCanon === iCanon) || (eU === '' && iU === '') ||
    (!eCanon && !iCanon && HERB_COUNTS.some(pair => pair.includes(eU.toLowerCase()) && pair.includes(iU.toLowerCase())))

  if (eNum !== null && iNum !== null) {
    if (sameUnit) {
      return { quantity: formatNumber(eNum + iNum), unit: eU || iU }
    }
    // Case C — different but compatible measurement units. convertQuantity
    // itself rejects countable units, cross-dimension pairs, and unknown
    // units (returns null), so this only fires for true volume↔volume or
    // mass↔mass conversions; anything else falls through to side-by-side.
    const converted = convertQuantity(iNum, iU, eU)
    if (converted !== null) {
      return { quantity: formatNumber(eNum + converted), unit: eU }
    }
  }

  return {
    quantity: `${joinQtyUnit({ quantity: eQ, unit: eU })} + ${joinQtyUnit({ quantity: iQ, unit: iU })}`,
    unit: '',
  }
}

/**
 * Split a raw ingredient line into { quantity, unit, name, confidence }.
 * Pure and deterministic. Never throws.
 */
export function parseIngredient(raw: string): ParsedIngredient {
  const original = (raw || '').trim()
  if (!original) return { quantity: '', unit: '', name: '', confidence: 'high' }

  // Drop a leading list bullet/marker ("- 2 cups flour", "• garlic").
  const s = original.replace(/^[-*•·]+\s*/, '').trim()
  if (!s) return { quantity: '', unit: '', name: original, confidence: 'high' }

  const m = s.match(LEADING_QTY_RE)
  if (!m) {
    // No leading quantity — a plain noun phrase ("garlic", "red onion",
    // "Kosher salt"). Always storable verbatim; no AI needed.
    return { quantity: '', unit: '', name: s, confidence: 'high' }
  }

  const quantity = m[0].trim().replace(/\s+/g, ' ')
  const rest = s.slice(m[0].length).trim()

  // Ambiguous doubled quantity ("6 4 ears shucked corn"): a valid quantity is
  // immediately followed by another bare number. Don't guess — defer to AI.
  if (/^\d+(?:\.\d+)?(?:\s|$)/.test(rest)) {
    return { quantity: '', unit: '', name: original, confidence: 'low' }
  }

  let unit = ''
  const tokens = rest.length ? rest.split(/\s+/) : []
  if (tokens.length) {
    const cand = tokens[0].replace(/[.,]+$/, '').toLowerCase()
    if (isKnownUnit(cand)) {
      unit = cand
      tokens.shift()
      // "1 can OF black beans" → drop the connector
      if (tokens[0] && tokens[0].toLowerCase() === 'of') tokens.shift()
    }
  }

  let name = tokens.join(' ').trim()
  if (!unit) name = name.replace(/^of\s+/i, '').trim()

  if (!name) {
    // Quantity (+unit) with no noun ("2 cups"): keep the line verbatim rather
    // than store a nameless item — and don't waste an AI call AI can't fix.
    return { quantity: '', unit: '', name: original, confidence: 'high' }
  }

  return { quantity, unit, name, confidence: 'high' }
}
