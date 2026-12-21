import type { Metadata } from 'next'
import localFont from 'next/font/local'
import './globals.css'
import { AuthProvider } from '@/lib/AuthContext'
import { CookingSessionProvider } from '@/components/CookingSessionProvider'
import { AppDataProvider } from '@/components/AppDataProvider'
import HubBanner from '@/components/HubBanner'
import { Analytics } from '@vercel/analytics/next'
import { SpeedInsights } from '@vercel/speed-insights/next'

const cormorant = localFont({
  src: [
    { path: './fonts/cormorant-garamond.woff2', weight: '300 700', style: 'normal' },
    { path: './fonts/cormorant-garamond-italic.woff2', weight: '300 700', style: 'italic' },
  ],
  variable: '--font-cormorant',
  display: 'swap',
  adjustFontFallback: 'Times New Roman',
})

const dmSans = localFont({
  src: './fonts/dm-sans.woff2',
  weight: '300 600',
  style: 'normal',
  variable: '--font-dm-sans',
  display: 'swap',
})

export const metadata: Metadata = {
  title: 'MEA Recipes',
  description: 'Your personal recipe collection',
}

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" data-scroll-behavior="smooth" className={`${cormorant.variable} ${dmSans.variable}`}>
      <body className="bg-ink text-cream font-body antialiased min-h-screen">
        <AuthProvider>
          <AppDataProvider>
            <CookingSessionProvider>
              <HubBanner />
              {children}
            </CookingSessionProvider>
          </AppDataProvider>
        </AuthProvider>
        <Analytics />
        <SpeedInsights />
      </body>
    </html>
  )
}
