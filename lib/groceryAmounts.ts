import {
  formatUSQuantity, groceryFraction, groceryMeasurement, HERB_COUNTS, mixedNumber, parseIngredient,
  parseQuantityNumber, sumGroceryMeasures,
  type ParsedIngredient, type QtyUnit,
} from './ingredientParser'

/** The recipe parser deliberately leaves the second measure in the noun.
 * Only groceries consume it, before deciding which product the line names. */
export function parseGroceryIngredient(raw: string, parsed = parseIngredient(raw)): ParsedIngredient {
  if (!parsed.quantity || !/\bplus\b|\+/i.test(raw)) return parsed
  // The shared parser expects a space after a unit, including before "+".
  const first = !parsed.unit && raw.includes('+') ? parseIngredient(raw.replace('+', ' + ')) : parsed
  const tail = first.name.match(/^(?:plus\b|\+)\s*(.+)$/i)
  if (!first.unit || !tail || /^[-*•·]/.test(tail[1])) return parsed
  const second = parseIngredient(tail[1])
  const total = sumGroceryMeasures(first, second)
  return total ? { ...second, ...total } : parsed
}

// Only descend from the stored unit. Each step names the smaller unit and
// the simple fractions available before descending, largest first.
const kitchen: Record<string, { label: string; next?: string; fractions: string[] }> = {
  gallon:     { label: 'gal', next: 'quart', fractions: [] },
  quart:      { label: 'qt', next: 'pint', fractions: [] },
  pint:       { label: 'pt', next: 'cup', fractions: [] },
  cup:        { label: 'cup', next: 'tablespoon', fractions: ['3/4', '2/3', '1/2', '1/3', '1/4'] },
  tablespoon: { label: 'tbsp', next: 'teaspoon', fractions: ['1/2'] },
  teaspoon:   { label: 'tsp', fractions: ['7/8', '3/4', '5/8', '1/2', '3/8', '1/4', '1/8'] },
  pound:      { label: 'lb', next: 'ounce', fractions: ['3/4', '1/2', '1/4'] },
  ounce:      { label: 'oz', fractions: [] },
}

/** Keep the exact value behind a rounded field until the shopper types a replacement. */
export function quantityForEdit(exact: string, unit: string) {
  const value = groceryMeasurement(unit)?.family.startsWith('US') && groceryFraction(exact)
  return { exact, text: value ? formatUSQuantity(value) : exact }
}

const DISPLAY_UNITS = [['cup', 'cups'], ...HERB_COUNTS]

/** Apply agreement after kitchen splits so stored and generated sums use
 * the same rule. Leave ranges, unknown units and edit values alone. */
export function formatGroceryAmount(amount: QtyUnit): string {
  return kitchenAmount(amount).split('+').map(part => {
    const match = part.match(/^(.+\s)([a-z]+)(\.?\s*)$/i)
    if (!match) return part
    const pair = DISPLAY_UNITS.find(units => units.includes(match[2].toLowerCase()))
    if (!pair) return part
    const count = parseQuantityNumber(match[1])
    if (count === null) return part
    return match[1] + pair[count > 1 ? 1 : 0] + match[3]
  }).join('+')
}

/** Prefer an exact kitchen split. If any remainder cannot be expressed,
 * display the entire amount in its original unit. */
function kitchenAmount({ quantity, unit }: QtyUnit): string {
  const original = [quantity, unit].filter(Boolean).join(' ')
  const measure = groceryMeasurement(unit)
  if (!measure || !kitchen[measure.key]) return original
  const value = groceryFraction(quantity)
  if (!value) return original

  const parts: string[] = []
  let current = measure
  let remaining = value.n * measure.size
  while (remaining) {
    const { label, fractions, next } = kitchen[current.key]
    const scale = current.size * value.d
    const whole = remaining / scale
    const rest = remaining % scale
    const choices = fractions.map(text => {
      const [n, d] = text.split('/').map(BigInt)
      return { text, size: scale * n / d, exact: scale * n % d === BigInt(0) }
    }).filter(choice => choice.exact && choice.size <= rest)
    const simple = choices.find(choice => choice.size === rest)
    if (!rest || simple) {
      if (current === measure) return mixedNumber(value) + ' ' + unit
      parts.push([whole || '', simple?.text, label].filter(Boolean).join(' '))
      return parts.join(' + ')
    }
    const smaller = next && groceryMeasurement(next)
    if (!smaller) return formatUSQuantity(value) + ' ' + unit
    if (whole) {
      parts.push(whole + ' ' + label)
      remaining = rest
    } else if (choices.length) {
      // Prefer a whole remainder in the next unit (3/8 cup = 1/4 cup
      // + 2 tbsp), then the largest usable fraction (19/48 = 1/3 + 1 tbsp).
      const choice = choices.find(c => (rest - c.size) % (smaller.size * value.d) === BigInt(0)) ?? choices[0]
      parts.push(choice.text + ' ' + label)
      remaining -= choice.size
    }
    current = smaller
  }
  return original
}
