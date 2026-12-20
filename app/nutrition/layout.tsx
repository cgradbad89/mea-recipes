import Navigation from '@/components/Navigation'

export default function NutritionLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="min-h-screen">
      <Navigation />
      <main className="mea-main flex flex-col">
        <div className="warm-page flex-1">{children}</div>
      </main>
    </div>
  )
}
