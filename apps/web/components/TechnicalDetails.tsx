'use client'

import React, { useId, useState } from 'react'
import { ChevronRight } from 'lucide-react'

export function TechnicalDetails({
  label = 'Technical details',
  defaultOpen = false,
  className = '',
  children,
}: {
  label?: string
  defaultOpen?: boolean
  className?: string
  children: React.ReactNode
}) {
  const [open, setOpen] = useState(defaultOpen)
  const panelId = useId()

  return (
    <div className={className}>
      <button
        type="button"
        aria-expanded={open}
        aria-controls={panelId}
        onClick={() => setOpen((v) => !v)}
        className="inline-flex items-center gap-1.5 rounded-md py-1 text-xs font-medium text-[var(--text-secondary)] transition-colors hover:text-[var(--text-primary)]"
      >
        <ChevronRight
          className={`h-3.5 w-3.5 shrink-0 transition-transform duration-150 ${
            open ? 'rotate-90' : ''
          }`}
        />
        <span>{label}</span>
      </button>
      {open && (
        <div
          id={panelId}
          className="mt-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-muted)]/60 p-4 text-xs text-[var(--text-secondary)]"
        >
          {children}
        </div>
      )}
    </div>
  )
}
