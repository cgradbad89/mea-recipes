'use client'

import MfpDiaryStatus from '@/components/MfpDiaryStatus'
import SignInPrompt from '@/components/SignInPrompt'

// Nutrition page (Session B-1): shell + Today tab. Insights tab is a stub here
// (built in a later session). The header hosts the two persistent actions —
// "＋ Log food" (opens the existing LogFoodSheet) and "Goals" (GoalsModal) —
// available from both tabs. See nutrition-tracker-spec.md, Surface 4 + UI Shell.

import { useEffect, useLayoutEffect, useMemo, useState, useCallback, useRef } from 'react'
import {
  Apple, Plus, Target, Trash2, Pencil, Check, X, ChefHat, Loader2,
  ChevronLeft, ChevronRight,
} from 'lucide-react'
import { useAuth } from '@/lib/AuthContext'
import {
  getEntriesForRange, dayBounds, getGoals, deleteLogEntry, updateLogEntryServings,
} from '@/lib/consumptionLog'
import { NUTRIENTS, formatNutrient, sourceLabel } from '@/lib/nutrition'
import GoalRing, { type RingKind } from '@/components/GoalRing'
import GoalsModal from '@/components/GoalsModal'
import LogFoodSheet from '@/components/LogFoodSheet'
import InsightsTab from '@/components/InsightsTab'
import CalorieBalance from '@/components/CalorieBalance'
import LoadingErrorRetry from '@/components/LoadingErrorRetry'
import { getHealthMetricsForRange, type HealthMetric } from '@/lib/healthMetrics'
import type { ConsumptionEntry, NutritionGoals, Meal } from '@/types/nutrition'
import type { NutritionMacros } from '@/types/recipe'

type Tab = 'today' | 'insights'
type Dialog = Readonly<{ uid: string; instanceId: number; kind: 'goals' | 'log' }>

const MEAL_ORDER: Meal[] = ['breakfast', 'lunch', 'snack', 'dinner']

// An entry whose `meal` is missing or unrecognised files under 'uncategorized'
// — rendered as its own section AFTER the known meals so bad data stays
// visible instead of silently masquerading as dinner. Empty → not rendered.
type MealBucket = Meal | 'uncategorized'
const BUCKET_ORDER: MealBucket[] = [...MEAL_ORDER, 'uncategorized']

// Floors fill toward a target; ceilings warn when exceeded. Per the prompt:
// protein & fiber are floors; calories, carbs, fat & sugar are ceilings.
const CEILING_KEYS = new Set<keyof NutritionMacros>(['calories', 'carbs_g', 'fat_g', 'sugar_g'])

function dayElapsedFraction(): number {
  const now = new Date()
  const start = new Date(now)
  start.setHours(0, 0, 0, 0)
  const f = (now.getTime() - start.getTime()) / (24 * 60 * 60 * 1000)
  return Math.min(Math.max(f, 0), 1)
}

// ── Local-calendar-day helpers for the viewed-day navigation ────────────────

function startOfLocalDay(d: Date): Date {
  const x = new Date(d); x.setHours(0, 0, 0, 0); return x
}

function addDays(d: Date, n: number): Date {
  const x = new Date(d); x.setDate(x.getDate() + n); return x
}

/** Readable label for a non-today viewed day, e.g. "Wed, Jul 22" (year added when it differs). */
function viewedDayLabel(d: Date): string {
  const opts: Intl.DateTimeFormatOptions = { weekday: 'short', month: 'short', day: 'numeric' }
  if (d.getFullYear() !== new Date().getFullYear()) opts.year = 'numeric'
  return d.toLocaleDateString(undefined, opts)
}

const ZERO: NutritionMacros = { calories: 0, protein_g: 0, carbs_g: 0, fat_g: 0, fiber_g: 0, sugar_g: 0 }

function localISODate(d: Date): string {
  const year = d.getFullYear()
  const month = String(d.getMonth() + 1).padStart(2, '0')
  const day = String(d.getDate()).padStart(2, '0')
  return `${year}-${month}-${day}`
}

export default function NutritionPage() {
  const { user, loading: authLoading } = useAuth()
  const [tab, setTab] = useState<Tab>('today')
  const [dialog, setDialog] = useState<Dialog | null>(null)
  const nextDialog = useRef(0)

  // The calendar day the Today tab shows (midnight-anchored, local time).
  // Back has no lower bound; forward deliberately goes past today (empty
  // future days are fine). Logging writes to this day, not to "now".
  const [viewedDate, setViewedDate] = useState<Date>(() => startOfLocalDay(new Date()))

  const [entries, setEntries] = useState<ConsumptionEntry[]>([])
  const [healthMetrics, setHealthMetrics] = useState<HealthMetric[]>([])
  const [goals, setGoals] = useState<NutritionGoals | null>(null)
  const [loading, setLoading] = useState(true)
  const [refreshError, setRefreshError] = useState('')
  const [nutritionActionError, setNutritionActionError] = useState('')
  // A return to the same account or day starts a new view. An older failed
  // mutation must not launch a fresh read after its view has been retired.
  const uid = authLoading ? null : user?.uid
  const view = useMemo(() => ({ uid, date: viewedDate }), [uid, viewedDate])
  const activeView = useRef<typeof view | null>(null)
  const [loadedView, setLoadedView] = useState<typeof view | null>(null)
  useLayoutEffect(() => {
    activeView.current = view
    setNutritionActionError('')
    return () => { activeView.current = null }
  }, [view])

  // Retire the open instance on the first render of an identity change.
  // A return to this UID must require another explicit open.
  if (dialog && dialog.uid !== uid) setDialog(null)
  const openDialog = (kind: Dialog['kind']) => {
    if (!uid || activeView.current !== view) return
    setDialog({ uid, kind, instanceId: ++nextDialog.current })
  }
  const closeDialog = () => setDialog(current => current === dialog ? null : current)

  const [mfpRevision, setMfpRevision] = useState(0)
  const fetchSeq = useRef(0)

  const refresh = useCallback(async () => {
    if (!view.uid || activeView.current !== view) return
    const seq = ++fetchSeq.current
    const isCurrent = () => activeView.current === view && seq === fetchSeq.current
    setRefreshError('')
    const { start, end } = dayBounds(view.date)
    try {
      const [all, g, act] = await Promise.all([
        getEntriesForRange(view.uid, start, end),
        getGoals(view.uid),
        getHealthMetricsForRange(view.uid, start, end),
      ])
      if (!isCurrent()) return
      setEntries(all)
      setHealthMetrics(act)
      setGoals(g)
    } catch (err) {
      if (!isCurrent()) return
      console.error('Failed to refresh nutrition data:', err)
      // Insights ranges load separately and must never inherit a prior owner's goals.
      setEntries([])
      setHealthMetrics([])
      setGoals(null)
      setRefreshError(err instanceof Error ? err.message : 'Failed to load nutrition data')
    } finally {
      if (isCurrent()) {
        setLoadedView(view)
        setLoading(false)
      }
    }
  }, [view])

  useEffect(() => { void refresh() }, [refresh])

  const totals = useMemo(() => {
    const t: NutritionMacros = { ...ZERO }
    for (const e of entries) {
      for (const n of NUTRIENTS) t[n.key] += e.nutrition?.[n.key] || 0
    }
    return t
  }, [entries])

  const activeCalories = useMemo(() => {
    const value = healthMetrics.find(m => m.date === localISODate(viewedDate))?.move_calories
    return typeof value === 'number' && Number.isFinite(value) ? value : 0
  }, [healthMetrics, viewedDate])

  const hasActiveData = useMemo(() => {
    const value = healthMetrics.find(m => m.date === localISODate(viewedDate))?.move_calories
    return typeof value === 'number' && Number.isFinite(value)
  }, [healthMetrics, viewedDate])

  const baselineCalories = goals?.calorie_baseline || 0

  const byMeal = useMemo(() => {
    const map: Record<MealBucket, ConsumptionEntry[]> = {
      breakfast: [], lunch: [], snack: [], dinner: [], uncategorized: [],
    }
    // A missing/unknown meal lands in 'uncategorized' — visibly — never in dinner.
    for (const e of entries) (map[e.meal] ?? map.uncategorized).push(e)
    return map
  }, [entries])

  const handleDelete = async (id: string) => {
    if (!user) return
    setEntries(prev => prev.filter(e => e.id !== id))   // optimistic — rings update at once
    try {
      await deleteLogEntry(user.uid, id)
      if (activeView.current === view && id.startsWith('mfp-')) setMfpRevision(value => value + 1)
    } catch { refresh() }
  }

  const handleUpdateServings = async (entry: ConsumptionEntry, newServings: number) => {
    if (!user) return
    setNutritionActionError('')
    try {
      const nutrition = await updateLogEntryServings(user.uid, entry, newServings)
      if (activeView.current !== view) return
      setEntries(prev => prev.map(e => e.id === entry.id ? { ...e, servings_eaten: newServings, nutrition } : e))
    } catch (error) {
      if (activeView.current !== view) return
      setNutritionActionError(`Couldn’t update servings for “${entry.name}” — try again.`)
      throw error
    }
  }

  const goalsSet = !!goals && NUTRIENTS.some(n => (goals[n.key] || 0) > 0)

  // Pace markers apply ONLY to the actual current day: a past day is fully
  // elapsed (1 — it ended; unmet floors read as missed, not "behind pace"),
  // a future day hasn't started (0 — nothing can be behind yet).
  const dayDelta = viewedDate.getTime() - startOfLocalDay(new Date()).getTime()
  const isToday = dayDelta === 0
  const isFuture = dayDelta > 0
  const elapsed = dayDelta < 0 ? 1 : isFuture ? 0 : dayElapsedFraction()
  const dayLabel = isToday ? 'Today' : viewedDayLabel(viewedDate)

  // Mask the previous snapshot on the very first render of a different view.
  const showLoading = !uid || loading || loadedView !== view

  // ── Auth / loading gates ────────────────────────────────────────────────
  if (!authLoading && !user) {
    return <SignInPrompt title="Nutrition" message="Sign in to track your nutrition" />
  }

  return (
    <div className="secondary-page">
      {/* Persistent header — actions available on both tabs */}
      <header className="secondary-head">
        <div>
          <h1>Nutrition</h1>
          <p className="secondary-sub">
            {isToday
              ? 'What you ate today, against your goals'
              : isFuture
                ? `Logging ahead for ${dayLabel}, against your goals`
                : `What you ate on ${dayLabel}, against your goals`}
          </p>
        </div>
        <div key={uid} className="secondary-actions">
          <button disabled={!uid} onClick={() => openDialog('goals')} className="btn-ghost flex items-center gap-2 text-sm">
            <Target size={15} /> Goals
          </button>
          <button disabled={!uid} onClick={() => openDialog('log')} className="btn-primary flex items-center gap-2 text-sm">
            <Plus size={16} /> Log food
          </button>
        </div>
      </header>

      {nutritionActionError && (
        <p role="alert" className="mb-6 rounded-xl border border-red-400/20 bg-red-400/5 px-4 py-3 text-red-400 text-sm font-body">
          {nutritionActionError}
        </p>
      )}

      {uid && <MfpDiaryStatus key={uid} uid={uid} revision={mfpRevision} />}

      {/* Tabs + day navigation (Today tab only) */}
      <div className="secondary-tabs flex items-center justify-between gap-2 mb-8 border-b border-border flex-wrap">
        <div className="flex gap-1">
          {([['today', 'Today'], ['insights', 'Insights']] as [Tab, string][]).map(([t, label]) => (
            <button
              key={t}
              onClick={() => setTab(t)}
              aria-pressed={tab === t}
              className={`px-4 py-2.5 text-sm font-body font-medium -mb-px border-b-2 transition-colors ${
                tab === t ? 'border-amber text-amber' : 'border-transparent text-muted hover:text-cream'
              }`}
            >
              {label}
            </button>
          ))}
        </div>
        {tab === 'today' && (
          <div className="flex items-center gap-1 pb-1.5">
            {!isToday && (
              <button
                onClick={() => setViewedDate(startOfLocalDay(new Date()))}
                className="btn-ghost text-xs px-2.5 py-1 mr-1"
              >
                Today
              </button>
            )}
            <button
              onClick={() => setViewedDate(d => addDays(d, -1))}
              aria-label="Previous day"
              className="w-11 h-11 rounded-lg flex items-center justify-center text-faint hover:text-cream hover:bg-card transition-all"
            >
              <ChevronLeft size={16} />
            </button>
            <span className="text-cream text-sm font-body font-medium min-w-[6.5rem] text-center">
              {dayLabel}
            </span>
            <button
              onClick={() => setViewedDate(d => addDays(d, 1))}
              aria-label="Next day"
              className="w-11 h-11 rounded-lg flex items-center justify-center text-faint hover:text-cream hover:bg-card transition-all"
            >
              <ChevronRight size={16} />
            </button>
          </div>
        )}
      </div>

      <LoadingErrorRetry
        loading={showLoading}
        error={tab === 'today' ? refreshError : null}
        retry={() => {
          setLoading(true)
          void refresh()
        }}
        loadingLabel="Loading nutrition…"
        errorPrefix={`Couldn’t load nutrition for ${dayLabel}.`}
        className="min-h-[40vh]"
      >
        {tab === 'insights' && uid ? (
          <InsightsTab userId={uid} goals={goals} />
        ) : (
          <TodayTab
            goalsSet={goalsSet}
            goals={goals}
            totals={totals}
            baselineCalories={baselineCalories}
            activeCalories={activeCalories}
            hasActiveData={hasActiveData}
            elapsed={elapsed}
            byMeal={byMeal}
            hasEntries={entries.length > 0}
            isToday={isToday}
            dayLabel={dayLabel}
            onSetGoals={() => openDialog('goals')}
            onLogFood={() => openDialog('log')}
            onDelete={handleDelete}
            onUpdateServings={handleUpdateServings}
          />
        )}
      </LoadingErrorRetry>

      {dialog && dialog.uid === uid && (dialog.kind === 'log'
        ? <LogFoodSheet key={dialog.instanceId} logDate={viewedDate} onClose={closeDialog} onLogged={refresh} />
        : <GoalsModal key={dialog.instanceId} onClose={closeDialog} onSaved={refresh} />
      )}
    </div>
  )
}

// ── Today tab ──────────────────────────────────────────────────────────────

function TodayTab({
  goalsSet, goals, totals, baselineCalories, activeCalories, hasActiveData,
  elapsed, byMeal, hasEntries, isToday, dayLabel,
  onSetGoals, onLogFood, onDelete, onUpdateServings,
}: {
  goalsSet: boolean
  goals: NutritionGoals | null
  totals: NutritionMacros
  baselineCalories: number
  activeCalories: number
  hasActiveData: boolean
  elapsed: number
  byMeal: Record<MealBucket, ConsumptionEntry[]>
  hasEntries: boolean
  isToday: boolean
  dayLabel: string
  onSetGoals: () => void
  onLogFood: () => void
  onDelete: (id: string) => void
  onUpdateServings: (entry: ConsumptionEntry, newServings: number) => Promise<void>
}) {
  return (
    <>
      {/* Goal rings — or a gentle prompt when no goals are set yet */}
      {goalsSet ? (
        <div className="bg-surface border border-border rounded-2xl p-5 mb-8">
          <div className="goal-ring-grid grid gap-y-5 gap-x-2">
            {NUTRIENTS.map(n => {
              const kind: RingKind = CEILING_KEYS.has(n.key) ? 'ceiling' : 'floor'
              return (
                <GoalRing
                  key={n.key}
                  nutrientKey={n.key}
                  label={n.label}
                  unit={n.unit}
                  consumed={totals[n.key]}
                  goal={goals?.[n.key] || 0}
                  kind={kind}
                  elapsedFraction={elapsed}
                />
              )
            })}
          </div>
          <CalorieBalance
            consumed={totals.calories}
            baselineCalories={baselineCalories}
            activeCalories={activeCalories}
            hasActiveData={hasActiveData}
          />
        </div>
      ) : (
        <div className="bg-surface border border-border rounded-2xl p-6 mb-8 text-center">
          <Target size={28} className="text-amber mx-auto mb-3" />
          <p className="text-cream font-body text-sm mb-1">Set your daily goals to see today against your targets.</p>
          <p className="text-faint text-xs font-body mb-4">Your log below still tracks everything you eat.</p>
          <CalorieBalance
            consumed={totals.calories}
            baselineCalories={baselineCalories}
            activeCalories={activeCalories}
            hasActiveData={hasActiveData}
          />
          <button onClick={onSetGoals} className="btn-primary inline-flex items-center gap-2 text-sm">
            <Target size={14} /> Set goals
          </button>
        </div>
      )}

      {/* Meal-grouped log */}
      {!hasEntries ? (
        <div className="bg-surface border border-border rounded-2xl p-10 text-center">
          <Apple size={32} className="text-faint mx-auto mb-3" />
          <p className="font-display text-2xl text-cream font-light mb-1">
            {isToday ? 'Nothing logged today' : `Nothing logged on ${dayLabel}`}
          </p>
          <p className="text-faint text-sm font-body mb-5">
            {isToday
              ? 'Log a meal, a recipe serving, or a quick food to get started.'
              : 'Anything you log while viewing this day is saved to it.'}
          </p>
          <button onClick={onLogFood} className="btn-primary inline-flex items-center gap-2 text-sm">
            <Plus size={16} /> Log food
          </button>
        </div>
      ) : (
        <div className="space-y-6">
          {BUCKET_ORDER.map(meal => {
            const items = byMeal[meal]
            if (!items.length) return null
            const mealCals = items.reduce((s, e) => s + (e.nutrition?.calories || 0), 0)
            return (
              <div key={meal}>
                <div className="flex items-baseline justify-between mb-2">
                  <h3 className="font-display text-xl text-cream font-light capitalize">{meal}</h3>
                  <span className="text-faint text-xs font-body">{Math.round(mealCals)} cal</span>
                </div>
                <div className="bg-surface border border-border rounded-2xl divide-y divide-border overflow-hidden">
                  {items.map(e => (
                    <LogEntryRow key={e.id} entry={e} onDelete={onDelete} onUpdateServings={onUpdateServings} />
                  ))}
                </div>
              </div>
            )
          })}
        </div>
      )}
    </>
  )
}

// ── One log entry row (name, macros, badges, edit servings, delete) ─────────

function LogEntryRow({
  entry, onDelete, onUpdateServings,
}: {
  entry: ConsumptionEntry
  onDelete: (id: string) => void
  onUpdateServings: (entry: ConsumptionEntry, newServings: number) => Promise<void>
}) {
  const [editing, setEditing] = useState(false)
  const [servingsInput, setServingsInput] = useState(String(entry.servings_eaten))
  const [saving, setSaving] = useState(false)
  const [saveError, setSaveError] = useState('')

  const macros = entry.nutrition || ZERO
  const secondary = NUTRIENTS
    .filter(n => n.key !== 'calories')
    .map(n => `${n.label[0]} ${formatNutrient(n.key, macros[n.key])}${n.unit}`)
    .join(' · ')

  const startEdit = () => { setServingsInput(String(entry.servings_eaten)); setSaveError(''); setEditing(true) }

  const save = async () => {
    const v = parseFloat(servingsInput)
    if (!Number.isFinite(v) || v <= 0) return
    if (v === entry.servings_eaten) { setEditing(false); return }
    setSaving(true)
    setSaveError('')
    try {
      await onUpdateServings(entry, v)
      setEditing(false)
    } catch {
      setSaveError('Couldn’t save servings — try again.')
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="flex flex-wrap items-start gap-3 px-4 py-3">
      <div className="min-w-0 flex-auto basis-32">
        <div className="flex items-center gap-2 flex-wrap">
          <p className="text-cream text-sm font-body font-medium truncate">{entry.name}</p>
          {entry.is_cook_event && (
            <span className="inline-flex items-center gap-1 text-[10px] font-body px-1.5 py-0.5 rounded-md bg-amber/10 text-amber">
              <ChefHat size={9} /> cooked
            </span>
          )}
          <span className="tag text-[10px] capitalize">{sourceLabel(entry.source)}</span>
        </div>

        {editing ? (
          <>
          <div className="flex flex-wrap items-center gap-2 mt-1.5">
            <label className="flex flex-wrap items-center gap-2">
              <input
                type="number"
                min="0.25"
                step="0.25"
                inputMode="decimal"
                value={servingsInput}
                onChange={e => setServingsInput(e.target.value)}
                className="input-field w-20 min-h-11 py-1.5 text-sm"
                autoFocus
              />
              <span className="text-faint text-xs font-body">servings</span>
            </label>
            <div className="flex gap-2">
              <button
                onClick={save}
                disabled={saving}
                aria-label="Save servings"
                className="w-11 h-11 rounded-lg flex items-center justify-center bg-amber/15 text-amber hover:bg-amber/25 transition-all disabled:opacity-40"
              >
                {saving ? <Loader2 size={13} className="animate-spin" /> : <Check size={14} />}
              </button>
              <button
                onClick={() => setEditing(false)}
                aria-label="Cancel"
                className="w-11 h-11 rounded-lg flex items-center justify-center bg-card border border-border text-faint hover:text-cream transition-all"
              >
                <X size={14} />
              </button>
            </div>
          </div>
          {saveError && <p role="alert" className="text-red-400 text-[11px] font-body mt-1.5">{saveError}</p>}
          </>
        ) : (
          <p className="text-faint text-[11px] font-body mt-1">
            {entry.amount_label || `${entry.servings_eaten}×`} · {secondary}
          </p>
        )}
      </div>

      <div className="flex flex-wrap items-center gap-2 max-w-full ml-auto">
        <span className="font-display text-lg text-cream font-light leading-none">
          {Math.round(macros.calories)}
          <span className="text-faint text-[10px] font-body ml-0.5">cal</span>
        </span>
        {!editing && (
          <div className="flex items-center gap-1">
            <button
              onClick={startEdit}
              aria-label="Edit servings"
              className="w-11 h-11 rounded-lg flex items-center justify-center text-faint hover:text-cream hover:bg-card transition-all"
            >
              <Pencil size={13} />
            </button>
            <button
              onClick={() => onDelete(entry.id)}
              aria-label="Delete entry"
              className="w-11 h-11 rounded-lg flex items-center justify-center text-faint hover:text-red-400 hover:bg-card transition-all"
            >
              <Trash2 size={13} />
            </button>
          </div>
        )}
      </div>
    </div>
  )
}
