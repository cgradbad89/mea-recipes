import type { CookingTimer, CookingSession } from './cookingSession'

export type Slot = 0 | 1
export type StepTime = { minutes: number | null, origin: 'unknown' | 'instruction' | 'manual' }
export type Dish = {
  recipeId: string, sourceHash: string, stepIndex: number, checkedIndices: number[],
  timers: CookingTimer[], times: StepTime[], occurredAt: number | null, saved: boolean
}
export type PairedSession = {
  version: 2, sessionId: string, ownerUid: string, dishes: [Dish, Dish],
  active: Slot, serveAt: number, largeText: boolean, updatedAt: number
}
export type ActiveSession = CookingSession | PairedSession
export type ScheduleRow = { slot: Slot, stepIndex: number, at: number | null, minutes: number | null }
export type PairDraft = { ids: [string, string], serveAt: number, times: [StepTime[], StepTime[]] }
export type ScheduleGroups = { missing: ScheduleRow[], waiting: ScheduleRow[], timed: ScheduleRow[] }

const timedAction = /^(?:air-fry|bake|beat|blend|boil|braise|broil|chill|cook|cool|drain|ferment|freeze|fry|grill|heat|knead|marinate|microwave|mix|poach|proof|reduce|refrigerate|rest|roast|saut[eé]|sear|simmer|smoke|soak|steam|steep|stir|toast|warm|whip|whisk)(?=\s)/i
const qualifiedAction = /\b(?:about|after|again|alternately|and|approximately|as|batch(?:es)?|before|between|during|each|every|first|for|hours?|hrs?|if|minutes?|mins?|more|once|or|per|repeat\w*|roughly|rounds?|seconds?|secs?|sides?|then|times|twice|unless|until|when|while)\b/i

/** Estimate a single timed action. A timed fragment of a longer step is insufficient. */
export function estimate(step: string): StepTime {
  const unknown: StepTime = { minutes: null, origin: 'unknown' }
  const instruction = step.trim()
  const action = timedAction.exec(instruction)
  if (!action) return unknown
  const remainder = instruction.slice(action[0].length)
  const match = /^\s+(?:(?:([\p{L}\p{N} °'’%-]+?)\s+)?for\s+)?(\d+)\s*-?\s*(minutes?|mins?|hours?|hrs?|seconds?|secs?)\.?$/iu.exec(remainder)
  if (!match || (match[1] && qualifiedAction.test(match[1]))) return unknown
  const minutes = Number(match[2]) * (/^h/i.test(match[3]) ? 60 : /^s/i.test(match[3]) ? 1 / 60 : 1)
  return Number.isInteger(minutes) && minutes > 0 && minutes <= 180 ? { minutes, origin: 'instruction' } : unknown
}

/** An unknown duration only invalidates starts upstream of it in its own dish. */
export function buildSchedule(input: PairDraft): ScheduleRow[] {
  const rows: ScheduleRow[] = []
  for (const slot of [0, 1] as const) {
    let at: number | null = input.serveAt
    const times = input.times[slot]
    for (let stepIndex = times.length - 1; stepIndex >= 0; stepIndex--) {
      const { minutes, origin } = times[stepIndex]
      const known = minutes !== null && Number.isInteger(minutes) && minutes <= 180 &&
        (origin === 'manual' ? minutes >= 0 : origin === 'instruction' && minutes > 0)
      at = known && at !== null ? at - minutes * 60000 : null
      rows.push({ slot, stepIndex, minutes: known ? minutes : null, at })
    }
  }
  return rows.sort(scheduleOrder)
}

function scheduleOrder(a: ScheduleRow, b: ScheduleRow) {
  return (a.at ?? Infinity) - (b.at ?? Infinity) || a.slot - b.slot || a.stepIndex - b.stepIndex
}

export function groupSchedule(rows: readonly ScheduleRow[]): ScheduleGroups {
  const groups: ScheduleGroups = { missing: [], waiting: [], timed: [] }
  for (const row of [...rows].sort(scheduleOrder)) {
    const group = row.minutes === null ? 'missing' : row.at === null ? 'waiting' : 'timed'
    groups[group].push(row)
  }
  return groups
}

export function sameScheduleDay(a: number, b: number): boolean {
  return new Date(a).toDateString() === new Date(b).toDateString()
}

export function formatScheduleDate(at: number): string {
  return new Date(at).toLocaleDateString(undefined, { dateStyle: 'full' })
}

export function formatScheduleTime(at: number, serveAt: number): string {
  const date = new Date(at)
  const offset = date.getTimezoneOffset()
  const repeated = [-86400000, 86400000].some(day => {
    const change = new Date(at + day).getTimezoneOffset() - offset
    if (!change) return false
    const alternate = new Date(at + change * 60000)
    return alternate.getTimezoneOffset() !== offset && alternate.getHours() === date.getHours() &&
      alternate.getMinutes() === date.getMinutes() && sameScheduleDay(+alternate, at)
  })
  return date.toLocaleTimeString(undefined, {
    hour: 'numeric', minute: '2-digit',
    timeZoneName: repeated || offset !== new Date(serveAt).getTimezoneOffset() ? 'shortOffset' : undefined,
  })
}

export function formatScheduleTimestamp(at: number): string {
  return new Date(at).toLocaleString(undefined, {
    weekday: 'long', month: 'long', day: 'numeric', year: 'numeric',
    hour: 'numeric', minute: '2-digit', second: '2-digit', timeZoneName: 'shortOffset',
  })
}
