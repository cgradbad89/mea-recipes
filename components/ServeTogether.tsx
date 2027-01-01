'use client'

import { displayRecipeTitle } from '@/lib/utils'
import { Fragment, useId, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import DishPicker from './DishPicker'
import { indexRecipes } from '@/lib/recipeSearch'
import type { Recipe } from '@/types/recipe'
import { parseRecipeContent } from '@/lib/recipes'
import {
  buildSchedule, estimate, formatScheduleDate, formatScheduleTime, formatScheduleTimestamp,
  groupSchedule, sameScheduleDay, type PairDraft, type ScheduleGroups, type ScheduleRow, type Slot, type StepTime,
} from '@/lib/serveTogether'

export type ServeTogetherProps = {
  recipes: readonly Recipe[]
  initialId: string
  onStart: (draft: PairDraft) => void
  onClose: () => void
}

function wallTime(at: number) {
  return new Date(at).toTimeString().slice(0, 5)
}

export function ScheduleTime({ at, reference }: { at: number, reference: number }) {
  return <time dateTime={new Date(at).toISOString()}>
    <span aria-hidden="true">{formatScheduleTime(at, reference)}</span>
    <span className="sr-only">{formatScheduleTimestamp(at)}</span>
  </time>
}

type ScheduleDish = { id: string, title: string, steps: readonly string[] }
type ScheduleSectionsProps = {
  rows: readonly ScheduleRow[]
  order: ScheduleGroups
  dishes: readonly ScheduleDish[]
  serveAt: number
  now: number
  times: PairDraft['times']
  showMinutes?: boolean
  control: (row: ScheduleRow, dish: ScheduleDish) => ReactNode
}

const rowKey = (row: ScheduleRow) => `${row.slot}:${row.stepIndex}`
const durationKey = (recipeId: string, stepIndex: number) => `${recipeId}:${stepIndex}`

/** The setup can hold its section order while displaying live values from rows. */
export function ScheduleSections({ rows, order, dishes, serveAt, now, times, showMinutes, control }: ScheduleSectionsProps) {
  const heading = useId()
  const current = new Map(rows.map(row => [rowKey(row), row]))
  const missingBySlot = ([0, 1] as const).map(slot => rows.filter(row => row.slot === slot && row.minutes === null))
  function renderRow(position: ScheduleRow) {
    const row = current.get(rowKey(position))!
    const { slot, stepIndex, at, minutes } = row
    const dish = dishes[slot]
    const dependency = at === null && minutes !== null && missingBySlot[slot].find(step => step.stepIndex > stepIndex)
    return <div key={durationKey(dish.id, stepIndex)} className="cook-time-row">
      <b>{at !== null ? <><ScheduleTime at={at} reference={serveAt} />{at < now && ' · Past'}</> :
        minutes === null ? 'Missing estimate' : 'Waiting for estimate'}</b>
      <div>{dish.steps[stepIndex]}
        <p>{displayRecipeTitle(dish.title)} · Step {stepIndex + 1}{showMinutes && minutes !== null && ` · ${minutes} min`}
          {times[slot][stepIndex].origin === 'instruction' && ' · Instruction estimate'}
          {dependency && ` · Needs step ${dependency.stepIndex + 1} estimate`}</p></div>
      {control(row, dish)}
    </div>
  }
  const timedRows = []
  let previousAt = serveAt
  for (const position of order.timed) {
    const { at } = current.get(rowKey(position))!
    const dayChanged = at !== null && !sameScheduleDay(at, previousAt)
    timedRows.push(<Fragment key={rowKey(position)}>
      {dayChanged && <p className="cook-schedule-day">{sameScheduleDay(at, serveAt) ? 'Serving day' : formatScheduleDate(at)}</p>}
      {renderRow(position)}
    </Fragment>)
    if (at !== null) previousAt = at
  }
  return <>
    {!!order.missing.length && <section className="cook-schedule-group cook-schedule-missing" aria-labelledby={heading + '-missing'}>
      <h4 id={heading + '-missing'}>Missing estimates</h4>
      <p>{showMinutes ? 'Blank durations leave a partial schedule. You can keep cooking.' :
        'You can leave durations blank and cook with a partial schedule.'}</p>
      {dishes.map((dish, slot) => {
        const steps = order.missing.filter(row => row.slot === slot)
        return steps.length > 0 && <div key={dish.id} role="group" aria-label={displayRecipeTitle(dish.title)}>
          <h5>{displayRecipeTitle(dish.title)}</h5>
          {steps.map(renderRow)}
        </div>
      })}
    </section>}
    {!!order.waiting.length && <section className="cook-schedule-group" aria-labelledby={heading + '-waiting'}>
      <h4 id={heading + '-waiting'}>Waiting for estimates</h4>
      {order.waiting.map(renderRow)}
    </section>}
    {!!order.timed.length && <section className="cook-schedule-group cook-schedule-timed" aria-labelledby={heading + '-timed'}>
      <h4 id={heading + '-timed'}>Timed steps</h4>
      {timedRows}
    </section>}
  </>
}

// Resolve on input only. Never let a render, a delay or midnight reinterpret an instant.
function resolve(value: string, now: number) {
  if (!/^\d\d:\d\d$/.test(value)) return []
  const [h, m] = value.split(':').map(Number)
  const today = new Date(now)
  for (const delta of [0, 1]) {
    const date = new Date(today.getFullYear(), today.getMonth(), today.getDate() + delta, h, m)
    const first = date.getTime()
    const offset = new Date(first + 86400000).getTimezoneOffset() - date.getTimezoneOffset()
    const candidates = [first]
    if (offset > 0) candidates.push(first + offset * 60000)
    const upcoming = candidates.filter(at => at > now && wallTime(at) === value)
    if (upcoming.length) return upcoming
    if (wallTime(first) !== value && (delta || value > wallTime(now))) return []
  }
  return []
}

export function ServeTogether({ recipes, initialId, onStart, onClose }: ServeTogetherProps): React.ReactElement {
  const choices = useMemo(() => recipes.map(recipe => ({
    ...recipe, steps: parseRecipeContent(recipe.content).instructions,
  })).filter(r => r.id && r.title.trim() && r.steps.length && r.steps.length <= 500), [recipes])
  const index = useMemo(() => indexRecipes(choices, {}), [choices])
  const [picker, setPicker] = useState<Slot | null>(null)
  function dismiss() {
    if (picker !== null) setPicker(null)
    else onClose()
  }
  const [ids, select] = useState<PairDraft['ids']>([initialId, ''])
  const [value, setValue] = useState('18:30')
  const [options, setOptions] = useState(() => resolve('18:30', Date.now()))
  const [target, setTarget] = useState(options[0])
  const [edits, setEdits] = useState(new Map<string, string>())
  const [now, setNow] = useState(() => Date.now())
  const [editingOrder, setEditingOrder] = useState<ScheduleGroups | null>(null)
  const servingDate = useId()
  const dialog = useRef<HTMLDialogElement>(null)
  const heading = useRef<HTMLHeadingElement>(null)
  const pointerDown = useRef(false)
  const scrollAnchor = useRef<{ element: HTMLElement, top: number } | null>(null)
  useLayoutEffect(() => {
    const node = dialog.current!
    const opener = document.activeElement
    // The native modal's initial focus must never land on a text input.
    const title = heading.current!
    title.setAttribute('autofocus', '')
    if (node.showModal) node.showModal()
    else node.setAttribute('open', '')
    if (document.activeElement !== title) title.focus({ preventScroll: true })
    const viewport = window.visualViewport
    function resize() {
      if (!viewport) return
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
  }, [])
  useLayoutEffect(() => {
    const anchor = scrollAnchor.current
    if (!editingOrder && anchor?.element.isConnected && dialog.current)
      dialog.current.scrollTop += anchor.element.getBoundingClientRect().top - anchor.top
    scrollAnchor.current = null
  }, [editingOrder])

  const dishes = ids.map(id => choices.find(r => r.id === id))
  const distinct = dishes.every(Boolean) && ids[0] !== ids[1]
  const missingTarget = !target || target <= now
  let invalid = false
  function durations(slot: Slot): StepTime[] {
    return dishes[slot]?.steps.map((step, i) => {
      const raw = edits.get(durationKey(ids[slot], i))
      if (raw === undefined) return estimate(step)
      if (raw === '') return { minutes: null, origin: 'unknown' }
      if (!/^\d+$/.test(raw) || Number(raw) > 180) {
        invalid = true
        return { minutes: null, origin: 'unknown' }
      }
      return { minutes: Number(raw), origin: 'manual' }
    }) ?? []
  }
  const draft: PairDraft = { ids, serveAt: target, times: [durations(0), durations(1)] }
  const rows = distinct && target ? buildSchedule(draft) : []
  const groups = groupSchedule(rows)
  function finishEditing(next: EventTarget | null) {
    if (!editingOrder) return
    if (next instanceof HTMLElement) {
      if (next.closest('[data-duration-field]')) return
      scrollAnchor.current = { element: next, top: next.getBoundingClientRect().top }
    }
    setEditingOrder(null)
  }
  function chooseTime(time: string, at?: number) {
    const instant = Date.now()
    const choices = at ? [at] : resolve(time, instant)
    setNow(instant)
    setValue(time)
    setOptions(choices)
    setTarget(choices[0])
    if (!choices.length) setEditingOrder(null)
  }
  // Keep pointer targets in place between the input's blur and the control's click.
  return <dialog ref={dialog} className="cook-sheet cook-pair" aria-label="Serve together" aria-modal="true"
    onCancel={e => { e.preventDefault(); dismiss() }}
    onPointerDownCapture={() => { pointerDown.current = true }}
    onPointerCancel={() => { pointerDown.current = false }}
    onClick={e => {
      if (!(e.target as HTMLElement).closest('.dish-picker')) setPicker(null)
      pointerDown.current = false
      finishEditing(document.activeElement)
    }}
    onBlur={e => { if (!pointerDown.current) finishEditing(e.relatedTarget) }}
    onKeyDown={e => {
      pointerDown.current = false
      e.stopPropagation()
      if (e.key === 'Escape') { e.preventDefault(); dismiss() }
      if (e.key !== 'Tab') return
      setPicker(null)
      const nodes = e.currentTarget.querySelectorAll<HTMLElement>('select:enabled,input:enabled,button:enabled')
      const first = nodes[0], last = nodes[nodes.length - 1]
      if (document.activeElement === heading.current) {
        e.preventDefault()
        const next = e.shiftKey ? last : first
        next.focus()
        return
      }
      if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus() }
      if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus() }
    }}>
    <h2 ref={heading} tabIndex={-1}>Serve together</h2>
    <p>Plan two dishes for the same serving time.</p>
    <div className="cook-fields">{([0, 1] as const).map(slot =>
      <DishPicker key={slot} label={slot ? 'Second dish' : 'First dish'} index={index}
        selected={dishes[slot]} exclude={ids[slot ? 0 : 1]} sidesFirst={slot === 1}
        open={picker === slot} onOpen={() => setPicker(slot)}
        onSelect={(id, fromPointer) => {
          setPicker(null)
          setEditingOrder(null)
          select(slot ? [ids[0], id] : [id, ids[1]])
          if (fromPointer) heading.current?.focus({ preventScroll: true })
        }} />)}</div>
    <label>Serve at<input type="time" required value={value} aria-describedby={target > 0 ? servingDate : undefined}
      onChange={e => chooseTime(e.target.value)} /></label>
    {options.length > 1 && <label>Repeated local time<select value={target} aria-describedby={servingDate}
      onChange={e => setTarget(Number(e.target.value))}>
      {options.map(at => <option key={at} value={at}>{formatScheduleTime(at, target)}</option>)}
    </select></label>}
    {target > 0 && <strong id={servingDate}>{formatScheduleDate(target)}</strong>}
    {choices.length < 2 ? <p>Two recipes with instructions are needed.</p> :
      !distinct && <p>Choose two different dishes.</p>}
    {missingTarget && <p role="alert">Choose a valid future local time. Some times are skipped when clocks change.</p>}
    {!!rows.length && <>
      <div className="cook-row"><h3>Cooking schedule</h3>
        <button onClick={() => chooseTime(wallTime(target + 600000), target + 600000)}>+10 min</button></div>
      <p>Check equipment and overlapping tasks. Timers start only when tapped.</p>
      <ScheduleSections rows={rows} order={editingOrder ?? groups} dishes={[dishes[0]!, dishes[1]!]}
        serveAt={target} now={now} times={draft.times} control={({ stepIndex, minutes }, dish) => {
          const key = durationKey(dish.id, stepIndex)
          const raw = edits.get(key) ?? String(minutes ?? '')
          const label = `${displayRecipeTitle(dish.title)} step ${stepIndex + 1} minutes`
          return <label data-duration-field>
            <input inputMode="numeric" value={raw} aria-label={label} aria-invalid={!!raw && minutes === null}
              onFocus={() => setEditingOrder(order => order ?? groups)}
              onChange={e => {
                const value = e.target.value
                setEdits(previous => new Map(previous).set(key, value))
              }} />
            <span>min</span>
          </label>
        }} />
      <p>Serve both dishes · <ScheduleTime at={target} reference={rows.find(row => row.at !== null)?.at ?? target} /></p>
      {invalid && <p role="alert">Enter whole minutes from 0 to 180 or leave blank.</p>}
    </>}
    <div className="cook-row"><button onClick={onClose}>Cancel</button>
      <button className="cook-primary" disabled={!distinct || missingTarget || invalid} onClick={() => {
        const instant = Date.now()
        setNow(instant)
        if (target > instant && distinct && !invalid) onStart(draft)
      }}>Cook together</button></div>
  </dialog>
}
