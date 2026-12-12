'use client'

import { useEffect, useRef, useState } from 'react'
import { useAuth } from '@/lib/AuthContext'
import { deleteFromQueue, removeQueuedComments, updateQueueItem, buildRecipeContent, publishQueuedRecipe, QueuedRecipe } from '@/lib/queue'
import { computeAndStoreNutrition, prepareCookingStepIngredientMap, triggerCookingModeMappingGeneration } from '@/lib/recipes'
import { slugify } from '@/lib/utils'
import { Loader2, Trash2, Check, ExternalLink, Edit3, X, Save } from 'lucide-react'
import RecipeImage from '@/components/RecipeImage'
import { isRecipeCategory, type RecipeCategory } from '@/lib/recipeCategories'
import { readCookingMethods } from '@/lib/cookingMethods'
import PrivateComments from './PrivateComments'
import { CookingMethodPicker, useCookingMethodDraft } from './CookingMethodPicker'
import RecipeDraftFields, { RecipePublicationPreview } from './RecipeDraftFields'
import { inspectRecipeRoundTrip, validateManualDraft, type DraftFields, type DraftIssue } from '@/lib/recipeDraftValidation'
import { formatRecipeServings, numericServings } from '@/lib/recipeServings'

export function QueueCard({
  item, uid, onCommitted, onPublish, onDiscard
}: {
  item: QueuedRecipe
  uid: string
  onCommitted?: () => void
  onPublish: (id: string) => void
  onDiscard: (id: string) => void
}) {
  const [editing, setEditing] = useState(false)
  const [confirmDiscard, setConfirmDiscard] = useState(false)
  const [draft, setDraft] = useState<DraftFields>({
    title: item.title, cuisine: item.cuisine, category: item.category,
    ingredients: item.ingredients || [], instructions: item.instructions || [],
    imageURL: item.imageURL || '', sourceURL: item.sourceURL || '',
    description: item.description || '', servings: item.servings || '',
    ...(item.cookNotes !== undefined ? { cookNotes: item.cookNotes } : {}),
    prepTime: item.prepTime || '', cookTime: item.cookTime || '',
  })
  const editSnapshot = useRef(draft)
  const { title, cuisine, category, imageURL } = draft
  const methods = useCookingMethodDraft(draft.instructions, readCookingMethods(item.cookingMethods))
  const [issues, setIssues] = useState<DraftIssue[]>([])
  const actionLock = useRef(false)
  const currentOwner = useRef<string | undefined>(uid)
  const serialize = (value: DraftFields) => buildRecipeContent({ ...value, status: 'pending' })
  const servings = numericServings(draft.servings)
  const content = serialize({ ...draft, servings: servings === undefined ? draft.servings : formatRecipeServings(servings) })
  const roundTrip = inspectRecipeRoundTrip(draft, serialize)
  // null = idle, 'saving' = writing recipe doc, 'nutrition' = computing nutrition
  const [publishStage, setPublishStage] = useState<null | 'saving' | 'nutrition'>(null)
  const publishing = publishStage !== null
  const [saving, setSaving] = useState(false)
  const [editError, setEditError] = useState('')
  const [publishError, setPublishError] = useState('')
  const [publishedRecipeId, setPublishedRecipeId] = useState(item.publishedRecipeId || null)
  const { user } = useAuth()
  useEffect(() => { currentOwner.current = user?.uid }, [user?.uid])
  const methodPicker = <div className="my-3">
    <CookingMethodPicker {...methods.picker} disabled={saving || publishing} />
    {methods.needsReview && <p role="status" className="text-amber text-sm font-body">
      Instructions changed. Review your selected cooking methods before publishing.
    </p>}
  </div>

  const handleSaveEdit = async () => {
    if (actionLock.current) return
    if (!user || user.uid !== uid) { setEditError('Sign in again with the original account to save this draft.'); return }
    // Validate changed fields without imposing new manual minima on untouched
    // historical/imported drafts. Unsupported round trips may still be staged.
    const validation = validateManualDraft(draft, 'queue')
    const editedIssues = validation.errors.filter(issue =>
      JSON.stringify(draft[issue.field]) !== JSON.stringify(editSnapshot.current[issue.field]))
    setIssues(editedIssues)
    if (editedIssues.length) { setEditError('Correct the highlighted fields before saving your changes.'); return }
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
      setDraft(current => ({ ...current, servings: validation.value.servings }))
      setEditing(false)
    } catch (error) {
      setEditError(error instanceof Error ? error.message : 'Couldn’t save your changes. Please try again.')
    } finally {
      setSaving(false)
      actionLock.current = false
    }
  }

  const handlePublish = async () => {
    if (actionLock.current) return
    setPublishError('')
    const alreadyPublished = item.status === 'published' || Boolean(publishedRecipeId)
    if (!user || user.uid !== uid) {
      setPublishError('Sign in again before publishing this recipe.')
      return
    }
    if (!alreadyPublished) {
      const validation = validateManualDraft(draft, 'publish')
      setIssues(validation.errors)
      if (!isRecipeCategory(category)) { setPublishError('Choose a canonical category before publishing this recipe.'); return }
      if (validation.errors.length) { setPublishError(validation.errors.map(issue => `${issue.field}: ${issue.message}`).join(' ')); return }
      if (content.length > 64_000) { setPublishError('Serialized content exceeds 64,000 characters. Shorten the draft before publishing.'); return }
      if (roundTrip.length) { setPublishError('Publication would change or discard recipe content. Edit the flagged rows and check the publication preview. Your draft remains in the queue.'); return }
    }
    actionLock.current = true
    setPublishStage('saving')
    try {
      const updatedItem: QueuedRecipe = { ...item, ...draft }
      const token = await user.getIdToken()
      if (currentOwner.current !== uid) throw new Error('Sign in again with the original account.')
      const cookingStepIngredientMap = alreadyPublished
        ? undefined
        : await prepareCookingStepIngredientMap(content, token)
      if (currentOwner.current !== uid) throw new Error('Sign in again with the original account.')
      const publication = await publishQueuedRecipe(uid, item.id!, {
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
        ...(updatedItem.sourceNutrition ? {
          nutrition: updatedItem.sourceNutrition,
          nutritionStatus: 'computed' as const,
        } : {}),
      }, uid)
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
      try {
        await deleteFromQueue(uid, item.id!)
      } catch {
        setPublishError('The recipe is published, but removing it from the queue failed. Retry to finish cleanup; the recipe will not be published again.')
        setPublishStage(null)
        return
      }
      onPublish(item.id!)
    } catch (err) {
      setPublishError(err instanceof Error ? `Couldn’t publish this recipe: ${err.message}` : 'Couldn’t publish this recipe — try again.')
      setPublishStage(null)
    } finally {
      actionLock.current = false
    }
  }

  return (
    <div className="bg-surface border border-border rounded-2xl overflow-hidden">
      {/* Image */}
      {imageURL && !editing && (
        <div className="aspect-video overflow-hidden bg-card">
          <RecipeImage
            src={imageURL}
            alt={title}
            category={category}
            className="w-full h-full"
            emojiClassName="text-5xl"
          />
        </div>
      )}

      <div className="p-5">
        {editing ? (
          <div className="space-y-3">
            <RecipeDraftFields value={draft} onChange={setDraft} errors={issues} disabled={saving || publishing} methods={methods.picker} methodsNeedReview={methods.needsReview} showCookNotes />
            <RecipePublicationPreview content={content} issues={roundTrip} cookNotes={draft.cookNotes} />
            <div className="flex gap-2 pt-1">
              <button disabled={saving} onClick={() => { setDraft(editSnapshot.current); setEditing(false) }} className="btn-ghost flex items-center gap-1.5 text-xs"><X size={12} />Cancel</button>
              <button onClick={handleSaveEdit} disabled={saving} className="btn-primary flex items-center gap-1.5 text-xs">
                {saving ? <Loader2 size={12} className="animate-spin" /> : <Save size={12} />}Save
              </button>
            </div>
            {editError && <p role="alert" className="text-red-400 text-xs font-body">{editError}</p>}
          </div>
        ) : (
          <>
            <div className="flex items-start justify-between gap-3 mb-3">
              <h3 className="font-display text-2xl text-cream font-light leading-tight">{title}</h3>
              <button disabled={publishing || Boolean(publishedRecipeId) || item.status === 'published'} aria-label="Edit queued recipe" onClick={() => { editSnapshot.current = draft; setEditError(''); setEditing(true) }} className="text-faint hover:text-cream transition-colors shrink-0">
                <Edit3 size={14} />
              </button>
            </div>
            <div className="flex gap-2 mb-3 flex-wrap">
              {cuisine && <span className="tag-amber capitalize">{cuisine}</span>}
              {category && (
                <span className="tag">
                  {isRecipeCategory(category) ? category : `Unresolved: ${category}`}
                </span>
              )}
              {draft.prepTime && <span className="tag">Prep {draft.prepTime}</span>}
              {draft.cookTime && <span className="tag">Cook {draft.cookTime}</span>}
            </div>
            {draft.description && (
              <p className="text-muted text-sm font-body leading-relaxed mb-3 italic">{draft.description}</p>
            )}
            {/* Ingredient preview */}
            {draft.ingredients?.length > 0 && (
              <div className="mb-3">
                <p className="text-faint text-xs font-body uppercase tracking-widest mb-1.5">Ingredients ({draft.ingredients.length})</p>
                <ul className="space-y-1">
                  {draft.ingredients.slice(0, 5).map((ing, i) => (
                    <li key={i} className="text-muted text-xs font-body flex items-start gap-2">
                      <span className="w-1 h-1 rounded-full bg-amber mt-1.5 shrink-0" />
                      {ing}
                    </li>
                  ))}
                  {draft.ingredients.length > 5 && (
                    <li className="text-faint text-xs font-body">+{draft.ingredients.length - 5} more</li>
                  )}
                </ul>
              </div>
            )}
            {draft.sourceURL && (
              <a href={draft.sourceURL} target="_blank" rel="noopener noreferrer"
                className="flex items-center gap-1.5 text-faint text-xs font-body hover:text-amber transition-colors mb-4">
                <ExternalLink size={11} />
                <span className="truncate">{draft.sourceURL}</span>
              </a>
            )}
          </>
        )}

        {!editing && !publishedRecipeId && item.status !== 'published' && <div className="my-3"><RecipePublicationPreview content={content} issues={roundTrip} cookNotes={draft.cookNotes} /></div>}
        {!editing && !publishedRecipeId && item.status !== 'published' && methodPicker}

        {!publishedRecipeId && item.status !== 'published' && user?.uid === uid && !!item.topComments?.length && <PrivateComments comments={item.topComments} onDelete={() => removeQueuedComments(uid, item.id!)} />}
        {/* Actions */}
        {!editing && (
          <div className="pt-2 border-t border-border space-y-2">
            {confirmDiscard && (
              <div className="flex items-center gap-2 bg-red-500/10 border border-red-500/20 rounded-lg px-3 py-2 animate-fade-in">
                <span className="text-red-400 text-xs font-body">Discard this recipe?</span>
                <button onClick={() => onDiscard(item.id!)} className="text-red-400 text-xs font-body font-semibold hover:text-red-300">Yes</button>
                <button onClick={() => setConfirmDiscard(false)} className="text-faint text-xs font-body hover:text-cream">Cancel</button>
              </div>
            )}
            <div className="flex gap-2">
              <button
                disabled={publishing || Boolean(publishedRecipeId) || item.status === 'published'}
                onClick={() => setConfirmDiscard(true)}
                className="btn-ghost flex items-center gap-1.5 text-xs text-faint hover:text-red-400"
              >
                <Trash2 size={12} />Discard
              </button>
              <div className="flex-1" />
              <button
                onClick={handlePublish}
                disabled={publishing}
                className={`flex items-center gap-1.5 text-xs font-body font-semibold px-5 py-2.5 rounded-xl transition-all duration-200 ${
                  publishing
                    ? 'bg-green-600 text-white'
                    : 'bg-amber text-ink hover:bg-amber-glow active:scale-95'
                }`}
              >
                {publishing ? <Loader2 size={12} className="animate-spin" /> : <Check size={12} />}
                {publishStage === 'nutrition' ? 'Calculating nutrition…'
                  : publishStage === 'saving' ? 'Adding…'
                  : publishedRecipeId || item.status === 'published' ? 'Finish publishing'
                  : 'Publish to collection'}
              </button>
            </div>
            {publishError && <p role="alert" className="text-red-400 text-xs font-body">{publishError}</p>}
          </div>
        )}
      </div>
    </div>
  )
}
