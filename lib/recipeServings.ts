const amount = String.raw`([+-]?(?:(?:\d+[ \t]+)?\d+\s*\/\s*\d+|(?:\d+(?:\.\d+)?|\.\d+)(?:e[+-]?\d+)?))(?:\s*(dozen)\b)?`
const range = new RegExp(String.raw`(?<![\d.])${amount}(?:\s*(?:[-–—]|\bto\b)\s*${amount})?`, 'gi')
const beforeLabel = /\b(?:serves?|servings?|portions?|people)\s*:?\s*$/i
const afterLabel = /^\s*(?:servings?|portions?|people)\b/i

function count(value: string, dozen: string | undefined): number {
  if (/e/i.test(value)) return NaN
  const fraction = value.match(/^([+-]?)(?:(\d+)\s+)?(\d+)\s*\/\s*(\d+)$/)
  const number = fraction
    ? (fraction[1] === '-' ? -1 : 1) * (Number(fraction[2] ?? 0) + Number(fraction[3]) / Number(fraction[4]))
    : Number(value)
  return dozen ? number * 12 : number
}

/** Read a recipe yield for authoring. Publisher nutrition uses a stricter rule. */
export function numericServings(value: unknown): number | undefined {
  if (Array.isArray(value)) {
    for (const entry of value) {
      if (typeof entry !== 'string' && typeof entry !== 'number') continue
      const servings = numericServings(entry)
      if (servings !== undefined) return servings
    }
    return undefined
  }
  if (typeof value === 'number') return Number.isFinite(value) && value > 0 ? value : undefined
  if (typeof value !== 'string') return undefined

  let selected: RegExpMatchArray | undefined
  for (const match of value.matchAll(range)) {
    selected ??= match
    const start = match.index!
    if (beforeLabel.test(value.slice(0, start)) || afterLabel.test(value.slice(start + match[0].length))) {
      selected = match
      break
    }
  }
  if (!selected) return undefined
  const low = count(selected[1], selected[2] ?? selected[4])
  const servings = selected[3] === undefined ? low : Math.min(low, count(selected[3], selected[4] ?? selected[2]))
  return Number.isFinite(servings) && servings > 0 ? servings : undefined
}

const servingsFormat = new Intl.NumberFormat('en-US', { useGrouping: false, maximumSignificantDigits: 21 })

export function formatRecipeServings(servings: number | undefined): string {
  return servings === undefined ? '' : servingsFormat.format(servings)
}
