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
