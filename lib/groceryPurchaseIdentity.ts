import { normalizeNoun, parseQuantityNumber, unitCanonical } from './ingredientParser'
import { PREPARATION } from './recipePreparationClause'

const PURCHASE_STEP = `(?:${PREPARATION}|divided|for (?:garnish|serving)|to taste)`
const PURCHASE_CLAUSE = new RegExp(
  `^(.+?)[,;]\\s*${PURCHASE_STEP}(?:(?:\\s+and\\s+|[,;]\\s*)${PURCHASE_STEP})*\\.?$`, 'i',
)

interface PurchaseName {
  name: string
  quantity?: string
  unit?: string
}

/** Clean a recipe purchase name (or historical saved name), preserving product qualifiers. */
export function purchaseIdentity({ name, quantity = '', unit = '' }: PurchaseName) {
  name = (name || '').trim()
  name = name.match(PURCHASE_CLAUSE)?.[1].trim() ?? name
  if ((!unit || unitCanonical(unit) === 'C:clove') && /^(?:garlic cloves?|cloves? garlic)$/i.test(name)) {
    name = 'garlic'
    if (quantity) unit = 'cloves'
  }
  if (/^garlic$/i.test(name) && unitCanonical(unit) === 'C:clove') {
    const count = parseQuantityNumber(quantity)
    if (count !== null) unit = count === 1 ? 'clove' : 'cloves'
  }
  return { name, normalizedName: normalizeNoun(name), quantity, unit }
}
