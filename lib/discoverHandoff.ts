'use client'

let pending: { uid: string; query: string } | null = null

export function stageDiscoverSearch(uid: string, query: string): void {
  const text = query.trim()
  pending = uid.trim() && text ? { uid, query: text } : null
}

export function takeDiscoverSearch(uid: string): string | null {
  const entry = pending
  clearDiscoverSearch()
  return entry?.uid === uid ? entry.query : null
}

export function clearDiscoverSearch(): void {
  pending = null
}
