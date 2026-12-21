'use client'

import { useState, useEffect, useRef, useMemo } from 'react'
import { Check, Timer, Pause, Play, RotateCcw, X, Sparkles, ListChecks, Minimize2, Plus } from 'lucide-react'
import { useLayoutEffect } from 'react'
import { useCookingSession } from './CookingSessionProvider'
import type { CookingTimer, CookingSession } from '@/lib/cookingSession'
import { detectIngredientHeader } from '@/lib/recipes'
import {
  buildDeterministicCookingStepMap,
  canonicalizeCookingMappingSource,
  resolveCookingStepIngredientMap,
} from '@/lib/cookingStepMapping'
import type {
  CookingIngredientUsage,
  CookingStepIngredientMap,
} from '@/types/recipe'

// ─── Step-duration timer parsing (Batch 9) ────────────────────────────────────
// Conservative, TAP-TO-START only — nothing here auto-starts. We surface a small
// tappable chip for each explicit cook DURATION found in an instruction step.
// We deliberately EXCLUDE:
//   • cadence/frequency  — "every 2 minutes", "stirring every 5 minutes" (a rate,
//     not a countdown);
//   • ranges as two chips — "1-2 min" / "1 to 2 minutes" yield ONE chip using the
//     LONGER bound;
//   • non-duration numbers — temps ("450 degrees", "350°F"), counts ("2 cloves"),
//     volumes ("1 cup"): only a number directly qualified by a TIME unit matches.

// Vulgar-fraction characters (BMP) for "1½", "½", etc. Escaped so the source file
// carries no raw unicode into the RegExp.
const FRAC_CHARS = '\\u00BC-\\u00BE\\u2150-\\u215E'
const FRAC_VALUES: Record<string, number> = {
  '¼': 0.25, '½': 0.5, '¾': 0.75, '⅓': 1 / 3, '⅔': 2 / 3,
  '⅕': 0.2, '⅖': 0.4, '⅗': 0.6, '⅘': 0.8, '⅙': 1 / 6, '⅚': 5 / 6,
  '⅛': 0.125, '⅜': 0.375, '⅝': 0.625, '⅞': 0.875,
  '⅐': 1 / 7, '⅑': 1 / 9, '⅒': 0.1,
}

// One quantity token: mixed "1 1/2", "1½", simple fraction "1/2", decimal "1.5",
// integer "3", or a lone unicode fraction "½".
const QTY = `(?:\\d+\\s+\\d+\\s*/\\s*\\d+|\\d+\\s*[${FRAC_CHARS}]|\\d+\\s*/\\s*\\d+|\\d+(?:\\.\\d+)?|[${FRAC_CHARS}])`
const TIME_UNIT = `(hours?|hrs?|minutes?|mins?|seconds?|secs?)`
// QTY, an OPTIONAL range tail (→ longer bound), an optional hyphen ("5-minute"),
// then a time unit. Global so we can collect every duration in a step.
function buildDurationRE(): RegExp {
  return new RegExp(`(${QTY})(?:\\s*(?:-|–|—|to)\\s*(${QTY}))?\\s*-?\\s*${TIME_UNIT}\\b`, 'gi')
}

function qtyToNumber(raw: string): number | null {
  const s = (raw || '').trim()
  if (!s) return null
  let m = s.match(/^(\d+)\s+(\d+)\s*\/\s*(\d+)$/)            // mixed ascii "1 1/2"
  if (m) return parseInt(m[1], 10) + parseInt(m[2], 10) / parseInt(m[3], 10)
  m = s.match(new RegExp(`^(\\d+)\\s*([${FRAC_CHARS}])$`))   // mixed unicode "1½"
  if (m) return parseInt(m[1], 10) + (FRAC_VALUES[m[2]] ?? NaN)
  m = s.match(/^(\d+)\s*\/\s*(\d+)$/)                        // fraction "1/2"
  if (m) return parseInt(m[1], 10) / parseInt(m[2], 10)
  if (FRAC_VALUES[s] !== undefined) return FRAC_VALUES[s]    // lone "½"
  if (/^\d+(?:\.\d+)?$/.test(s)) return parseFloat(s)        // integer / decimal
  return null
}

function unitToSeconds(unit: string): number {
  const u = unit.toLowerCase()
  if (u.startsWith('h')) return 3600
  if (u.startsWith('s')) return 1
  return 60 // minutes
}

function formatTimerLabel(total: number): string {
  const h = Math.floor(total / 3600)
  const m = Math.floor((total % 3600) / 60)
  const s = total % 60
  const parts: string[] = []
  if (h) parts.push(`${h}h`)
  if (m) parts.push(`${m}m`)
  if (s) parts.push(`${s}s`)
  return parts.join(' ') || '0s'
}

function formatClock(ms: number): string {
  const total = Math.max(0, Math.ceil(ms / 1000))
  const h = Math.floor(total / 3600)
  const m = Math.floor((total % 3600) / 60)
  const s = total % 60
  const pad = (n: number) => String(n).padStart(2, '0')
  return h > 0 ? `${h}:${pad(m)}:${pad(s)}` : `${m}:${pad(s)}`
}

interface StepDuration { seconds: number; label: string }

// Parse every legit duration in a step. Multiple durations → multiple entries
// ("sear 3 minutes, then rest 5 minutes" → [180s, 300s]).
function parseStepDurations(step: string): StepDuration[] {
  if (!step) return []
  const re = buildDurationRE()
  const out: StepDuration[] = []
  let m: RegExpExecArray | null
  while ((m = re.exec(step)) !== null) {
    // Cadence guard: a duration immediately preceded by "every" is a frequency,
    // not a countdown ("stirring every 2 minutes") — skip it.
    if (/\bevery\s+$/i.test(step.slice(0, m.index))) continue
    const lo = qtyToNumber(m[1])
    const hi = m[2] != null ? qtyToNumber(m[2]) : null
    // Range → use the LONGER bound; single value → itself.
    const value = hi != null ? Math.max(lo ?? 0, hi) : lo
    if (value == null || !Number.isFinite(value) || value <= 0) continue
    const seconds = Math.round(value * unitToSeconds(m[3]))
    if (!Number.isSafeInteger(seconds) || seconds <= 0 || seconds * 1000 > 8e15) continue
    out.push({ seconds, label: formatTimerLabel(seconds) })
  }
  return out
}

function usageQualifier(usage?: CookingIngredientUsage): string | null {
  if (!usage) return null
  if (usage.kind === 'remaining') return 'remaining'
  if (usage.kind === 'partial') return usage.quantityText ? `use ${usage.quantityText}` : 'use part'
  return null
}

// Minimal typing for the Screen Wake Lock API (not in all TS lib.dom versions)
interface WakeLockSentinelLike {
  released: boolean
  release: () => Promise<void>
}

interface CookingModeProps {
  title: string
  ingredients: string[]
  instructions: string[]
  persistedMap?: CookingStepIngredientMap
  sourceURL?: string
  sessionId?: string
  onAskStep?: (stepIndex: number, trigger: HTMLButtonElement) => void
  onEndSession?: () => void
  onClose: () => void
  /**
   * Cooked-capture hook (Surface 2): when provided, finishing the cook flow
   * offers a "Mark as cooked?" step with a servings-eaten input. The parent
   * owns all Firestore writes (plan + consumption log) — this component stays
   * presentational.
   */
  onMarkCooked?: (servingsEaten: number) => Promise<void>
}

export default function CookingMode({
  title,
  ingredients,
  instructions,
  persistedMap,
  sourceURL,
  onClose,
  onMarkCooked, sessionId, onAskStep, onEndSession,
}: CookingModeProps) {
  const state = useCookingSession()
  const current = sessionId && state?.session?.sessionId === sessionId ? state.session : null
  type Progress = Pick<CookingSession, 'checkedIndices' | 'stepIndex' | 'largeText' | 'timers'>
  const [local, setLocal] = useState<Progress>({ checkedIndices: [], stepIndex: 0, largeText: false, timers: [] })
  const { checkedIndices, stepIndex: currentStep, largeText, timers } = current ?? local
  const change = (edit: (previous: Progress) => Progress) => {
    if (sessionId) state?.update(sessionId, previous => ({ ...previous, ...edit(previous) }))
    else setLocal(edit)
  }
  const [panel, setPanel] = useState<'finish' | 'end' | 'ingredients' | 'custom' | null>(null)
  const [collapsed, setCollapsed] = useState<number[]>([])
  const direction = useRef<HTMLHeadingElement>(null)
  const scroller = useRef<HTMLDivElement>(null)
  const saving = useRef(false)
  const live = useRef(false)
  const end = onEndSession ?? onClose
  const [servingsInput, setServingsInput] = useState('1')
  const [savingCooked, setSavingCooked] = useState(false)
  const [cookedError, setCookedError] = useState('')
  const wakeLockRef = useRef<WakeLockSentinelLike | null>(null)

  // ─── Resolve persisted mapping against the exact displayed source ─────────
  // The conservative deterministic result is renderable synchronously. A
  // persisted map may replace it only after async source-hash/version/structure
  // validation. Binding the result to both source and persisted object identity
  // prevents stale async work (or a newly changed map) from being displayed.
  const mappingSource = canonicalizeCookingMappingSource(ingredients, instructions)
  const deterministicMapping = useMemo(
    () => buildDeterministicCookingStepMap(ingredients, instructions),
    [ingredients, instructions],
  )
  const [resolvedMapping, setResolvedMapping] = useState<{
    source: string
    persistedMap: CookingStepIngredientMap | undefined
    mapping: CookingStepIngredientMap
  } | null>(null)

  useEffect(() => {
    let active = true
    resolveCookingStepIngredientMap(ingredients, instructions, persistedMap)
      .then(result => {
        if (active) setResolvedMapping({ source: mappingSource, persistedMap, mapping: result.mapping })
      })
      .catch(() => {
        // Web Crypto failure or another unexpected runtime issue leaves the
        // already-rendered deterministic mapping in place.
      })
    return () => { active = false }
  }, [ingredients, instructions, mappingSource, persistedMap])

  const activeMapping = resolvedMapping?.source === mappingSource &&
    resolvedMapping.persistedMap === persistedMap
    ? resolvedMapping.mapping
    : deterministicMapping

  const stepIngredients = useMemo(() => instructions.map((_, instructionIndex) =>
    (activeMapping.steps[instructionIndex]?.ingredients || []).map(reference => ({
      index: reference.ingredientIndex,
      raw: ingredients[reference.ingredientIndex],
      usage: reference.usage,
    }))), [activeMapping, ingredients, instructions])

  const stepPreparedComponents = useMemo(() => instructions.map((_, instructionIndex) =>
    activeMapping.steps[instructionIndex]?.preparedComponents || []), [activeMapping, instructions])

  // ─── Tap-to-start step timers (Batch 9) ───────────────────────────────────
  const [now, setNow] = useState(() => Date.now())
  const audioCtxRef = useRef<AudioContext | null>(null)
  const setTimers = (edit: (timers: CookingTimer[]) => CookingTimer[]) =>
    change(previous => ({ ...previous, timers: edit(previous.timers) }))

  // Durations parsed per instruction step (memoised; pure, conservative parser).
  const stepDurations = useMemo(
    () => instructions.map(step => parseStepDurations(step)),
    [instructions],
  )

  // Remaining ms — derived from the stored target timestamp while running, so it
  // stays correct across tab backgrounding (no naive setInterval decrement).
  const remainingMsOf = (t: CookingTimer) =>
    t.status === 'running' && t.endsAt != null ? Math.max(0, t.endsAt - now) : t.remainingMs

  // Lazily create + unlock an AudioContext inside the start gesture so the finish
  // beep is allowed to play later (autoplay policy). Feature-detected; if audio is
  // unavailable we simply never beep — vibrate + visual alert still fire.
  const ensureAudio = () => {
    try {
      if (audioCtxRef.current) {
        if (audioCtxRef.current.state === 'suspended') audioCtxRef.current.resume().catch(() => {})
        return
      }
      const Ctx = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
      if (!Ctx) return
      audioCtxRef.current = new Ctx()
      audioCtxRef.current.resume?.().catch(() => {})
    } catch { /* no audio support — degrade silently */ }
  }

  // Finish alert: short embedded Web-Audio triple-beep + mobile vibrate. Both are
  // best-effort and feature-detected. HONEST LIMIT: if the tab is backgrounded/
  // locked the OS may block the beep; the visual alert and the correct
  // remaining-time-on-return still work (and Cooking Mode's wake lock keeps the
  // screen on while in this view).
  const fireAlarm = () => {
    try {
      if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
        navigator.vibrate([200, 100, 200])
      }
    } catch { /* vibrate unsupported — ignore */ }
    const ctx = audioCtxRef.current
    if (!ctx) return
    try {
      if (ctx.state === 'suspended') ctx.resume().catch(() => {})
      const beepAt = (start: number) => {
        const osc = ctx.createOscillator()
        const gain = ctx.createGain()
        osc.connect(gain); gain.connect(ctx.destination)
        osc.type = 'sine'
        osc.frequency.value = 880
        gain.gain.setValueAtTime(0.0001, start)
        gain.gain.exponentialRampToValueAtTime(0.3, start + 0.02)
        gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.25)
        osc.start(start)
        osc.stop(start + 0.26)
      }
      const t0 = ctx.currentTime
      beepAt(t0); beepAt(t0 + 0.35); beepAt(t0 + 0.7)
    } catch { /* audio failed — visual + vibrate still cover it */ }
  }

  // Multiple concurrent timers: starting one never stops another.
  const startTimer = (label: string, seconds: number) => {
    if (!sessionId) ensureAudio()
    const start = Date.now()
    const ms = seconds * 1000
    const id = globalThis.crypto?.randomUUID?.() ?? String(Date.now()) + '-' + Math.random().toString(36).slice(2)
    setTimers(prev => [...prev, {
      id, label, totalSeconds: seconds,
      status: 'running', endsAt: start + ms, remainingMs: ms,
    }])
    setNow(start)
  }

  const pauseTimer = (id: string) => setTimers(prev => prev.map(t => {
    if (t.id !== id || t.status !== 'running') return t
    const remainingMs = Math.min(t.totalSeconds * 1000, (t.endsAt ?? 0) - Date.now())
    return remainingMs > 0 ? { ...t, status: 'paused', endsAt: null, remainingMs } : t
  }))

  const runAgain = (id: string) => {
    if (!sessionId) ensureAudio()
    const start = Date.now()
    setNow(start)
    setTimers(prev => prev.map(t => {
      if (t.id !== id || t.status === 'running') return t
      const remainingMs = t.status === 'paused' ? t.remainingMs : t.totalSeconds * 1000
      return { ...t, status: 'running', endsAt: start + remainingMs, remainingMs }
    }))
  }

  const removeTimer = (id: string) => setTimers(prev => prev.filter(t => t.id !== id))

  // Single shared ticker drives the countdown re-render; recompute immediately on
  // tab re-focus so the displayed remaining time is correct on return. Runs only
  // while a timer is actively counting (paused/finished-only states don't tick).
  const hasRunning = timers.some(t => t.status === 'running')
  useEffect(() => {
    if (!hasRunning) return
    const interval = setInterval(() => setNow(Date.now()), 250)
    const onVisible = () => setNow(Date.now())
    window.addEventListener('focus', onVisible)
    document.addEventListener('visibilitychange', onVisible)
    return () => {
      clearInterval(interval)
      window.removeEventListener('focus', onVisible)
      document.removeEventListener('visibilitychange', onVisible)
    }
  }, [hasRunning])

  // Only standalone/guest timers expire here. A signed-in timer belongs to
  // the provider even while the workspace is closed.
  useEffect(() => {
    if (sessionId) return
    const due = timers.filter(t => t.endsAt !== null && t.endsAt <= now)
    if (!due.length) return
    setLocal(prev => ({ ...prev, timers: prev.timers.map(t => due.includes(t)
      ? { ...t, status: 'finished', remainingMs: 0, endsAt: null } : t) }))
    due.forEach(fireAlarm)
  }, [sessionId, now, timers])

  useLayoutEffect(() => {
    live.current = true
    return () => {
      live.current = false
      audioCtxRef.current?.close?.().catch(() => {})
    }
  }, [])

  const servingsEaten = Number(servingsInput)
  const servingsValid = Number.isFinite(servingsEaten) && servingsEaten > 0
  async function handleConfirmCooked() {
    if (!onMarkCooked || !servingsValid || saving.current) return
    saving.current = true
    setSavingCooked(true)
    setCookedError('')
    try {
      await onMarkCooked(servingsEaten)
      if (live.current) end()
    } catch (error) {
      if (!live.current) return
      saving.current = false
      setSavingCooked(false)
      setCookedError((error as { code?: string })?.code === 'cook-event-nutrition-unavailable'
        ? 'Nutrition is unavailable. Calculate it on the recipe page or finish without saving.'
        : 'Couldn’t save. Check your connection and try again.')
    }
  }

  // ─── Screen Wake Lock ─────────────────────────────────────────────────────
  useEffect(() => {
    const nav = navigator as Navigator & {
      wakeLock?: { request: (type: 'screen') => Promise<WakeLockSentinelLike> }
    }

    let active = true, pending = false
    const acquire = async () => {
      if (!nav.wakeLock || pending) return // unsupported → silent no-op
      try {
        pending = true
        const lock = await nav.wakeLock.request('screen')
        if (active) wakeLockRef.current = lock
        else await lock.release()
      } catch {
        // Lock request can reject (e.g. not visible); ignore silently
      } finally {
        pending = false
      }
    }

    const handleVisibility = () => {
      // Browsers drop the lock on tab switch — re-acquire when visible again
      if (document.visibilityState === 'visible' && wakeLockRef.current?.released !== false) {
        acquire()
      }
    }

    acquire()
    document.addEventListener('visibilitychange', handleVisibility)

    return () => {
      document.removeEventListener('visibilitychange', handleVisibility)
      active = false
      wakeLockRef.current?.release().catch(() => {})
      wakeLockRef.current = null
    }
  }, [])

  useLayoutEffect(() => {
    if (scroller.current) scroller.current.scrollTop = 0
    direction.current?.focus({ preventScroll: true })
    scroller.current?.querySelector<HTMLElement>('[aria-current="step"]')?.scrollIntoView?.({ block: 'nearest', inline: 'nearest' })
  }, [currentStep])

  const count = instructions.length
  const last = currentStep + 1 >= count
  const jump = (stepIndex: number) => change(prev => ({ ...prev, stepIndex }))
  const mapped = stepIngredients[currentStep] ?? []
  const prepared = stepPreparedComponents[currentStep] ?? []
  const expanded = !collapsed.includes(currentStep)
  const ingredient = (index: number, usage?: CookingIngredientUsage) => {
    const line = ingredients[index]
    const header = detectIngredientHeader(line)
    if (header.isHeader) return <h4 key={index}>{header.text}</h4>
    const qualifier = usageQualifier(usage)
    const checked = checkedIndices.includes(index)
    return <button className="cook-check" key={index} aria-pressed={checked}
      aria-label={line + (qualifier ? ' · ' + qualifier : '')}
      onClick={() => change(prev => ({ ...prev, checkedIndices: prev.checkedIndices.includes(index)
        ? prev.checkedIndices.filter(i => i !== index) : [...prev.checkedIndices, index] }))}>
      <span aria-hidden="true">{checked && <Check size={16} />}</span>
      <span>{line}{qualifier && <strong> · {qualifier}</strong>}</span>
    </button>
  }
  const checklist = <><p>Original recipe amounts</p>{ingredients.map((_, i) => ingredient(i))}</>
  const dismiss = () => { if (!saving.current) setPanel(null) }
  if (sessionId && !current) return null
  return <CookDialog title="Cooking mode" full close={onClose}>
    <header>
      <button aria-label="Close cooking mode" onClick={onClose}><Minimize2 size={18} />{current ? 'Hide' : 'Close'}</button>
      <strong>Cooking mode</strong>
      <button aria-label="Finish cooking" onClick={() => setPanel('finish')}><Check size={18} /> Finish</button>
    </header>
    <div className="cook-scroll" ref={scroller}>
      <div className={'cook-grid' + (!ingredients.length || !count ? ' cook-single' : '')}>
        {!!ingredients.length && !!count && <aside aria-label="Full checklist">
          <h2>All ingredients</h2>{checklist}
        </aside>}
        <section className={largeText ? 'cook-current cook-large' : 'cook-current'}>
          <div className="cook-row">
            <span className="cook-photo" />
            <div className="cook-title"><h2>{title}</h2>
              {!!count && <p>Step {currentStep + 1} of {count}</p>}
            </div>
            {onAskStep && !!count && <button className="cook-accent" onClick={e => onAskStep(currentStep, e.currentTarget)}>
              <Sparkles size={17} /> Ask AI
            </button>}
            <button className="cook-outline" aria-label="Change text size" aria-pressed={largeText}
              onClick={() => change(prev => ({ ...prev, largeText: !prev.largeText }))}>{largeText ? 'A−' : 'A+'}</button>
          </div>
          {!!count && <div className="cook-progress" role="group" aria-label="Jump to step">
            {instructions.map((step, i) => <button key={i} title={step} aria-label={`Step ${i + 1}`}
              aria-current={i === currentStep ? 'step' : undefined} onClick={() => jump(i)}
              className={i <= currentStep ? 'reached' : ''} />)}
          </div>}
          <h1 tabIndex={-1} ref={direction}>{instructions[currentStep] || 'All ingredients'}</h1>
          {!count && checklist}
          <div className="cook-row">
            {stepDurations[currentStep]?.map((d, i) =>
              <button key={i} className="cook-accent" aria-label={`Start ${d.label} timer`}
                onClick={() => startTimer(d.label, d.seconds)}><Timer size={18} />Start {d.label}</button>)}
            <button onClick={() => setPanel('custom')}><Plus size={18} />Custom timer</button>
          </div>
          {!!prepared.length && <div aria-label={`Prepared components for step ${currentStep + 1}`}>
            {prepared.map(item => <p key={item.label}>Prepared: {item.label}</p>)}
          </div>}
          {!!mapped.length && <div className="cook-mapped">
            <button aria-expanded={expanded} onClick={() => setCollapsed(prev => expanded
              ? [...prev, currentStep] : prev.filter(i => i !== currentStep))}>
              <ListChecks size={18} />{mapped.length} {mapped.length === 1 ? 'Ingredient' : 'Ingredients'} {expanded ? '−' : '+'}
            </button>
            {expanded && mapped.map(item => ingredient(item.index, item.usage))}
          </div>}
          {!!count && !!ingredients.length && !mapped.length && <p>See the full checklist for ingredients.</p>}
          {timers.map(t => <div className="cook-row cook-timer" key={t.id}>
            <div><span>{t.label}</span><b role="timer">{t.status === 'finished' ? 'Done!' : formatClock(remainingMsOf(t))}</b>
              {t.status === 'paused' && ' Paused'}</div>
            {t.status === 'finished'
              ? <button aria-label="Restart timer" onClick={() => runAgain(t.id)}><RotateCcw /></button>
              : t.status === 'running'
                ? <button aria-label="Pause timer" onClick={() => pauseTimer(t.id)}><Pause /></button>
                : <button aria-label="Resume timer" onClick={() => runAgain(t.id)}><Play /></button>}
            <button aria-label={t.status === 'finished' ? 'Dismiss timer' : 'Cancel timer'} onClick={() => removeTimer(t.id)}><X /></button>
          </div>)}
          {!last && <div className="cook-next"><p>Next up</p><h3>{instructions[currentStep + 1]}</h3></div>}
          <p>Original amounts · {current ? state?.storageAvailable ? 'Resume in this tab only.' : 'Memory only. Reloading loses progress.' : 'Closing loses progress.'}</p>
          {!!timers.length && <p>Sounds may be blocked when the tab sleeps or is muted.</p>}
          <div className="cook-row">
            {sourceURL && <a href={sourceURL} target="_blank" rel="noopener noreferrer">View source</a>}
            {current && <button onClick={() => setPanel('end')}>End session</button>}
          </div>
        </section>
      </div>
    </div>
    <footer>
      {!!count && <button className="cook-outline" disabled={!currentStep} onClick={() => jump(currentStep - 1)}>Back</button>}
      {!!ingredients.length && !!count && <button aria-label="All Ingredients" onClick={() => setPanel('ingredients')}>
        <ListChecks size={18} />Ingredients</button>}
      <button className="cook-primary" onClick={() => last ? setPanel('finish') : jump(currentStep + 1)}>
        {last ? 'Finish' : 'Next step'}</button>
    </footer>
    {panel === 'ingredients' && <CookDialog title="All Ingredients" close={dismiss}>
      {checklist}<button className="cook-primary" onClick={dismiss}>Back to cooking</button>
    </CookDialog>}
    {panel === 'custom' && <CookDialog title="Add a timer" close={dismiss}>
      <form onSubmit={e => {
        e.preventDefault()
        const data = new FormData(e.currentTarget)
        const minutes = Number(data.get('minutes'))
        if (!Number.isFinite(minutes) || minutes < 0.1 || minutes > 240 || !Number.isInteger(minutes * 10)) return
        const seconds = Math.round(minutes * 60)
        startTimer(String(data.get('label') || '').trim() || formatTimerLabel(seconds), seconds)
        dismiss()
      }}>
        <label>Timer name<input name="label" maxLength={80} /></label>
        <label>Minutes<input name="minutes" type="number" inputMode="decimal" min="0.1" max="240" step="0.1" required /></label>
        <button type="button" onClick={dismiss}>Cancel</button>
        <button className="cook-primary">Start timer</button>
      </form>
    </CookDialog>}
    {panel === 'end' && <CookDialog title="End this session?" close={dismiss}>
      <p>This clears your cooking progress and timers without marking the recipe cooked.</p>
      <button onClick={dismiss}>Cancel</button><button className="cook-primary" onClick={end}>End session</button>
    </CookDialog>}
    {panel === 'finish' && <CookDialog title="Dinner’s ready" close={dismiss}>
      <strong>{title}</strong>
      <p>Finishing clears progress and stops all timers.</p>
      {onMarkCooked && <>
        <p>Mark cooked updates your meal plan and logs servings to today’s nutrition.</p>
        <label>Servings eaten<input type="number" step="any" inputMode="decimal" value={servingsInput}
          disabled={savingCooked} onChange={e => setServingsInput(e.target.value)} /></label>
        {cookedError && <p role="alert">{cookedError}</p>}
      </>}
      <div className="cook-row">
        <button disabled={savingCooked} onClick={dismiss}>Keep cooking</button>
        <button disabled={savingCooked} onClick={end}>Finish without saving</button>
        {onMarkCooked && <button className="cook-primary" disabled={!servingsValid || savingCooked}
          onClick={handleConfirmCooked}>{savingCooked ? 'Saving…' : 'Mark cooked'}</button>}
      </div>
    </CookDialog>}
  </CookDialog>
}

function CookDialog({ title, full, children, close }: {
  title: string
  full?: boolean
  children: React.ReactNode
  close: () => void
}) {
  const ref = useRef<HTMLDialogElement>(null)
  useLayoutEffect(() => {
    const node = ref.current!
    const opener = document.activeElement
    if (node.showModal) node.showModal()
    else node.setAttribute('open', '')
    const first = node.querySelector<HTMLElement>('input,button')
    first?.focus()
    const viewport = window.visualViewport
    function resize() {
      if (!viewport || full) return
      node.style.setProperty('--visible-height', viewport.height + 'px')
      node.style.setProperty('--visible-top', viewport.offsetTop + 'px')
    }
    resize()
    viewport?.addEventListener('resize', resize)
    viewport?.addEventListener('scroll', resize)
    return () => {
      viewport?.removeEventListener('resize', resize)
      viewport?.removeEventListener('scroll', resize)
      node.close?.()
      if (opener instanceof HTMLElement) opener.focus({ preventScroll: true })
    }
  }, [full])
  return <dialog ref={ref} aria-label={title} aria-modal="true" className={full ? 'cooking-mode' : 'cook-sheet bg-surface'}
    onCancel={event => { event.preventDefault(); event.stopPropagation(); close() }}
    onKeyDown={event => {
      event.stopPropagation()
      if (event.key === 'Escape') { event.preventDefault(); close() }
      if (event.key !== 'Tab') return
      const items = event.currentTarget.querySelectorAll<HTMLElement>('button:enabled,input:enabled,a[href]')
      const first = items[0], last = items[items.length - 1]
      if (!first || !last) { event.preventDefault(); return }
      if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus() }
      if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus() }
    }}>
    {!full && <h2>{title}</h2>}
    {children}
  </dialog>
}
