import Navigation from '@/components/Navigation'
import SignInBanner from '@/components/SignInBanner'

export default function AppLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="min-h-screen">
      <Navigation />
      <main className="mea-main flex flex-col">
        <SignInBanner />
        <div className="warm-page flex-1">
          {children}
        </div>
      </main>
    </div>
  )
}
