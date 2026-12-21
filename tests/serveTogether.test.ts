import { describe, expect, it } from 'vitest'
import { buildSchedule, estimate, formatScheduleTime, groupSchedule, type Dish, type PairedSession, type PairDraft, type StepTime } from '@/lib/serveTogether'
import { parseActiveSession, parseCookingSession } from '@/lib/cookingSession'

const at = (minute: number) => new Date(2026, 11, 20, 18, minute).getTime()
const manual = (minutes: number): StepTime => ({ minutes, origin: 'manual' })
const draft = (): PairDraft => ({
  ids: ['rice', 'soup'], serveAt: at(30), times: [[manual(10), manual(20)], [manual(5), manual(10)]],
})
const unknown: StepTime = { minutes: null, origin: 'unknown' }

describe('backward schedule', () => {
  it('merges independent starts without editing the input', () => {
    const plan = draft()
    expect(buildSchedule(plan).map(r => r.at)).toEqual([0, 10, 15, 20].map(at))
    expect(plan).toEqual(draft())
  })
  it('leaves a later start intact across a missing earlier time', () => {
    const plan = draft()
    plan.times[1][0] = unknown
    expect(buildSchedule(plan).map(r => r.at)).toEqual([at(0), at(10), at(20), null])
  })
  it('propagates missing times only upstream and within the dish', () => {
    const plan = draft()
    plan.times[0][1] = unknown
    expect(buildSchedule(plan).map(r => r.at)).toEqual([at(15), at(20), null, null])
  })
  it('uses stable slot then step ordering for simultaneous manual zeroes', () => {
    const plan = draft()
    plan.times = [[manual(0), manual(0)], [manual(0)]]
    expect(buildSchedule(plan).map(r => [r.slot, r.stepIndex, r.at])).toEqual([[0, 0, at(30)], [0, 1, at(30)], [1, 0, at(30)]])
  })
  it('shifts known starts by exactly ten minutes across a day boundary', () => {
    const plan = draft()
    plan.serveAt = new Date(2026, 11, 21, 0, 5).getTime()
    const rows = buildSchedule(plan)
    expect(new Date(rows[0].at!).getDate()).toBe(20)
    expect(buildSchedule({ ...plan, serveAt: plan.serveAt + 600000 }).map(r => r.at)).toEqual(rows.map(r => r.at! + 600000))
  })
})

// R09 recognized a time token even after untimed preparation or in certain qualifiers.
// The old results document the audit. The assertion covers the intended full-step rule.
it.each([
  ['Simmer for 20 minutes.', 20, 20],
  ['Bake for 1 hour.', 60, 60],
  ['Roast at 400°F for 25 minutes.', 25, 25],
  ['Steam for 120 seconds.', 2, 2],
  ['Cook for 5 to 10 minutes.', null, null],
  ['Heat for 5 minutes and cool for 3 minutes.', null, null],
  ['Stir every 2 minutes.', null, null],
  ['Cook for 3 minutes per side.', null, null],
  ['Cook for 3 minutes twice.', 3, null],
  ['Cook the chicken in batches for 5 minutes.', 5, null],
  ['Chop vegetables, then simmer for 20 minutes.', 20, null],
  ['While the rice cooks, prepare the sauce.', null, null],
  ['Cook until golden, approximately 5 to 8 minutes.', null, null],
  ['Cook until golden, about 8 minutes.', 8, null],
  ['Simmer for 20 minutes. Taste and season.', 20, null],
])('estimates %s (R09 %s, R09A %s)', (instruction, _r09Minutes, minutes) => {
  expect(estimate(instruction)).toEqual(minutes === null ? unknown : { minutes, origin: 'instruction' })
})

it('separates missing and waiting rows without changing the other dish or touching the source', () => {
  const plan = draft()
  plan.times[1][1] = unknown
  const rows = buildSchedule(plan)
  const groups = groupSchedule(Object.freeze(rows))
  expect(groups.missing).toEqual([{ slot: 1, stepIndex: 1, at: null, minutes: null }])
  expect(groups.waiting).toEqual([{ slot: 1, stepIndex: 0, at: null, minutes: 5 }])
  expect(groups.timed.map(row => [row.slot, row.at])).toEqual([[0, at(0)], [0, at(10)]])
})

it('orders all-unknown steps by dish and original step while leaving empty groups empty', () => {
  const plan = draft()
  plan.times = [[unknown, unknown], [unknown, unknown]]
  const groups = groupSchedule(buildSchedule(plan))
  expect(groups.missing.map(row => [row.slot, row.stepIndex])).toEqual([[0, 0], [0, 1], [1, 0], [1, 1]])
  expect(groups.waiting).toEqual([])
  expect(groups.timed).toEqual([])
})

it('keeps ordinary local clock text compact and preserves ties for a fully timed schedule', () => {
  const plan = draft()
  plan.times = [[manual(0), manual(0)], [manual(0)]]
  const groups = groupSchedule(buildSchedule(plan))
  expect(groups.missing).toEqual([])
  expect(groups.waiting).toEqual([])
  expect(groups.timed.map(row => [row.slot, row.stepIndex])).toEqual([[0, 0], [0, 1], [1, 0]])
  expect(formatScheduleTime(at(30), at(30))).toBe(new Date(at(30)).toLocaleTimeString(undefined, {
    hour: 'numeric', minute: '2-digit',
  }))
})

it('shows different offsets on both occurrences of a repeated local time', () => {
  const first = Date.parse('2026-11-01T01:30:00-04:00')
  const second = Date.parse('2026-11-01T01:30:00-05:00')
  for (const time of [first, second]) {
    expect(formatScheduleTime(time, time)).toBe(new Date(time).toLocaleTimeString(undefined, {
      hour: 'numeric', minute: '2-digit', timeZoneName: 'shortOffset',
    }))
  }
  expect(formatScheduleTime(first, second)).not.toEqual(formatScheduleTime(second, second))
})

it('adds an offset to a row separated from serving by a spring clock change', () => {
  const first = Date.parse('2026-03-08T01:55:00-05:00')
  const target = Date.parse('2026-03-08T03:05:00-04:00')
  expect(formatScheduleTime(first, target)).toBe(new Date(first).toLocaleTimeString(undefined, {
    hour: 'numeric', minute: '2-digit', timeZoneName: 'shortOffset',
  }))
})

const dish = (recipeId: string): Dish => ({
  recipeId, sourceHash: 'ab'.repeat(32), stepIndex: 0, checkedIndices: [1], times: [unknown, manual(180)],
  occurredAt: null, saved: false, timers: [],
})
const pair: PairedSession = { version: 2, ownerUid: 'owner', sessionId: 'pair', active: 0, serveAt: at(30),
  dishes: [dish('rice'), dish('soup')], updatedAt: at(0), largeText: false }
const parse = (input: unknown) => parseActiveSession(JSON.stringify(input), 'owner')
const timer = { id: 't', label: 'Boil', status: 'running', totalSeconds: 60, remainingMs: 60000, endsAt: at(1) }

describe('tab recovery', () => {
  it('retains version 1 without interpreting v2 as a single', () => {
    const single = { version: 1, ownerUid: 'owner', sessionId: 's', largeText: false, updatedAt: at(0),
      recipeId: 'rice', sourceHash: 'ac'.repeat(32), checkedIndices: [], timers: [], stepIndex: 0 }
    expect(parse(single)).toEqual(single)
    expect(parse({ ...single, version: 2 })).toBeNull()
    expect(parseCookingSession(JSON.stringify(pair), 'owner')).toBeNull()
  })
  it('retains a saved dish and an uncertain retry past the target', () => {
    const input = { ...pair, updatedAt: at(80), dishes: pair.dishes.map((d, i) => ({ ...d, saved: !i, occurredAt: at(1) })) }
    expect(parse(input)).toEqual(input)
  })
  it('rejects duplicate timer IDs across dishes', () => {
    expect(parse({ ...pair, dishes: pair.dishes.map(d => ({ ...d, timers: [timer] })) })).toBeNull()
  })
  it('accepts a valid elapsed deadline for silent reconciliation', () => {
    const input = { ...pair, updatedAt: at(3), dishes: [{ ...dish('a'), timers: [timer] }, dish('b')] }
    expect(parse(input)).toEqual(input)
  })
  it('rejects corrupt JSON and missing values', () => {
    for (const raw of [null, '{', 'false', '[]']) expect(parseActiveSession(raw, 'owner')).toBeNull()
  })
  it.each([
    { ownerUid: 'foreign' }, { sessionId: '' }, { active: 2 }, { serveAt: Infinity }, { version: 3 },
    { largeText: 1 }, { note: 'secret' }, { dishes: [dish('x')] }, { dishes: [dish('x'), dish('x')] },
  ])('rejects invalid session %j', patch => {
    expect(parse({ ...pair, ...patch })).toBeNull()
  })
  it.each([
    { stepIndex: 2 }, { checkedIndices: [0, 0] }, { checkedIndices: [-1] }, { sourceHash: 'bad' },
    { saved: true }, { occurredAt: at(1) }, { recipeId: 'bad/path' }, { messages: [] },
    { times: [manual(-1)] }, { times: [manual(181)] }, { times: [manual(0.1)] },
    { times: [{ minutes: 0, origin: 'instruction' }] }, { times: [{ minutes: 1, origin: 'unknown' }] },
    { times: [{ minutes: 2, origin: 'sample' }] }, { times: [] },
    { timers: [{ ...timer, endsAt: null }] }, { timers: [{ ...timer, status: 'finished' }] },
    { timers: [{ ...timer, label: 'x'.repeat(81) }] },
  ])('rejects invalid dish %j', patch => {
    expect(parse({ ...pair, dishes: [dish('a'), { ...dish('b'), ...patch }] })).toBeNull()
  })
  it('bounds each repeated structure', () => {
    for (const patch of [{ times: Array(501).fill(unknown) }, { checkedIndices: Array.from({ length: 1001 }, (_, i) => i) },
      { timers: Array.from({ length: 65 }, (_, i) => ({ ...timer, id: String(i) })) }]) {
      expect(parse({ ...pair, dishes: [dish('a'), { ...dish('b'), ...patch }] })).toBeNull()
    }
  })
})
