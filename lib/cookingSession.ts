import type { ActiveSession, Dish, PairedSession, StepTime } from './serveTogether'

export type CookingTimer = {
  id: string
  label: string
  totalSeconds: number
  status: 'running' | 'paused' | 'finished'
  endsAt: number | null
  remainingMs: number
}

export type CookingSession = {
  version: 1
  sessionId: string
  ownerUid: string
  recipeId: string
  sourceHash: string
  stepIndex: number
  checkedIndices: number[]
  largeText: boolean
  timers: CookingTimer[]
  updatedAt: number
}

const nonempty = (value: unknown): value is string => typeof value === 'string' && !!value.trim()
const index = (value: number) => Number.isSafeInteger(value) && value >= 0
const timestamp = (value: number) => index(value) && value <= 8.64e15

function validTimer(timer: CookingTimer) {
  if (!timer || Object.keys(timer).length !== 6 || !nonempty(timer.id) ||
      !nonempty(timer.label) || timer.label.length > 80 ||
      !index(timer.totalSeconds) || !timer.totalSeconds || !timestamp(timer.totalSeconds * 1000) ||
      !index(timer.remainingMs) || timer.remainingMs > timer.totalSeconds * 1000) return false
  if (timer.status === 'running') return timer.endsAt !== null && timestamp(timer.endsAt) && timer.remainingMs > 0
  if (timer.endsAt !== null) return false
  return timer.status === 'paused' ? timer.remainingMs > 0 : timer.status === 'finished' && timer.remainingMs === 0
}

export function parseCookingSession(raw: string | null, ownerUid: string): CookingSession | null {
  if (!raw || !nonempty(ownerUid)) return null
  try {
    const value: CookingSession = JSON.parse(raw)
    if (!value || Object.keys(value).length !== 10 || value.version !== 1 || value.ownerUid !== ownerUid ||
        !nonempty(value.sessionId) || !nonempty(value.recipeId) || value.recipeId.includes('/') ||
        typeof value.sourceHash !== 'string' || !/^[a-f0-9]{64}$/.test(value.sourceHash) ||
        !index(value.stepIndex) || !timestamp(value.updatedAt) || typeof value.largeText !== 'boolean' ||
        !Array.isArray(value.checkedIndices) || !value.checkedIndices.every(index) ||
        new Set(value.checkedIndices).size !== value.checkedIndices.length ||
        !Array.isArray(value.timers) || !value.timers.every(validTimer) ||
        new Set(value.timers.map(t => t.id)).size !== value.timers.length) return null
    // A malformed surrogate cannot be used in an encoded detail link.
    encodeURIComponent(value.recipeId)
    return value
  } catch {
    return null
  }
}

function validTime(time: StepTime) {
  if (!time || Object.keys(time).length !== 2) return false
  if (time.origin === 'unknown') return time.minutes === null
  return time.minutes !== null && index(time.minutes) && time.minutes <= 180 &&
    (time.origin === 'manual' || (time.origin === 'instruction' && time.minutes > 0))
}

function validDish(dish: Dish, updated: number) {
  if (!dish || Object.keys(dish).length !== 8 || !nonempty(dish.recipeId) ||
      dish.recipeId.length > 1500 || /[/\x00-\x1f]|^\.{1,2}$/.test(dish.recipeId) ||
      typeof dish.sourceHash !== 'string' || !/^[a-f0-9]{64}$/.test(dish.sourceHash)) return false
  encodeURIComponent(dish.recipeId)
  return index(dish.stepIndex) && Array.isArray(dish.times) && dish.times.length <= 500 &&
    dish.stepIndex < dish.times.length && dish.times.every(validTime) &&
    Array.isArray(dish.checkedIndices) && dish.checkedIndices.length <= 1000 &&
    dish.checkedIndices.every(i => index(i) && i < 1000) &&
    new Set(dish.checkedIndices).size === dish.checkedIndices.length &&
    Array.isArray(dish.timers) && dish.timers.length <= 64 &&
    dish.timers.every(t => validTimer(t) && t.id.length <= 128 &&
      (t.endsAt === null || (t.endsAt > 0 && t.endsAt <= updated + t.remainingMs))) &&
    typeof dish.saved === 'boolean' && (dish.occurredAt === null ? !dish.saved :
      timestamp(dish.occurredAt) && dish.occurredAt > 0 && dish.occurredAt <= updated)
}

export function parseActiveSession(raw: string | null, ownerUid: string): ActiveSession | null {
  if (!raw || raw.length > 500000 || !nonempty(ownerUid)) return null
  try {
    const data = JSON.parse(raw)
    if (data?.version === 1) {
      const single = parseCookingSession(raw, ownerUid)
      return single && single.checkedIndices.length <= 1000 && single.timers.length <= 64 ? single : null
    }
    const pair: PairedSession = data
    if (pair?.version !== 2 || Object.keys(pair).length !== 8 ||
        pair.ownerUid !== ownerUid || !nonempty(pair.sessionId) || pair.sessionId.length > 128 ||
        !timestamp(pair.updatedAt) || !pair.updatedAt || !timestamp(pair.serveAt) || !pair.serveAt ||
        typeof pair.largeText !== 'boolean' || (pair.active !== 0 && pair.active !== 1) ||
        !Array.isArray(pair.dishes) || pair.dishes.length !== 2 ||
        !pair.dishes.every(d => validDish(d, pair.updatedAt)) ||
        pair.dishes[0].recipeId === pair.dishes[1].recipeId) return null
    const ids = pair.dishes.flatMap(d => d.timers.map(t => t.id))
    return new Set(ids).size === ids.length ? pair : null
  } catch {
    return null
  }
}
