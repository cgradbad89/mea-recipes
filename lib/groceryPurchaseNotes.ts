import { measurementDimension, parseQuantityNumber } from './ingredientParser'
import { PREPARATION } from './recipePreparationClause'

const EXTRA_PREPARATION = '(?:(?:finely|thinly|roughly|lightly|freshly) )?(?:crushed|smashed|melted|softened|drained)'
export const PURCHASE_PREPARATION = `(?:${PREPARATION}|${EXTRA_PREPARATION})`
const NOTE_STEP = `(?:${PURCHASE_PREPARATION}|seeded|stemmed|cored|julienned|pressed|divided|freshly cracked|ribs and seeds removed|without ribs and seeds|cut into (?:\\d+-inch )?pieces)`
const PREP_NOTE = new RegExp(
  `^${NOTE_STEP}(?:(?:\\s+and\\s+|[,;]\\s*(?:and\\s+)?)${NOTE_STEP})*\\.?$`, 'i',
)

function isEquivalent(note: string) {
  const match = note.match(/^(?:about|approximately|approx\.?|roughly)\s+(.+?)\s+([a-z]+\.?)$/i)
  return match && parseQuantityNumber(match[1]) !== null && measurementDimension(match[2]) !== null
}

// Peel only complete trailing notes. A bare "(14 ounce)" may be a package
// size, and extra words after a measure may identify another product.
export function withoutPurchaseNotes(name: string) {
  while (true) {
    const tail = name.match(/\(([^()]*)\)\.?$/)
    if (!tail) return name
    const note = tail[1].trim().replace(/^,\s*/, '')
    if (!PREP_NOTE.test(note) && !isEquivalent(note)) return name
    const base = name.slice(0, tail.index).trim().replace(/[,;]$/, '').trim()
    if (!base) return name
    name = base
  }
}
