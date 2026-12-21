import { describe, expect, it } from 'vitest'
import { parseCookingSession, type CookingSession, type CookingTimer } from '@/lib/cookingSession'

const timer: CookingTimer = {
  id: 'timer', label: 'Rice', status: 'running', totalSeconds: 30, endsAt: 31_000, remainingMs: 30_000,
}
const session: CookingSession = {
  version: 1, sessionId: 'opaque', ownerUid: 'A', recipeId: 'rice', sourceHash: 'ab'.repeat(32),
  stepIndex: 0, checkedIndices: [3, 1], largeText: true, timers: [timer], updatedAt: 1000,
}
const parse = (value: unknown) => parseCookingSession(JSON.stringify(value), 'A')

describe('tab cooking data', () => {
  it('round trips the entire allowlist, retaining independent equal labels', () => {
    const value = { ...session, timers: [
      timer, { ...timer, id: 'two', status: 'paused', endsAt: null },
      { ...timer, id: 'three', status: 'finished', endsAt: null, remainingMs: 0 },
    ] }
    expect(parse(value)).toEqual(value)
  })
  it('fails closed on bad JSON, missing or primitive data', () => {
    for (const raw of ['{', null, '[]', 'false', 'null', '"abc"', '{}']) expect(parseCookingSession(raw, 'A')).toBeNull()
  })
  it('rejects duplicate and non-index checklist values', () => {
    for (const checkedIndices of [[1, 1], [-1], ['2'], [0.1], null]) {
      expect(parse({ ...session, checkedIndices })).toBeNull()
    }
  })
  it('requires an actual finite timestamp', () => {
    for (const updatedAt of [Infinity, -1, '1', 9e15, null]) expect(parse({ ...session, updatedAt })).toBeNull()
  })
  it.each([
    { version: 2 }, { sessionId: ' ' }, { ownerUid: 'B' }, { recipeId: '' }, { recipeId: '../rice' },
    { sourceHash: 'abc' }, { sourceHash: 'z'.repeat(64) }, { stepIndex: 1.2 }, { stepIndex: -1 },
    { largeText: 1 }, { messages: [] },
    { timers: [timer, timer] },
  ])('rejects invalid session fields %j', changes => {
    expect(parse({ ...session, ...changes })).toBeNull()
  })
  it('permits short timer names only', () => {
    for (const label of ['', ' ', 'a'.repeat(81), 0]) expect(parse({ ...session, timers: [{ ...timer, label }] })).toBeNull()
  })
  it.each([
    { id: '' }, { endsAt: null }, { status: 'paused' },
    { totalSeconds: 0 }, { remainingMs: 30001 }, { remainingMs: -1 },
    { status: 'paused', endsAt: null, remainingMs: 0 }, { status: 'finished', endsAt: null },
    { status: 'active' }, { instructions: ['private'] },
  ])('rejects invalid timer fields %j', changes => {
    expect(parse({ ...session, timers: [{ ...timer, ...changes }] })).toBeNull()
  })
})
