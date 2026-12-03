import type React from 'react'
import type { IngredientOverlapItem, RecipeIngredientOverlapResult } from '@/lib/recipeIngredientOverlap'

export interface PlanSuggestionIngredientEvidenceProps {
  overlap: RecipeIngredientOverlapResult
  planHasMeaningfulIngredients: boolean
}

const INITIAL_SHARED_NAMES = 6
const panelClass = 'min-w-0 space-y-2 rounded-xl border border-border bg-surface px-3 py-2 font-body text-sm leading-snug text-muted'
const summaryClass = 'min-h-11 cursor-pointer content-center rounded-md font-medium text-cream [overflow-wrap:anywhere]'

function ingredientCount(count: number, qualifier: string): string {
  return `${count} ${qualifier} ingredient${count === 1 ? '' : 's'}`
}

function SharedIngredientTags({ ingredients, label }: {
  ingredients: readonly IngredientOverlapItem[]
  label: string
}) {
  return (
    <ul role="list" aria-label={label} className="flex min-w-0 flex-wrap gap-1.5">
      {ingredients.map(({ identity, name }) => (
        <li key={identity} className="tag max-w-full [overflow-wrap:anywhere]">{name}</li>
      ))}
    </ul>
  )
}

export default function PlanSuggestionIngredientEvidence({
  overlap,
  planHasMeaningfulIngredients,
}: PlanSuggestionIngredientEvidenceProps): React.JSX.Element {
  const { sharedIngredients, additionalIngredients, sharedIngredientCount } = overlap

  if (!planHasMeaningfulIngredients) {
    return <p className={panelClass}>Ingredient comparison unavailable for this week’s plan.</p>
  }
  if (sharedIngredients.length === 0 && additionalIngredients.length === 0) {
    return <p className={panelClass}>No matchable non-staple ingredients found for this recipe.</p>
  }

  const moreShared = sharedIngredients.slice(INITIAL_SHARED_NAMES)
  return (
    <div className={panelClass}>
      {sharedIngredientCount > 0 ? (
        <>
          <p className="font-semibold text-cream">{ingredientCount(sharedIngredientCount, 'shared')}</p>
          <SharedIngredientTags ingredients={sharedIngredients.slice(0, INITIAL_SHARED_NAMES)} label="Shared ingredients" />
          {moreShared.length > 0 && (
            <details className="min-w-0">
              <summary className={summaryClass}>{ingredientCount(moreShared.length, 'more shared')}</summary>
              <div className="pt-1.5">
                <SharedIngredientTags ingredients={moreShared} label="More shared ingredients" />
              </div>
            </details>
          )}
        </>
      ) : (
        <p>No shared non-staple ingredients found.</p>
      )}
      {additionalIngredients.length > 0 ? (
        <details className="min-w-0 border-t border-border">
          <summary className={summaryClass}>{ingredientCount(additionalIngredients.length, 'unmatched')}</summary>
          <p className="pb-2 pt-1.5">No matching ingredient was identified in your planned recipes.</p>
          <ul role="list" aria-label="Unmatched ingredients" className="list-disc space-y-1 pl-5">
            {additionalIngredients.map(({ identity, name }) => (
              <li key={identity} className="[overflow-wrap:anywhere]">{name}</li>
            ))}
          </ul>
        </details>
      ) : (
        <p>All matchable non-staple ingredients have a match in your plan.</p>
      )}
    </div>
  )
}
