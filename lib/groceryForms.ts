import { parseGroceryIngredient } from './groceryAmounts'
import { withoutPurchaseNotes } from './groceryPurchaseNotes'
import { HERB_COUNTS, unitCanonical } from './ingredientParser'

export interface GroceryNoun {
  name: string
  quantity?: string
  unit?: string
}

const DRIED_DEFAULTS = new Set(['oregano', 'thyme', 'rosemary', 'sage', 'tarragon', 'marjoram'])
const PRODUCTS = new Set([...DRIED_DEFAULTS, 'parsley', 'cilantro', 'basil', 'mint', 'dill', 'chives', 'ginger'])
const PRODUCT = new RegExp(`\\b(?:${[...PRODUCTS].join('|')}|chive)\\b`, 'gi')
const FRESH_CUE = /\b(?:chopped|minced|grated|torn|sliced|sprigs?|bunch(?:es)?|stems?|leaves|leaf|handfuls?)\b/i
const FORM = /\b(fresh|dried|ground|powdered|rubbed)\b/i
// Amount advice can be ignored without discarding actual form or product alternatives.
const AMOUNT_NOTE = /\(\s*(?:or\s+)?(?:(?:more(?: or less)?|less)(?:,?\s+(?:to taste|as needed))?|to taste|as needed)\s*\)/g
// Existing form, yield and serving hints do not identify a different herb.
const FORM_NOTE = /^(?:(?:fresh|dried|ground|powdered|rubbed)[, ]*|(?:optional|for garnish|note|chiffonade|loosely packed|no stems|a few stems|from|about)\b.*|[\d/]+ cups? packed|[\d½]+-inch .+)$/
const NEGATED = /\b(?:not|never|no)\s+(fresh|dried|ground|powdered|rubbed)\b/gi
const DISTINCT = /\b(?:pastes?|pickled?|pickles|sauces?|blends?|powders?|seasonings?|pesto|vinaigrette|dressing|oil|juice|butter|syrup|tea|beer|ale|extract|seeds?|bay leaves|bay leaf)\b/i

/** Bare historical preferences never imply that the shopper stocks fresh produce. */
export function bareProduct(name: string): string | undefined {
  const noun = (name || '').trim().toLowerCase()
  return PRODUCTS.has(noun) ? noun : undefined
}

export function spiceName(product: string) {
  return product === 'ginger' ? 'ground ginger' : `dried ${product}`
}

function explicitForm(text: string) {
  const word = text.match(FORM)?.[1]?.toLowerCase()
  if (word) return word === 'fresh' ? 'Produce' : 'Spices & Seasonings'
}

function inferForm(product: string, text: string, amount: string): 'Produce' | 'Spices & Seasonings' {
  const explicit = explicitForm(text)
  if (explicit) return explicit
  const measures = amount + ' ' + text
  if (FRESH_CUE.test(measures)) return 'Produce'
  if (product === 'ginger') return 'Produce'
  const units = measures.split(/[^a-z]+/i).map(unitCanonical)
  if (units.includes('M:cup')) return 'Produce'
  if (units.includes('M:teaspoon')) return 'Spices & Seasonings'
  return DRIED_DEFAULTS.has(product) ? 'Spices & Seasonings' : 'Produce'
}

// Count the purchase, not its size, variety or preparation. In "a handful
// of mint leaves" the first measure owns the quantity.
function purchaseCount(noun: string) {
  const product = noun.replace(/\([^)]*\)/g, ' ').split(/[,;]|\binto\b/)[0]
    .replace(/\bflat[- ]leaf\b/g, ' ')
  if (/^\s*-?\s*inch\b/.test(product)) return
  for (const word of product.split(/[^a-z]+/)) {
    if (HERB_COUNTS.some(pair => pair.includes(word))) return word
    if (unitCanonical(word)) return
  }
}

/**
 * Resolve only a single purchase. Keep the original noun (including alternatives)
 * available until after form selection. A final UI unit supersedes the inline unit.
 */
export function groceryForm(item: GroceryNoun, raw = item.name): {
  name: string
  category: 'Produce' | 'Spices & Seasonings'
  unit?: string
} | undefined {
  // In "ginger ground or grated", ground describes preparation of the root.
  const words = (raw || '').toLowerCase().replace(NEGATED, '').replace(/\bground or grated\b/g, 'grated')
  const products = new Set(words.match(PRODUCT)?.map(word => word === 'chive' ? 'chives' : word))
  if (products.size !== 1 || DISTINCT.test(words)) return
  const [product] = products
  const parsed = parseGroceryIngredient(words)
  const noun = parsed.name.replace(AMOUNT_NOTE, ' ').trim()
  const amount = [item.quantity, item.unit || parsed.unit].join(' ')
  const [first, ...others] = noun.split(/\bor\b/)
  const firstForm = inferForm(product, first, amount)
  if (others.some(part => {
    const form = explicitForm(part) ?? (FRESH_CUE.test(part) && part.includes(product) ? 'Produce' : undefined)
    return form && form !== firstForm && (explicitForm(first) || FRESH_CUE.test(first) || first.includes(product))
  })) {
    return { name: item.name, category: firstForm }
  }

  // Unknown product words (including other ingredients in a list) are a reason
  // to leave the entire purchase alone. Preserve varieties such as Thai basil.
  if (/\([^)]*\b(?:or|and)\b/.test(noun) && !/\b(?:grated|minced|sliced|chopped)\b/.test(noun)) return
  const unit = item.quantity && !item.unit ? purchaseCount(noun) : undefined
  const base = noun.replace(/\([^)]*\)/g, ' ')
    .replace(/\bleaf\b/g, word => unit === 'leaf' ? ' ' : word)
    .replace(/\b(?:with a knife|by hand|if large|cut into ribbons|cut in slivers|into small pieces|into little pieces|halved lengthwise|thumb-sized|in a mortar and pestle)\b/g, ' ')
    .replace(/\b(?:fresh|dried|ground|powdered|rubbed|freshly|finely|thinly|roughly|coarsely|lightly|loosely|firmly|packed|chopped|minced|grated|sliced|torn|peeled|crushed|shredded|diced|julienned|whole|divided|optional|plus|more|additional|extra|for garnishing|for garnish|to garnish|for serving|for topping|to taste)\b/g, ' ')
    .replace(/\b(?:sprigs?|bunch(?:es)?|stems?|leaves|handfuls?|tender|removed|discarded|root|knob|piece|inch|small|large|big|huge|one|two|fine|gently|of|a|and|or)\b/g, ' ')
    .replace(/\b[a-z]+\b/g, word => unitCanonical(word) ? ' ' : word)
    .replace(/[^a-z]+/g, ' ').trim()
  const variety = base.match(/^(mexican|thai|italian|flat leaf|curly|sweet|garlic) /)?.[1]
  if (variety === 'garlic' && product !== 'chives') return
  if (base !== `${variety ? variety + ' ' : ''}${product}` && !(product === 'chives' && base === 'chive')) return
  const category = inferForm(product, noun, amount)
  // Keep unknown trailing qualifiers (including varieties and package sizes)
  // out of the bare herb identity. Use the full noun above for freshness cues.
  const note = withoutPurchaseNotes(noun).match(/\(([^()]*)\)\.?$/)?.[1].trim()
  if (note && !FORM_NOTE.test(note)) return { name: withoutPurchaseNotes(item.name), category }
  const qualified = variety ? `${variety.replace('flat leaf', 'flat-leaf')} ${product}` : product
  const name = category === 'Produce' ? `fresh ${qualified}` : spiceName(qualified)
  return { name, category, ...(unit && name !== item.name ? { unit } : {}) }
}
