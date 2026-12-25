'use client'

import React, { useState } from 'react'
import Link from 'next/link'
import { usePathname } from 'next/navigation'
import {
  Activity,
  BarChart3,
  Bot,
  FileSearch,
  FlaskConical,
  LayoutGrid,
  Menu,
  Moon,
  RefreshCw,
  Shield,
  Sun,
  X,
} from 'lucide-react'
import { useDemo } from './DemoContext'
import { DemoSwitcher } from './DemoSwitcher'
import { StatusBadge } from './StatusBadge'

const NAV_ITEMS = [
  { href: '/', label: 'Overview', icon: LayoutGrid, desc: 'Architecture & health' },
  { href: '/ops', label: 'Ops Console', icon: Bot, desc: 'LangGraph + HITL' },
  { href: '/sandbox', label: 'DPDP Sandbox', icon: FlaskConical, desc: 'Redact, OCR & inject' },
  { href: '/evals', label: 'Eval Scorecard', icon: BarChart3, desc: '6 quality & safety gates' },
  { href: '/audit', label: 'Audit Log', icon: FileSearch, desc: 'Zero-PII metadata' },
]

export function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname()
  const { profile, theme, toggleTheme, health, healthLoading, refreshHealth } = useDemo()
  const [mobileOpen, setMobileOpen] = useState(false)

  const modeTone =
    health?.mode === 'live' ? 'emerald' : health?.mode === 'partial' ? 'sky' : 'amber'
  const modeLabel =
    health?.mode === 'live'
      ? 'Live Backends'
      : health?.mode === 'partial'
        ? 'Partial Live'
        : 'Demo Snapshot'

  const currentNav =
    NAV_ITEMS.find((item) => (item.href === '/' ? pathname === '/' : pathname.startsWith(item.href))) ??
    NAV_ITEMS[0]

  return (
    <div className="flex min-h-screen bg-[var(--bg-canvas)] text-[var(--text-primary)]">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:flex lg:w-64 lg:shrink-0 lg:flex-col border-r border-[var(--border-subtle)] bg-[var(--bg-surface)]">
        <div className="flex h-16 items-center gap-3 border-b border-[var(--border-subtle)] px-5">
          <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-amber-500/15 text-amber-500 ring-1 ring-amber-500/30">
            <Shield className="h-5 w-5" />
          </div>
          <div className="min-w-0">
            <div className="font-display text-base font-bold leading-tight tracking-tight">
              LLMPad
            </div>
            <div className="truncate text-[11px] text-[var(--text-secondary)]">
              DPDP Gateway &amp; Ops Console
            </div>
          </div>
        </div>

        <nav className="flex-1 space-y-1 p-3">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon
            const active =
              item.href === '/' ? pathname === '/' : pathname.startsWith(item.href)
            return (
              <Link
                key={item.href}
                href={item.href}
                className={`group flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm transition-colors ${
                  active
                    ? 'bg-amber-500/10 text-amber-600 dark:text-amber-400 font-medium ring-1 ring-amber-500/20'
                    : 'text-[var(--text-secondary)] hover:bg-[var(--bg-muted)] hover:text-[var(--text-primary)]'
                }`}
              >
                <Icon
                  className={`h-4 w-4 shrink-0 ${
                    active ? 'text-amber-500' : 'opacity-75 group-hover:opacity-100'
                  }`}
                />
                <div className="min-w-0 flex-1">
                  <div className="truncate leading-tight">{item.label}</div>
                  <div className="truncate text-[11px] opacity-70">{item.desc}</div>
                </div>
              </Link>
            )
          })}
        </nav>

        <div className="border-t border-[var(--border-subtle)] p-4 space-y-3">
          <div className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-3">
            <div className="flex items-center justify-between text-[11px] font-medium text-[var(--text-secondary)]">
              <span className="flex items-center gap-1.5">
                <Activity className="h-3.5 w-3.5 text-amber-500" />
                Active Tenant
              </span>
              <span className="font-mono text-[10px]">
                {profile.tenantId.slice(0, 8)}
              </span>
            </div>
            <div className="mt-1.5 text-xs font-semibold truncate">{profile.tenantName}</div>
            <div className="mt-1 flex items-center justify-between">
              <StatusBadge tone={profile.isIsolationTenant ? 'indigo' : profile.role === 'approver' ? 'emerald' : 'amber'}>
                {profile.roleLabel}
              </StatusBadge>
            </div>
          </div>
          <div className="text-[10px] leading-relaxed text-[var(--text-secondary)]">
            All Indian PII fixtures are synthetic. Zero raw PII is stored in audit logs.
          </div>
        </div>
      </aside>

      {/* Mobile Drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div
            className="fixed inset-0 bg-black/60 backdrop-blur-sm"
            onClick={() => setMobileOpen(false)}
          />
          <aside className="relative flex w-64 max-w-[80vw] flex-col border-r border-[var(--border-subtle)] bg-[var(--bg-surface)]">
            <div className="flex h-16 items-center justify-between border-b border-[var(--border-subtle)] px-4">
              <div className="flex items-center gap-2.5">
                <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-amber-500/15 text-amber-500">
                  <Shield className="h-4 w-4" />
                </div>
                <span className="font-display font-bold">LLMPad</span>
              </div>
              <button
                type="button"
                onClick={() => setMobileOpen(false)}
                className="rounded-md p-1.5 text-[var(--text-secondary)] hover:bg-[var(--bg-muted)]"
                aria-label="Close navigation menu"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <nav className="flex-1 space-y-1 p-3">
              {NAV_ITEMS.map((item) => {
                const Icon = item.icon
                const active =
                  item.href === '/' ? pathname === '/' : pathname.startsWith(item.href)
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    onClick={() => setMobileOpen(false)}
                    className={`flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm ${
                      active
                        ? 'bg-amber-500/10 text-amber-600 dark:text-amber-400 font-medium'
                        : 'text-[var(--text-secondary)] hover:bg-[var(--bg-muted)]'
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

      {/* Main Content Area */}
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-30 flex h-16 items-center justify-between gap-3 border-b border-[var(--border-subtle)] bg-[var(--bg-surface)]/90 px-4 backdrop-blur-md lg:px-6">
          <div className="flex min-w-0 items-center gap-3">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              className="rounded-lg border border-[var(--border-subtle)] p-2 text-[var(--text-secondary)] hover:bg-[var(--bg-muted)] lg:hidden"
              aria-label="Open navigation menu"
            >
              <Menu className="h-4 w-4" />
            </button>
            <div className="min-w-0">
              <div className="truncate font-display text-sm font-bold tracking-tight sm:text-base">
                {currentNav.label}
              </div>
              <div className="hidden truncate text-[11px] text-[var(--text-secondary)] sm:block">
                {currentNav.desc}
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2 sm:gap-2.5">
            <button
              type="button"
              onClick={() => refreshHealth()}
              className="hidden sm:inline-flex items-center gap-1.5 rounded-full hover:opacity-85 transition-opacity"
              title="Click to re-check backend health"
            >
              <StatusBadge tone={modeTone} dot>
                {healthLoading ? 'Checking…' : modeLabel}
              </StatusBadge>
              <RefreshCw
                className={`h-3 w-3 text-[var(--text-secondary)] ${healthLoading ? 'animate-spin' : ''}`}
              />
            </button>

            <DemoSwitcher />

            <button
              type="button"
              onClick={toggleTheme}
              className="flex h-8 w-8 items-center justify-center rounded-lg border border-[var(--border-subtle)] text-[var(--text-secondary)] transition-colors hover:bg-[var(--bg-muted)] hover:text-[var(--text-primary)]"
              aria-label="Toggle color theme"
              title="Toggle light/dark mode"
            >
              {theme === 'dark' ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
            </button>
          </div>
        </header>

        <main className="mx-auto w-full max-w-[1440px] flex-1 p-4 sm:p-6">
          {children}
        </main>
      </div>
    </div>
  )
}
