'use client'

import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { X, Loader2, Check, Sparkles, ClipboardList } from 'lucide-react'
import { addToQueue, buildRecipeContent } from '@/lib/queue'
import { useAuth } from '@/lib/AuthContext'
import { useRouter } from 'next/navigation'
import { isRecipeCategory } from '@/lib/recipeCategories'
import type { RecipeNutrition } from '@/types/recipe'
import type { AIIngestRecipeDraft } from '@/lib/aiIngestContract'
import { useCookingMethodDraft } from './CookingMethodPicker'
import RecipeDraftFields, { RecipePublicationPreview } from './RecipeDraftFields'
import {
  createBlankManualDraft,
  inspectRecipeRoundTrip,
  validateManualDraft,
  type DraftFields,
  type DraftIssue,
} from '@/lib/recipeDraftValidation'

type Tab = 'url' | 'paste' | 'manual'
const TABS = [
  { mode: 'url', label: 'Link', name: 'Link · Recipe URL' },
  { mode: 'paste', label: 'Paste', name: 'Paste recipe text' },
  { mode: 'manual', label: 'Write', name: 'Write manually' },
] as const

function EntryPanel({
  mode,
  active,
  onState,
  onClose,
  onReset,
  onReviewQueue,
  onGenerate,
  onPaste,
}: {
  mode: Tab
  active: boolean
  onState: (mode: Tab, dirty: boolean, busy: boolean) => void
  onClose: () => void
  onReset: () => void
  onReviewQueue: () => void
  onGenerate: () => void
  onPaste: () => void
}) {
  const { user, loading: authLoading } = useAuth()
  const [owner, setOwner] = useState<string | null | undefined>(authLoading ? undefined : (user?.uid ?? null))
  useEffect(() => {
    if (owner === undefined && !authLoading) setOwner(user?.uid ?? null)
  }, [authLoading, owner, user?.uid])
  const currentUid = useRef(user?.uid)
  useLayoutEffect(() => {
    currentUid.current = user?.uid
  }, [user?.uid])
  const [draft, setDraft] = useState(createBlankManualDraft)
  const [entry, setEntry] = useState('')
  const [phase, setPhase] = useState<'idle' | 'fetching' | 'editing' | 'saved'>(mode === 'manual' ? 'editing' : 'idle')
  const [saving, setSaving] = useState(false)
  const [dirty, setDirty] = useState(false)
  const [parseFailed, setParseFailed] = useState(false)
  const [error, setError] = useState('')
  const [issues, setIssues] = useState<DraftIssue[]>([])
  const [sourceNutrition, setSourceNutrition] = useState<RecipeNutrition>()
  const methods = useCookingMethodDraft(draft.instructions)
  const saveLock = useRef(false)
  const requestId = useRef(0)
  const alive = useRef(true)
  const panelRef = useRef<HTMLDivElement>(null)
  const errorRef = useRef<HTMLDivElement>(null)
  const previewRef = useRef<HTMLHeadingElement>(null)
  const successRef = useRef<HTMLHeadingElement>(null)
  const busy = saving || phase === 'fetching'
  const authValid = Boolean(!authLoading && user && owner === user.uid)
  // Publish guards before the newly rendered success controls can receive a click.
  useLayoutEffect(() => {
    onState(mode, dirty && phase !== 'saved', busy)
  }, [onState, mode, dirty, phase, busy])
  useEffect(() => {
    alive.current = true
    return () => {
      alive.current = false
      requestId.current += 1
    }
  }, [])
  useEffect(() => {
    if (phase === 'saved') successRef.current?.focus()
    if (phase === 'editing' && mode !== 'manual') previewRef.current?.focus({ preventScroll: true })
  }, [phase, mode])
  useEffect(() => {
    if (error || issues.length) {
      const first = panelRef.current?.querySelector<HTMLElement>('[aria-invalid="true"]')
      ;(first ?? errorRef.current)?.focus()
    }
  }, [error, issues])
  const change = (next: DraftFields) => {
    setDraft(next)
    setDirty(true)
    if (issues.length) setIssues([])
  }
  const serialize = (value: DraftFields) => buildRecipeContent({ ...value, status: 'pending' })
  const content = phase === 'editing' ? serialize(draft) : ''
  const roundTrip = phase === 'editing' ? inspectRecipeRoundTrip(draft, serialize) : []
  const validation = validateManualDraft(draft, 'queue')

  const callAI = async () => {
    if (!entry.trim() || busy || !authValid || phase !== 'idle') return
    const request = ++requestId.current
    const uid = user!.uid
    setPhase('fetching')
    setParseFailed(false)
    setError('')
    try {
      const token = await user!.getIdToken()
      if (!alive.current || request !== requestId.current || currentUid.current !== uid) return
      const body = mode === 'url' ? { url: entry.trim() } : { text: entry }
      const res = await fetch('/api/ai-ingest', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify(body),
      })
      const data: AIIngestRecipeDraft & { error?: string } = await res.json()
      if (!alive.current || request !== requestId.current || currentUid.current !== uid) return
      if (!res.ok || data.error) throw new Error(data.error || 'Failed to parse recipe')
      setDraft({
        title: data.title || '',
        cuisine: data.cuisine || '',
        category: isRecipeCategory(data.category) ? data.category : '',
        imageURL: data.imageURL || '',
        description: data.description || '',
        servings: data.servings || '',
        prepTime: data.prepTime || '',
        cookTime: data.cookTime || '',
        ingredients: data.ingredients || [],
        instructions: data.instructions || [],
        sourceURL: data.sourceURL || (mode === 'url' ? entry.trim() : ''),
      })
      panelRef.current?.closest('.entry-sheet')?.scrollTo?.(0, 0)
      setSourceNutrition(data.sourceNutrition)
      methods.clearConfirmation()
      setDirty(true)
      setPhase('editing')
    } catch (failure) {
      if (alive.current && request === requestId.current) {
        setParseFailed(true)
        setError(failure instanceof Error ? failure.message : 'Could not parse recipe')
        setPhase('idle')
      }
    } finally {
      if (alive.current && request === requestId.current && currentUid.current !== uid) {
        setError('Sign in again with the original account to continue this draft.')
        setPhase('idle')
      }
    }
  }

  const save = async () => {
    if (saveLock.current || phase === 'saved') return
    if (!authValid) {
      setError('Sign in again with the original account to save this draft. Entries remain only in this open dialog.')
      return
    }
    // Imported rows can still be staged under their existing contract.
    const result =
      mode === 'manual'
        ? validation
        : {
            value: { ...draft, servings: validation.value.servings },
            errors: [
              ...(draft.title.trim() ? [] : [{ field: 'title' as const, message: 'Title is required' }]),
              ...validation.errors.filter((issue) => issue.field === 'servings' || issue.field === 'cookNotes'),
            ],
          }
    setIssues(result.errors)
    if (result.errors.length) return
    if (mode === 'manual' && content.length > 64_000) {
      setIssues([
        {
          field: 'instructions',
          message: 'Serialized content exceeds 64,000 characters. Shorten the draft before saving.',
        },
      ])
      return
    }
    saveLock.current = true
    setSaving(true)
    setError('')
    const uid = user!.uid
    try {
      await addToQueue(uid, {
        ...result.value,
        title: result.value.title.trim(),
        cuisine: result.value.cuisine.toLowerCase(),
        ...(sourceNutrition && mode !== 'manual' ? { sourceNutrition } : {}),
        suggestedCookingMethods: methods.picker.suggestions,
        ...(methods.confirmed !== undefined ? { cookingMethods: methods.confirmed } : {}),
      })
      if (alive.current) {
        setPhase('saved')
        setDirty(false)
        if (currentUid.current === uid) window.dispatchEvent(new Event('mea:queue-added'))
      }
    } catch {
      if (alive.current)
        setError(
          'Couldn’t save your recipe. Your entries are still here. Check queue before retrying if the previous save may have completed.',
        )
      saveLock.current = false
    } finally {
      if (alive.current) setSaving(false)
    }
  }

  return (
    <div
      ref={panelRef}
      hidden={!active}
      role="tabpanel"
      id={`entry-${mode}`}
      aria-labelledby={`tab-${mode}`}
      aria-busy={busy}
    >
      <div className="entry-shortcuts">
        <button type="button" disabled={busy} onClick={onGenerate}>
          <Sparkles size={18} />
          Generate with AI
        </button>
        {phase !== 'saved' && (
          <button type="button" disabled={busy} onClick={onReviewQueue}>
            <ClipboardList size={18} />
            Review queue
          </button>
        )}
      </div>
      {authLoading ? (
        <p role="status">Checking sign-in…</p>
      ) : (
        !authValid && (
          <p role="alert" className="text-amber text-sm font-body mb-4">
            {owner
              ? 'Sign in again with the original account to continue.'
              : 'Sign in before starting a recipe you want to save. Close this dialog to sign in.'}
          </p>
        )
      )}
      <div hidden={authLoading || (!!owner && !authValid)}>
        {phase === 'saved' ? (
          <div className="text-center py-10 space-y-4">
            <Check size={32} className="text-amber mx-auto" />
            <h3 ref={successRef} tabIndex={-1} className="draft-title">
              Added to review queue
            </h3>
            <p role="status" className="draft-help">
              Your private draft is awaiting review. Publish it from the queue when you’re ready.
            </p>
            <div className="flex flex-wrap justify-center gap-3">
              <button type="button" className="btn-primary" onClick={onReviewQueue}>
                Review queue
              </button>
              <button type="button" className="btn-ghost" onClick={onReset}>
                Add another
              </button>
              <button type="button" className="btn-ghost" onClick={onClose}>
                Close
              </button>
            </div>
          </div>
        ) : (
          <>
            {(error || issues.length > 0) && (
              <div
                ref={errorRef}
                tabIndex={-1}
                role="alert"
                className="border border-red-400/40 rounded-xl p-4 mb-4 text-red-400 text-sm font-body"
              >
                {error}
                <ul>
                  {issues.map((issue, i) => (
                    <li key={i}>
                      {issue.field}: {issue.message}
                    </li>
                  ))}
                </ul>
                {mode === 'url' && parseFailed && authValid && (
                  <>
                    <p className="my-2">
                      Switch to Paste, or use the browser bookmarklet in Review queue from a page you can access.
                    </p>
                    <button type="button" className="btn-ghost" onClick={onPaste}>
                      Use Paste Text
                    </button>
                  </>
                )}
                {error.includes('Check queue') && (
                  <a
                    className="underline min-h-11 inline-flex items-center"
                    href="/queue"
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    Check queue
                  </a>
                )}
              </div>
            )}
            {phase === 'editing' ? (
              <form
                onSubmit={(event) => {
                  event.preventDefault()
                  void save()
                }}
                noValidate
              >
                <div className="flex flex-wrap items-center justify-between gap-3 mb-5">
                  <h3 ref={previewRef} tabIndex={-1} className="draft-title">
                    {mode === 'manual' ? 'Create a recipe' : 'Review & Edit'}
                  </h3>
                  <button type="button" disabled={busy} className="btn-ghost" onClick={onReset}>
                    Start over
                  </button>
                </div>
                {mode === 'manual' && (
                  <p className="draft-help mb-6">
                    Enter your recipe directly. No AI parsing is used. Your draft stays here until you add it to the
                    review queue.
                  </p>
                )}
                {mode !== 'manual' && (
                  <div className="draft-help mb-5">
                    <p>
                      AI prepared this draft from {mode === 'url' ? 'your link' : 'your pasted text'}. Check amounts,
                      steps and any missing details before saving.
                    </p>
                    <p>
                      {sourceNutrition ? 'Publisher nutrition included.' : 'No complete source nutrition available.'}
                    </p>
                    <details>
                      <summary>Original {mode === 'url' ? 'link' : 'text'}</summary>
                      <p className="whitespace-pre-wrap">{entry}</p>
                    </details>
                  </div>
                )}
                <RecipeDraftFields
                  showCookNotes
                  value={draft}
                  onChange={change}
                  errors={issues}
                  disabled={busy}
                  methods={{
                    ...methods.picker,
                    onChange: (value) => {
                      methods.picker.onChange(value)
                      setDirty(true)
                    },
                  }}
                  methodsNeedReview={methods.needsReview}
                />
                <div className="mt-6 space-y-3">
                  <RecipePublicationPreview content={content} issues={roundTrip} cookNotes={draft.cookNotes} />
                  {mode === 'manual' && (
                    <p className="draft-help">
                      Content: {content.length.toLocaleString()} / 64,000 characters. Limits: 200 ingredient rows ×
                      2,000 characters; 150 steps × 4,000 characters; 900,000 queue bytes. Title 300, cuisine 100, notes
                      4,000, servings/times 100 and URLs 2,048 characters.
                    </p>
                  )}
                  {validation.warnings.map((issue, i) => (
                    <p className="draft-help" key={i}>
                      {issue.message}
                    </p>
                  ))}
                  <p className="draft-help">
                    This saves a pending draft, without publishing it. You’ll review it in the queue.
                  </p>
                </div>
                <div className="draft-actions">
                  <button type="button" disabled={busy} className="btn-ghost" onClick={onClose}>
                    Cancel
                  </button>
                  <button type="submit" disabled={busy || !authValid} className="btn-primary">
                    {saving && <Loader2 size={16} className="animate-spin" />}
                    {saving ? 'Saving…' : 'Add to review queue'}
                  </button>
                </div>
              </form>
            ) : (
              <form
                onSubmit={(event) => {
                  event.preventDefault()
                  void callAI()
                }}
                noValidate
              >
                <p className="entry-help">
                  {mode === 'url'
                    ? 'Use a public recipe link. Review the imported details before saving a private draft.'
                    : 'Paste the title, ingredients and steps. You can edit the draft before saving it to your private queue.'}
                </p>
                {mode === 'url' ? (
                  <>
                    <label className="draft-label" htmlFor="recipe-url">
                      Recipe URL
                    </label>
                    <input
                      id="recipe-url"
                      type="url"
                      value={entry}
                      onChange={(event) => {
                        setEntry(event.target.value)
                        setDirty(Boolean(event.target.value))
                      }}
                      className="input-field"
                      placeholder="https://…"
                      disabled={busy}
                    />
                  </>
                ) : (
                  <>
                    <label className="draft-label" htmlFor="recipe-paste">
                      Recipe text
                    </label>
                    <textarea
                      id="recipe-paste"
                      value={entry}
                      onChange={(event) => {
                        setEntry(event.target.value)
                        setDirty(Boolean(event.target.value))
                      }}
                      className="input-field resize-y"
                      rows={8}
                      placeholder="Paste the recipe text here..."
                      disabled={busy}
                    />
                  </>
                )}
                <div className="draft-actions" aria-live="polite">
                  <button type="button" disabled={busy} onClick={onClose}>
                    Cancel
                  </button>
                  <button type="submit" disabled={busy || !entry.trim() || !authValid} className="btn-primary">
                    {busy && <Loader2 size={16} className="animate-spin" />}
                    {busy ? 'Parsing recipe…' : mode === 'url' ? 'Review link' : 'Review text'}
                  </button>
                </div>
              </form>
            )}
          </>
        )}
      </div>
    </div>
  )
}

export default function AddRecipeModal({ onClose }: { onClose: () => void }) {
  const router = useRouter()
  const pendingClose = useRef<(() => void) | null>(null)
  const returnTo = useRef<HTMLElement | null>(null)
  const leaving = useRef(false)
  const [tab, setTab] = useState<Tab>('url')
  const [visited, setVisited] = useState<Tab[]>(['url'])
  const [versions, setVersions] = useState({ url: 0, paste: 0, manual: 0 })
  const [states, setStates] = useState<Partial<Record<Tab, { dirty: boolean; busy: boolean }>>>({})
  const [confirmation, setConfirmation] = useState<'close' | Tab | null>(null)
  const dialogRef = useRef<HTMLDivElement>(null)
  const keepRef = useRef<HTMLButtonElement>(null)
  const closeRef = useRef<() => void>(() => {})
  const busy = Object.values(states).some((state) => state?.busy)
  const dirty = Object.values(states).some((state) => state?.dirty)
  const onState = useCallback((mode: Tab, isDirty: boolean, isBusy: boolean) => {
    setStates((previous) =>
      previous[mode]?.dirty === isDirty && previous[mode]?.busy === isBusy
        ? previous
        : { ...previous, [mode]: { dirty: isDirty, busy: isBusy } },
    )
  }, [])
  function leave(destination: '/queue' | '/discover#generate' | null) {
    if (leaving.current) return
    leaving.current = true
    onClose()
    if (!destination) return
    if (destination === '/discover#generate' && window.location.pathname === '/discover') {
      if (window.location.hash === '#generate') window.dispatchEvent(new Event('mea:generate'))
      else window.location.hash = 'generate'
    } else router.push(destination)
  }
  function confirm(action: 'close' | Tab) {
    returnTo.current = document.activeElement instanceof HTMLElement ? document.activeElement : null
    setConfirmation(action)
  }
  function requestClose(destination: '/queue' | '/discover#generate' | null = null) {
    if (busy || confirmation) return
    if (!dirty) return leave(destination)
    pendingClose.current = () => leave(destination)
    confirm('close')
  }
  function keepEditing() {
    pendingClose.current = null
    setConfirmation(null)
  }
  useLayoutEffect(() => {
    closeRef.current = confirmation ? keepEditing : () => requestClose()
  })
  useEffect(() => {
    const previous = document.activeElement as HTMLElement | null
    const dialog = dialogRef.current
    const viewport = window.visualViewport
    function resize() {
      if (!viewport || !dialog) return
      dialog.style.setProperty('--entry-height', viewport.height + 'px')
      dialog.style.setProperty('--entry-offset', viewport.offsetTop + 'px')
    }
    resize()
    viewport?.addEventListener('resize', resize)
    viewport?.addEventListener('scroll', resize)
    dialogRef.current?.querySelector<HTMLButtonElement>('button')?.focus()
    const keydown = (event: KeyboardEvent) => {
      const activeDialog = document.querySelectorAll('dialog[open]')
      const top = activeDialog[activeDialog.length - 1]
      if (event.defaultPrevented || (top && dialog && !top.contains(dialog))) return
      if (event.key === 'Escape') {
        event.preventDefault()
        closeRef.current()
        return
      }
      if (event.key !== 'Tab') return
      const scope = dialog?.querySelector('[role="alertdialog"]') ?? dialog
      const controls = Array.from(
        scope?.querySelectorAll<HTMLElement>(
          'button:not([disabled]), input:not([disabled]), textarea:not([disabled]), select:not([disabled]), a[href], summary',
        ) ?? [],
      ).filter(
        (element) =>
          element.tabIndex >= 0 &&
          !element.closest('[hidden], [inert], fieldset[disabled]') &&
          (element.matches('summary') || !element.closest('details:not([open])')),
      )
      if (!controls.length) {
        event.preventDefault()
        dialog?.focus()
        return
      }
      if (event.shiftKey && document.activeElement === controls[0]) {
        event.preventDefault()
        controls.at(-1)?.focus()
      } else if (!event.shiftKey && document.activeElement === controls.at(-1)) {
        event.preventDefault()
        controls[0].focus()
      }
    }
    document.addEventListener('keydown', keydown)
    return () => {
      document.removeEventListener('keydown', keydown)
      viewport?.removeEventListener('resize', resize)
      viewport?.removeEventListener('scroll', resize)
      if (!leaving.current && previous?.isConnected && previous !== document.body && !dialog?.contains(previous))
        previous.focus()
    }
  }, [])
  useEffect(() => {
    if (confirmation) keepRef.current?.focus()
    else if (returnTo.current) {
      const target = returnTo.current
      returnTo.current = null
      if (
        target.isConnected &&
        dialogRef.current?.contains(target) &&
        target !== dialogRef.current?.querySelector('header button') &&
        !target.closest('[hidden]')
      )
        target.focus()
      else document.getElementById(`tab-${tab}`)?.focus()
    }
  }, [confirmation, tab])
  useEffect(() => {
    if (!dirty && !busy) return
    const unload = (event: BeforeUnloadEvent) => {
      event.preventDefault()
      event.returnValue = ''
    }
    window.addEventListener('beforeunload', unload)
    return () => window.removeEventListener('beforeunload', unload)
  }, [dirty, busy])
  const select = (mode: Tab) => {
    if (!busy) {
      setTab(mode)
      setVisited((previous) => (previous.includes(mode) ? previous : [...previous, mode]))
    }
  }
  function reset(mode: Tab) {
    setVersions((previous) => ({ ...previous, [mode]: previous[mode] + 1 }))
    setStates((previous) => ({ ...previous, [mode]: { dirty: false, busy: false } }))
    document.getElementById(`tab-${mode}`)?.focus()
  }
  return (
    <div
      ref={dialogRef}
      role="dialog"
      aria-modal="true"
      aria-labelledby="add-recipe-title"
      tabIndex={-1}
      className="add-recipe-dialog"
    >
      <div className="entry-sheet" inert={confirmation ? true : undefined}>
        <header>
          <h2 id="add-recipe-title">Add recipe</h2>
          <button onClick={() => requestClose()} disabled={busy} aria-label="Close add recipe">
            <X size={20} />
          </button>
        </header>
        <div className="entry-body">
          <div role="tablist" aria-label="Recipe entry method">
            {TABS.map(({ mode, label, name }, index) => (
              <button
                key={mode}
                id={`tab-${mode}`}
                role="tab"
                aria-label={name}
                aria-controls={visited.includes(mode) ? `entry-${mode}` : undefined}
                aria-selected={tab === mode}
                tabIndex={tab === mode ? 0 : -1}
                disabled={busy}
                onClick={() => select(mode)}
                onKeyDown={(event) => {
                  const target =
                    event.key === 'ArrowRight'
                      ? (index + 1) % 3
                      : event.key === 'ArrowLeft'
                        ? (index + 2) % 3
                        : event.key === 'Home'
                          ? 0
                          : event.key === 'End'
                            ? 2
                            : null
                  if (target !== null) {
                    event.preventDefault()
                    select(TABS[target].mode)
                    document.getElementById(`tab-${TABS[target].mode}`)?.focus()
                  }
                }}
              >
                {label}
              </button>
            ))}
          </div>
          {visited.map((mode) => (
            <EntryPanel
              key={`${mode}-${versions[mode]}`}
              mode={mode}
              active={mode === tab}
              onPaste={() => {
                select('paste')
                document.getElementById('tab-paste')?.focus()
              }}
              onState={onState}
              onClose={() => requestClose()}
              onReviewQueue={() => requestClose('/queue')}
              onGenerate={() => requestClose('/discover#generate')}
              onReset={() => {
                if (states[mode]?.dirty) confirm(mode)
                else reset(mode)
              }}
            />
          ))}
        </div>
      </div>
      {confirmation && (
        <div className="entry-confirm">
          <div
            role="alertdialog"
            aria-modal="true"
            aria-labelledby="discard-title"
            aria-describedby="discard-description"
          >
            <h3 id="discard-title" className="draft-title">
              Discard unsaved recipe?
            </h3>
            <p id="discard-description" className="my-4">
              {confirmation === 'close'
                ? 'Unsaved entries in all three tabs will be lost.'
                : 'Only this tab will be cleared.'}{' '}
              Saved drafts stay in your queue.
            </p>
            <div className="flex flex-wrap gap-3">
              <button ref={keepRef} className="btn-primary" onClick={keepEditing}>
                Keep editing
              </button>
              <button
                className="btn-ghost"
                onClick={() => {
                  if (confirmation === 'close') pendingClose.current?.()
                  else {
                    reset(confirmation)
                    setConfirmation(null)
                  }
                }}
              >
                Discard
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
