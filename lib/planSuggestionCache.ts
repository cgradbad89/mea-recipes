export const MAX_PLAN_SUGGESTION_CACHE_ENTRIES = 10

export function setPlanSuggestionCacheEntry<T>(
  cache: ReadonlyMap<string, T>,
  key: string,
  value: T,
): Map<string, T> {
  const next = new Map(cache)
  next.delete(key)
  next.set(key, value)
  for (const oldest of next.keys()) {
    if (next.size <= MAX_PLAN_SUGGESTION_CACHE_ENTRIES) break
    next.delete(oldest)
  }
  return next
}

export function touchPlanSuggestionCacheEntry<T>(
  cache: ReadonlyMap<string, T>,
  key: string,
): Map<string, T> {
  let mostRecent: string | undefined
  for (const entryKey of cache.keys()) mostRecent = entryKey
  // The existing key may legitimately store undefined.
  const entry = cache.get(key)
  if (key !== mostRecent && (entry !== undefined || cache.has(key))) {
    const next = new Map(cache)
    next.delete(key)
    next.set(key, entry as T)
    return next
  }
  return cache instanceof Map ? cache : new Map(cache)
}
