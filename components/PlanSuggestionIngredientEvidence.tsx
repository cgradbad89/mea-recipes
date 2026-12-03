import type React from 'react'
import {
  PRIORITY_INGREDIENT_WEIGHT,
  type IngredientOverlapItem,
  type RecipeIngredientOverlapResult,
} from '@/lib/recipeIngredientOverlap'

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

function priorityMatchCount(count: number): string {
  return `${count} priority ingredient match${count === 1 ? '' : 'es'}`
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

/** First six tags, then the remainder in an independent native disclosure. */
function LeadingIngredientTags({ ingredients, label, moreQualifier }: {
  ingredients: readonly IngredientOverlapItem[]
  label: string
  moreQualifier: string
}) {
  const more = ingredients.slice(INITIAL_SHARED_NAMES)
  return (
    <>
      <SharedIngredientTags ingredients={ingredients.slice(0, INITIAL_SHARED_NAMES)} label={label} />
      {more.length > 0 && (
        <details className="min-w-0">
          <summary className={summaryClass}>{ingredientCount(more.length, moreQualifier)}</summary>
          <div className="pt-1.5">
            <SharedIngredientTags ingredients={more} label={`More ${label.toLowerCase()}`} />
          </div>
        </details>
      )}
    </>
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

  // Weight is the deterministic ingredient type: 3 priority, 1 supporting.
  const priority = sharedIngredients.filter(item => item.weight === PRIORITY_INGREDIENT_WEIGHT)
  const supporting = sharedIngredients.filter(item => item.weight !== PRIORITY_INGREDIENT_WEIGHT)
  return (
    <div className={panelClass}>
      {sharedIngredientCount > 0 ? (
        <>
          {priority.length > 0 ? (
            <>
              <p className="font-semibold text-cream">{priorityMatchCount(priority.length)}</p>
              <LeadingIngredientTags ingredients={priority} label="Priority ingredient matches" moreQualifier="more priority" />
              {supporting.length > 0 && (
                <details className="min-w-0">
                  <summary className={summaryClass}>{ingredientCount(supporting.length, 'other shared')}</summary>
                  <div className="pt-1.5">
                    <SharedIngredientTags ingredients={supporting} label="Other shared ingredients" />
                  </div>
                </details>
              )}
            </>
          ) : (
            <>
              <p className="font-semibold text-cream">No priority ingredient matches.</p>
              <p>{ingredientCount(supporting.length, 'other shared')}</p>
              <LeadingIngredientTags ingredients={supporting} label="Other shared ingredients" moreQualifier="more other shared" />
            </>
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
