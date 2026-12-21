'use client'

import { createContext, useContext, useLayoutEffect, useRef, useState } from 'react'
import { useAuth } from '@/lib/AuthContext'
import { parseCookingSession, type CookingSession } from '@/lib/cookingSession'

export type CookingSessionState = {
  ready: boolean
  session: CookingSession | null
  storageAvailable: boolean
  start: (next: CookingSession, expectedSessionId: string | null) => boolean
  update: (sessionId: string, change: (previous: CookingSession) => CookingSession) => void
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
  storage: { current: { owner?: string | null, stale: boolean } }) {
  let live = true
  let current: CookingSession | null = null
  let available = true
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

  function commit(next: CookingSession | null, persist = true) {
    current = next
    if (next) used.add(next.sessionId)
    if (persist) {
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
    if (next?.timers.some(t => t.status === 'running')) interval = window.setInterval(expire, 250)
    publish({ ready: true, session: current, storageAvailable: available, start, update, end })
  }

  function expire(restoring = false) {
    if (!live || !current) return
    const now = Date.now()
    let count = 0
    const timers = current.timers.map(t => {
      if (t.endsAt === null || t.endsAt > now) return t
      count++
      return { ...t, status: 'finished' as const, remainingMs: 0, endsAt: null }
    })
    if (!count) return
    commit({ ...current, timers, updatedAt: now })
    if (!restoring) for (let i = 0; i < count; i++) alertDone()
  }

  function start(next: CookingSession, expected: string | null) {
    if (!live || !owner || (current?.sessionId ?? null) !== expected || used.has(next.sessionId)) return false
    const valid = parseCookingSession(JSON.stringify(next), owner)
    if (!valid) return false
    silence()
    commit(valid)
    return true
  }

  function update(id: string, change: (previous: CookingSession) => CookingSession) {
    if (!live || !owner || !current || current.sessionId !== id) return
    expire()
    const before = current
    const next = change(structuredClone(before))
    if (!live || before !== current || next === before || next.sessionId !== id ||
        next.recipeId !== before.recipeId || next.sourceHash !== before.sourceHash) return
    const valid = parseCookingSession(JSON.stringify({ ...next, updatedAt: Date.now() }), owner)
    if (!valid) return
    if (!valid.timers.length) silence()
    if (valid.timers.some(t => t.status === 'running' &&
        !before.timers.some(old => old.id === t.id && old.endsAt === t.endsAt))) unlock()
    commit(valid)
  }

  function end(id: string) {
    if (!live || !current || current.sessionId !== id) return
    silence()
    commit(null)
  }

  let raw: string | null = null
  try { raw = sessionStorage.getItem(key) } catch { available = false }
  const changed = storage.current.owner !== undefined && storage.current.owner !== owner
  storage.current.owner = owner
  current = owner && !changed && !storage.current.stale ? parseCookingSession(raw, owner) : null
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
  const [bound, setBound] = useState<{ owner: string | null, state: CookingSessionState }>()
  useLayoutEffect(() => {
    if (owner === undefined) {
      setBound(undefined)
      return
    }
    return connect(owner, state => setBound({ owner, state }), storage)
  }, [owner])
  const value = bound && bound.owner === owner ? bound.state : waiting
  return <Context.Provider value={value}>{children}</Context.Provider>
}
