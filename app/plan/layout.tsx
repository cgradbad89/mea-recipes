import Navigation from '@/components/Navigation'

export default function AppLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="min-h-screen">
      <Navigation />
      <main className="mea-main flex flex-col">
        <div className="flex-1">
          {children}
        </div>
      </main>
    </div>
  )
}
