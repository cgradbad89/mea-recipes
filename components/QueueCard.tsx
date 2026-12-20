'use client'

import { useId, useLayoutEffect, useRef, useState } from 'react'
import { useAuth } from '@/lib/AuthContext'
import {
  deleteFromQueue,
  removeQueuedComments,
  updateQueueItem,
  buildRecipeContent,
  publishQueuedRecipe,
  QueuedRecipe,
} from '@/lib/queue'
import {
  computeAndStoreNutrition,
  prepareCookingStepIngredientMap,
  triggerCookingModeMappingGeneration,
} from '@/lib/recipes'
import { isIngredientSubheader } from '@/lib/recipeContent'
import { slugify } from '@/lib/utils'
import { Loader2, Trash2, Check, ExternalLink, Edit3, X, Save } from 'lucide-react'
import RecipeImage from '@/components/RecipeImage'
import { isRecipeCategory, type RecipeCategory } from '@/lib/recipeCategories'
import { readCookingMethods } from '@/lib/cookingMethods'
import PrivateComments from './PrivateComments'
import { CookingMethodPicker, useCookingMethodDraft } from './CookingMethodPicker'
import RecipeDraftFields, { RecipePublicationPreview } from './RecipeDraftFields'
import {
  isSafeDraftUrl,
  inspectRecipeRoundTrip,
  validateManualDraft,
  type DraftFields,
  type DraftIssue,
} from '@/lib/recipeDraftValidation'
import { formatRecipeServings, numericServings } from '@/lib/recipeServings'

export function QueueCard({
  item,
  uid,
  onCommitted,
  onPublish,
  onDiscard,
}: {
  item: QueuedRecipe
  uid: string
  onCommitted?: () => void
  onPublish: (id: string) => void
  onDiscard: (id: string) => void
}) {
  const regionId = useId()
  const card = useRef<HTMLElement>(null)
  const [expanded, setExpanded] = useState(false)
  const [discarding, setDiscarding] = useState(false)
  const [removingComments, setRemovingComments] = useState(false)
  const [commentsRemoved, setCommentsRemoved] = useState(false)
  const discardButton = useRef<HTMLButtonElement>(null)
  const [saved, setSaved] = useState(false)
  const [editing, setEditing] = useState(false)
  const [confirmDiscard, setConfirmDiscard] = useState(false)
  const wasConfirming = useRef(false)
  const [draft, setDraft] = useState<DraftFields>({
    title: item.title,
    cuisine: item.cuisine,
    category: item.category,
    ingredients: item.ingredients || [],
    instructions: item.instructions || [],
    imageURL: item.imageURL || '',
    sourceURL: item.sourceURL || '',
    description: item.description || '',
    servings: item.servings || '',
    ...(item.cookNotes !== undefined ? { cookNotes: item.cookNotes } : {}),
    prepTime: item.prepTime || '',
    cookTime: item.cookTime || '',
  })
  const editSnapshot = useRef(draft)
  const { title, cuisine, category, imageURL } = draft
  const methods = useCookingMethodDraft(draft.instructions, readCookingMethods(item.cookingMethods))
  const canceling = useRef(false)
  const previousMethods = useRef(methods.confirmed)
  const [issues, setIssues] = useState<DraftIssue[]>([])
  const actionLock = useRef(false)
  const currentOwner = useRef<string | undefined>(uid)
  const serialize = (value: DraftFields) => buildRecipeContent({ ...value, status: 'pending' })
  const servings = numericServings(draft.servings)
  const content = expanded
    ? serialize({ ...draft, servings: servings === undefined ? draft.servings : formatRecipeServings(servings) })
    : ''
  const roundTrip = expanded ? inspectRecipeRoundTrip(draft, serialize) : []
  // null = idle, 'saving' = writing recipe doc, 'nutrition' = computing nutrition
  const [publishStage, setPublishStage] = useState<null | 'saving' | 'nutrition'>(null)
  const publishing = publishStage !== null
  const [saving, setSaving] = useState(false)
  const [editError, setEditError] = useState('')
  const [publishError, setPublishError] = useState('')
  const [publishedRecipeId, setPublishedRecipeId] = useState(item.publishedRecipeId || null)
  const { user } = useAuth()
  const committed = item.status === 'published' || Boolean(publishedRecipeId)
  const busy = publishing || saving || discarding || removingComments
  const owner = user?.uid === uid
  useLayoutEffect(() => {
    currentOwner.current = user?.uid
    return () => {
      currentOwner.current = undefined
    }
  }, [user?.uid])
  useLayoutEffect(() => {
    if (!expanded || editing) return
    const preview = card.current?.querySelector('details')
    if (preview) preview.open = true
    card.current?.querySelector<HTMLElement>('.queue-row')?.scrollIntoView?.({ block: 'start' })
  }, [expanded, editing])
  // Restore confirmation against the original instructions after the canceled edit renders.
  useLayoutEffect(() => {
    if (canceling.current) {
      canceling.current = false
      if (previousMethods.current === undefined) methods.clearConfirmation()
      else methods.picker.onChange(previousMethods.current)
    }
  }, [methods])
  useLayoutEffect(() => {
    if (wasConfirming.current && !confirmDiscard) discardButton.current?.focus()
    else if (editing) card.current?.querySelector<HTMLElement>('.recipe-draft-fields input')?.focus()
    else if (confirmDiscard) card.current?.querySelector<HTMLButtonElement>('.queue-confirm button')?.focus()
    else if (expanded) card.current?.querySelector<HTMLButtonElement>('.queue-toggle')?.focus({ preventScroll: true })
    wasConfirming.current = confirmDiscard
  }, [editing, confirmDiscard, expanded])
  useLayoutEffect(() => {
    if (issues.length && editing) {
      const invalid = card.current?.querySelector<HTMLElement>('[aria-invalid="true"]')
      ;(invalid ?? card.current?.querySelector<HTMLElement>('[role="alert"]'))?.focus()
    } else if (publishError || editError) card.current?.querySelector<HTMLElement>('[role="alert"]')?.focus()
  }, [issues, editing, publishError, editError])

  const handleSaveEdit = async () => {
    if (actionLock.current || busy) return
    if (!user || user.uid !== uid) {
      setEditError('Sign in again with the original account to save this draft.')
      return
    }
    // Validate changed fields without imposing new manual minima on untouched
    // historical/imported drafts. Unsupported round trips may still be staged.
    const validation = validateManualDraft(draft, 'queue')
    const editedIssues = validation.errors.filter(
      (issue) => JSON.stringify(draft[issue.field]) !== JSON.stringify(editSnapshot.current[issue.field]),
    )
    setIssues(editedIssues)
    if (editedIssues.length) {
      setEditError('Correct the highlighted fields before saving your changes.')
      return
    }
    if (methods.needsReview) {
      setEditError('Confirm your cooking methods after changing instructions.')
      return
    }
    actionLock.current = true
    setSaving(true)
    setEditError('')
    try {
      const { cookNotes, ...editedDraft } = draft
      await updateQueueItem(uid, item.id!, {
        ...editedDraft,
        servings: validation.value.servings,
        ...(cookNotes !== editSnapshot.current.cookNotes ? { cookNotes } : {}),
        suggestedCookingMethods: methods.picker.suggestions,
        ...(methods.confirmed !== undefined ? { cookingMethods: methods.confirmed } : {}),
      })
      if (currentOwner.current !== uid) return
      setSaved(true)
      setDraft((current) => ({ ...current, servings: validation.value.servings }))
      setEditing(false)
    } catch (error) {
      setEditError(error instanceof Error ? error.message : 'Couldn’t save your changes. Please try again.')
    } finally {
      setSaving(false)
      actionLock.current = false
    }
  }

  const handlePublish = async () => {
    if (actionLock.current || busy || (!expanded && !committed)) return
    setPublishError('')
    if (!user || user.uid !== uid) {
      setPublishError('Sign in again before publishing this recipe.')
      return
    }
    if (!committed) {
      if (methods.needsReview) {
        setPublishError('Confirm your cooking methods before publishing.')
        return
      }
      const validation = validateManualDraft(draft, 'publish')
      setIssues(validation.errors)
      if (!isRecipeCategory(category)) {
        setPublishError('Choose a canonical category before publishing this recipe.')
        return
      }
      if (validation.errors.length) {
        setPublishError(validation.errors.map((issue) => `${issue.field}: ${issue.message}`).join(' '))
        return
      }
      if (content.length > 64_000) {
        setPublishError('Serialized content exceeds 64,000 characters. Shorten the draft before publishing.')
        return
      }
      if (roundTrip.length) {
        setPublishError(
          'Publication would change or discard recipe content. Edit the flagged rows and check the publication preview. Your draft remains in the queue.',
        )
        return
      }
    }
    actionLock.current = true
    setPublishStage('saving')
    try {
      if (committed) {
        await finishCleanup()
        return
      }
      const updatedItem: QueuedRecipe = { ...item, ...draft }
      const token = await user.getIdToken()
      if (currentOwner.current !== uid) throw new Error('Sign in again with the original account.')
      const cookingStepIngredientMap = await prepareCookingStepIngredientMap(content, token)
      if (currentOwner.current !== uid) throw new Error('Sign in again with the original account.')
      const publication = await publishQueuedRecipe(
        uid,
        item.id!,
        {
          recipeID: slugify(title),
          title: title.trim(),
          content,
          ...(draft.cookNotes !== undefined ? { cookNotes: draft.cookNotes } : {}),
          category: category as RecipeCategory,
          cuisine: cuisine.toLowerCase(),
          imageURL,
          sourceURL: draft.sourceURL || '',
          sourceFile: slugify(title) + '.json',
          labels: 'Recipes',
          cookingMethods: methods.picker.value,
          hasImage: imageURL ? 'true' : 'false',
          created: new Date().toString(),
          modified: new Date().toString(),
          ...(servings !== undefined ? { servings } : {}),
          ...(updatedItem.prepTime ? { prepTime: updatedItem.prepTime } : {}),
          ...(updatedItem.cookTime ? { cookTime: updatedItem.cookTime } : {}),
          ...(cookingStepIngredientMap ? { cookingStepIngredientMap } : {}),
          ...(updatedItem.sourceNutrition
            ? {
                nutrition: updatedItem.sourceNutrition,
                nutritionStatus: 'computed' as const,
              }
            : {}),
        },
        uid,
      )
      if (currentOwner.current !== uid) return
      const recipeId = publication.recipeId
      setPublishedRecipeId(recipeId)
      // Auto-nutrition + Cooking Mode mapping generation: both run concurrently
      // as independent, timeout-guarded, never-throwing post-save enrichments —
      // neither blocks publishing, and neither's failure affects the other
      // (Implementation 6, Phase 6/7). computeAndStoreNutrition and
      // triggerCookingModeMappingGeneration each flag/log their own failure
      // instead of throwing, so this Promise.allSettled never rejects.
      if (publication.created) {
        onCommitted?.()
        if (!updatedItem.sourceNutrition) setPublishStage('nutrition')
        await Promise.allSettled([
          ...(updatedItem.sourceNutrition ? [] : [computeAndStoreNutrition(recipeId, token)]),
          triggerCookingModeMappingGeneration(recipeId, token),
        ])
      }
      if (currentOwner.current === uid) await finishCleanup()
    } catch (err) {
      setPublishError(
        err instanceof Error
          ? `Couldn’t publish this recipe: ${err.message}`
          : 'Couldn’t publish this recipe — try again.',
      )
      setPublishStage(null)
    } finally {
      actionLock.current = false
    }
  }

  async function finishCleanup() {
    try {
      await deleteFromQueue(uid, item.id!)
    } catch {
      setPublishError(
        'The recipe is published, but removing it from the queue failed. Retry cleanup to remove only the queue entry.',
      )
      setPublishStage(null)
      return
    }
    if (currentOwner.current === uid) onPublish(item.id!)
  }

  async function discard() {
    if (!owner || committed || busy || actionLock.current) return
    actionLock.current = true
    setDiscarding(true)
    try {
      await onDiscard(item.id!)
    } finally {
      setDiscarding(false)
      setConfirmDiscard(false)
      actionLock.current = false
    }
  }

  function edit() {
    editSnapshot.current = draft
    previousMethods.current = methods.confirmed
    setEditError('')
    setPublishError('')
    setSaved(false)
    setEditing(true)
  }

  function cancel() {
    setDraft(editSnapshot.current)
    canceling.current = true
    setIssues([])
    setEditError('')
    setEditing(false)
  }

  if (!owner) return null
  return (
    <article ref={card} className="queue-card" aria-labelledby={regionId + '-title'} aria-busy={busy}>
      <div className="queue-row">
        <RecipeImage src={imageURL} alt="" category={category} className="queue-photo" />
        <div>
          <h2 id={regionId + '-title'}>{title || 'Untitled recipe'}</h2>
          <p>{committed ? 'Published · Queue cleanup pending' : 'Private draft'}</p>
        </div>
        {!committed && (
          <>
            <button
              className="queue-toggle"
              aria-expanded={expanded}
              aria-controls={regionId}
              disabled={busy || editing || confirmDiscard}
              onClick={() => setExpanded(!expanded)}
            >
              {expanded ? 'Close' : 'Review'}
            </button>
            <button
              ref={discardButton}
              className="queue-trash"
              disabled={busy || editing || confirmDiscard}
              aria-label="Discard draft"
              onClick={() => setConfirmDiscard(true)}
            >
              <Trash2 size={18} />
            </button>
          </>
        )}
      </div>
      {confirmDiscard && (
        <div className="queue-confirm">
          <p>Discard this private draft? This can’t be undone.</p>
          <button className="btn-ghost" disabled={busy} onClick={() => setConfirmDiscard(false)}>
            Cancel
          </button>
          <button className="queue-danger" disabled={busy} onClick={discard}>
            {discarding ? 'Discarding…' : 'Discard draft'}
          </button>
        </div>
      )}
      <div id={regionId} hidden={!expanded && !committed} inert={confirmDiscard || undefined}>
        {!committed && expanded && (
          <div className="queue-review">
            {editing ? (
              <>
                <RecipeDraftFields
                  value={draft}
                  onChange={setDraft}
                  errors={issues}
                  disabled={saving}
                  methods={methods.picker}
                  methodsNeedReview={methods.needsReview}
                  showCookNotes
                />
                {editError && (
                  <p tabIndex={-1} role="alert">
                    {editError}
                  </p>
                )}
              </>
            ) : (
              <>
                {saved && <p role="status">Draft saved. It’s still private.</p>}
                <div className="queue-facts">
                  {category && <span>{isRecipeCategory(category) ? category : `Unresolved: ${category}`}</span>}
                  {cuisine && <span>{cuisine}</span>}
                  {draft.prepTime && <span>Prep {draft.prepTime}</span>}
                  {draft.cookTime && <span>Cook {draft.cookTime}</span>}
                  {draft.servings && <span>Serves {servings ?? draft.servings}</span>}
                </div>
                {draft.sourceURL &&
                  (isSafeDraftUrl(draft.sourceURL) ? (
                    <a className="queue-source" href={draft.sourceURL} target="_blank" rel="noopener noreferrer">
                      <ExternalLink size={16} />
                      {draft.sourceURL}
                    </a>
                  ) : (
                    <p>Check the original source URL in Edit.</p>
                  ))}
                <p>
                  {item.sourceNutrition
                    ? 'Publisher nutrition will be used.'
                    : 'No complete source nutrition. The app will try to estimate it after publication.'}
                </p>
                <p>
                  Ingredients ({draft.ingredients.filter((row) => !isIngredientSubheader(row) && row.trim()).length})
                </p>
              </>
            )}
            <RecipePublicationPreview content={content} issues={roundTrip} cookNotes={draft.cookNotes} />
            {!editing && (
              <div>
                <CookingMethodPicker {...methods.picker} disabled={busy} />
                {methods.needsReview && (
                  <button
                    className="btn-ghost"
                    disabled={busy}
                    onClick={() => methods.picker.onChange([...methods.picker.value])}
                  >
                    Confirm current choices
                  </button>
                )}
              </div>
            )}
            {!commentsRemoved && !!item.topComments?.length && (
              <fieldset disabled={busy}>
                <PrivateComments
                  comments={item.topComments}
                  onDelete={async () => {
                    setRemovingComments(true)
                    try {
                      await removeQueuedComments(uid, item.id!)
                      setCommentsRemoved(true)
                    } finally {
                      setRemovingComments(false)
                    }
                  }}
                />
              </fieldset>
            )}
            {!editing && (
              <p>
                Publishing adds this recipe and its Cook Notes to the shared collection. Source comments stay private.
              </p>
            )}
          </div>
        )}
        {publishError && (
          <p tabIndex={-1} role="alert">
            {publishError}
          </p>
        )}
        <div className="draft-actions">
          {editing ? (
            <>
              <button disabled={busy} onClick={cancel}>
                <X size={16} />
                Cancel
              </button>
              <button className="btn-primary" disabled={busy} onClick={handleSaveEdit}>
                <Save size={16} />
                {saving ? 'Saving…' : 'Save draft'}
              </button>
            </>
          ) : (
            <>
              {!committed && (
                <button aria-label="Edit queued recipe" disabled={busy} onClick={edit}>
                  <Edit3 size={16} />
                  Edit
                </button>
              )}
              <button className="btn-primary" onClick={handlePublish} disabled={busy}>
                {publishing ? <Loader2 size={16} className="animate-spin" /> : <Check size={16} />}
                {publishStage === 'nutrition'
                  ? 'Calculating nutrition…'
                  : publishing
                    ? committed
                      ? 'Finishing…'
                      : 'Publishing…'
                    : committed
                      ? 'Retry cleanup'
                      : 'Publish to collection'}
              </button>
            </>
          )}
        </div>
      </div>
    </article>
  )
}
