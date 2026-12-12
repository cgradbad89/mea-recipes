'use client'

import { useEffect, useState } from 'react'
import { latestMfpDiaryDate, mfpDateIsStale } from '@/lib/consumptionLog'

export default function MfpDiaryStatus({ uid, revision }: { uid: string; revision: number }) {
  const [date, setDate] = useState<string | null | undefined>(undefined)
  const [error, setError] = useState(false)
  const [retry, setRetry] = useState(0)
  const storageKey = 'mea-mfp-banner-' + uid
  const [dismissed, setDismissed] = useState(() => {
    try { return sessionStorage.getItem(storageKey) } catch { return null }
  })
  useEffect(() => {
    let active = true
    setError(false)
    setDate(undefined)
    latestMfpDiaryDate(uid).then(value => { if (active) setDate(value) })
      .catch(() => { if (active) setError(true) })
    return () => { active = false }
  }, [uid, revision, retry])
  if (error) return <p role="status" className="mb-4 text-sm">MyFitnessPal entry date unavailable. <button className="underline" onClick={() => setRetry(n => n + 1)}>Retry date lookup</button></p>
  if (date === undefined) return null
  const stale = date !== null && mfpDateIsStale(date)
  const dismissal = date ?? 'empty'
  return <section aria-label="MyFitnessPal diary" className="mb-4 text-sm">
    <p>{date ? <>Last MyFitnessPal entry <time dateTime={date}>{date}</time></> : 'No MyFitnessPal entries found.'}</p>
    {(stale || date === null) && dismissed !== dismissal && <div className="mt-2 flex items-center gap-3 rounded-xl border border-amber/30 p-3">
      <p>{stale ? 'Three or more diary days have passed without a new MyFitnessPal entry.' : 'No imported diary entries are available yet.'} Check the MyFitnessPal session if you expected an import.</p>
      <button className="btn-ghost" onClick={() => {
        setDismissed(dismissal)
        try { sessionStorage.setItem(storageKey, dismissal) } catch { /* session storage unavailable */ }
      }} aria-label="Dismiss sync warning">Dismiss</button>
    </div>}
  </section>
}
