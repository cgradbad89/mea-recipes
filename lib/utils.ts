export function legacyRecipeSlug(text: string): string {
  return text.toLowerCase().trim().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '')
}

export function slugify(text: string): string {
  return legacyRecipeSlug(text.normalize('NFKD').replace(/\p{M}/gu, ''))
}

export function displayRecipeTitle(title: string): string {
  const allCaps = title === title.toUpperCase()
  const acronyms = /^(BBQ|BLT|NYC|NYT|PB|GF|IP)$/i
  return title.replace(/[\p{L}][\p{L}'’]*/gu, word => {
    if (acronyms.test(word)) return word.toUpperCase()
    if (!allCaps && word !== word.toLowerCase()) return word
    return word[0].toLocaleUpperCase() + word.slice(1).toLocaleLowerCase()
  })
}
