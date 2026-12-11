// Pure authoring boundary: no Firebase, network, or AI runtime imports.
import type { QueuedRecipe } from './queue'
import { isIngredientSubheader, parseRecipeContent } from './recipeContent'
import { isRecipeCategory } from './recipeCategories'
import { slugify } from './utils'
import { isValidCookNotes, MAX_COOK_NOTES_LENGTH } from './cookNotes'

export type DraftFields = Pick<QueuedRecipe, 'title' | 'cuisine' | 'category' | 'ingredients' | 'instructions' | 'imageURL' | 'sourceURL' | 'description' | 'cookNotes' | 'servings' | 'prepTime' | 'cookTime'>
export type DraftIssue = { field: keyof DraftFields; rowIndex?: number; message: string }
export type RoundTripIssue = { field: 'ingredients' | 'instructions' | 'description'; rowIndex?: number; before: string; after: string[] }

export function createBlankManualDraft(): DraftFields {
  return { title: '', cuisine: '', category: '', ingredients: [''], instructions: [''], imageURL: '', sourceURL: '', description: '', servings: '', prepTime: '', cookTime: '' }
}

export function splitIngredientLines(text: string): string[] {
  return text.replace(/\r\n?/g, '\n').split('\n').map(line => line.trim()).filter(Boolean)
}

export function numericServings(value: string): number | undefined {
  const trimmed = value.trim()
  if (!/^(?:\d+(?:\.\d+)?|\.\d+)$/.test(trimmed)) return undefined
  const count = Number(trimmed)
  return Number.isFinite(count) && count > 0 ? count : undefined
}

export function isDraftDuration(value: string): boolean {
  const number = '\\d+(?:\\.\\d+)?'
  return new RegExp(`^(?:${number}|PT(?=\\d)(?:\\d+H)?(?:\\d+M)?|${number}\\s*(?:hours?|hrs?|h)(?:\\s+${number}\\s*(?:minutes?|mins?|m))?|${number}\\s*(?:minutes?|mins?|m))$`, 'i').test(value.trim())
}

/** Syntax-only browser policy, consistent with public HTTP(S) attribution. No DNS/fetch. */
export function isSafeDraftUrl(value: string): boolean {
  if (!value) return true
  if (value.length > 2048 || /[\u0000-\u0020\u007f]/.test(value)) return false
  try {
    const url = new URL(value)
    if (!/^https?:$/.test(url.protocol) || url.username || url.password) return false
    const host = url.hostname.toLowerCase().replace(/\.$/, '')
    if (!host || host === 'localhost' || host.endsWith('.localhost') || host.endsWith('.local')) return false
    if (host.startsWith('[')) {
      // Public IPv6 unicast only; reject private, mapped, and transition literals.
      return /^\[2[0-9a-f]{3}:/.test(host) && !/^\[(?:2001:|2002:)/.test(host)
    }
    if (/^\d+\.\d+\.\d+\.\d+$/.test(host)) {
      const [a, b, c] = host.split('.').map(Number)
      if ([0, 10, 127].includes(a) || a >= 224 || (a === 100 && b >= 64 && b <= 127) ||
          (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31) ||
          (a === 192 && (b === 168 || b === 0 || (b === 88 && c === 99))) ||
          (a === 198 && (b === 18 || b === 19 || b === 51)) || (a === 203 && b === 0 && c === 113)) return false
    }
    return true
  } catch { return false }
}

export function validateManualDraft(draft: DraftFields, boundary: 'queue' | 'publish') {
  const value: DraftFields = {
    ...draft,
    title: draft.title.trim(), cuisine: draft.cuisine.trim(), category: draft.category.trim(),
    description: draft.description.trim(), sourceURL: draft.sourceURL.trim(), imageURL: draft.imageURL.trim(),
    servings: draft.servings.trim(), prepTime: draft.prepTime.trim(), cookTime: draft.cookTime.trim(),
    ingredients: draft.ingredients.map(line => line.trim()).filter(Boolean),
    instructions: draft.instructions.map(line => line.trim()).filter(Boolean),
  }
  const errors: DraftIssue[] = []
  const warnings: DraftIssue[] = []
  const error = (field: keyof DraftFields, message: string, rowIndex?: number) => errors.push({ field, message, rowIndex })
  if (!value.title || !slugify(value.title)) error('title', 'Enter a recipe title containing letters or numbers.')
  if ((boundary === 'publish' || value.category) && !isRecipeCategory(value.category)) error('category', 'Choose a canonical category before publishing this recipe.')
  if (!value.ingredients.some(line => !isIngredientSubheader(line))) error('ingredients', 'Enter at least one ingredient, beyond group headings.')
  if (!value.instructions.some(line => !/^.{1,60}:$/.test(line))) error('instructions', 'Enter at least one preparation step, beyond headings.')
  const limits = { title: 300, cuisine: 100, servings: 100, prepTime: 100, cookTime: 100, description: 4000, sourceURL: 2048, imageURL: 2048 } as const
  for (const [field, limit] of Object.entries(limits)) {
    if (value[field as keyof typeof limits].length > limit) error(field as keyof DraftFields, `Use at most ${limit.toLocaleString()} characters.`)
  }
  if (value.cookNotes !== undefined && !isValidCookNotes(value.cookNotes)) {
    error('cookNotes', `Use plain text with at most ${MAX_COOK_NOTES_LENGTH.toLocaleString()} characters.`)
  }
  if (value.servings && numericServings(value.servings) === undefined) error('servings', 'Enter one positive servings count, such as 4 or 2.5; leave unknown servings blank.')
  for (const field of ['prepTime', 'cookTime'] as const) {
    if (value[field] && !isDraftDuration(value[field])) error(field, 'Use a nonnegative duration such as 0 min, 30 min or 1 hr 15 min. Leave unknown times blank.')
  }
  for (const field of ['sourceURL', 'imageURL'] as const) if (!isSafeDraftUrl(value[field])) error(field, 'Use an absolute public http or https URL without credentials or control characters.')
  for (const [field, count, length] of [['ingredients', 200, 2000], ['instructions', 150, 4000]] as const) {
    if (value[field].length > count) error(field, `Use at most ${count} rows.`)
    value[field].forEach((line, rowIndex) => { if (line.length > length) error(field, `Row ${rowIndex + 1}: use at most ${length.toLocaleString()} characters.`, rowIndex) })
    const omitted = draft[field].length - value[field].length
    if (omitted) warnings.push({ field, message: `${omitted} blank ${field} row${omitted === 1 ? '' : 's'} omitted from the saved snapshot.` })
  }
  if (new TextEncoder().encode(JSON.stringify(value)).length > 900_000) error('title', 'The draft exceeds the 900,000-byte queue limit. Shorten it before saving.')
  return { value, errors, warnings }
}

export function inspectRecipeRoundTrip(draft: DraftFields, serialize: (draft: DraftFields) => string): RoundTripIssue[] {
  const parsed = parseRecipeContent(serialize(draft))
  const issues: RoundTripIssue[] = []
  for (const field of ['ingredients', 'instructions'] as const) {
    const rows = draft[field].map(row => row.trim()).filter(Boolean)
    if (JSON.stringify(rows) !== JSON.stringify(parsed[field])) {
      rows.forEach((before, rowIndex) => {
        if (parsed[field][rowIndex] !== before) issues.push({ field, rowIndex, before, after: parsed[field] })
      })
      if (parsed[field].length > rows.length && !issues.some(issue => issue.field === field)) issues.push({ field, before: rows.join('\n'), after: parsed[field] })
    }
  }
  // A blank description has no authored display promise; legacy parser may infer one.
  if (draft.description.trim() && parsed.description !== draft.description.trim()) issues.push({ field: 'description', before: draft.description.trim(), after: [parsed.description] })
  // Heading-only instruction rows are not supported executable steps in the flat format.
  draft.instructions.forEach((row, rowIndex) => {
    if (/^.{1,60}:$/.test(row.trim()) && !issues.some(issue => issue.field === 'instructions' && issue.rowIndex === rowIndex)) issues.push({ field: 'instructions', rowIndex, before: row, after: parsed.instructions })
  })
  return issues
}
