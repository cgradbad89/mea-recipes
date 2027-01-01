export function legacyRecipeSlug(text: string): string {
  return text.toLowerCase().trim().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '')
}

export function slugify(text: string): string {
  return legacyRecipeSlug(text.normalize('NFKD').replace(/\p{M}/gu, ''))
}

const MINOR_TITLE_WORDS = new Set(['a', 'al', 'an', 'and', 'at', 'but', 'by', 'con', 'de', 'en', 'for', 'from', 'in', 'la', 'of', 'on', 'or', 'the', 'to', 'with', 'y'])
const RECIPE_TITLE_ACRONYMS = new Set(['BBQ', 'BLT', 'NYC', 'NYT', 'PB', 'GF', 'IP'])

/** Format recipe titles at the presentation boundary, preserving authored capitalization. */
export function displayRecipeTitle(title: string): string {
  const allCaps = !/\p{Ll}/u.test(title)
  const words = [...title.matchAll(/\p{L}[\p{L}\p{M}'’]*/gu)]
  const first = words[0]?.index
  const last = words.at(-1)?.index
  return title.replace(/\p{L}[\p{L}\p{M}'’]*/gu, (word, offset: number) => {
    const upper = word.toUpperCase()
    if (RECIPE_TITLE_ACRONYMS.has(upper)) return upper
    const lower = word.toLowerCase()
    const minor = MINOR_TITLE_WORDS.has(lower) || (lower === 'w' && title[offset + word.length] === '/')
    if (offset !== first && offset !== last && minor) return lower
    if (!allCaps && word !== lower) return word
    return lower.replace(/^(?:[odl]['’])?\p{L}/u, prefix => prefix.toUpperCase())
  })
}
