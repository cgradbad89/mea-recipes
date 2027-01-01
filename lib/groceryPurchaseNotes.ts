import { measurementDimension, mergeQuantities, parseQuantityNumber, type QtyUnit } from './ingredientParser'
import { PREPARATION } from './recipePreparationClause'

const EXTRA_PREPARATION = '(?:(?:finely|thinly|roughly|lightly|freshly) )?(?:crushed|smashed|melted|softened|drained)'
export const PURCHASE_PREPARATION = `(?:${PREPARATION}|${EXTRA_PREPARATION})`
const NOTE_STEP = `(?:${PURCHASE_PREPARATION}|seeded|stemmed|cored|julienned|pressed|divided|freshly cracked|ribs and seeds removed|without ribs and seeds|cut into (?:\\d+-inch )?pieces)`
const PREP_NOTE = new RegExp(
  `^${NOTE_STEP}(?:(?:\\s+and\\s+|[,;]\\s*(?:and\\s+)?)${NOTE_STEP})*\\.?$`, 'i',
)

function equivalent(note: string) {
  const match = note.match(/^(?:about|approximately|approx\.?|roughly)\s+(.+?)\s+([a-z]+\.?)$/i)
  if (!match || parseQuantityNumber(match[1]) === null) return
  return { quantity: match[1], unit: match[2], dimension: measurementDimension(match[2]) }
}

// The note travels in the existing name field but is not part of the product
// key. Keep the shopper's original spelling until there is a sum to display.
export function splitPurchaseWeight(name: string) {
  if (!name.includes('(')) return { name }
  for (const match of name.matchAll(/\(([^()]*)\)\.?/g)) {
    const weight = equivalent(match[1].trim())
    if (weight?.dimension !== 'mass') continue
    const base = name.replace(match[0], '').trim().replace(/[,;]$/, '').trim()
      .replace(/\s+([,;])/g, '$1').replace(/\s{2,}/g, ' ')
    if (base) return { name: base, weight, note: `(${match[1]})` }
  }
  return { name }
}

/** A missing weight anywhere in a group makes its total unknown, including
 * on subsequent merges with the already combined row. */
export function combinedPurchaseName(names: string[]) {
  const first = splitPurchaseWeight(names[0])
  if (!first.weight) return first.name
  let total: QtyUnit = first.weight
  for (const name of names.slice(1)) {
    const { weight } = splitPurchaseWeight(name)
    if (!weight) return first.name
    total = mergeQuantities(total, weight)
    if (!total.unit) return first.name
  }
  const full = total.unit.match(/^(pound|ounce|gram|kilogram|milligram)s?$/i)
  const unit = full ? full[1] + (parseQuantityNumber(total.quantity) === 1 ? '' : 's') : total.unit
  return `${first.name} (about ${total.quantity} ${unit})`
}

// Peel only complete trailing notes. A bare "(14 ounce)" may be a package
// size, and extra words after a measure may identify another product.
export function withoutPurchaseNotes(name: string) {
  while (true) {
    const tail = name.match(/\(([^()]*)\)\.?$/)
    if (!tail) return name
    const note = tail[1].trim().replace(/^,\s*/, '')
    if (!PREP_NOTE.test(note) && equivalent(note)?.dimension !== 'volume') return name
    const base = name.slice(0, tail.index).trim().replace(/[,;]$/, '').trim()
    if (!base) return name
    name = base
  }
}
