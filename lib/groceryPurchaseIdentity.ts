import { groceryForm, type GroceryNoun } from './groceryForms'
import { mergeQuantities, normalizeNoun, parseIngredient, parseQuantityNumber, unitCanonical, type QtyUnit } from './ingredientParser'
import { combinedPurchaseName, PURCHASE_PREPARATION, splitPurchaseWeight, withoutPurchaseNotes } from './groceryPurchaseNotes'

const SERVING = '(?:for (?:garnish|serving)|to taste)'
const PURCHASE_STEP = `(?:${PURCHASE_PREPARATION}|divided|${SERVING}|plus more(?: ${SERVING})?)`
const PURCHASE_CLAUSE = new RegExp(
  `^(.+?)[,;]\\s*${PURCHASE_STEP}(?:(?:\\s+and\\s+|[,;]\\s*)${PURCHASE_STEP})*\\.?$`, 'i',
)

/** Clean a recipe purchase name (or historical saved name), preserving product qualifiers. */
export function purchaseIdentity({ name, quantity = '', unit = '' }: GroceryNoun, raw?: string) {
  const original = (name || '').trim()
  const split = splitPurchaseWeight(original)
  name = split.name
  const form = groceryForm({ name, quantity, unit }, split.weight ? name : raw)
  if (form) {
    unit = form.unit ?? unit
    // A trailing measure was part of the old noun. Preserve it when replacing
    // the noun, using the same parser and quantity rules as leading measures.
    const trailing = !quantity && !unit && name.match(/^([a-z ]+?)\s+([\d¼½¾⅓⅔][^,]*?\s+[a-z]+\.?)$/i)
    if (trailing && name !== form.name) {
      const parsed = parseIngredient(trailing[2] + ' ' + trailing[1])
      if (parsed.unit && parsed.name === trailing[1]) {
        quantity = parsed.quantity
        unit = parsed.unit
      }
    }
    name = form.name
  } else {
    const cleaned = withoutPurchaseNotes(name)
    const base = cleaned.match(PURCHASE_CLAUSE)?.[1].trim() ?? cleaned
    // A spoonful of crushed red pepper is a spice, distinct from a whole pepper.
    // Saved names without quantity/unit retain the same product identity.
    const spiceMeasure = ['M:teaspoon', 'M:tablespoon'].includes(unitCanonical(unit) ?? '') || (!unit && !quantity)
    name = /^red pepper$/i.test(base) && spiceMeasure && /\bcrushed\b/i.test(name.slice(base.length))
      ? 'crushed red pepper'
      : base
  }
  if ((!unit || unitCanonical(unit) === 'C:clove') && /^(?:garlic cloves?|cloves? garlic)$/i.test(name)) {
    name = 'garlic'
    if (quantity) unit = 'cloves'
  }
  const count = parseQuantityNumber(quantity)
  if (count !== null) {
    if (/^garlic$/i.test(name) && unitCanonical(unit) === 'C:clove') {
      unit = count === 1 ? 'clove' : 'cloves'
    } else if (/^tablespoons?$/i.test(unit)) {
      unit = count === 1 ? 'tablespoon' : 'tablespoons'
    }
  }
  const normalizedName = normalizeNoun(name)
  if (split.weight && !(normalizedName === 'garlic' && unitCanonical(unit) === 'C:clove')) {
    name = name === split.name ? original : `${name} ${split.note}`
  }
  return { name, normalizedName, quantity, unit }
}

type Purchase = QtyUnit & { name: string }

/** Merge two already resolved purchases, then refresh count-unit spelling. */
export function mergePurchases(left: Purchase, right: Purchase) {
  const name = combinedPurchaseName([left.name, right.name])
  return purchaseIdentity({ name, ...mergeQuantities(left, right) })
}
