'use client'

import { useId, useLayoutEffect, useRef, useState } from 'react'
import { Minus, Plus } from 'lucide-react'
import { CookingMethodPicker, type CookingMethodPickerProps } from './CookingMethodPicker'
import { RECIPE_CATEGORIES, isRecipeCategory } from '@/lib/recipeCategories'
import {
  isSafeDraftUrl,
  splitIngredientLines,
  type DraftFields,
  type DraftIssue,
  type RoundTripIssue,
} from '@/lib/recipeDraftValidation'
import { isIngredientSubheader, parseRecipeContent } from '@/lib/recipeContent'

function StepInput({
  value,
  onChange,
  label,
  errorId,
}: {
  value: string
  onChange: (value: string) => void
  label: string
  errorId?: string
}) {
  const ref = useRef<HTMLTextAreaElement>(null)
  useLayoutEffect(() => {
    const input = ref.current
    if (!input) return
    const resize = () => {
      input.style.height = 'auto'
      input.style.height = `${Math.max(96, input.scrollHeight + 2)}px`
    }
    resize()
    if (typeof ResizeObserver === 'undefined') return
    let width = input.getBoundingClientRect().width
    const observer = new ResizeObserver(() => {
      const nextWidth = input.getBoundingClientRect().width
      if (nextWidth !== width) {
        width = nextWidth
        resize()
      }
    })
    observer.observe(input)
    return () => observer.disconnect()
  }, [value])
  return (
    <textarea
      ref={ref}
      aria-label={label}
      aria-invalid={Boolean(errorId)}
      aria-describedby={errorId}
      placeholder={label}
      value={value}
      onChange={(event) => onChange(event.target.value)}
      className="input-field resize-y min-w-0"
      rows={3}
    />
  )
}

function RecipeRows({
  kind,
  value,
  onChange,
  errors,
}: {
  kind: 'ingredients' | 'instructions'
  value: string[]
  onChange: (value: string[]) => void
  errors: readonly DraftIssue[]
}) {
  const id = useId()
  const sectionRef = useRef<HTMLElement>(null)
  const focusRow = useRef<number | null>(null)
  useLayoutEffect(() => {
    if (focusRow.current === null) return
    const rows = sectionRef.current?.querySelectorAll<HTMLInputElement | HTMLTextAreaElement>(
      '[data-recipe-row] input, [data-recipe-row] textarea',
    )
    const target = rows?.[Math.min(focusRow.current, (rows?.length ?? 1) - 1)]
    ;(target ?? sectionRef.current?.querySelector<HTMLButtonElement>('button'))?.focus()
    focusRow.current = null
  }, [value])
  const nextId = useRef(value.length)
  const [ids, setIds] = useState(() => value.map((_, index) => `${id}-${index}`))
  const [removed, setRemoved] = useState<{ value: string; index: number; id: string } | null>(null)
  const [bulk, setBulk] = useState<string | null>(null)
  const [bulkUndo, setBulkUndo] = useState<Set<string> | null>(null)
  const label = kind === 'ingredients' ? 'Ingredient' : 'Step'
  const errorId = errors.length ? `${id}-error` : undefined
  const isHeading = kind === 'ingredients' ? isIngredientSubheader : (row: string) => /^.{1,60}:$/.test(row.trim())
  let number = 0
  let savedIndex = 0
  const rows = value.map((row) => ({
    number: isHeading(row) ? null : ++number,
    savedIndex: row.trim() ? savedIndex++ : null,
  }))
  const lines = splitIngredientLines(bulk ?? '')
  return (
    <section
      ref={sectionRef}
      className="space-y-3"
      aria-label={kind === 'ingredients' ? 'Ingredients' : 'Preparation instructions'}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="draft-label">
          {kind === 'ingredients' ? 'Ingredients' : 'Preparation instructions'} (
          {value.filter((row) => row.trim() && !isHeading(row)).length})
        </h3>
        <button
          type="button"
          className="btn-ghost inline-flex items-center gap-1"
          onClick={() => {
            focusRow.current = value.length
            setIds([...ids, `${id}-${nextId.current++}`])
            onChange([...value, ''])
          }}
        >
          <Plus size={14} />
          Add {kind === 'ingredients' ? 'ingredient' : 'step'}
        </button>
      </div>
      <p className="draft-help">
        {kind === 'ingredients'
          ? 'One ingredient per row. Keep quantities and units. Supported group labels, such as For the glaze:, stay in order.'
          : 'One complete step per row. Keep alternative method labels with their action. The publication preview checks for unsupported line breaks or short steps.'}
      </p>
      {errors.length > 0 && (
        <p id={errorId} className="text-red-400 text-sm font-body">
          {errors.map((issue) => issue.message).join(' ')}
        </p>
      )}
      {value.map((row, index) => {
        const rowError = errors.some(
          (issue) => issue.rowIndex === undefined || issue.rowIndex === rows[index].savedIndex,
        )
          ? errorId
          : undefined
        return (
          <div key={ids[index]} data-recipe-row className="flex items-start gap-2">
            {kind === 'instructions' && !!rows[index].number && (
              <span className="min-h-11 flex items-center text-muted font-body text-sm">{rows[index].number}.</span>
            )}
            <div className="flex-1 min-w-0">
              {!rows[index].number && (
                <p className="draft-help">
                  {kind === 'ingredients'
                    ? 'Section heading'
                    : 'Heading only. Combine it with the action before publishing.'}
                </p>
              )}
              {kind === 'instructions' ? (
                <StepInput
                  errorId={rowError}
                  value={row}
                  label={`${label} ${index + 1}`}
                  onChange={(text) => onChange(value.map((entry, i) => (i === index ? text : entry)))}
                />
              ) : (
                <input
                  aria-invalid={Boolean(rowError)}
                  aria-describedby={rowError}
                  aria-label={`${label} ${index + 1}`}
                  placeholder={`${label} ${index + 1}`}
                  value={row}
                  onChange={(event) => onChange(value.map((entry, i) => (i === index ? event.target.value : entry)))}
                  className="input-field"
                />
              )}
            </div>
            <button
              type="button"
              aria-label={`Remove ${label.toLowerCase()} ${index + 1}`}
              className="min-h-11 min-w-11 flex items-center justify-center text-muted hover:text-cream"
              onClick={() => {
                setRemoved(row.trim() ? { value: row, index, id: ids[index] } : null)
                focusRow.current = index
                setIds(ids.filter((_, i) => i !== index))
                onChange(value.filter((_, i) => i !== index))
              }}
            >
              <Minus size={16} />
            </button>
          </div>
        )
      })}
      {removed && (
        <div className="draft-help">
          Row removed.{' '}
          <button
            type="button"
            className="underline min-h-11"
            onClick={() => {
              focusRow.current = removed.index
              const rows = [...value]
              rows.splice(removed.index, 0, removed.value)
              const restoredIds = [...ids]
              restoredIds.splice(removed.index, 0, removed.id)
              setIds(restoredIds)
              onChange(rows)
              setRemoved(null)
            }}
          >
            Undo removal
          </button>
        </div>
      )}
      {kind === 'ingredients' && (
        <>
          <button
            type="button"
            className="text-amber underline min-h-11 text-sm font-body"
            onClick={() => setBulk(bulk === null ? '' : null)}
          >
            Paste ingredient lines…
          </button>
          {bulk !== null && (
            <div className="bg-card border border-border rounded-xl p-4 space-y-3">
              <label className="draft-label" htmlFor={`${id}-bulk`}>
                Paste ingredient lines
              </label>
              <textarea
                id={`${id}-bulk`}
                value={bulk}
                onChange={(event) => {
                  if (!bulk && event.target.value) onChange(value)
                  setBulk(event.target.value)
                }}
                className="input-field"
                rows={5}
              />
              <p className="draft-help">
                Preview: {lines.length} rows;{' '}
                {bulk
                  ? bulk
                      .replace(/\r\n?/g, '\n')
                      .split('\n')
                      .filter((line) => !line.trim()).length
                  : 0}{' '}
                blank lines omitted. Duplicates and text are preserved.
              </p>
              <ol className="draft-help list-decimal pl-5">
                {lines.map((line, i) => (
                  <li key={i}>{line}</li>
                ))}
              </ol>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  className="btn-primary"
                  disabled={!lines.length}
                  onClick={() => {
                    const addedIds = lines.map(() => `${id}-${nextId.current++}`)
                    setIds([...ids, ...addedIds])
                    setBulkUndo(new Set(addedIds))
                    onChange([...value, ...lines])
                    setBulk(null)
                  }}
                >
                  Append ingredient rows
                </button>
                <button type="button" className="btn-ghost" onClick={() => setBulk(null)}>
                  Cancel paste
                </button>
              </div>
            </div>
          )}
          {bulkUndo && (
            <button
              type="button"
              className="draft-help underline min-h-11"
              onClick={() => {
                const retained = value.filter((_, index) => !bulkUndo.has(ids[index]))
                setIds(ids.filter((rowId) => !bulkUndo.has(rowId)))
                onChange(retained)
                setBulkUndo(null)
              }}
            >
              Undo appended ingredients
            </button>
          )}
        </>
      )}
    </section>
  )
}

export default function RecipeDraftFields({
  value,
  onChange,
  errors,
  disabled,
  methods,
  methodsNeedReview,
  showCookNotes,
}: {
  value: DraftFields
  onChange: (next: DraftFields) => void
  errors: readonly DraftIssue[]
  disabled: boolean
  methods: CookingMethodPickerProps
  methodsNeedReview: boolean
  showCookNotes?: boolean
}) {
  const id = useId()
  const [previewImage, setPreviewImage] = useState('')
  const [failedImage, setFailedImage] = useState('')
  const cookNotesError = errors.find((issue) => issue.field === 'cookNotes')
  const field = (
    name: Exclude<keyof DraftFields, 'ingredients' | 'instructions'>,
    label: string,
    placeholder?: string,
  ) => {
    const issues = errors.filter((issue) => issue.field === name)
    return (
      <div className="min-w-0">
        <label htmlFor={`${id}-${name}`} className="draft-label mb-2 block">
          {label}
        </label>
        <input
          id={`${id}-${name}`}
          value={value[name]}
          onChange={(event) => onChange({ ...value, [name]: event.target.value })}
          className="input-field"
          placeholder={placeholder}
          aria-invalid={issues.length > 0}
          aria-describedby={issues.length ? `${id}-${name}-error` : undefined}
        />
        {issues.length > 0 && (
          <p id={`${id}-${name}-error`} className="text-red-400 text-sm mt-1">
            {issues.map((issue) => issue.message).join(' ')}
          </p>
        )}
      </div>
    )
  }
  return (
    <fieldset disabled={disabled} className="recipe-draft-fields space-y-6 min-w-0">
      {field('title', 'Title *')}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <div>
          <label htmlFor={`${id}-category`} className="draft-label block mb-2">
            Category · required to publish
          </label>
          <select
            id={`${id}-category`}
            value={value.category}
            onChange={(event) => onChange({ ...value, category: event.target.value })}
            className="input-field"
            aria-invalid={errors.some((issue) => issue.field === 'category')}
            aria-describedby={errors.some((issue) => issue.field === 'category') ? `${id}-category-error` : undefined}
          >
            <option value="">Select category</option>
            {value.category && !isRecipeCategory(value.category) && (
              <option value={value.category}>Legacy / unresolved: {value.category}</option>
            )}
            {RECIPE_CATEGORIES.map((category) => (
              <option key={category} value={category}>
                {category}
              </option>
            ))}
          </select>
          {errors.some((issue) => issue.field === 'category') && (
            <p id={`${id}-category-error`} className="text-red-400 text-sm mt-1">
              Choose a canonical category before publishing this recipe.
            </p>
          )}
        </div>
        {field('cuisine', 'Cuisine', 'e.g. italian')}
      </div>
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        {field('prepTime', 'Prep time', '15 min')}
        {field('cookTime', 'Cook time', '30 min')}
        {field('servings', 'Servings', '4')}
      </div>
      <p className="draft-help">
        Leave unknown times and servings blank. If only total time is reported, include it in Description / source
        notes; do not invent a prep/cook breakdown.
      </p>
      <RecipeRows
        errors={errors.filter((issue) => issue.field === 'ingredients')}
        kind="ingredients"
        value={value.ingredients}
        onChange={(ingredients) => onChange({ ...value, ingredients })}
      />
      <RecipeRows
        errors={errors.filter((issue) => issue.field === 'instructions')}
        kind="instructions"
        value={value.instructions}
        onChange={(instructions) => onChange({ ...value, instructions })}
      />
      {showCookNotes && (
        <div>
          <label htmlFor={`${id}-cook-notes`} className="draft-label block mb-2">
            Cook Notes
          </label>
          <p className="draft-help mb-2">These tips will be shared with the recipe when you publish.</p>
          <textarea
            id={`${id}-cook-notes`}
            value={value.cookNotes ?? ''}
            onChange={(event) => onChange({ ...value, cookNotes: event.target.value })}
            className="input-field resize-y"
            rows={4}
            aria-invalid={Boolean(cookNotesError)}
            aria-describedby={cookNotesError ? `${id}-cook-notes-error` : undefined}
          />
          {cookNotesError && (
            <p id={`${id}-cook-notes-error`} className="text-red-400 text-sm">
              {cookNotesError.message}
            </p>
          )}
        </div>
      )}
      <section className="border border-border bg-card rounded-xl p-4 space-y-2">
        <CookingMethodPicker {...methods} disabled={disabled} />
        <p className="draft-help">
          Suggestions come from your instruction rows. Keep the methods you use, or confirm no methods.
        </p>
        <button type="button" className="btn-ghost" onClick={() => methods.onChange([...methods.value])}>
          Confirm current choices
        </button>
        {methodsNeedReview && (
          <p role="status" className="text-amber text-sm font-body">
            Instructions changed. Review your selected cooking methods before publishing.
          </p>
        )}
      </section>
      <div>
        <label htmlFor={`${id}-description`} className="draft-label block mb-2">
          Description / source notes
        </label>
        <textarea
          id={`${id}-description`}
          aria-invalid={errors.some((issue) => issue.field === 'description')}
          aria-describedby={
            errors.some((issue) => issue.field === 'description') ? `${id}-description-error` : undefined
          }
          value={value.description}
          onChange={(event) => onChange({ ...value, description: event.target.value })}
          className="input-field"
          rows={4}
        />
        {errors.some((issue) => issue.field === 'description') && (
          <p id={`${id}-description-error`} className="text-red-400 text-sm">
            {errors
              .filter((issue) => issue.field === 'description')
              .map((issue) => issue.message)
              .join(' ')}
          </p>
        )}
        <p className="draft-help mt-2">
          Include author, cookbook and page here. Use a single paragraph and check the publication preview. Example:
          Recipe credit: Jo Lane, Family Notebook, page 18. Reported total: 75 minutes; prep/cook breakdown unavailable.
        </p>
      </div>
      {field('sourceURL', 'Original source URL', 'https://…')}
      <p className="draft-help">Optional attribution only. This address will not be fetched or parsed.</p>
      {field('imageURL', 'Image URL', 'https://…')}
      <button
        type="button"
        disabled={!value.imageURL || !isSafeDraftUrl(value.imageURL)}
        className="btn-ghost"
        onClick={() => {
          setFailedImage('')
          setPreviewImage(value.imageURL)
        }}
      >
        Preview image
      </button>
      {previewImage && previewImage === value.imageURL && (
        <img
          src={previewImage}
          alt="Recipe image preview"
          className="w-full aspect-video object-cover rounded-xl"
          onError={() => {
            setFailedImage(previewImage)
            setPreviewImage('')
          }}
        />
      )}
      {failedImage && failedImage === value.imageURL && (
        <p role="status" className="draft-help">
          Image unavailable. Check the address or continue without a photo.
        </p>
      )}
    </fieldset>
  )
}

export function RecipePublicationPreview({
  content,
  issues,
  cookNotes,
}: {
  content: string
  issues: readonly RoundTripIssue[]
  cookNotes?: string
}) {
  const parsed = parseRecipeContent(content)
  const hasCookNotes = Boolean(cookNotes?.trim())
  return (
    <details className="draft-preview">
      <summary className="min-h-11 cursor-pointer text-amber">
        Publication preview{hasCookNotes ? ' · includes Cook Notes' : ''}
        {issues.length ? ' · changes required before publishing' : ''}
      </summary>
      {issues.length > 0 && (
        <div className="space-y-2 text-amber my-3">
          <p>
            Your exact rows can be saved in the queue. Publication is blocked until the displayed content matches.
            Revise the flagged rows. Keep alternative headings with their action and move storage notes into the
            description.
          </p>
          <ul className="list-disc pl-5">
            {issues.map((issue, index) => (
              <li key={index} className="break-words whitespace-pre-wrap">
                {issue.field}
                {issue.rowIndex !== undefined ? ` row ${issue.rowIndex + 1}` : ''}: “{issue.before}” changes or
                disappears.
              </li>
            ))}
          </ul>
        </div>
      )}
      {parsed.description &&
        !parsed.instructions.includes(parsed.description) &&
        !parsed.ingredients.includes(parsed.description) && (
          <p className="text-muted whitespace-pre-wrap my-3">{parsed.description}</p>
        )}
      <h4 className="draft-label">Published ingredients</h4>
      <ul className="list-disc pl-5 text-muted">
        {parsed.ingredients.map((line, i) => (
          <li key={i} className={isIngredientSubheader(line) ? 'draft-heading' : undefined}>
            {line}
          </li>
        ))}
      </ul>
      <h4 className="draft-label mt-3">Published instructions</h4>
      <ol className="draft-steps">
        {parsed.instructions.map((line, i) => (
          <li key={i} className={/^.{1,60}:$/.test(line.trim()) ? 'draft-heading' : undefined}>
            {line}
          </li>
        ))}
      </ol>
      {hasCookNotes && (
        <>
          <h4 className="draft-label mt-3">Cook Notes</h4>
          <p className="text-muted whitespace-pre-wrap break-words">{cookNotes}</p>
        </>
      )}
    </details>
  )
}
