import type { Recipe } from '@/types/recipe'
import type { RecipeMeta } from './userdata'
import { normalizeRecipeCategory } from './recipeCategories'
import { isIngredientSubheader, parseRecipeContent } from './recipeContent'

function words(text: string) {
  return text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? []
}

// Prefixes already match singular queries against most plurals. For the reverse
// direction, require a whole singular word so "beans" cannot match "beanbag".
function singular(term: string) {
  if (term.length < 4 || /(?:ss|us|is)$/.test(term)) return term
  if (term.endsWith('ies')) return term.slice(0, -3) + 'y'
  if (/(?:oes|ches|shes|xes|zes|sses)$/.test(term)) return term.slice(0, -2)
  return term.replace(/s$/, '')
}

export function indexRecipes(recipes: Recipe[], metas: Record<string, RecipeMeta>) {
  return recipes.map(recipe => {
    const own = metas[recipe.id]?.overrides
    const category = own?.category ?? recipe.category
    const { ingredients } = parseRecipeContent(own?.content || recipe.content || '')
    return {
      recipe,
      title: words([recipe.title, own?.title].join(' ')),
      details: words([recipe.cuisine, own?.cuisine, category, normalizeRecipeCategory(category, recipe.id),
        ...ingredients.filter(line => !isIngredientSubheader(line))].join(' ')),
    }
  })
}

export function searchRecipes(index: ReturnType<typeof indexRecipes>, query: string, rankTitles: boolean) {
  const terms = words(query).map(term => {
    const base = singular(term)
    return (word: string) => word.startsWith(term) || word === base ||
      (term.endsWith('y') && word.endsWith('ies') && singular(word) === term) ||
      (term.endsWith('ies') && word + 's' === term)
  })
  const results = []
  for (const { recipe, title, details } of index) {
    let score = 0
    const matched = terms.every(matches => {
      if (!title.some(matches)) return details.some(matches)
      score++
      return true
    })
    if (matched) results.push({ recipe, score })
  }
  if (rankTitles) results.sort((a, b) => b.score - a.score)
  return results.map(result => result.recipe)
}
