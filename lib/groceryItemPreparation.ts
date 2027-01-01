// Shared, deterministic grocery preparation. Recipe additions and manual
// entries resolve a candidate before identity matching, merging or persistence.
// The manual form handles any asynchronous AI fallback and supplies its result
// via parsedOverride. Only the grocery boundary combines leading measures.

import { parseGroceryIngredient } from './groceryAmounts'
import { normalizeNoun, mergeQuantities, groceryQuantity } from './ingredientParser'
import { categorizeIngredient, type GroceryCategory } from './groceryCategories'
import { isExplicitUrl, isIngredientSubheader } from './recipeContent'
import { purchaseIdentity } from './groceryPurchaseIdentity'

export interface PrepareGroceryItemInput {
  /** The raw ingredient line (recipe path) or the typed item name (manual path). */
  raw: string
  /**
   * A pre-resolved {quantity, unit, name} split to use INSTEAD of calling
   * parseIngredient(raw) again. Used only by the manual-add path after its
   * per-item AI fallback has already resolved an ambiguous line (or decided
   * not to) — reproduces manual-add's historic behavior of using the resolved
   * fields directly with no confidence gating.
   */
  parsedOverride?: { quantity: string; unit: string; name: string }
  /** An explicit quantity from a separate UI field; non-empty wins over the resolved quantity. */
  quantityOverride?: string
  /** An explicit unit from a separate UI field; non-empty wins over the resolved unit. */
  unitOverride?: string
  /** An explicit manual category selection; always wins over automatic categorization when provided. */
  categoryOverride?: GroceryCategory
  /**
   * Apply the recipe-ingestion content safeguards: reject a recognized shared
   * ingredient subheader or a complete explicit HTTP(S) URL (checked both on
   * the raw line and on the parsed name). Recipe-derived additions must set
   * this true. Manual additions leave it false/omitted — a manually typed
   * line is something the user deliberately entered, not scraped recipe
   * content, and has never been rejected on these grounds.
   */
  rejectContentArtifacts?: boolean
}

export interface PreparedGroceryItem {
  quantity: string
  unit: string
  name: string
  normalizedName: string
  category: GroceryCategory
  /** parseIngredient's confidence for this line; always 'high' when parsedOverride was supplied. */
  confidence: 'high' | 'low'
}

/**
 * Prepare one candidate grocery item from a raw/typed line. Pure, deterministic,
 * never throws. Returns null for input that must be rejected before it ever
 * reaches identity lookup, quantity merging, or persistence: an empty line, or
 * — only when `rejectContentArtifacts` is set — a recognized ingredient
 * subheader or a complete explicit URL.
 */
export function prepareGroceryItem(input: PrepareGroceryItemInput): PreparedGroceryItem | null {
  const raw = input.raw || ''
  const trimmed = raw.trim()
  if (!trimmed) return null

  if (input.rejectContentArtifacts && (isIngredientSubheader(trimmed) || isExplicitUrl(trimmed))) {
    return null
  }

  const override = input.parsedOverride
  const parsed = parseGroceryIngredient(raw, override && { ...override, confidence: 'high' })
  const parsedName = parsed.name.trim()
  if (input.rejectContentArtifacts && (!parsedName || isExplicitUrl(parsedName))) return null

  const { confidence } = parsed
  const usable = confidence === 'high'
  const name = usable && parsedName ? parsedName : trimmed
  const unit = input.unitOverride?.trim() || (usable ? parsed.unit : '')
  const quantity = groceryQuantity(input.quantityOverride?.trim() || (usable ? parsed.quantity : ''), unit)

  return {
    quantity,
    unit,
    name,
    normalizedName: normalizeNoun(name),
    category: input.categoryOverride ?? categorizeIngredient(name, { quantity, unit }),
    confidence,
  }
}

/**
 * Prepare a complete recipe request before applying persisted source idempotency.
 * Repeated ingredient identities within this request are legitimate contributions;
 * fold all of them in source order using the established quantity/unit rules.
 */
export function prepareRecipeGroceryItems(ingredients: string[]): PreparedGroceryItem[] {
  const byIdentity = new Map<string, PreparedGroceryItem>()
  for (const raw of ingredients) {
    const parsed = prepareGroceryItem({ raw, rejectContentArtifacts: true })
    if (!parsed) continue
    const purchase = purchaseIdentity(parsed, raw)
    const prepared = { ...parsed, ...purchase, category: categorizeIngredient(purchase.name, purchase) }
    const existing = byIdentity.get(prepared.normalizedName)
    if (existing) {
      Object.assign(existing, purchaseIdentity({ ...existing, ...mergeQuantities(existing, prepared) }))
    } else {
      byIdentity.set(prepared.normalizedName, prepared)
    }
  }
  return [...byIdentity.values()]
}
