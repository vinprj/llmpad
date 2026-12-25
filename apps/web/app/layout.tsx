import type { Metadata } from 'next'
import { Plus_Jakarta_Sans, JetBrains_Mono } from 'next/font/google'
import { DemoProvider } from '@/components/DemoContext'
import { AppShell } from '@/components/AppShell'
import './globals.css'

const plusJakarta = Plus_Jakarta_Sans({
  subsets: ['latin'],
  weight: ['400', '500', '600', '700'],
  variable: '--font-sans',
  display: 'swap',
})

const jetbrainsMono = JetBrains_Mono({
  subsets: ['latin'],
  weight: ['400', '500', '600'],
  variable: '--font-mono',
  display: 'swap',
})

export const metadata: Metadata = {
  title: 'SetuKavach — Privacy & Support Ops Console',
  description:
    'Keep private customer details hidden from AI models, pause risky support actions for manager approval, and verify safety checks in plain English.',
  icons: {
    icon: "data:image/svg+xml,<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 32 32'><rect width='32' height='32' rx='8' fill='%230f766e'/><path d='M16 6l8 3.2v6.1c0 4.8-3.4 9.1-8 10.7-4.6-1.6-8-5.9-8-10.7V9.2L16 6z' fill='none' stroke='white' stroke-width='2' stroke-linejoin='round'/><path d='M12.5 16l2.4 2.4 4.8-4.8' fill='none' stroke='white' stroke-width='2' stroke-linecap='round' stroke-linejoin='round'/></svg>",
  },
}

const INIT_SCRIPT = `(function(){try{var d=document.documentElement;var m=localStorage.getItem('setukavach_theme_mode_v1');var t=localStorage.getItem('llmpad_theme');var dark=(m==='dark')||(m==='system'&&window.matchMedia('(prefers-color-scheme: dark)').matches)||(!m&&t==='dark');d.classList.toggle('dark',dark);var a=localStorage.getItem('setukavach_accent_v1');if(a){d.dataset.accent=a}else{d.dataset.accent='teal'}var mo=localStorage.getItem('setukavach_motion_v1');if(mo){d.dataset.motion=mo}else{d.dataset.motion='expressive'}}catch(e){}})();`

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html
      lang="en"
      data-accent="teal"
      data-motion="expressive"
      className={`${plusJakarta.variable} ${jetbrainsMono.variable}`}
      suppressHydrationWarning
    >
      <head>
        <script dangerouslySetInnerHTML={{ __html: INIT_SCRIPT }} />
      </head>
      <body className="font-sans antialiased">
        <DemoProvider>
          <AppShell>{children}</AppShell>
        </DemoProvider>
      </body>
    </html>
  )
}
