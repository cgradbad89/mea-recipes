import { describe, expect, it } from 'vitest'
import { createBlankManualDraft, inspectRecipeRoundTrip, isDraftDuration, isSafeDraftUrl, numericServings, splitIngredientLines, validateManualDraft } from '@/lib/recipeDraftValidation'
import { buildRecipeContent } from '@/lib/queue'
import { manualRecipeFixture } from './helpers/manualRecipeFixture'
import evidence from '@/docs/design/manual-recipe-creation/parser-evidence.json'
import { parseRecipeContent } from '@/lib/recipeContent'

const serialize = (draft: typeof manualRecipeFixture) => buildRecipeContent(draft)

describe('manual authoring validation', () => {
  it('starts entirely blank with one row per list', () => {
    expect(createBlankManualDraft()).toEqual({ title: '', cuisine: '', category: '', ingredients: [''], instructions: [''], imageURL: '', sourceURL: '', description: '', servings: '', prepTime: '', cookTime: '' })
  })
  it('requires a usable title, an ingredient and an actionable step', () => {
    const result = validateManualDraft({ ...createBlankManualDraft(), title: '!!!', ingredients: ['For the glaze:'], instructions: ['Slow cooker:'] }, 'queue')
    expect(result.errors.map(issue => issue.field)).toEqual(['title', 'ingredients', 'instructions'])
  })
  it('allows unresolved category to stage but requires canonical publication', () => {
    expect(validateManualDraft({ ...manualRecipeFixture, category: '' }, 'queue').errors).toEqual([])
    expect(validateManualDraft({ ...manualRecipeFixture, category: '' }, 'publish').errors[0].field).toBe('category')
    expect(validateManualDraft({ ...manualRecipeFixture, category: 'Other' }, 'queue').errors[0].field).toBe('category')
  })
  it('omits only blank rows while preserving units, ordering and duplicates', () => {
    const ingredients = ['For the glaze:', '1½ tbsp oil', '1½ tbsp oil']
    const result = validateManualDraft({ ...manualRecipeFixture, ingredients: ['', ...ingredients, '  '] }, 'queue')
    expect(result.value.ingredients).toEqual(ingredients)
    expect(result.warnings[0].message).toContain('2 blank')
  })
  it.each(['0', '0 servings', '-2', 'a crowd', 'NaN', 'Infinity', '1e3', '1/0'])('rejects invalid typed servings %s', servings => {
    expect(numericServings(servings)).toBeUndefined()
    expect(validateManualDraft({ ...manualRecipeFixture, servings }, 'queue').errors.some(issue => issue.field === 'servings')).toBe(true)
  })
  it.each([
    ['4 servings', 4], ['8-10 servings', 8], ['8–10', 8], ['8 to 10', 8], ['Serves 4 to 6', 4],
    ['2 to 4 servings', 2], ['4 servings (1 cup each)', 4], ['9x13 pan, serves 8', 8],
    ['1 1/2 servings', 1.5], ['2.5', 2.5], ['Makes 2 dozen', 24],
    ['pan 9 in., 3 portions', 3], ['6—4 people', 4],
  ])('normalizes %s to %s in both draft boundaries', (servings, expected) => {
    expect(numericServings(servings)).toBe(expected)
    for (const boundary of ['queue', 'publish'] as const) {
      const result = validateManualDraft({ ...manualRecipeFixture, servings }, boundary)
      expect(result.errors).toEqual([])
      expect(result.value.servings).toBe(String(expected))
    }
  })
  it('preserves positive decimals and unknown servings without a default', () => {
    expect(numericServings(' 2.5 ')).toBe(2.5)
    expect(numericServings('')).toBeUndefined()
    expect(validateManualDraft({ ...manualRecipeFixture, servings: '' }, 'queue').errors).toEqual([])
  })
  it.each(['0 min', '15 min', '1 hr 15 min', 'PT1H15M', '30', '1.5 hours'])('accepts strict parser-compatible duration %s', value => expect(isDraftDuration(value)).toBe(true))
  it.each(['-1 min', '20 minutes plus 2-6 hours', 'PT', 'soon', '1 hr extra'])('rejects ambiguous duration %s', value => expect(isDraftDuration(value)).toBe(false))
  it.each(['javascript:alert(1)', 'data:image/png,abc', 'https://a:b@example.com', 'http://localhost/x', 'http://127.1', 'http://10.0.0.1', 'http://[::ffff:127.0.0.1]', 'https://example.com/\npath'])('rejects unsafe URL %s', value => expect(isSafeDraftUrl(value)).toBe(false))
  it('allows blank and public HTTP(S) attribution without a network call', () => {
    expect(isSafeDraftUrl('')).toBe(true)
    expect(isSafeDraftUrl('https://recipes.example/book?p=18')).toBe(true)
  })
  it('previews ingredient lines without stripping numbering, bullets or duplicates', () => {
    expect(splitIngredientLines('  • 1 cup flour\r\n\r\n2. Salt\n• 1 cup flour ')).toEqual(['• 1 cup flour', '2. Salt', '• 1 cup flour'])
  })
  it('reports all field and row capacity violations without truncating', () => {
    const draft = { ...manualRecipeFixture, title: 'a'.repeat(301), ingredients: Array(201).fill('a'.repeat(2001)), instructions: ['b'.repeat(4001)], description: 'c'.repeat(4001) }
    const result = validateManualDraft(draft, 'queue')
    expect(result.errors.some(issue => issue.field === 'title')).toBe(true)
    expect(result.errors.some(issue => issue.rowIndex === 0)).toBe(true)
    expect(result.value.ingredients).toEqual(draft.ingredients)
  })
})

describe('approved eight-probe publication gate (historical parser unchanged)', () => {
  it.each(evidence.cases)('$name detects exact discovery behavior and prevents silent loss', probe => {
    const recipe = probe.input as typeof manualRecipeFixture
    const content = serialize(recipe)
    expect(content).toBe(probe.content)
    expect(parseRecipeContent(content)).toEqual(probe.parsed)
    const issues = inspectRecipeRoundTrip(recipe, draft => serialize({ ...draft, status: 'pending' }))
    expect(issues.length > 0).toBe(probe.name !== 'normal-groups')
    if (!probe.ingredientRowsEqual) expect(issues.some(issue => issue.field === 'ingredients')).toBe(true)
    if (!probe.instructionRowsEqual) expect(issues.some(issue => issue.field === 'instructions')).toBe(true)
    if (probe.name === 'short-attribution') expect(issues.some(issue => issue.field === 'description')).toBe(true)
  })
  it('passes the complete original 13 ingredient / 7 instruction fixture without inventing timing', () => {
    expect(validateManualDraft(manualRecipeFixture, 'publish').errors).toEqual([])
    expect(inspectRecipeRoundTrip(manualRecipeFixture, draft => serialize({ ...draft, status: 'pending' }))).toEqual([])
    const parsed = parseRecipeContent(serialize(manualRecipeFixture))
    expect(parsed.ingredients).toEqual(manualRecipeFixture.ingredients)
    expect(parsed.instructions).toEqual(manualRecipeFixture.instructions)
    expect(parsed.description).toBe(manualRecipeFixture.description)
    expect(manualRecipeFixture.prepTime).toBe('')
    expect(manualRecipeFixture.cookTime).toBe('')
  })
})
