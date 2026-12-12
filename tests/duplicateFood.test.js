import { it, expect } from 'vitest'
import { duplicateCandidates } from '../scripts/audit-duplicate-food.mjs'

it('flags exact and serving-suffixed names only on the same diary day at the same calories', () => {
  const row = { id: 'a', date: '2026-08-13', name: 'Plain yogurt', nutrition: { calories: 80 } }
  const entries = [
    row,
    { ...row, id: 'b', name: 'PLAIN YOGURT, 1 cup' },
    { ...row, id: 'c', date: '2026-08-14T02:00:00Z' },
    { ...row, id: 'd', date: '2026-08-14' },
    { ...row, id: 'e', nutrition: { calories: 160 } },
    { ...row, id: 'f', name: 'Plain yogurt with honey' },
  ]
  expect(duplicateCandidates(entries).map(g => g.candidates.map(c => c.id))).toEqual([['a', 'b', 'c']])
})
