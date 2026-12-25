'use client'

import React, { useState } from 'react'
import Link from 'next/link'
import { usePathname } from 'next/navigation'
import {
  BarChart3,
  BookOpen,
  CheckCircle2,
  FileText,
  FlaskConical,
  Home,
  Inbox,
  KeyRound,
  Menu,
  Moon,
  Palette,
  ShieldCheck,
  SlidersHorizontal,
  Sun,
  UserCog,
  X,
} from 'lucide-react'
import { getHealthSummary } from '@/lib/plain-language'
import { useDemo } from './DemoContext'
import { DemoSwitcher } from './DemoSwitcher'
import { HealthIcon, StatusBadge } from './StatusBadge'

const PRIMARY_NAV = [
  { href: '/', label: 'Overview', icon: Home },
  { href: '/ops', label: 'Support Queue', icon: Inbox },
  { href: '/sandbox', label: 'Privacy Sandbox', icon: FlaskConical },
  { href: '/policies', label: 'Rules & Policies', icon: BookOpen },
  { href: '/agents', label: 'Tune Agents', icon: SlidersHorizontal },
  { href: '/evals', label: 'Safety Checks', icon: CheckCircle2 },
  { href: '/audit', label: 'Activity Log', icon: FileText },
  { href: '/usage', label: 'Usage & Quotas', icon: BarChart3 },
]

const ADMIN_NAV = [
  { href: '/integrations', label: 'API & Connections', icon: KeyRound },
  { href: '/appearance', label: 'Appearance', icon: Palette },
  { href: '/account', label: 'Account & Team', icon: UserCog },
]

const ALL_NAV = [...PRIMARY_NAV, ...ADMIN_NAV]

export function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname()
  const { profile, theme, toggleTheme, health, refreshHealth } = useDemo()
  const [mobileOpen, setMobileOpen] = useState(false)

  const summary = getHealthSummary(health)
  const needsAttention = health !== null && health.mode !== 'live'

  const currentNav =
    ALL_NAV.find((item) => (item.href === '/' ? pathname === '/' : pathname.startsWith(item.href))) ??
    PRIMARY_NAV[0]

  return (
    <div className="flex min-h-screen bg-[var(--bg-canvas)] text-[var(--text-primary)]">
      {/* Desktop M3 Expressive Navigation Drawer Rail */}
      <aside className="hidden lg:sticky lg:top-0 lg:flex lg:h-screen lg:w-[236px] lg:shrink-0 lg:flex-col lg:overflow-y-auto bg-[var(--md-surface-container-low)] border-r border-[var(--border-subtle)]">
        <div className="flex h-16 items-center gap-3 px-5">
          <div className="m3-shape-mark flex h-9 w-9 items-center justify-center rounded-2xl bg-[var(--accent)] text-[var(--accent-on)]">
            <ShieldCheck className="h-5 w-5" strokeWidth={2.2} />
          </div>
          <span className="text-base font-bold tracking-tight">SetuKavach</span>
        </div>

        <nav aria-label="Main navigation" className="flex-1 flex flex-col justify-between px-3 py-2">
          <div className="space-y-1">
            {PRIMARY_NAV.map((item) => {
              const Icon = item.icon
              const active =
                item.href === '/' ? pathname === '/' : pathname.startsWith(item.href)
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  className={`m3-pressable flex items-center gap-3 rounded-full px-4 py-2.5 text-[13px] ${
                    active
                      ? 'bg-[var(--accent-soft)] text-[var(--accent-ink)] font-semibold'
                      : 'text-[var(--text-secondary)] hover:bg-[var(--md-surface-container-high)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  <Icon
                    className={`h-[18px] w-[18px] shrink-0 ${
                      active ? 'text-[var(--accent-ink)]' : 'opacity-80'
                    }`}
                    strokeWidth={active ? 2.2 : 1.9}
                  />
                  <span className="truncate">{item.label}</span>
                </Link>
              )
            })}
          </div>

          <div className="mt-4 space-y-1 border-t border-[var(--border-subtle)] pt-3">
            {ADMIN_NAV.map((item) => {
              const Icon = item.icon
              const active = pathname.startsWith(item.href)
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  className={`m3-pressable flex items-center gap-3 rounded-full px-4 py-2.5 text-[13px] ${
                    active
                      ? 'bg-[var(--accent-soft)] text-[var(--accent-ink)] font-semibold'
                      : 'text-[var(--text-secondary)] hover:bg-[var(--md-surface-container-high)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  <Icon
                    className={`h-[18px] w-[18px] shrink-0 ${
                      active ? 'text-[var(--accent-ink)]' : 'opacity-80'
                    }`}
                    strokeWidth={active ? 2.2 : 1.9}
                  />
                  <span className="truncate">{item.label}</span>
                </Link>
              )
            })}
          </div>
        </nav>

        <Link
          href="/account"
          className="m-3 rounded-2xl bg-[var(--bg-surface)] p-4 space-y-1 transition-colors hover:bg-[var(--md-surface-container-high)]"
        >
          <div className="text-[11px] font-medium text-[var(--text-secondary)]">Viewing as</div>
          <div className="truncate text-xs font-semibold text-[var(--text-primary)]">
            {profile.tenantName}
          </div>
          <div className="truncate text-[11px] text-[var(--text-secondary)]">
            {profile.roleLabel}
          </div>
          <p className="pt-2 text-[11px] leading-snug text-[var(--text-secondary)]">
            All sample names and IDs are fictional.
          </p>
        </Link>
      </aside>

      {/* Mobile Drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div
            className="fixed inset-0 bg-black/40"
            onClick={() => setMobileOpen(false)}
          />
          <aside className="relative flex w-72 max-w-[84vw] flex-col rounded-r-3xl bg-[var(--md-surface-container-low)] p-3">
            <div className="flex h-14 items-center justify-between px-2">
              <div className="flex items-center gap-2.5">
                <div className="m3-shape-mark flex h-8 w-8 items-center justify-center rounded-xl bg-[var(--accent)] text-[var(--accent-on)]">
                  <ShieldCheck className="h-4 w-4" strokeWidth={2.2} />
                </div>
                <span className="text-[15px] font-bold tracking-tight">SetuKavach</span>
              </div>
              <button
                type="button"
                onClick={() => setMobileOpen(false)}
                className="rounded-full p-2 text-[var(--text-secondary)] hover:bg-[var(--md-surface-container-high)]"
                aria-label="Close navigation menu"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <nav aria-label="Mobile navigation" className="mt-2 flex-1 space-y-1">
              {ALL_NAV.map((item) => {
                const Icon = item.icon
                const active =
                  item.href === '/' ? pathname === '/' : pathname.startsWith(item.href)
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    onClick={() => setMobileOpen(false)}
                    className={`flex items-center gap-3 rounded-full px-4 py-2.5 text-sm ${
                      active
                        ? 'bg-[var(--accent-soft)] text-[var(--accent-ink)] font-semibold'
                        : 'text-[var(--text-secondary)] hover:bg-[var(--md-surface-container-high)] hover:text-[var(--text-primary)]'
                    }`}
                  >
                    <Icon className="h-4 w-4 shrink-0" />
                    <span>{item.label}</span>
                  </Link>
                )
              })}
            </nav>
          </aside>
        </div>
      )}

      {/* Main Content */}
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-30 flex h-16 items-center justify-between gap-3 border-b border-[var(--border-subtle)] bg-[var(--bg-surface)] px-4 sm:px-6 lg:px-8">
          <div className="flex min-w-0 items-center gap-2.5">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              className="rounded-full p-2 text-[var(--text-secondary)] hover:bg-[var(--md-surface-container-low)] lg:hidden"
              aria-label="Open navigation menu"
            >
              <Menu className="h-4 w-4" />
            </button>
            <span className="truncate text-sm font-semibold text-[var(--text-primary)]">
              {currentNav.label}
            </span>
          </div>

          <div className="flex items-center gap-2">
            {needsAttention && (
              <button
                type="button"
                onClick={() => refreshHealth()}
                className="hidden sm:inline-flex items-center transition-opacity hover:opacity-80"
                title="Re-check whether local services are running"
              >
                <StatusBadge
                  tone={health.mode === 'partial' ? 'sky' : 'amber'}
                  icon={<HealthIcon ok={health.mode === 'partial'} warning={health.mode === 'demo'} />}
                >
                  {summary.modeLabel}
                </StatusBadge>
              </button>
            )}

            <DemoSwitcher />

            <button
              type="button"
              onClick={toggleTheme}
              className="m3-pressable flex h-9 w-9 items-center justify-center rounded-full bg-[var(--md-surface-container-low)] text-[var(--text-secondary)] hover:bg-[var(--md-surface-container-high)] hover:text-[var(--text-primary)]"
              aria-label={theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'}
              title={theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'}
            >
              {theme === 'dark' ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
            </button>
          </div>
        </header>

        <main className="mx-auto w-full max-w-[1160px] flex-1 px-4 py-6 sm:px-6 sm:py-8 lg:px-8">
          {children}
        </main>
      </div>
    </div>
  )
}
