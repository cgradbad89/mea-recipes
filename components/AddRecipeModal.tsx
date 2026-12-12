'use client'

import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { X, Link2, FileText, Loader2, Check, PenLine } from 'lucide-react'
import { addToQueue, buildRecipeContent } from '@/lib/queue'
import { useAuth } from '@/lib/AuthContext'
import { useRouter } from 'next/navigation'
import { isRecipeCategory } from '@/lib/recipeCategories'
import type { RecipeNutrition } from '@/types/recipe'
import type { AIIngestRecipeDraft } from '@/lib/aiIngestContract'
import { useCookingMethodDraft } from './CookingMethodPicker'
import RecipeDraftFields, { RecipePublicationPreview } from './RecipeDraftFields'
import { createBlankManualDraft, inspectRecipeRoundTrip, validateManualDraft, type DraftFields, type DraftIssue } from '@/lib/recipeDraftValidation'

type Tab = 'url' | 'paste' | 'manual'
const TABS = [{ mode: 'url', label: 'URL', Icon: Link2 }, { mode: 'paste', label: 'Paste Text', Icon: FileText }, { mode: 'manual', label: 'Manual', Icon: PenLine }] as const

function EntryPanel({ mode, active, onState, onClose, onReset, onReviewQueue, onPaste }: {
  mode: Tab; active: boolean; onState: (mode: Tab, dirty: boolean, busy: boolean) => void; onClose: () => void; onReset: () => void; onReviewQueue: () => void; onPaste: () => void
}) {
  const { user } = useAuth()
  const [owner] = useState(user?.uid)
  const currentUid = useRef(user?.uid)
  useEffect(() => { currentUid.current = user?.uid }, [user?.uid])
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
  const errorRef = useRef<HTMLDivElement>(null)
  const successRef = useRef<HTMLHeadingElement>(null)
  const busy = saving || phase === 'fetching'
  const authValid = Boolean(user && owner === user.uid)
  // Publish guards before the newly rendered success controls can receive a click.
  useLayoutEffect(() => { onState(mode, dirty && phase !== 'saved', busy) }, [onState, mode, dirty, phase, busy])
  useEffect(() => { alive.current = true; return () => { alive.current = false; requestId.current += 1 } }, [])
  useEffect(() => { if (phase === 'saved') successRef.current?.focus() }, [phase])
  useEffect(() => { if (error || issues.length) errorRef.current?.focus() }, [error, issues])
  const change = (next: DraftFields) => { setDraft(next); setDirty(true) }
  const serialize = (value: DraftFields) => buildRecipeContent({ ...value, status: 'pending' })
  const content = phase === 'editing' ? serialize(draft) : ''
  const roundTrip = phase === 'editing' ? inspectRecipeRoundTrip(draft, serialize) : []
  const validation = validateManualDraft(draft, 'queue')

  const callAI = async () => {
    if (!entry.trim() || busy || !authValid) return
    const request = ++requestId.current
    const uid = user!.uid
    setPhase('fetching'); setParseFailed(false); setError('')
    try {
      const token = await user!.getIdToken()
      if (!alive.current || request !== requestId.current || currentUid.current !== uid) return
      const body = mode === 'url' ? { url: entry.trim() } : { text: entry.trim() }
      const res = await fetch('/api/ai-ingest', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` }, body: JSON.stringify(body) })
      const data: AIIngestRecipeDraft & { error?: string } = await res.json()
      if (!alive.current || request !== requestId.current || currentUid.current !== uid) return
      if (!res.ok) throw new Error(data.error || 'Failed to parse recipe')
      setDraft({ title: data.title || '', cuisine: data.cuisine || '', category: isRecipeCategory(data.category) ? data.category : '', imageURL: data.imageURL || '', description: data.description || '', servings: data.servings || '', prepTime: data.prepTime || '', cookTime: data.cookTime || '', ingredients: data.ingredients || [], instructions: data.instructions || [], sourceURL: data.sourceURL ?? (mode === 'url' ? entry.trim() : '') })
      setSourceNutrition(data.sourceNutrition); methods.clearConfirmation(); setDirty(true); setPhase('editing')
    } catch (failure) {
      if (alive.current && request === requestId.current) { setParseFailed(true); setError(failure instanceof Error ? failure.message : 'Could not parse recipe'); setPhase('idle') }
    } finally {
      if (alive.current && request === requestId.current && currentUid.current !== uid) { setError('Sign in again with the original account to continue this draft.'); setPhase('idle') }
    }
  }

  const save = async () => {
    if (saveLock.current || phase === 'saved') return
    if (!authValid) { setError('Sign in again with the original account to save this draft. Entries remain only in this open dialog.'); return }
    // Imported rows can still be staged under their existing contract.
    const result = mode === 'manual' ? validation : {
      value: { ...draft, servings: validation.value.servings },
      errors: [
        ...(draft.title.trim() ? [] : [{ field: 'title' as const, message: 'Title is required' }]),
        ...validation.errors.filter(issue => issue.field === 'servings'),
      ],
    }
    setIssues(result.errors)
    if (result.errors.length) return
    if (mode === 'manual' && content.length > 64_000) { setIssues([{ field: 'instructions', message: 'Serialized content exceeds 64,000 characters. Shorten the draft before saving.' }]); return }
    saveLock.current = true; setSaving(true); setError('')
    const uid = user!.uid
    try {
      await addToQueue(uid, { ...result.value, title: result.value.title.trim(), cuisine: result.value.cuisine.toLowerCase(), ...(sourceNutrition && mode !== 'manual' ? { sourceNutrition } : {}), suggestedCookingMethods: methods.picker.suggestions, ...(methods.confirmed !== undefined ? { cookingMethods: methods.confirmed } : {}) })
      if (alive.current) { setPhase('saved'); setDirty(false) }
    } catch {
      if (alive.current) setError('Couldn’t save your recipe. Your entries are still here. Check queue before retrying if the previous save may have completed.')
      saveLock.current = false
    } finally { if (alive.current) setSaving(false) }
  }

  return <div hidden={!active} role="tabpanel" id={`entry-${mode}`} aria-labelledby={`tab-${mode}`} aria-busy={busy}>
    {!authValid && <p role="alert" className="text-amber text-sm font-body mb-4">{owner ? 'Sign in again with the original account to continue. This draft remains only in this open dialog.' : 'Sign in before starting a recipe you want to save. Close this dialog to sign in.'}</p>}
    {phase === 'saved' ? <div className="text-center py-10 space-y-4">
      <Check size={32} className="text-amber mx-auto" /><h3 ref={successRef} tabIndex={-1} className="font-display text-3xl">Added to review queue</h3>
      <p className="draft-help">Your recipe is saved for review. Publish it from the queue when you’re ready.</p>
      <div className="flex flex-wrap justify-center gap-3"><button type="button" className="btn-primary" onClick={onReviewQueue}>Review queue</button><button type="button" className="btn-ghost" onClick={onClose}>Close</button></div>
    </div> : <>
      {(error || issues.length > 0) && <div ref={errorRef} tabIndex={-1} role="alert" className="border border-red-400/40 rounded-xl p-4 mb-4 text-red-400 text-sm font-body">
        {error}<ul>{issues.map((issue, i) => <li key={i}>{issue.field}: {issue.message}</li>)}</ul>
        {mode === 'url' && parseFailed && authValid && <button type="button" className="btn-ghost mt-2" onClick={onPaste}>Use Paste Text</button>}
        {error.includes('Check queue') && <a className="underline min-h-11 inline-flex items-center" href="/queue" target="_blank" rel="noopener noreferrer">Check queue</a>}
      </div>}
      {phase === 'editing' ? <form onSubmit={event => { event.preventDefault(); void save() }} noValidate>
        <div className="flex items-center justify-between gap-3 mb-5"><h3 className="font-display text-3xl text-cream font-light">{mode === 'manual' ? 'Create a recipe' : 'Review & Edit'}</h3><button type="button" disabled={busy} className="btn-ghost" onClick={onReset}>Start over</button></div>
        {mode === 'manual' && <p className="draft-help mb-6">Enter your recipe directly. No AI parsing is used. Your draft stays here until you add it to the review queue.</p>}
        <RecipeDraftFields value={draft} onChange={change} errors={issues} disabled={busy} methods={{ ...methods.picker, onChange: value => { methods.picker.onChange(value); setDirty(true) } }} methodsNeedReview={methods.needsReview} />
        <div className="mt-6 space-y-3"><RecipePublicationPreview content={content} issues={roundTrip} />
          {mode === 'manual' && <p className="draft-help">Content: {content.length.toLocaleString()} / 64,000 characters. Limits: 200 ingredient rows × 2,000 characters; 150 steps × 4,000 characters; 900,000 queue bytes. Title 300, cuisine 100, notes 4,000, servings/times 100 and URLs 2,048 characters.</p>}
          {validation.warnings.map((issue, i) => <p className="draft-help" key={i}>{issue.message}</p>)}
          <p className="draft-help">This saves a pending draft, without publishing it. You’ll review it in the queue.</p>
        </div>
        <div className="draft-actions flex flex-wrap justify-end gap-3 mt-6 py-4 bg-surface"><button type="button" disabled={busy} className="btn-ghost" onClick={onClose}>Cancel</button><button type="submit" disabled={busy || !authValid} className="btn-primary inline-flex items-center justify-center gap-2">{saving && <Loader2 size={16} className="animate-spin" />}{saving ? 'Saving…' : 'Add to review queue'}</button></div>
      </form> : <div className="space-y-4">
        {mode === 'url' ? <><label className="draft-label block" htmlFor="recipe-url">Recipe URL</label><input id="recipe-url" value={entry} onChange={event => { setEntry(event.target.value); setDirty(Boolean(event.target.value)) }} className="input-field" placeholder="https://www.seriouseats.com/recipes/..." disabled={busy} /></>
          : <><label className="draft-label block" htmlFor="recipe-paste">Recipe text</label><textarea id="recipe-paste" value={entry} onChange={event => { setEntry(event.target.value); setDirty(Boolean(event.target.value)) }} className="input-field resize-y" rows={8} placeholder="Paste the recipe text here..." disabled={busy} /></>}
        <button type="button" onClick={() => void callAI()} disabled={busy || !entry.trim() || !authValid} className="btn-primary w-full inline-flex justify-center items-center gap-2">{busy && <Loader2 size={16} className="animate-spin" />}{busy ? 'Parsing recipe…' : mode === 'url' ? 'Fetch & Parse Recipe' : 'Parse Recipe Text'}</button>
      </div>}
    </>}
  </div>
}

export default function AddRecipeModal({ onClose }: { onClose: () => void }) {
  const router = useRouter()
  const pendingClose = useRef<(() => void) | null>(null)
  const previousConfirmation = useRef(false)
  const [tab, setTab] = useState<Tab>('url')
  const [visited, setVisited] = useState<Tab[]>(['url'])
  const [versions, setVersions] = useState({ url: 0, paste: 0, manual: 0 })
  const [states, setStates] = useState<Partial<Record<Tab, { dirty: boolean; busy: boolean }>>>({})
  const [confirmation, setConfirmation] = useState<'close' | Tab | null>(null)
  const dialogRef = useRef<HTMLDivElement>(null)
  const keepRef = useRef<HTMLButtonElement>(null)
  const closeRef = useRef<() => void>(() => {})
  const busy = Object.values(states).some(state => state?.busy)
  const dirty = Object.values(states).some(state => state?.dirty)
  const onState = useCallback((mode: Tab, isDirty: boolean, isBusy: boolean) => {
    setStates(previous => previous[mode]?.dirty === isDirty && previous[mode]?.busy === isBusy ? previous : { ...previous, [mode]: { dirty: isDirty, busy: isBusy } })
  }, [])
  const requestClose = (action: () => void = onClose) => { if (!busy) { if (dirty) { pendingClose.current = action; setConfirmation('close') } else action() } }
  useEffect(() => { closeRef.current = () => requestClose() })
  useEffect(() => {
    const previous = document.activeElement as HTMLElement | null
    dialogRef.current?.querySelector<HTMLButtonElement>('button')?.focus()
    const keydown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') { event.preventDefault(); closeRef.current(); return }
      if (event.key !== 'Tab') return
      const dialog = dialogRef.current
      const scope = dialog?.querySelector('[role="alertdialog"]') ?? dialog
      const controls = Array.from(scope?.querySelectorAll<HTMLElement>('button:not([disabled]), input:not([disabled]), textarea:not([disabled]), select:not([disabled]), a[href], summary') ?? []).filter(element => !element.closest('[hidden]') && !element.closest('fieldset[disabled]'))
      if (!controls.length) return
      if (event.shiftKey && document.activeElement === controls[0]) { event.preventDefault(); controls.at(-1)?.focus() }
      else if (!event.shiftKey && document.activeElement === controls.at(-1)) { event.preventDefault(); controls[0].focus() }
    }
    document.addEventListener('keydown', keydown)
    return () => { document.removeEventListener('keydown', keydown); if (previous?.isConnected && previous !== document.body) previous.focus() }
  }, [])
  useEffect(() => {
    if (confirmation) keepRef.current?.focus()
    else if (previousConfirmation.current) document.getElementById(`tab-${tab}`)?.focus()
    previousConfirmation.current = Boolean(confirmation)
  }, [confirmation, tab])
  useEffect(() => {
    if (!dirty) return
    const unload = (event: BeforeUnloadEvent) => { event.preventDefault(); event.returnValue = '' }
    window.addEventListener('beforeunload', unload)
    return () => window.removeEventListener('beforeunload', unload)
  }, [dirty])
  const select = (mode: Tab) => { if (!busy) { setTab(mode); setVisited(previous => previous.includes(mode) ? previous : [...previous, mode]) } }
  return <div className="fixed inset-0 z-50 flex items-end md:items-center justify-center p-4 bg-ink/80 backdrop-blur-sm animate-fade-in">
    <div ref={dialogRef} role="dialog" aria-modal="true" aria-labelledby="add-recipe-title" className="add-recipe-dialog bg-surface border border-border rounded-2xl w-full max-w-2xl max-h-[92dvh] overflow-y-auto animate-slide-up">
      <div className="flex items-center justify-between p-4 sm:p-5 border-b border-border sticky top-0 bg-surface z-10"><h2 id="add-recipe-title" className="font-display text-2xl text-cream font-light">Add Recipe</h2><button onClick={() => requestClose()} disabled={busy} aria-label="Close add recipe" className="min-w-11 min-h-11 flex items-center justify-center text-muted hover:text-cream"><X size={20} /></button></div>
      {confirmation && <div role="alertdialog" aria-modal="true" aria-labelledby="discard-title" className="sticky top-20 z-20 bg-card border border-border rounded-xl p-5 m-4 space-y-3"><h3 id="discard-title" className="font-display text-2xl">Discard unsaved recipe?</h3><p className="draft-help">Entries remain only in this open dialog. Discarding cannot be undone.</p><div className="flex flex-wrap gap-3"><button ref={keepRef} className="btn-primary" onClick={() => { setConfirmation(null); pendingClose.current = null }}>Keep editing</button><button className="btn-ghost" onClick={() => {
        if (confirmation === 'close') (pendingClose.current ?? onClose)()
        else { setVersions(previous => ({ ...previous, [confirmation]: previous[confirmation] + 1 })); setStates(previous => ({ ...previous, [confirmation]: { dirty: false, busy: false } })); setConfirmation(null) }
      }}>Discard</button></div></div>}
      <div className="p-4 sm:p-5" inert={confirmation ? true : undefined}>
        <div role="tablist" aria-label="Recipe entry method" className="grid grid-cols-3 bg-card p-1 rounded-xl gap-1 mb-6">
          {TABS.map(({ mode, label, Icon }, index) => <button key={mode} id={`tab-${mode}`} role="tab" aria-controls={`entry-${mode}`} aria-selected={tab === mode} tabIndex={tab === mode ? 0 : -1} disabled={busy} onClick={() => select(mode)} onKeyDown={event => {
            const target = event.key === 'ArrowRight' ? (index + 1) % 3 : event.key === 'ArrowLeft' ? (index + 2) % 3 : event.key === 'Home' ? 0 : event.key === 'End' ? 2 : null
            if (target !== null) { event.preventDefault(); select(TABS[target].mode); document.getElementById(`tab-${TABS[target].mode}`)?.focus() }
          }} className={`min-h-11 rounded-lg flex items-center justify-center gap-2 font-body text-sm ${tab === mode ? 'bg-amber text-ink font-semibold' : 'text-muted hover:text-cream'}`}><Icon size={16} />{label}</button>)}
        </div>
        {visited.map(mode => <EntryPanel key={`${mode}-${versions[mode]}`} mode={mode} active={mode === tab} onPaste={() => { select('paste'); document.getElementById('tab-paste')?.focus() }} onState={onState} onClose={() => requestClose()} onReviewQueue={() => requestClose(() => { router.push('/queue'); onClose() })} onReset={() => { if (states[mode]?.dirty) setConfirmation(mode); else setVersions(previous => ({ ...previous, [mode]: previous[mode] + 1 })) }} />)}
      </div>
    </div>
  </div>
}
