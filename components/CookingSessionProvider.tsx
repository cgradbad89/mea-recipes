'use client'

import { createContext, useContext, useLayoutEffect, useRef, useState } from 'react'
import { useAuth } from '@/lib/AuthContext'
import { parseActiveSession } from '@/lib/cookingSession'
import type { ActiveSession, PairedSession } from '@/lib/serveTogether'
import { useAppData } from './AppDataProvider'
import { computeCookingMappingSourceHash } from '@/lib/cookingStepMapping'
import { getRecipeMeta } from '@/lib/userdata'
import { detectIngredientHeader, getRecipeById, parseRecipeContent } from '@/lib/recipes'

function members(session: ActiveSession) {
  return session.version === 1 ? [session] : session.dishes
}
function timersOf(session: ActiveSession) {
  return members(session).flatMap(dish => dish.timers)
}

export type CookingSessionState = {
  temporary?: boolean
  startTemporary?: (pair: PairedSession) => boolean
  isCurrent?: (id: string | null) => boolean
  pairStatus?: 'checking' | 'unavailable' | 'missing' | 'denied' | 'changed' | 'verified'
  retryPair?: () => void
  ready: boolean
  session: ActiveSession | null
  storageAvailable: boolean
  start: (next: ActiveSession, expectedSessionId: string | null) => boolean
  update: (sessionId: string, change: (previous: ActiveSession) => ActiveSession) => void
  end: (sessionId: string) => void
}

const key = 'mea-cooking-session-v1'
const Context = createContext<CookingSessionState | null>(null)
const waiting: CookingSessionState = {
  ready: false, session: null, storageAvailable: false,
  start: () => false, update: () => {}, end: () => {},
}

export function useCookingSession(): CookingSessionState | null {
  return useContext(Context)
}

// One live closure per settled identity. Handlers captured by a retired tree can
// never acquire a later identity, even when the same UID signs back in.
function connect(owner: string | null, publish: (state: CookingSessionState) => void,
  storage: { current: { owner?: string | null, stale: boolean } }, verifiedPair: React.RefObject<string | null>) {
  let live = true
  let current: ActiveSession | null = null
  let available = true
  let temporary = false
  const isCurrent = (id: string | null) => live && (current?.sessionId ?? null) === id
  let audio: AudioContext | undefined
  let interval: number | undefined
  const used = new Set<string>()

  function silence() {
    audio?.close?.().catch(() => {})
    audio = undefined
  }

  function unlock() {
    try {
      const Context = window.AudioContext || (window as Window & { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
      if (Context) audio ??= new Context()
      if (audio?.state === 'suspended') void audio.resume().catch(() => {})
    } catch { /* visual alert still works */ }
  }

  function alertDone() {
    try { navigator.vibrate?.([200, 100, 200]) } catch { /* optional */ }
    if (!audio) return
    try {
      for (const offset of [0, 0.35, 0.7]) {
        const at = audio.currentTime + offset
        const osc = audio.createOscillator(), gain = audio.createGain()
        osc.connect(gain)
        gain.connect(audio.destination)
        osc.frequency.value = 880
        gain.gain.setValueAtTime(0.0001, at)
        gain.gain.exponentialRampToValueAtTime(0.3, at + 0.02)
        gain.gain.exponentialRampToValueAtTime(0.0001, at + 0.25)
        osc.start(at)
        osc.stop(at + 0.26)
      }
    } catch { /* best effort */ }
  }

  function commit(next: ActiveSession | null, persist = true) {
    current = next
    if (next) used.add(next.sessionId)
    if (persist && !temporary) {
      try {
        if (next) sessionStorage.setItem(key, JSON.stringify(next))
        else sessionStorage.removeItem(key)
        available = true
        storage.current.stale = false
      } catch {
        available = false
        storage.current.stale = true
        // Quota failure can still leave the previous, now stale, value readable.
        try { sessionStorage.removeItem(key) } catch { /* storage denied */ }
      }
    }
    clearInterval(interval)
    if (next && timersOf(next).some(t => t.status === 'running')) interval = window.setInterval(expire, 250)
    publish({ ready: true, session: current, storageAvailable: available && !temporary, temporary, startTemporary, isCurrent, start, update, end })
  }

  function expire(restoring = false) {
    if (!live || !current) return
    const now = Date.now()
    let count = 0
    if (!timersOf(current).some(t => t.endsAt !== null && t.endsAt <= now)) return
    const next = structuredClone(current)
    for (const timer of timersOf(next)) {
      if (timer.endsAt === null || timer.endsAt > now) continue
      count++
      timer.status = 'finished'
      timer.remainingMs = 0
      timer.endsAt = null
    }
    if (!count) return
    commit({ ...next, updatedAt: now })
    if (!restoring && (next.version === 1 || verifiedPair.current === next.sessionId)) for (let i = 0; i < count; i++) alertDone()
  }

  // A guest or unavailable digest never enters the storage serializer.
  function startTemporary(pair: PairedSession) {
    if (!live || current || used.has(pair.sessionId) || pair.ownerUid !== (owner ?? '')) return false
    temporary = true
    commit(structuredClone(pair), false)
    return true
  }

  function start(next: ActiveSession, expected: string | null) {
    if (!live || !owner || (current?.sessionId ?? null) !== expected || used.has(next.sessionId)) return false
    const valid = parseActiveSession(JSON.stringify(next), owner)
    if (!valid) return false
    silence()
    temporary = false
    commit(valid)
    return true
  }

  function update(id: string, change: (previous: ActiveSession) => ActiveSession) {
    if (!live || !current || current.sessionId !== id) return
    expire()
    const before = current
    const next = change(structuredClone(before))
    if (!live || before !== current || next === before || next.sessionId !== id ||
        next.version !== before.version || members(next).some((dish, i) => {
          const prior = members(before)[i]
          return dish.recipeId !== prior.recipeId || dish.sourceHash !== prior.sourceHash
        })) return
    if (before.version === 2 && next.version === 2 && before.dishes.some((old, i) =>
      (old.saved && !next.dishes[i].saved) || (old.occurredAt !== null && old.occurredAt !== next.dishes[i].occurredAt))) return
    const updated = { ...next, updatedAt: Date.now() }
    const valid = temporary ? updated : owner && parseActiveSession(JSON.stringify(updated), owner)
    if (!valid) return
    if (!timersOf(valid).length) silence()
    if (timersOf(valid).some(t => t.status === 'running' &&
        !timersOf(before).some(old => old.id === t.id && old.endsAt === t.endsAt))) unlock()
    commit(valid)
  }

  function end(id: string) {
    if (!live || !current || current.sessionId !== id) return
    silence()
    temporary = false
    commit(null)
  }

  let raw: string | null = null
  try { raw = sessionStorage.getItem(key) } catch { available = false }
  const changed = storage.current.owner !== undefined && storage.current.owner !== owner
  storage.current.owner = owner
  current = owner && !changed && !storage.current.stale ? parseActiveSession(raw, owner) : null
  commit(current, changed || (!current && (raw !== null || !owner || storage.current.stale)))
  const refresh = () => expire()
  expire(true)
  window.addEventListener('focus', refresh)
  window.addEventListener('pageshow', refresh)
  document.addEventListener('visibilitychange', refresh)
  return () => {
    live = false
    clearInterval(interval)
    window.removeEventListener('focus', refresh)
    window.removeEventListener('pageshow', refresh)
    document.removeEventListener('visibilitychange', refresh)
    silence()
  }
}

export function CookingSessionProvider({ children }: { children: React.ReactNode }): React.ReactElement {
  const { user, loading } = useAuth()
  const owner = loading ? undefined : user?.uid ?? null
  const storage = useRef<{ owner?: string | null, stale: boolean }>({ stale: false })
  const verifiedPair = useRef<string | null>(null)
  const [bound, setBound] = useState<{ owner: string | null, state: CookingSessionState }>()
  useLayoutEffect(() => {
    if (owner === undefined) {
      setBound(undefined)
      return
    }
    return connect(owner, state => setBound({ owner, state }), storage, verifiedPair)
  }, [owner])
  const value = bound && bound.owner === owner ? bound.state : waiting
  const { recipes, recipesLoading, recipesError, metas, metasLoading, metasError } = useAppData()
  const pair = value.session?.version === 2 ? value.session : null
  const sources = pair?.dishes.map(d => {
    const recipe = recipes?.find(r => r.id === d.recipeId)
    return recipe && (metas[d.recipeId]?.overrides?.content || recipe.content)
  })
  const checking = recipesLoading || metasLoading
  const [retry, setRetry] = useState(0)
  const unavailable = recipesError || metasError
  // Bind reads to this settled owner, pair and both effective sources. Progress
  // and countdown changes do not restart access checks.
  const key = pair && !value.temporary && !checking && !unavailable && sources?.every(Boolean)
    ? JSON.stringify([owner, pair.sessionId, pair.dishes.map(d => d.recipeId), sources, retry]) : ''
  type Check = { key: string, hashes?: string[], error?: CookingSessionState['pairStatus'] }
  const [verified, setVerified] = useState<Check>()
  useLayoutEffect(() => {
    if (!key) {
      setVerified(undefined)
      return
    }
    let live = true
    const [uid, , ids, content]: [string, string, string[], string[]] = JSON.parse(key)
    Promise.all(ids.map(async (id, i) => {
      const [row, meta] = await Promise.all([getRecipeById(id), getRecipeMeta(uid, id)])
      if (!row || row.id !== id) return 'missing'
      const source = meta?.overrides?.content || row.content
      if (source !== content[i]) return 'changed'
      const { ingredients, instructions } = parseRecipeContent(source)
      return computeCookingMappingSourceHash(ingredients, instructions)
    })).then(hashes => {
      if (live) setVerified({ key, hashes })
    }).catch(error => {
      if (live) setVerified({ key, error: error?.code === 'permission-denied' ? 'denied' : 'unavailable' })
    })
    return () => { live = false }
  }, [key])
  const pairStatus = checking ? 'checking' : unavailable ? 'unavailable' : !sources?.every(Boolean) ? 'missing' :
    value.temporary ? 'verified' : !key || verified?.key !== key ? 'checking' : verified.error ??
    (verified.hashes?.includes('missing') ? 'missing' : pair?.dishes.every((dish, i) => {
      const { ingredients, instructions } = parseRecipeContent(sources[i]!)
      return dish.sourceHash === verified.hashes?.[i] && instructions.length === dish.times.length &&
        dish.checkedIndices.every(j => j < ingredients.length && !detectIngredientHeader(ingredients[j]).isHeader)
    }) ? 'verified' : 'changed')
  useLayoutEffect(() => {
    verifiedPair.current = pairStatus === 'verified' && pair ? pair.sessionId : null
    return () => { verifiedPair.current = null }
  }, [pair, pairStatus])
  return <Context.Provider value={pair ? { ...value, pairStatus, retryPair: () => setRetry(n => n + 1) } : value}>{children}</Context.Provider>
}
