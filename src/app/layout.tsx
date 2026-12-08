import type { Metadata, Viewport } from 'next'
import '@fontsource-variable/public-sans'
import '@fontsource-variable/source-serif-4'
import './globals.css'
import Providers from './providers'

export const metadata: Metadata = {
  title: 'PGM Performance Dashboard',
  description: 'Pure Golf Media — Client Performance Dashboard',
  // Installable on a phone's home screen as "Enquiries", with notifications for new enquiries
  manifest: '/manifest.webmanifest',
  appleWebApp: { capable: true, title: 'Enquiries', statusBarStyle: 'default' },
  icons: { icon: '/icons/icon-192.png', apple: '/icons/apple-touch-icon.png' },
}

export const viewport: Viewport = { themeColor: '#084724' }

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body className="antialiased">
        <Providers>{children}</Providers>
      </body>
    </html>
  )
}
