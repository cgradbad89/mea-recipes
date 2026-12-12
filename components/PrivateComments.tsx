'use client'

import { useState } from 'react'

export default function PrivateComments({ comments, onDelete }: { comments: string[]; onDelete: () => Promise<void> }) {
  const [busy, setBusy] = useState(false)
  const [removed, setRemoved] = useState(false)
  const [error, setError] = useState('')
  if (removed || !comments.length) return null
  async function remove() {
    setBusy(true)
    setError('')
    try {
      await onDelete()
      setRemoved(true)
    } catch {
      setError('Couldn’t remove these comments. Please retry.')
    } finally {
      setBusy(false)
    }
  }
  return <section className="my-4">
    <h3 className="font-display text-xl">Private source comments</h3>
    <ul className="list-disc pl-5 space-y-2">{comments.map((comment, index) => <li className="break-words" key={index}>{comment}</li>)}</ul>
    <button type="button" className="btn-ghost mt-3" disabled={busy} onClick={remove}>Delete source comments</button>
    {error && <p role="alert">{error}</p>}
  </section>
}
