// Week document identity follows the local calendar, including across DST.
export function weekIDFromDate(date: Date): string {
  const monday = new Date(date)
  const day = monday.getDay()
  monday.setDate(monday.getDate() - day + (day === 0 ? -6 : 1))
  return localDateISO(monday)
}

export function localDateISO(date: Date): string {
  const year = String(date.getFullYear()).padStart(4, '0')
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const dayOfMonth = String(date.getDate()).padStart(2, '0')
  return `${year}-${month}-${dayOfMonth}`
}

// Browser memory only: never use the original non-Monday key for a Firestore read.
export function normalizeRememberedWeekID(value: string | null): string | null {
  if (!value || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return null
  const [year, month, day] = value.split('-').map(Number)
  const date = new Date(value + 'T12:00:00')
  if (!Number.isFinite(date.getTime()) || date.getFullYear() !== year ||
      date.getMonth() + 1 !== month || date.getDate() !== day) return null
  return weekIDFromDate(date)
}

export function cookingStreaks(activeWeeks: string[], today: Date) {
  const currentWeek = weekIDFromDate(today)
  let previous = ''
  let run = 0
  let longestStreak = 0
  let streak = 0
  for (const week of [...new Set(activeWeeks)].sort()) {
    if (week > currentWeek || normalizeRememberedWeekID(week) !== week) continue
    const prior = new Date(week + 'T12:00:00')
    prior.setDate(prior.getDate() - 7)
    run = previous === weekIDFromDate(prior) ? run + 1 : 1
    longestStreak = Math.max(longestStreak, run)
    if (week === currentWeek) streak = run
    previous = week
  }
  return { streak, longestStreak }
}
