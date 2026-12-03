// ─── Deterministic recipe ingredient-overlap scoring engine ───────────────────
//
// See docs/ingredient-aware-recommendations.md and PRD §5.27.
//
// Discover supplies effective recipe content. The engine uses shared grocery
// preparation and preserves verified canned tomato forms in recommendation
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

// ─── Weighting policy (initial, approved 2026-12-02) ─────────────────────────

/**
 * Weight 3. Existing grocery categories used as a PROXY for perishability —
 * they do not establish an actual expiration date.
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

/** Deterministic weight for one normalized identity + grocery category. */
export function ingredientOverlapWeight(identity: string, category: GroceryCategory): 0 | 1 | 3 {
  if (COMMON_STAPLE_IDENTITIES.has(identity)) return 0
  if (PERISHABLE_SET.has(category)) return 3
  return 1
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
const PARENTHESIZED_CAN = /^\s*(?:[-*•·]+\s*)?[1-9]\d*\s*\((\d+(?:\.\d+)?)\s*(?:[-–]\s*)?([a-z]+\.?)\)\s+([a-z]+)\s+(?:of\s+)?(.+)$/i

/** Recognize a can count followed by one explicit package measurement. */
function parenthesizedCanContents(raw: string): string | undefined {
  const match = raw.match(PARENTHESIZED_CAN)
  if (!match) return undefined
  const [, size, measure, container, contents] = match
  const quantity = parseQuantityNumber(size)
  if (!quantity || !measurementDimension(measure) || unitCanonical(container) !== 'C:can') return undefined
  return contents
}

function recommendationIngredient(
  raw: string,
  { unit, normalizedName, name, category }: PreparedGroceryItem,
): Omit<IngredientOverlapItem, 'weight'> {
  const prepared = { identity: normalizedName, name, category }
  if (!/\btomato\b/.test(normalizedName)) return prepared

  const plainCan = unitCanonical(unit) === 'C:can'
  const contents = plainCan ? name : parenthesizedCanContents(raw)
  if (!contents && !/^canned\s+/i.test(name)) return prepared

  const productName = (contents ?? name).replace(/^canned\s+/i, '')
  const productIdentity = normalizeNoun(productName)
  if (TOMATO_PRODUCT.test(productIdentity)) {
    return { identity: `canned ${productIdentity}`, name: `canned ${productName}`, category: 'Canned & Jarred' }
  }

  // A parsed can can carry conflicting descriptors or alternatives. Keep its
  // container in the exact identity so it cannot match an unmarked tomato line.
  if (plainCan) return { ...prepared, identity: `can ${normalizedName}`, name: `${unit} ${name}` }
  return prepared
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
 * Deduplication: first occurrence of each normalized identity wins (its name,
 * category and weight are kept); later lines with the same identity are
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
    const prepared = prepareGroceryItem({ raw, rejectContentArtifacts: true })
    if (!prepared || prepared.confidence !== 'high') continue
    if (!prepared.normalizedName || isMeasurementOnlyIdentity(prepared.normalizedName)) continue
    const item = recommendationIngredient(raw, prepared)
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
 * - Order: score desc, coverage desc, shared count desc, recipeId asc.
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

  results.sort((a, b) =>
    b.weightedOverlapScore - a.weightedOverlapScore ||
    b.weightedCoverage - a.weightedCoverage ||
    b.sharedIngredientCount - a.sharedIngredientCount ||
    compareRecipeIds(a.recipeId, b.recipeId),
  )
  return results
}
