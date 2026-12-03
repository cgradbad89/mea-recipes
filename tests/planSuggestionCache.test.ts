import { describe, expect, it } from 'vitest'
import {
  MAX_PLAN_SUGGESTION_CACHE_ENTRIES,
  setPlanSuggestionCacheEntry,
  touchPlanSuggestionCacheEntry,
} from '@/lib/planSuggestionCache'

describe('plan suggestion cache', () => {
  it('inserts into an empty cache without mutating it', () => {
    const input = new Map<string, object>()
    const value = { suggestions: [] }
    const result = setPlanSuggestionCacheEntry(input, 'exact', value)

    expect(input.size).toBe(0)
    expect([...result.keys()]).toEqual(['exact'])
    expect(result.get('exact')).toBe(value)
  })

  it('replaces an existing entry and promotes it', () => {
    const input = new Map([['first', 1], ['second', 2]])

    expect([...setPlanSuggestionCacheEntry(input, 'first', 3)]).toEqual([['second', 2], ['first', 3]])
    expect([...input]).toEqual([['first', 1], ['second', 2]])
  })

  it('maintains the ten-entry limit and insertion-order eviction over repeated updates', () => {
    expect(MAX_PLAN_SUGGESTION_CACHE_ENTRIES).toBe(10)
    let cache = new Map<string, number>()
    for (let i = 0; i < 50; i++) {
      cache = setPlanSuggestionCacheEntry(cache, `key-${i}`, i)
      expect(cache.size).toBe(Math.min(i + 1, 10))
    }
    expect([...cache.values()]).toEqual([40, 41, 42, 43, 44, 45, 46, 47, 48, 49])
  })

  it('touches a retained key, including a key with undefined value, before eviction', () => {
    const input = new Map<string, number | undefined>(Array.from({ length: 10 }, (_, i) => [`key-${i}`, i || undefined]))
    const touched = touchPlanSuggestionCacheEntry(input, 'key-0')
    const result = setPlanSuggestionCacheEntry(touched, 'key-10', 10)

    expect([...input.keys()][0]).toBe('key-0')
    expect(touched.get('key-0')).toBeUndefined()
    expect([...result.keys()]).toEqual(['key-2', 'key-3', 'key-4', 'key-5', 'key-6', 'key-7', 'key-8', 'key-9', 'key-0', 'key-10'])
  })

  it('reuses the Map when a key is missing or already most recent', () => {
    const input = new Map([['first', 1], ['second', 2]])

    expect(touchPlanSuggestionCacheEntry(input, 'missing')).toBe(input)
    expect(touchPlanSuggestionCacheEntry(input, 'second')).toBe(input)
  })

  it('keeps complete distinct context strings and their values', () => {
    const common = ['owner', 'week', 'ingredient-overlap-v3', 'both', 'effective text'.repeat(2000)]
    const first = JSON.stringify([...common, ['shared lime', 'unmatched can of tomatoes']])
    const second = JSON.stringify([...common, ['shared lime', 'unmatched fresh tomatoes']])
    const cache = setPlanSuggestionCacheEntry(setPlanSuggestionCacheEntry(new Map<string, string>(), first, 'one'), second, 'two')

    expect([...cache]).toEqual([[first, 'one'], [second, 'two']])
  })
})
