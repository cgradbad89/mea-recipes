'use client'

import { useState, useEffect, useId, useRef, useMemo } from 'react'
import { Check, Timer, Pause, Play, RotateCcw, X, Sparkles, ListChecks, Minimize2, Plus } from 'lucide-react'
import { useLayoutEffect } from 'react'
import { useCookingSession } from './CookingSessionProvider'
import { ScheduleSections, ScheduleTime } from './ServeTogether'
import type { CookingTimer, CookingSession } from '@/lib/cookingSession'
import { buildSchedule, formatScheduleDate, formatScheduleTimestamp, groupSchedule, type PairDraft, type PairedSession, type Slot } from '@/lib/serveTogether'
import type { Recipe } from '@/types/recipe'
import { detectIngredientHeader, parseRecipeContent } from '@/lib/recipes'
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
  pair?: { recipes: readonly [Recipe, Recipe], onSaveDish: (slot: Slot, servings: number) => Promise<void> }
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
  onMarkCooked, sessionId, onAskStep, onEndSession, pair,
}: CookingModeProps) {
  const state = useCookingSession()
  const current = sessionId && state?.session?.sessionId === sessionId ? state.session : null
  type Progress = Pick<CookingSession, 'checkedIndices' | 'stepIndex' | 'largeText' | 'timers'>
  const [local, setLocal] = useState<Progress>({ checkedIndices: [], stepIndex: 0, largeText: false, timers: [] })
  const paired = current?.version === 2 ? current : null
  const active = paired?.active ?? 0
  const other = active === 0 ? 1 : 0
  const progress = current?.version === 1 ? current : paired?.dishes[active] ?? local
  const { checkedIndices, stepIndex: currentStep } = progress
  const largeText = current?.largeText ?? local.largeText
  const timers = paired ? paired.dishes.flatMap(d => d.timers) : progress.timers
  function editPair(edit: (previous: PairedSession) => PairedSession) {
    if (paired) state?.update(paired.sessionId, s => s.version === 2 ? edit(s) : s)
  }
  const change = (edit: (previous: Progress) => Progress, slot: Slot = active) => {
    if (!sessionId) return setLocal(edit)
    state?.update(sessionId, previous => {
      if (previous.version === 1) return { ...previous, ...edit(previous) }
      const dish = previous.dishes[slot]
      const { largeText, stepIndex, checkedIndices, timers } = edit({ ...dish, largeText: previous.largeText })
      previous.dishes[slot] = { ...dish, stepIndex, checkedIndices, timers }
      return { ...previous, largeText }
    })
  }
  const [panel, setPanel] = useState<'schedule' | 'finish' | 'end' | 'ingredients' | 'custom' | null>(null)
  const [collapsed, setCollapsed] = useState<string[]>([])
  const direction = useRef<HTMLHeadingElement>(null)
  const scroller = useRef<HTMLDivElement>(null)
  const saving = useRef(false)
  const live = useRef(false)
  const end = onEndSession ?? onClose
  const [servingsInput, setServingsInput] = useState('1')
  const [savingCooked, setSavingCooked] = useState(false)
  const [cookedError, setCookedError] = useState('')
  const cookedErrorId = useId()
  const markCookedButton = useRef<HTMLButtonElement>(null)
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
  const setTimers = (edit: (timers: CookingTimer[]) => CookingTimer[], id?: string) => {
    const slot = paired && id ? paired.dishes.findIndex(d => d.timers.some(t => t.id === id)) : active
    if (slot === 0 || slot === 1) change(previous => ({ ...previous, timers: edit(previous.timers) }), slot)
  }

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
    if (progress.timers.length >= 64) return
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
  }), id)

  const runAgain = (id: string) => {
    if (!sessionId) ensureAudio()
    const start = Date.now()
    setNow(start)
    setTimers(prev => prev.map(t => {
      if (t.id !== id || t.status === 'running') return t
      const remainingMs = t.status === 'paused' ? t.remainingMs : t.totalSeconds * 1000
      return { ...t, status: 'running', endsAt: start + remainingMs, remainingMs }
    }), id)
  }

  const removeTimer = (id: string) => setTimers(prev => prev.filter(t => t.id !== id), id)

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

  // The Mark cooked button is disabled while saving, which drops keyboard focus.
  // After a failure return it to the action that retries, next to its message.
  useEffect(() => {
    if (cookedError) markCookedButton.current?.focus()
  }, [cookedError])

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
  }, [currentStep, active])

  const count = instructions.length
  const last = currentStep + 1 >= count
  const jump = (stepIndex: number) => change(prev => ({ ...prev, stepIndex }))
  const mapped = stepIngredients[currentStep] ?? []
  const prepared = stepPreparedComponents[currentStep] ?? []
  const section = active + ':' + currentStep
  const expanded = !collapsed.includes(section)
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
  const scheduleDishes = useMemo(() => pair?.recipes.map(({ id, title, content }) => ({
    id, title, steps: parseRecipeContent(content).instructions,
  })), [pair?.recipes])
  const scheduleTimes: PairDraft['times'] | null = paired && [paired.dishes[0].times, paired.dishes[1].times]
  const schedule = panel === 'schedule' && paired && scheduleTimes ? buildSchedule({
    ids: [paired.dishes[0].recipeId, paired.dishes[1].recipeId], serveAt: paired.serveAt, times: scheduleTimes,
  }) : null
  const otherPending = paired && paired.dishes[other].stepIndex + 1 < paired.dishes[other].times.length
  function switchTo(slot: Slot) {
    editPair(previous => ({ ...previous, active: slot }))
    dismiss()
  }
  if (sessionId && (!current || !!paired !== !!pair)) return null
  return <CookDialog title="Cooking mode" full close={() => { if (!saving.current) onClose() }}>
    <header>
      <button aria-label="Close cooking mode" onClick={onClose}><Minimize2 size={18} />{current && !state?.temporary ? 'Hide' : 'Close'}</button>
      <strong>{paired ? <>Serve at <ScheduleTime at={paired.serveAt} reference={paired.serveAt} /></> : 'Cooking mode'}</strong>
      <button aria-label="Finish cooking" onClick={() => setPanel('finish')}><Check size={18} /> Finish</button>
    </header>
    <div className="cook-scroll" ref={scroller}>
      {pair && paired && <div className="cook-row cook-switch">
        {([0, 1] as const).map(slot => <button key={slot} aria-pressed={active === slot}
          className={active === slot ? 'cook-primary' : 'cook-outline'} onClick={() => switchTo(slot)}>
          {pair.recipes[slot].title}</button>)}
        <button className="cook-outline" onClick={() => { setNow(Date.now()); setPanel('schedule') }}>Schedule</button>
      </div>}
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
            {paired && paired.dishes[active].times[currentStep]?.origin === 'manual' &&
              !!paired.dishes[active].times[currentStep].minutes &&
              !stepDurations[currentStep]?.some(d => d.seconds === paired.dishes[active].times[currentStep].minutes! * 60) &&
              <button className="cook-accent" onClick={() => {
                const seconds = paired.dishes[active].times[currentStep].minutes! * 60
                startTimer(formatTimerLabel(seconds), seconds)
              }}>Start {paired.dishes[active].times[currentStep].minutes} min</button>}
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
              ? [...prev, section] : prev.filter(i => i !== section))}>
              <ListChecks size={18} />{mapped.length} {mapped.length === 1 ? 'Ingredient' : 'Ingredients'} {expanded ? '−' : '+'}
            </button>
            {expanded && mapped.map(item => ingredient(item.index, item.usage))}
          </div>}
          {!!count && !!ingredients.length && !mapped.length && <p>See the full checklist for ingredients.</p>}
          {progress.timers.length >= 64 && <p role="alert">Dismiss a timer to add another.</p>}
          {!last && <div className="cook-next"><p>Next up</p><h3>{instructions[currentStep + 1]}</h3></div>}
          <p>Original amounts · {current && !state?.temporary ? state?.storageAvailable ? 'Resume in this tab only.' : 'Memory only. Reloading loses progress.' : 'Closing loses progress.'}</p>
          {!!timers.length && <p>Sounds may be blocked when the tab sleeps or is muted.</p>}
          <div className="cook-row">
            {sourceURL && <a href={sourceURL} target="_blank" rel="noopener noreferrer">View source</a>}
            {current && <button onClick={() => setPanel('end')}>End session</button>}
          </div>
        </section>
      </div>
    </div>
    {!!timers.length && <div className="cook-timers" role="group"
      aria-label={`Timers, ${timers.length}`}
      onFocus={event => {
        // Firefox can leave part of a tabbed-to button outside the scrolling tray.
        if (event.target.matches('button:focus-visible')) {
          event.target.scrollIntoView?.({ block: 'nearest', inline: 'nearest' })
        }
      }}>
      {timers.map(t => {
        const slot = paired?.dishes[1].timers.includes(t) ? 1 : 0
        const label = pair ? 'Dish ' + (slot + 1) + ' · ' + pair.recipes[slot].title + ' · ' + t.label : t.label
        return <div className="cook-row cook-timer" key={t.id} role="group" aria-label={label} title={label}>
          <div className="cook-timer-info">
            <span className="cook-timer-name">{pair ? 'Dish ' + (slot + 1) + ' · ' + t.label : t.label}</span>
            {pair && <span className="cook-timer-dish">{pair.recipes[slot].title}</span>}
            <b role="timer">{t.status === 'finished' ? 'Done!' : formatClock(remainingMsOf(t))}</b>
            {t.status === 'paused' && <span className="cook-timer-state"> Paused</span>}
          </div>
          {t.status === 'finished'
            ? <button aria-label="Restart timer" onClick={() => runAgain(t.id)}><RotateCcw /></button>
            : t.status === 'running'
              ? <button aria-label="Pause timer" onClick={() => pauseTimer(t.id)}><Pause /></button>
              : <button aria-label="Resume timer" onClick={() => runAgain(t.id)}><Play /></button>}
          <button aria-label={t.status === 'finished' ? 'Dismiss timer' : 'Cancel timer'} onClick={() => removeTimer(t.id)}><X /></button>
        </div>
      })}
    </div>}
    <footer>
      {!!count && <button className="cook-outline" disabled={!currentStep} onClick={() => jump(currentStep - 1)}>Back</button>}
      {!!ingredients.length && !!count && <button aria-label="All Ingredients" onClick={() => setPanel('ingredients')}>
        <ListChecks size={18} />Ingredients</button>}
      <button className="cook-primary" onClick={() => !last ? jump(currentStep + 1) : otherPending ? switchTo(other) : setPanel('finish')}>
        {!last ? 'Next step' : otherPending ? 'Other dish' : 'Finish'}</button>
    </footer>
    {paired && schedule && scheduleDishes && scheduleTimes && <CookDialog title="Cooking schedule" close={dismiss}
      sheetClass={largeText ? 'cook-pair-schedule cook-large' : 'cook-pair-schedule'}>
      <div className="cook-row cook-schedule-target">
        <div><strong>Serve at <ScheduleTime at={paired.serveAt} reference={schedule[0]?.at ?? paired.serveAt} /></strong>
          <p>{formatScheduleDate(paired.serveAt)}</p></div>
        <button className="cook-outline" onClick={() => editPair(p => ({ ...p, serveAt: p.serveAt + 600000 }))}>+10 min</button>
      </div>
      <p>Changing the target shifts the schedule. Timers keep their current timing.</p>
      <p>Check equipment and overlapping tasks.</p>
      <ScheduleSections rows={schedule} order={groupSchedule(schedule)} dishes={scheduleDishes}
        serveAt={paired.serveAt} now={now} times={scheduleTimes} showMinutes control={({ slot }, dish) =>
          <button aria-label={`View ${dish.title}`} onClick={() => switchTo(slot)}>View</button>} />
      <p>Serve both dishes · <ScheduleTime at={paired.serveAt} reference={schedule[0]?.at ?? paired.serveAt} /></p>
      <button onClick={dismiss}>Back to cooking</button>
    </CookDialog>}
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
      <p>This clears your cooking progress and timers. Unsaved dishes won’t be marked cooked. Submitted saves may still complete.</p>
      <button onClick={dismiss}>Cancel</button><button className="cook-primary" onClick={end}>End session</button>
    </CookDialog>}
    {panel === 'finish' && paired && pair && <PairFinish session={paired} pair={pair}
      close={dismiss} end={end} savingRef={saving} signedIn={!!onMarkCooked} />}
    {panel === 'finish' && !paired && <CookDialog title="Dinner’s ready" close={dismiss} sheetClass="cook-finish">
      <div className="cook-sheet-body">
        <strong>{title}</strong>
        <p>Finishing clears progress and stops all timers.</p>
        {onMarkCooked && <>
          <p>Mark cooked updates your meal plan and logs servings to today’s nutrition.</p>
          <label>Servings eaten<input type="number" step="any" inputMode="decimal" value={servingsInput}
            aria-describedby={cookedError ? cookedErrorId : undefined} aria-invalid={cookedError ? true : undefined}
            disabled={savingCooked} onChange={e => setServingsInput(e.target.value)} /></label>
          {cookedError && <p role="alert" id={cookedErrorId}>{cookedError}</p>}
        </>}
      </div>
      <div className="cook-row cook-actions">
        <button disabled={savingCooked} onClick={dismiss}>Keep cooking</button>
        <button disabled={savingCooked} onClick={end}>Finish without saving</button>
        {onMarkCooked && <button className="cook-primary" ref={markCookedButton} disabled={!servingsValid || savingCooked}
          aria-describedby={cookedError ? cookedErrorId : undefined}
          onClick={handleConfirmCooked}>{savingCooked ? 'Saving…' : 'Mark cooked'}</button>}
      </div>
    </CookDialog>}
  </CookDialog>
}

function CookDialog({ title, full, children, close, sheetClass = '' }: {
  title: string
  full?: boolean
  children: React.ReactNode
  close: () => void
  sheetClass?: string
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
  return <dialog ref={ref} aria-label={title} aria-modal="true" className={full ? 'cooking-mode' : `cook-sheet bg-surface ${sheetClass}`.trim()}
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

function PairFinish({ session, pair, close, end, savingRef, signedIn }: {
  session: PairedSession
  pair: NonNullable<CookingModeProps['pair']>
  close: () => void
  end: () => void
  savingRef: React.RefObject<boolean>
  signedIn: boolean
}) {
  const [selected, select] = useState(session.dishes.map(d => !d.saved))
  const [amounts, setAmounts] = useState<string[]>(session.dishes.map(d => d.occurredAt && !d.saved ? '' : '1'))
  const [errors, setErrors] = useState<string[]>([])
  const [busy, setBusy] = useState(false)
  const live = useRef(false)
  const submitted = useRef(false)
  const primary = useRef<HTMLButtonElement>(null)
  const ids = useId()
  useLayoutEffect(() => {
    live.current = true
    return () => { live.current = false }
  }, [])
  // The action that was pressed is disabled while saving, which drops keyboard
  // focus. Once an attempt settles, return it to the action that retries or
  // finishes, which describes the outcome.
  useEffect(() => {
    if (busy || !submitted.current) return
    submitted.current = false
    primary.current?.focus()
  }, [busy])
  const slots = [0, 1] as const
  const review = slots.filter(i => selected[i] && !session.dishes[i].saved)
    .map(slot => ({ slot, servings: Number(amounts[slot]) }))
  const valid = review.length > 0 && review.every(r => Number.isFinite(r.servings) && r.servings > 0)
  const retry = review.length === 1 && (errors[review[0].slot] || session.dishes[review[0].slot].occurredAt !== null)
  async function submit() {
    if (savingRef.current || !signedIn || !valid) return
    savingRef.current = true
    submitted.current = true
    setBusy(true)
    const failures = [...errors]
    for (const { slot, servings } of review) {
      if (!live.current) return
      try {
        await pair.onSaveDish(slot, servings)
        failures[slot] = ''
      } catch (error) {
        const code = (error as { code?: string })?.code
        failures[slot] = code === 'permission-denied' ? 'Permission denied. Check access before retrying.' :
          code === 'cook-event-nutrition-unavailable' ? 'Nutrition is unavailable. Calculate it before retrying.' :
          code === 'source' ? 'Couldn’t verify both recipes. Check the recipes and retry.' :
          'Save unconfirmed. Check your connection and retry using the original servings.'
      }
    }
    if (!live.current) return
    setErrors(failures)
    setBusy(false)
    savingRef.current = false
  }
  const complete = session.dishes.every(d => d.saved)
  const savedCount = session.dishes.filter(d => d.saved).length
  const unsettled = errors.some(Boolean) || session.dishes.some(d => !d.saved && d.occurredAt !== null)
  // Three distinguishable outcomes, stated once above the dishes. Each dish
  // keeps its own status and error beside its servings field.
  // No outcome while an attempt is still in flight: the first dish is saved before the second settles.
  const outcome = !signedIn || busy ? null : complete ? { kind: 'complete', text: 'Both dishes saved.' }
    : savedCount ? { kind: 'partial', text: '1 of 2 dishes saved. The other is not saved yet.' }
    : unsettled ? { kind: 'unsaved', text: 'Nothing saved yet.' } : null
  const outcomeId = ids + '-outcome'
  return <CookDialog title="Dinner’s ready" close={close} sheetClass="cook-pair-finish cook-finish">
    <div className="cook-sheet-body">
    {signedIn && <>
      {outcome && <p id={outcomeId} className="cook-outcome" data-outcome={outcome.kind}><strong>{outcome.text}</strong></p>}
      <p>Mark cooked updates your meal plan and logs servings for each selected dish separately. Existing servings stay unchanged.</p>
      {!complete && session.dishes.some(d => d.saved) && <p>Saved dishes stay locked. Review the servings for the remaining dishes before submitting.</p>}
      {slots.map(i => {
        const dish = session.dishes[i]
        const title = pair.recipes[i].title
        return <fieldset className="cook-review" key={dish.recipeId} disabled={busy || dish.saved}>
          <label><input type="checkbox" checked={selected[i] || dish.saved}
            onChange={() => select(selected.map((v, j) => j === i ? !v : v))} />{title}</label>
          {dish.saved ? <strong>Saved</strong> : <>
            <label>Servings eaten · {title}<input type="number" step="any" inputMode="decimal"
              disabled={!selected[i]} value={amounts[i]}
              aria-describedby={errors[i] ? ids + '-error-' + i : dish.occurredAt && !busy ? ids + '-note-' + i : undefined}
              aria-invalid={errors[i] ? true : undefined}
              onChange={e => setAmounts(amounts.map((v, j) => j === i ? e.target.value : v))} /></label>
            {errors[i] ? <p role="alert" id={ids + '-error-' + i}>{errors[i]}</p> : dish.occurredAt && !busy &&
              <p id={ids + '-note-' + i}>Save unconfirmed. Recheck servings before retrying for {formatScheduleTimestamp(dish.occurredAt)}.</p>}
          </>}
        </fieldset>
      })}
    </>}
    <p>Ending stops all timers and clears progress. Unsaved dishes won’t be marked cooked. A submitted save may still complete.</p>
    </div>
    <div className="cook-row cook-actions">
      <button disabled={busy} onClick={close}>Keep cooking</button>
      {!complete && <button disabled={busy} onClick={end}>End without saving remaining dishes</button>}
      {signedIn && <button className="cook-primary" ref={primary} disabled={busy || (!complete && !valid)}
        aria-describedby={outcome ? outcomeId : undefined} onClick={complete ? end : submit}>
        {busy ? 'Saving…' : complete ? 'Done' : retry ? 'Retry unsaved dish' : 'Mark cooked'}</button>}
    </div>
  </CookDialog>
}
