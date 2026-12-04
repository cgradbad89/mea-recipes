// ─── Deterministic recipe ingredient-overlap scoring engine ───────────────────
//
// See docs/ingredient-aware-recommendations.md and PRD §5.27.
//
// Discover supplies effective recipe content. The engine uses shared grocery
// preparation and projects verified preparation and product forms into recommendation
// evidence. "Shared ingredient" means the same exact recommendation identity
// appears in both recipes. AI handles culinary judgment separately.

import type { GroceryCategory } from './groceryCategories'
import { prepareGroceryItem, type PreparedGroceryItem } from './groceryItemPreparation'
import { isKnownUnit, measurementDimension, normalizeNoun, parseQuantityNumber, unitCanonical } from './ingredientParser'
import { parseRecipeContent } from './recipeContent'

export interface IngredientOverlapRecipeInput {
  recipeId: string
  title: string
  content: string
}

export interface IngredientOverlapItem {
  identity: string
  name: string
  category: GroceryCategory
  weight: 0 | 1 | 3
}

export interface IngredientOverlapProfile {
  recipeId: string
  title: string
  ingredients: IngredientOverlapItem[]
}

export interface RecipeIngredientOverlapResult {
  recipeId: string
  title: string
  sharedIngredients: IngredientOverlapItem[]
  additionalIngredients: IngredientOverlapItem[]
  sharedIngredientCount: number
  weightedOverlapScore: number
  weightedCoverage: number
}

// ─── Weighting policy (ingredient-overlap-v4, 2026-12-03) ────────────────────
//
// Weight 3 = priority ingredient (meaningful perishable/substantial reuse).
// Weight 1 = supporting ingredient (useful secondary evidence).
// Weight 0 = approved common staple (never counted).
// Weights rank recommendations only; identities and grocery output are unchanged.

/** Positive weight of a priority ingredient match. */
export const PRIORITY_INGREDIENT_WEIGHT = 3
/** Positive weight of a supporting ingredient match. */
export const SUPPORTING_INGREDIENT_WEIGHT = 1

/**
 * Weight 3 by default. Existing grocery categories used as a PROXY for
 * perishability — they do not establish an actual expiration date. The
 * SUPPORTING_INGREDIENT_RULES below demote verified exceptions.
 */
export const PERISHABLE_PRIORITY_CATEGORIES: readonly GroceryCategory[] = Object.freeze([
  'Produce',
  'Meat & Seafood',
  'Dairy & Eggs',
  'Bakery & Bread',
] as const)

/**
 * Weight 0. The small approved list of common staples, matched by EXACT
 * normalized identity only (never substring). Surface spellings that normalize
 * differently — e.g. "extra-virgin olive oil" (hyphen is preserved by
 * normalizeNoun), "freshly ground black pepper", "salt and pepper to taste" —
 * are deliberately NOT staples under this policy. This is independent of the
 * grocery Usually On Hand preference and of the retired "Staples" category.
 */
const STAPLE_SOURCE_NAMES = [
  'salt',
  'kosher salt',
  'sea salt',
  'black pepper',
  'ground black pepper',
  'olive oil',
  'extra virgin olive oil',
  'vegetable oil',
  'canola oil',
  'water',
] as const

export const COMMON_STAPLE_IDENTITIES: ReadonlySet<string> = new Set(
  STAPLE_SOURCE_NAMES.map(normalizeNoun),
)

const PERISHABLE_SET: ReadonlySet<string> = new Set(PERISHABLE_PRIORITY_CATEGORIES)

export interface SupportingIngredientRule {
  /** Stable rule name for documentation and tests. */
  name: string
  /** Applies only to these categories; omitted = any category. */
  categories?: readonly GroceryCategory[]
  /** Word-boundary pattern over the complete normalized identity. */
  pattern: RegExp
  /** Identities matching this pattern are not demoted by this rule. */
  except?: RegExp
}

/**
 * Bounded demotions from priority (3) to supporting (1). Each rule matches the
 * complete normalized recommendation identity, so every spelling that shares an
 * identity receives the same weight, and an identity containing a rule term
 * (compounds and alternatives included) never gains an unjustified priority.
 * There are no promotions: an ingredient outside the priority categories stays
 * supporting. See docs/ingredient-aware-recommendations.md §16.
 */
export const SUPPORTING_INGREDIENT_RULES: readonly SupportingIngredientRule[] = Object.freeze([
  // Explicitly preserved purchase forms: frozen, dried, canned, shelf-stable.
  { name: 'preserved-form', pattern: /\b(?:frozen|dried|dry|dehydrated|powder|powdered|shelf-stable|canned|condensed)\b|^(?:can|jar|bottle|box) / },
  // Ground spices shelved with produce by the category classifier ("ground ginger").
  { name: 'ground-spice', categories: ['Produce'], pattern: /^ground\b/ },
  // Garlic in every form, including garlic salt and pastes; garlic chives are a fresh herb.
  { name: 'garlic', pattern: /\bgarlic\b/, except: /\bgarlic chive\b/ },
  // Ordinary onions and shallots. Scallions/green/spring onions stay priority.
  { name: 'onion', pattern: /\b(?:onion|shallot)\b/, except: /\b(?:green|spring) onion\b/ },
  // Long-storage aromatics and produce.
  { name: 'long-storage-produce', pattern: /\b(?:ginger|potato|yam)\b/ },
  // Citrus used for juice, zest or wedges.
  { name: 'citrus', pattern: /\b(?:lemon|lime)\b/ },
  // Butter is a long-keeping cooking fat (cheese, cream, milk, yogurt stay priority).
  { name: 'butter', categories: ['Dairy & Eggs'], pattern: /\bbutter\b/ },
  // Shelf-stable bread products and crumbs.
  { name: 'shelf-stable-bread', pattern: /\b(?:chip|crouton|cracker|crumb|breadcrumb|panko|tostada shell)\b/ },
  // Broths, stocks and soups are shelf-stable pantry products.
  { name: 'broth', pattern: /\b(?:broth|stock|bouillon|soup)\b/ },
  // Anchovies are sold canned or jarred.
  { name: 'anchovy', pattern: /\banchov(?:y|ies)\b/ },
])

/** Name of the supporting rule that demotes this identity, if any. */
export function supportingIngredientRule(identity: string, category: GroceryCategory): string | undefined {
  return SUPPORTING_INGREDIENT_RULES.find(rule =>
    (!rule.categories || rule.categories.includes(category)) &&
    rule.pattern.test(identity) && !rule.except?.test(identity),
  )?.name
}

/** Deterministic weight for one normalized identity + grocery category. */
export function ingredientOverlapWeight(identity: string, category: GroceryCategory): 0 | 1 | 3 {
  if (COMMON_STAPLE_IDENTITIES.has(identity)) return 0
  if (!PERISHABLE_SET.has(category)) return SUPPORTING_INGREDIENT_WEIGHT
  return supportingIngredientRule(identity, category) ? SUPPORTING_INGREDIENT_WEIGHT : PRIORITY_INGREDIENT_WEIGHT
}

/** Distinct shared priority (weight-3) ingredient identities in one result. */
export function priorityIngredientCount(result: Pick<RecipeIngredientOverlapResult, 'sharedIngredients'>): number {
  return new Set(result.sharedIngredients
    .filter(item => item.weight === PRIORITY_INGREDIENT_WEIGHT)
    .map(item => item.identity)).size
}

// ─── Profile extraction ──────────────────────────────────────────────────────

/**
 * True when a normalized identity is only a quantity and/or unit words
 * (e.g. the line "2 cups" — parseIngredient keeps it verbatim with 'high'
 * confidence because it has no noun). Such an identity names no ingredient and
 * would create unsupported matches between unrelated recipes, so it is
 * excluded. Units are recognised via the parser's own vocabulary (isKnownUnit);
 * numeric tokens are those containing no letter. At least one numeric token is
 * required, so a real ingredient whose name is a unit word (the spice "cloves"
 * → "clove") is kept.
 */
function isMeasurementOnlyIdentity(identity: string): boolean {
  const tokens = identity.split(' ')
  const isNumeric = (token: string) => !/\p{L}/u.test(token)
  return tokens.some(isNumeric) &&
    tokens.every(token => isNumeric(token) || token === 'to' || isKnownUnit(token))
}

const TOMATO_PRODUCT = /^(?:(?:diced|crushed|whole(?: peeled)?(?: plum)?|fire[- ]roasted(?: diced| crushed)?|(?:diced|crushed) fire[- ]roasted) )?tomato$/
// Package SHAPES only. Quantity/unit meaning stays with ingredientParser.
const MEASURED_PACKAGE = /^\s*(?:[-*•·]+\s*)?(\d+|one)\s*(?:\((\d+(?:\.\d+)?)\s*[-–]?\s*([a-z]+\.?)\)|(\d+(?:\.\d+)?)\s*[-–]?\s*([a-z]+\.?))\s+(cans?|packages?|pkgs?|blocks?|bags?)\s+(?:of\s+)?(.+)$/i

function measuredPackage(raw: string): { container: string; contents: string } | undefined {
  const match = raw.match(MEASURED_PACKAGE)
  if (!match) return undefined
  const [, count, parentSize, parentUnit, size, measure, container, contents] = match
  if (!(parseQuantityNumber(count.toLowerCase() === 'one' ? '1' : count)! > 0) ||
      !(parseQuantityNumber(parentSize ?? size)! > 0) || !measurementDimension(parentUnit ?? measure)) return undefined
  return { container: container.toLowerCase().replace(/s$/, ''), contents }
}

const PREPARATION = '(?:(?:finely|thinly|roughly|lightly|freshly) )?(?:chopped|diced|sliced|minced|peeled|cubed|rinsed|scrubbed|halved|grated|torn|beaten|juiced|zested|separated)'
const PRODUCE_PREPARATION_SUFFIX = new RegExp(`^(.+?)\\s+${PREPARATION}(?:(?:\\s+and\\s+|,\\s*)${PREPARATION})*\\.?$`, 'i')
const PREPARATION_CLAUSE = new RegExp(`^(.+?)[,;]\\s*${PREPARATION}(?:(?:\\s+and\\s+|,\\s*)${PREPARATION})*\\.?$`, 'i')
const PRODUCE_PRODUCT = /^(?:(?:yellow|red|white) onion|onion|avocado|scallion|green onion|shallot|(?:large )?leek|radish|(?:russet |sweet )?potato|fennel(?: bulb)?|celery(?: stalk)?|swiss chard|parsnip|kumquat)$/
const MEAT_PRODUCT = /^(?:(?:boneless|bone-in|skinless|skin-on|raw|cooked|fresh|frozen) )*(?:chicken (?:breast|thigh)|pork (?:shoulder|loin|tenderloin)|(?:salmon|cod) fillet)$/

const CUT_INTO = 'cut into (?:(?:[1-9][0-9]*|two or three|one|two|three|four|five|six) )?(?:(?:[1-9][0-9]*|[¼½¾])-inch |(?:small|large) )?(?:pieces|chunks|cubes)'
const SHOULDER_PREPARATION = new RegExp(`^(.+?)[,;]\\s*${CUT_INTO}\\.?$`, 'i')
const PERSIAN_CUCUMBER_STEP = `(?:peeled|(?:thinly )?sliced|(?:finely |roughly )?chopped|halved lengthwise|${CUT_INTO}|smashed and torn into rough pieces)`
const PERSIAN_CUCUMBER_PREPARATION = new RegExp(
  `^(.+?)(?:[,;]\\s*|\\s+)${PERSIAN_CUCUMBER_STEP}(?:(?:,\\s*|\\s+and\\s+)${PERSIAN_CUCUMBER_STEP})*\\.?$`, 'i',
)
const PRIORITY_PREPARATION_PRODUCT = /\b(?:pork shoulder|persian cucumber)\b/

function priorityPreparation(name: string): { identity: string; category: GroceryCategory } | undefined {
  const shoulder = name.match(SHOULDER_PREPARATION)
  if (shoulder) {
    // The archived Cuban pork line leaves a purchase-weight range in the parsed name.
    const identity = normalizeNoun(shoulder[1]).replace(/^[1-9][0-9]*- to [1-9][0-9]*-pound /, '')
    const qualifiers = identity.split(' ').slice(0, -2)
    if (identity.endsWith('pork shoulder') && MEAT_PRODUCT.test(identity) &&
        !(qualifiers.includes('boneless') && qualifiers.includes('bone-in')) &&
        !(qualifiers.includes('skinless') && qualifiers.includes('skin-on')) &&
        !(qualifiers.includes('raw') && qualifiers.includes('cooked'))) {
      return { identity, category: 'Meat & Seafood' }
    }
  }
  const cucumber = name.match(PERSIAN_CUCUMBER_PREPARATION)
  if (cucumber) {
    const identity = normalizeNoun(cucumber[1])
    if (/^(?:fresh )?persian cucumber$/.test(identity)) return { identity, category: 'Produce' }
  }
  return undefined
}

/** Strip an entire verified preparation clause, never arbitrary modifier words. */
function preparationNoun(name: string): { noun: string; prepared: boolean } {
  const match = name.match(PREPARATION_CLAUSE)
  const suffix = !match ? name.match(PRODUCE_PREPARATION_SUFFIX) : null
  const verifiedSuffix = suffix && PRODUCE_PRODUCT.test(normalizeNoun(suffix[1])) ? suffix : null
  return { noun: normalizeNoun(match?.[1] ?? verifiedSuffix?.[1] ?? name), prepared: !!(match || verifiedSuffix) }
}

function hasConflictingForms(text: string, canned: boolean): boolean {
  const fresh = /\bfresh\b/.test(text)
  const frozen = /\bfrozen\b/.test(text)
  const dried = /\b(?:dried|dry|dehydrated|powdered)\b/.test(text)
  return (canned && (fresh || frozen || dried)) || (fresh && (frozen || dried)) || (frozen && dried)
}

function cannedProduct(contents: string): string | undefined {
  const noun = normalizeNoun(contents.replace(/^canned\s+/i, ''))
    .replace(/ (?:drained and rinsed|rinsed and drained|drained|rinsed)$/, '')
  if (TOMATO_PRODUCT.test(noun) || /^(?:chickpea|black bean|coconut milk)$/.test(noun)) return noun
  return undefined
}

function recommendationIngredient(
  raw: string,
  { unit, normalizedName, name, category }: PreparedGroceryItem,
): Omit<IngredientOverlapItem, 'weight'> | null {
  const original = { identity: normalizedName, name, category }
  // A leading fat percentage/ratio can be parsed as a quantity. Restore this
  // purchase evidence locally; never alter shared grocery quantity parsing.
  const sourceText = raw.replace(/^\s*[-*•·]+\s*/, '').trim()
  const percent = sourceText.match(/^(\d+(?:\.\d+)?)\s*(?:%|percent)\s+(.+)$/i)
  if (percent && parseQuantityNumber(percent[1]) !== null) {
    return { ...original, identity: `${percent[1]}% ${normalizeNoun(percent[2])}`, name: sourceText }
  }
  const ratio = sourceText.match(/^(\d+)\s*\/\s*(\d+)\s+((?:lean )?ground (?:beef|pork|turkey|chicken))$/i)
  if (ratio) return { ...original, identity: `${ratio[1]}/${ratio[2]} ${normalizeNoun(ratio[3])}`, name: sourceText }

  const pack = measuredPackage(raw)
  const unitKey = unitCanonical(unit)
  const plainCan = unitKey === 'C:can'
  const explicitCanned = /^canned\s+/i.test(name)
  const canned = plainCan || pack?.container === 'can' || explicitCanned
  const text = raw.toLowerCase()
  // Do not guess which conflicting storage form or alternative was intended.
  if (hasConflictingForms(text, canned)) return null
  if (!canned && !pack && PRIORITY_PREPARATION_PRODUCT.test(normalizedName)) {
    if (unitKey?.startsWith('C:')) {
      return { ...original, identity: `${unitKey.slice(2)} ${normalizedName}`, name: `${unit} ${name}` }
    }
    // The whole-clause rules recognize “or” only in a verified count of pieces.
    const prepared = priorityPreparation(name)
    if (prepared) return { ...prepared, name }
  }
  if (/\b(?:or|and\/or)\b|\//.test(name)) {
    return canned ? { ...original, identity: `can ${normalizedName}`, name: `${unit || 'can'} ${name}` } : original
  }

  if (canned) {
    const contents = pack?.container === 'can' ? pack.contents : name
    const product = cannedProduct(contents)
    if (product) {
      // Preserve authored wording, but make the actual can evidence visible.
      const display = contents.replace(/^canned\s+/i, '')
      return { identity: `canned ${product}`, name: `canned ${display}`, category: 'Canned & Jarred' }
    }
    // Unknown canned forms retain their form; no cross-form aliasing.
    return { ...original, identity: `can ${normalizedName}`, name: plainCan ? `${unit} ${name}` : name }
  }

  // Measured non-can containers are quantity-only for these three verified pairs.
  if (pack) {
    const noun = normalizeNoun(pack.contents)
    const verified = (pack.container === 'package' || pack.container === 'pkg') && noun === 'button mushroom'
      || pack.container === 'block' && noun === 'sharp cheddar'
      || pack.container === 'bag' && noun === 'frozen corn kernel'
    if (!verified) return original
    return { identity: noun, name: pack.contents, category: noun === 'sharp cheddar' ? 'Dairy & Eggs' : 'Produce' }
  }

  // Containers cannot turn a preserved garlic/herb/meat/produce purchase into
  // an unmarked fresh product. Ordinary package/bunch/head/clove units survive
  // the shared preparation contract. Do not change mustard's existing jar use.
  if (['C:jar', 'C:bottle', 'C:box'].includes(unitCanonical(unit) ?? '') &&
      /\b(?:garlic|basil|cilantro|onion|chicken|tomato|mushroom)\b/.test(normalizedName)) {
    return { ...original, identity: `${unitCanonical(unit)!.slice(2)} ${normalizedName}`, name: `${unit} ${name}` }
  }

  // Whole-fruit source evidence is required for extracted citrus parts.
  const source = name.match(/^(?:juice|zest) of (.+?) (lemons?|limes?)$/i)
  if (source && parseQuantityNumber(source[1])! > 0) {
    return { identity: normalizeNoun(source[2]), name, category: 'Produce' }
  }
  const juiceSource = name.match(/^fresh (lemon|lime) juice \(from (?:about )?(.+?) (lemons?|limes?)\)$/i)
  if (juiceSource && normalizeNoun(juiceSource[1]) === normalizeNoun(juiceSource[3]) && parseQuantityNumber(juiceSource[2])! > 0) {
    return { identity: normalizeNoun(juiceSource[1]), name, category: 'Produce' }
  }

  const { noun, prepared: explicitPreparation } = preparationNoun(name)
  // Head garlic needs explicit preparation. Bare "minced garlic" can be a
  // purchased product and deliberately has no prefix-removal rule.
  if (/^garlic(?: clove)?$/.test(noun) &&
      (unitCanonical(unit) !== 'C:head' || explicitPreparation)) {
    return { identity: 'garlic', name, category: 'Produce' }
  }
  if (/^(?:whole |large )?egg$/.test(noun)) {
    return { identity: 'egg', name, category: 'Dairy & Eggs' }
  }
  if (/^(?:(?:freshly )?grated )?parmesan(?: cheese)?$/.test(noun)) {
    return { identity: 'parmesan', name, category: 'Dairy & Eggs' }
  }
  // Basil requires the explicit fresh marker. Unspecified cilantro remains
  // its own identity; fresh cilantro never collapses into it.
  const herb = noun.replace(/^(?:chopped|torn) /, '').replace(/ for serving$/, '')
  if (/^fresh basil(?: leaf)?$/.test(herb)) {
    return { identity: 'fresh basil', name, category: 'Produce' }
  }
  if (/^(?:fresh )?cilantro$/.test(noun)) {
    return { identity: noun, name, category: 'Produce' }
  }
  if (PRODUCE_PRODUCT.test(noun)) {
    const identity = noun === 'green onion' ? 'scallion' : noun
    return { identity, name, category: 'Produce' }
  }
  if (/^(?:lemon|lime)$/.test(noun)) return { identity: noun, name, category: 'Produce' }
  if (noun === 'halloumi') return { identity: noun, name, category: 'Dairy & Eggs' }
  if (MEAT_PRODUCT.test(noun)) return { identity: noun, name, category: 'Meat & Seafood' }
  return original
}

/**
 * Build the deduplicated ingredient evidence profile for one recipe from the
 * caller-supplied effective content. Never throws.
 *
 * Excluded: section headings/subheaders, explicit URLs, empty lines and
 * identities, instruction/description text (only parseRecipeContent's
 * ingredient span is read), lines the parser resolves with 'low' confidence,
 * and measurement-only lines. Nothing is inferred from the title or method.
 *
 * Deduplication: first occurrence of each recommendation identity supplies its
 * display name; canonical category and weight are consistent. Later lines are
 * dropped. Order follows the recipe's ingredient order.
 */
export function buildRecipeIngredientProfile(
  recipe: IngredientOverlapRecipeInput,
): IngredientOverlapProfile {
  const content = typeof recipe.content === 'string' ? recipe.content : ''
  let lines: string[] = []
  try {
    lines = parseRecipeContent(content).ingredients
  } catch {
    lines = []
  }

  const seen = new Set<string>()
  const ingredients: IngredientOverlapItem[] = []
  for (const raw of lines) {
    let prepared = prepareGroceryItem({ raw, rejectContentArtifacts: true })
    // Recover only a verified measured-can shape before applying the existing
    // confidence guard; unrelated doubled quantities remain excluded.
    const pack = measuredPackage(raw)
    if (prepared?.confidence === 'low' && pack?.container === 'can' && cannedProduct(pack.contents)) {
      prepared = prepareGroceryItem({ raw: `1 can ${pack.contents}`, rejectContentArtifacts: true })
    }
    if (!prepared || prepared.confidence !== 'high') continue
    if (!prepared.normalizedName || isMeasurementOnlyIdentity(prepared.normalizedName)) continue
    const item = recommendationIngredient(raw, prepared)
    if (!item) continue
    const { identity, category } = item
    if (seen.has(identity)) continue
    seen.add(identity)
    ingredients.push({ ...item, weight: ingredientOverlapWeight(identity, category) })
  }

  return { recipeId: recipe.recipeId, title: recipe.title, ingredients }
}

// ─── Ranking ─────────────────────────────────────────────────────────────────

function compareRecipeIds(a: string, b: string): number {
  // Plain UTF-16 code-unit comparison: locale-independent and stable.
  return a < b ? -1 : a > b ? 1 : 0
}

/**
 * Score and rank every candidate against the planned recipes. Pure; inputs
 * and their nested items are never mutated; all returned arrays/items are new.
 *
 * - Plan identities: the union of positive-weight identities across all
 *   planned profiles (an ingredient in several planned recipes counts once).
 * - Candidates whose recipeId is a planned recipeId are excluded.
 * - Duplicate candidate recipeIds: the FIRST occurrence in input order is
 *   scored; later ones are ignored.
 * - Per candidate, over its unique positive-weight identities:
 *     shared     = identities also in the plan set
 *     additional = identities not in the plan set
 *     weightedOverlapScore = Σ candidate weight of shared
 *     weightedCoverage     = weightedOverlapScore / Σ candidate positive weight (0 when 0)
 *     sharedIngredientCount = |shared|
 *   Zero-weight staples never contribute to any of these.
 * - Zero-overlap candidates are retained (useful for variety downstream).
 * - Order (v4, priority-first): distinct shared priority (weight-3) count desc,
 *   score desc, coverage desc, shared count desc, recipeId asc. Supporting-only
 *   overlap never outranks a candidate with a priority match.
 * - No truncation: every eligible candidate is returned.
 */
export function rankRecipesByIngredientOverlap(
  planned: readonly IngredientOverlapProfile[],
  candidates: readonly IngredientOverlapProfile[],
): RecipeIngredientOverlapResult[] {
  const plannedIds = new Set<string>()
  const planIdentities = new Set<string>()
  for (const profile of planned) {
    plannedIds.add(profile.recipeId)
    for (const item of profile.ingredients) {
      if (item.weight > 0 && item.identity) planIdentities.add(item.identity)
    }
  }

  const seenCandidateIds = new Set<string>()
  const results: RecipeIngredientOverlapResult[] = []
  for (const candidate of candidates) {
    if (plannedIds.has(candidate.recipeId) || seenCandidateIds.has(candidate.recipeId)) continue
    seenCandidateIds.add(candidate.recipeId)

    const seenIdentities = new Set<string>()
    const sharedIngredients: IngredientOverlapItem[] = []
    const additionalIngredients: IngredientOverlapItem[] = []
    let weightedOverlapScore = 0
    let totalWeight = 0
    for (const item of candidate.ingredients) {
      if (item.weight <= 0 || !item.identity || seenIdentities.has(item.identity)) continue
      seenIdentities.add(item.identity)
      const copy: IngredientOverlapItem = { ...item }
      totalWeight += item.weight
      if (planIdentities.has(item.identity)) {
        sharedIngredients.push(copy)
        weightedOverlapScore += item.weight
      } else {
        additionalIngredients.push(copy)
      }
    }

    results.push({
      recipeId: candidate.recipeId,
      title: candidate.title,
      sharedIngredients,
      additionalIngredients,
      sharedIngredientCount: sharedIngredients.length,
      weightedOverlapScore,
      weightedCoverage: totalWeight > 0 ? weightedOverlapScore / totalWeight : 0,
    })
  }

  const priority = new Map(results.map(result => [result, priorityIngredientCount(result)]))
  results.sort((a, b) =>
    priority.get(b)! - priority.get(a)! ||
    b.weightedOverlapScore - a.weightedOverlapScore ||
    b.weightedCoverage - a.weightedCoverage ||
    b.sharedIngredientCount - a.sharedIngredientCount ||
    compareRecipeIds(a.recipeId, b.recipeId),
  )
  return results
}
