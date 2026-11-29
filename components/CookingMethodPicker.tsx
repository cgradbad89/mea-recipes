'use client'

import { useId, useMemo, useState } from 'react'
import { X } from 'lucide-react'
import {
  COOKING_METHODS, COOKING_METHOD_LABELS, COMPACT_COOKING_METHOD_LABELS,
  sameCookingMethodInstructions, suggestCookingMethods, validateCookingMethods,
  type CookingMethod, type CookingMethodSuggestion,
} from '@/lib/cookingMethods'

export interface CookingMethodPickerProps {
  value: readonly CookingMethod[]
  onChange: (value: CookingMethod[]) => void
  counts?: Partial<Record<CookingMethod, number>>
  suggestions?: readonly CookingMethodSuggestion[]
  disabled?: boolean
  onReset?: () => void
}

export function CookingMethodPicker({ value, onChange, counts, suggestions, disabled, onReset }: CookingMethodPickerProps): React.JSX.Element {
  const id = useId()
  return (
    <fieldset disabled={disabled} className="cooking-method-picker min-w-0">
      <legend className="text-faint text-xs font-body font-semibold">Cooking Method</legend>
      {COOKING_METHODS.map(method => {
        const checked = value.includes(method)
        const suggestion = suggestions?.find(entry => entry.method === method)
        const count = counts?.[method] ?? 0
        const descriptionId = `${id}-${method}`
        return (
          <div key={method} className="flex min-w-0 items-center justify-between gap-2">
            <label className="cooking-method-option flex min-h-11 min-w-0 flex-1 items-center gap-2 text-sm font-body cursor-pointer">
              <input
                type="checkbox" checked={checked}
                aria-describedby={counts || suggestion ? descriptionId : undefined}
                className="shrink-0 size-4 accent-amber-dim focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2"
                onChange={() => onChange(validateCookingMethods(checked ? value.filter(entry => entry !== method) : [...value, method]))}
              />
              <span>{COOKING_METHOD_LABELS[method]}</span>
            </label>
            {(counts || suggestion) && <span id={descriptionId} className="shrink-0 text-xs text-faint font-body">
              {counts ? <>{count}<span className="sr-only">{count === 1 ? ' recipe' : ' recipes'}</span></>
                : suggestion && `Suggested · Step ${suggestion.stepIndex + 1}`}
            </span>}
          </div>
        )
      })}
      {onReset && <button type="button" className="min-h-11 text-xs font-body underline" onClick={onReset}>
        Reset cooking methods
      </button>}
    </fieldset>
  )
}

export function useCookingMethodDraft(
  instructions: readonly string[],
  initialValue?: CookingMethod[],
) {
  const [confirmed, setConfirmed] = useState(initialValue)
  const [reviewedInstructions, setReviewedInstructions] = useState(instructions)
  const suggestions = useMemo(() => suggestCookingMethods(instructions), [instructions])
  const onChange = (methods: CookingMethod[]) => {
    setConfirmed(methods)
    setReviewedInstructions(instructions)
  }
  return {
    confirmed,
    clearConfirmation: () => setConfirmed(undefined),
    needsReview: confirmed !== undefined && !sameCookingMethodInstructions(instructions, reviewedInstructions),
    picker: { value: confirmed ?? suggestions.map(({ method }) => method), onChange, suggestions },
  }
}

export type CookingMethodFilterProps = Required<Pick<CookingMethodPickerProps, 'value' | 'onChange' | 'counts'>>

export function CookingMethodFilter(props: CookingMethodFilterProps) {
  return (
    <details className="cooking-method-disclosure min-w-0">
      <summary className="min-h-11 content-center cursor-pointer rounded-lg border border-border px-2 text-sm font-body font-semibold focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2">
        Cooking Method{props.value.length > 0 && ` (${props.value.length})`}
      </summary>
      <div className="mt-2 rounded-lg border border-border p-2">
        <CookingMethodPicker {...props} />
      </div>
    </details>
  )
}

export function ActiveCookingMethods({ value, onChange }: Pick<CookingMethodPickerProps, 'value' | 'onChange'>) {
  if (value.length === 0) return null
  return (
    <div className="mt-2 flex flex-wrap items-center gap-2" role="group" aria-label="Selected cooking methods">
      {value.map(method => (
        <button key={method} type="button" aria-label={`Remove ${COMPACT_COOKING_METHOD_LABELS[method]} filter`}
          className="tag min-h-11 inline-flex items-center gap-1 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2"
          onClick={() => onChange(value.filter(entry => entry !== method))}>
          {COMPACT_COOKING_METHOD_LABELS[method]} <X size={14} aria-hidden="true" />
        </button>
      ))}
      <button type="button" className="min-h-11 px-2 text-xs font-body underline" onClick={() => onChange([])}>
        Clear cooking methods
      </button>
    </div>
  )
}
