import { readFileSync } from 'node:fs'
import type { QueuedRecipe } from '@/lib/queue'

export const nachosHtml = readFileSync('tests/fixtures/bookmarklet-bricklayer-nachos.html', 'utf8')
export const nachosSource = JSON.parse(nachosHtml.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/)![1])
export const nachosIngredients: string[] = nachosSource.recipeIngredient
export const nachosInstructions: string[] = nachosSource.recipeInstructions.map((step: { text: string }) => step.text)
export const nachosQueue: QueuedRecipe = {
  title: nachosSource.name, cuisine: 'mexican', category: 'Snacks',
  ingredients: nachosIngredients, instructions: nachosInstructions,
  sourceURL: 'https://recipes.example/authenticated/nachos', imageURL: nachosSource.image,
  description: '', servings: '6 to 8 servings', prepTime: '20 min', cookTime: '40 min', status: 'pending',
}

export const syntheticCookNotes = 'Chill the sauce & taste again.\nServe it at room temperature.\n\n• Use lime zest.\n• Toast the cumin.'
const notesBody = `<h2>Recipe Tips</h2><p>Chill the <em>sauce</em> &amp; taste again.<br>Serve it at room temperature.</p>
  <ul><li>Use lime zest.</li><li>Toast the cumin.</li></ul>
  <div itemprop="review">A reader review</div><div class="comment">A reader comment</div>
  <button>Print the recipe</button><span style="display:none">Hidden text</span><script>PRIVATE = 'synthetic'</script>`
const unrelatedNotes = '<section><h2>Recipe Tips</h2><p>Newsletter pitch outside the recipe</p></section>'
export const recipeSectionWithCookNotes = nachosHtml.replace('</main>', `<section>${notesBody}</section></main>${unrelatedNotes}`)
export const recipeCardWithCookNotes = nachosHtml
  .replace('itemtype="https://schema.org/Recipe"', 'class="wprm-recipe-container"')
  .replace('</main>', `<div class="wprm-recipe-notes">${notesBody}</div></main>${unrelatedNotes}`)
