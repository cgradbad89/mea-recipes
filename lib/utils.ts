export function legacyRecipeSlug(text: string): string {
  return text.toLowerCase().trim().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '')
}

export function slugify(text: string): string {
  return legacyRecipeSlug(text.normalize('NFKD').replace(/\p{M}/gu, ''))
}

const MINOR_TITLE_WORDS = new Set(['a', 'an', 'and', 'at', 'but', 'by', 'for', 'from', 'in', 'of', 'on', 'or', 'the', 'to', 'with'])
const RECIPE_TITLE_ACRONYMS = new Set(['BBQ', 'BLT', 'NYC', 'NYT', 'PB', 'GF', 'IP'])

/** Format exclusively uppercase recipe titles at the presentation boundary. */
export function displayRecipeTitle(title: string): string {
  if (!/\p{L}/u.test(title) || /\p{Ll}/u.test(title)) return title
  const words = [...title.matchAll(/\p{L}[\p{L}\p{M}'’]*/gu)]
  const first = words[0]?.index
  const last = words.at(-1)?.index
  return title.replace(/\p{L}[\p{L}\p{M}'’]*/gu, (word, offset: number) => {
    if (RECIPE_TITLE_ACRONYMS.has(word)) return word
    const lower = word.toLowerCase()
    if (offset !== first && offset !== last && MINOR_TITLE_WORDS.has(lower)) return lower
    return lower.replace(/^(?:[odl]['’])?\p{L}/u, prefix => prefix.toUpperCase())
  })
}
