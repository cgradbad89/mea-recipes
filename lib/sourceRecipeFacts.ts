export interface SourceRecipeFacts {
  imageURL: string
  ingredients?: string[]
  instructions?: string[]
  /** A single allowlisted Recipe entity; never cross-combine source arrays. */
  recipe?: Record<string, unknown>
  unsupportedRecipe?: boolean
}

type JsonRecord = Record<string, unknown>

function isRecord(value: unknown): value is JsonRecord {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

/**
 * Shared allowlist for server extraction and browser capture. Keep this function
 * self-contained: the bookmarklet embeds this exact implementation. Unrecognized
 * fields/state are never serialized; invalid rows remain invalid, never filtered.
 */
export function recipeEvidenceFromJsonLd(value: unknown): Record<string, unknown>[] {
  function record(v: unknown): v is Record<string, unknown> {
    return !!v && typeof v === 'object' && !Array.isArray(v)
  }
  function scalar(v: unknown): string | number | null {
    return typeof v === 'string' || (typeof v === 'number' && Number.isFinite(v)) ? v : null
  }
  function image(v: unknown, depth = 0): unknown {
    if (depth > 32) return null
    if (typeof v === 'string') return v
    if (Array.isArray(v)) return v.map(x => image(x, depth + 1))
    if (record(v)) return { url: scalar(v.url ?? v.contentUrl) }
    return null
  }
  function method(v: unknown, depth = 0): unknown {
    if (depth > 32) return null
    if (typeof v === 'string') return v
    if (Array.isArray(v)) return v.map(x => method(x, depth + 1))
    if (!record(v)) return null
    const types = Array.isArray(v['@type']) ? v['@type'] : [v['@type']]
    const type = types.find(x => x === 'HowToStep' || x === 'HowToSection' || x === 'ListItem')
    if (type === 'HowToStep') return { '@type': type, text: scalar(v.text) }
    if (type === 'HowToSection') return { '@type': type, itemListElement: method(v.itemListElement, depth + 1) }
    if (type === 'ListItem') return { '@type': type, item: method(v.item, depth + 1) }
    return null
  }
  function visit(v: unknown, depth = 0): Record<string, unknown>[] {
    // Unknown deep graph content must keep selection ambiguous, never hide a
    // second Recipe and accidentally promote the first node's rows.
    if (depth > 32) return [{ '@type': 'Recipe' }]
    if (Array.isArray(v)) return v.flatMap(x => visit(x, depth + 1))
    if (!record(v)) return []
    const type = v['@type']
    const result: Record<string, unknown>[] = []
    if (type === 'Recipe' || (Array.isArray(type) && type.includes('Recipe'))) {
      const r: Record<string, unknown> = { '@type': 'Recipe' }
      for (const key of ['name', 'description', 'recipeCuisine', 'recipeCategory', 'prepTime', 'cookTime', 'totalTime']) {
        if (v[key] !== undefined) r[key] = scalar(v[key])
      }
      if (v.recipeYield !== undefined) r.recipeYield = Array.isArray(v.recipeYield) ? v.recipeYield.map(scalar) : scalar(v.recipeYield)
      if (v.image !== undefined) r.image = image(v.image)
      if (v.recipeIngredient !== undefined) {
        r.recipeIngredient = Array.isArray(v.recipeIngredient) ? v.recipeIngredient.map(scalar) : null
      }
      if (v.recipeInstructions !== undefined) r.recipeInstructions = method(v.recipeInstructions)
      result.push(r)
    }
    if (v['@graph'] !== undefined) result.push(...visit(v['@graph'], depth + 1))
    return result
  }
  return visit(value)
}

function ingredientRows(value: unknown): string[] | undefined {
  if (!Array.isArray(value) || !value.length || value.some(v => typeof v !== 'string' || !v.trim())) return undefined
  return value.map(v => (v as string).trim())
}

function instructionRows(value: unknown): string[] | undefined {
  if (typeof value === 'string') return value.trim() ? [value.trim()] : undefined
  if (Array.isArray(value)) {
    if (!value.length) return undefined
    const parts = value.map(instructionRows)
    return parts.every(v => v !== undefined) ? parts.flatMap(v => v!) : undefined
  }
  if (!isRecord(value)) return undefined
  if (value['@type'] === 'HowToStep') return instructionRows(value.text)
  if (value['@type'] === 'HowToSection') return instructionRows(value.itemListElement)
  if (value['@type'] === 'ListItem') return instructionRows(value.item)
  return undefined
}

function isUsableImageUrl(value: string): boolean {
  return /^https?:\/\//i.test(value)
    && !/(?:^|[\/_\-.])(icon|logo|avatar)(?:[\/_\-.]|$)/i.test(value)
}

/** Resolve source-provided image URLs without downloading or rehosting them. */
export function normalizeRecipeImageUrl(value: unknown, pageUrl?: string): string {
  if (typeof value !== 'string' || !value.trim()) return ''
  try {
    const url = new URL(value.trim(), pageUrl || undefined)
    return isUsableImageUrl(url.href) ? url.href : ''
  } catch {
    return ''
  }
}

function imageFromStructuredValue(value: unknown, pageUrl?: string): string {
  if (typeof value === 'string') return normalizeRecipeImageUrl(value, pageUrl)
  if (Array.isArray(value)) {
    for (const candidate of value) {
      const image = imageFromStructuredValue(candidate, pageUrl)
      if (image) return image
    }
    return ''
  }
  if (isRecord(value)) return normalizeRecipeImageUrl(value.url ?? value.contentUrl, pageUrl)
  return ''
}

function jsonLdBlocks(html: string): unknown[] {
  const blocks: unknown[] = []
  const pattern = /<script\b[^>]*type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi
  for (const match of html.matchAll(pattern)) {
    try { blocks.push(JSON.parse(match[1])) } catch { /* malformed metadata is non-fatal */ }
  }
  return blocks
}

function attribute(tag: string, name: string): string | undefined {
  const match = tag.match(new RegExp(`\\b${name}\\s*=\\s*(["'])(.*?)\\1`, 'i'))
  return match?.[2]
}

function microdataImage(html: string, pageUrl?: string): string {
  const recipeScope = /<[^>]*itemtype=["'][^"']*schema\.org\/Recipe[^"']*["'][^>]*>[\s\S]*?<\/[^>]+>/i.exec(html)?.[0] || html
  const matches = recipeScope.match(/<[^>]*itemprop=["'][^"']*image[^"']*["'][^>]*>/gi) || []
  for (const tag of matches) {
    const image = normalizeRecipeImageUrl(attribute(tag, 'content') ?? attribute(tag, 'src') ?? attribute(tag, 'href'), pageUrl)
    if (image) return image
  }
  return ''
}

function ogImage(html: string, pageUrl?: string): string {
  const tags = html.match(/<meta\b[^>]*>/gi) || []
  for (const tag of tags) {
    const property = attribute(tag, 'property') ?? attribute(tag, 'name')
    if (property?.toLowerCase() !== 'og:image') continue
    const image = normalizeRecipeImageUrl(attribute(tag, 'content'), pageUrl)
    if (image) return image
  }
  return ''
}

/** Extract Recipe JSON-LD facts, then recipe microdata, then Open Graph image. */
export function extractSourceRecipeFacts(html: string, pageUrl?: string): SourceRecipeFacts {
  const recipes = jsonLdBlocks(html).flatMap(recipeEvidenceFromJsonLd)
  let imageURL = ''
  for (const recipe of recipes) {
    if (!imageURL) imageURL = imageFromStructuredValue(recipe.image, pageUrl)
  }
  const recipe = recipes.length === 1 ? recipes[0] : undefined
  const ingredients = ingredientRows(recipe?.recipeIngredient)
  const instructions = instructionRows(recipe?.recipeInstructions)
  // Bounds reject whole recipes in the route. They must never become partial
  // authoritative arrays or silently fall back to a plausible model replacement.
  const unsupportedRecipe = !!(
    (ingredients && (ingredients.length > 200 || ingredients.some(row => row.length > 2_000))) ||
    (instructions && (instructions.length > 150 || instructions.some(row => row.length > 4_000)))
  )
  return {
    imageURL: imageURL || microdataImage(html, pageUrl) || ogImage(html, pageUrl),
    ...(recipe ? { recipe } : {}),
    ...(ingredients ? { ingredients } : {}),
    ...(instructions ? { instructions } : {}),
    ...(unsupportedRecipe ? { unsupportedRecipe } : {}),
  }
}
