import Link from 'next/link'

export default function NotFound() {
  return (
    <main className="warm-page min-h-screen flex flex-col items-center justify-center gap-4">
      <h1 className="font-display text-3xl">Page not found</h1>
      <Link className="btn-ghost" href="/recipes">My recipes</Link>
    </main>
  )
}
