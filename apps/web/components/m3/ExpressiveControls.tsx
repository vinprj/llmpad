'use client'

import React from 'react'
import { Check, X } from 'lucide-react'

/**
 * Material 3 Expressive Button with spring press & pill-to-squircle morph.
 */
export function M3Button({
  variant = 'filled',
  size = 'md',
  className = '',
  children,
  ...props
}: React.ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: 'filled' | 'tonal' | 'outlined'
  size?: 'sm' | 'md'
}) {
  const sizeClass = size === 'sm' ? 'px-3.5 py-1.5 text-xs' : 'px-5 py-2.5 text-xs'
  const variantClass =
    variant === 'filled'
      ? 'bg-[var(--accent)] text-[var(--accent-on)] hover:bg-[var(--accent-hover)]'
      : variant === 'tonal'
        ? 'bg-[var(--accent-soft)] text-[var(--accent-ink)] hover:brightness-95 dark:hover:brightness-110'
        : 'border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-primary)] hover:bg-[var(--md-surface-container-low)]'

  return (
    <button
      {...props}
      className={`m3-morph-btn inline-flex items-center justify-center gap-2 font-semibold disabled:cursor-not-allowed disabled:opacity-55 ${sizeClass} ${variantClass} ${className}`}
    >
      {children}
    </button>
  )
}

/**
 * Material 3 Expressive Switch with spring thumb and icon morph.
 */
export function M3Switch({
  checked,
  onChange,
  label,
  description,
  id,
  disabled = false,
}: {
  checked: boolean
  onChange: (next: boolean) => void
  label: string
  description?: string
  id?: string
  disabled?: boolean
}) {
  return (
    <div className="flex items-start justify-between gap-4 py-3">
      <div className="min-w-0 flex-1 space-y-0.5">
        <label
          htmlFor={id}
          className="block cursor-pointer text-sm font-medium text-[var(--text-primary)]"
        >
          {label}
        </label>
        {description && (
          <p className="text-xs leading-relaxed text-[var(--text-secondary)]">
            {description}
          </p>
        )}
      </div>

      <button
        id={id}
        type="button"
        role="switch"
        aria-checked={checked}
        disabled={disabled}
        onClick={() => onChange(!checked)}
        className={`m3-pressable relative mt-0.5 inline-flex h-8 w-[52px] shrink-0 cursor-pointer items-center rounded-full border-2 p-0.5 disabled:cursor-not-allowed disabled:opacity-50 ${
          checked
            ? 'border-[var(--accent)] bg-[var(--accent)]'
            : 'border-[var(--border-strong)] bg-[var(--md-surface-container-high)]'
        }`}
      >
        <span
          className={`flex h-6 w-6 items-center justify-center rounded-full transition-transform duration-200 ease-[var(--ease-expressive)] ${
            checked
              ? 'translate-x-5 bg-[var(--accent-on)] text-[var(--accent)]'
              : 'translate-x-0 scale-[0.84] bg-[var(--text-secondary)] text-[var(--bg-surface)]'
          }`}
        >
          {checked ? <Check className="h-3.5 w-3.5" strokeWidth={3} /> : <X className="h-3 w-3" strokeWidth={2.5} />}
        </span>
      </button>
    </div>
  )
}

/**
 * Material 3 Expressive Slider with bold rounded active track and pill handle.
 */
export function M3Slider({
  id,
  label,
  valueLabel,
  description,
  min,
  max,
  step,
  value,
  onChange,
  minLabel,
  maxLabel,
}: {
  id: string
  label: string
  valueLabel: string
  description?: string
  min: number
  max: number
  step: number
  value: number
  onChange: (next: number) => void
  minLabel?: string
  maxLabel?: string
}) {
  const pct = max === min ? 0 : Math.min(100, Math.max(0, ((value - min) / (max - min)) * 100))

  return (
    <div className="space-y-2.5">
      <div className="flex items-baseline justify-between gap-3">
        <label htmlFor={id} className="text-sm font-medium text-[var(--text-primary)]">
          {label}
        </label>
        <span className="rounded-full bg-[var(--accent-soft)] px-3 py-0.5 text-xs font-semibold tabular-nums text-[var(--accent-ink)]">
          {valueLabel}
        </span>
      </div>

      {description && (
        <p className="text-xs leading-relaxed text-[var(--text-secondary)]">
          {description}
        </p>
      )}

      <div className="relative flex h-8 items-center">
        <div className="h-3 w-full overflow-hidden rounded-full bg-[var(--md-surface-container-high)]">
          <div
            className="h-full rounded-full bg-[var(--accent)] transition-[width] duration-100 ease-[var(--ease-standard)]"
            style={{ width: `${pct}%` }}
          />
        </div>

        <span
          aria-hidden="true"
          className="pointer-events-none absolute top-1/2 h-7 w-2 -translate-x-1/2 -translate-y-1/2 rounded-full bg-[var(--accent)] ring-4 ring-[var(--bg-surface)] transition-[left] duration-100 ease-[var(--ease-standard)]"
          style={{ left: `${pct}%` }}
        />

        <input
          id={id}
          type="range"
          min={min}
          max={max}
          step={step}
          value={value}
          onChange={(e) => onChange(Number(e.target.value))}
          className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
        />
      </div>

      {(minLabel || maxLabel) && (
        <div className="flex items-center justify-between text-[11px] text-[var(--text-secondary)]">
          <span>{minLabel}</span>
          <span>{maxLabel}</span>
        </div>
      )}
    </div>
  )
}

/**
 * Material 3 Expressive Connected Button Group / Segmented Selector.
 */
export function M3SegmentedGroup<T extends string | number>({
  options,
  value,
  onChange,
  ariaLabel,
  className = '',
}: {
  options: Array<{ value: T; label: string; icon?: React.ReactNode }>
  value: T
  onChange: (next: T) => void
  ariaLabel: string
  className?: string
}) {
  return (
    <div
      role="group"
      aria-label={ariaLabel}
      className={`inline-flex flex-wrap gap-1.5 rounded-2xl bg-[var(--md-surface-container-low)] p-1 ${className}`}
    >
      {options.map((opt) => {
        const active = opt.value === value
        return (
          <button
            key={String(opt.value)}
            type="button"
            aria-pressed={active}
            onClick={() => onChange(opt.value)}
            className={`m3-pressable inline-flex items-center justify-center gap-1.5 px-3.5 py-2 text-xs font-semibold ${
              active
                ? 'rounded-full bg-[var(--accent)] text-[var(--accent-on)]'
                : 'rounded-xl text-[var(--text-secondary)] hover:bg-[var(--md-surface-container-high)] hover:text-[var(--text-primary)]'
            }`}
          >
            {active ? <Check className="h-3.5 w-3.5 shrink-0" strokeWidth={2.5} /> : opt.icon}
            <span className="whitespace-nowrap">{opt.label}</span>
          </button>
        )
      })}
    </div>
  )
}

/**
 * Material 3 Expressive Filter / Action Chip (shape-morphs on select & press).
 */
export function M3Chip({
  label,
  selected = false,
  icon,
  onClick,
  testId,
  tone = 'default',
}: {
  label: string
  selected?: boolean
  icon?: React.ReactNode
  onClick?: () => void
  testId?: string
  tone?: 'default' | 'danger' | 'success' | 'info'
}) {
  const activeStyle =
    tone === 'danger'
      ? 'bg-[var(--md-error-container)] text-[var(--md-on-error-container)] border-transparent rounded-full'
      : tone === 'success'
        ? 'bg-[var(--md-success-container)] text-[var(--md-on-success-container)] border-transparent rounded-full'
        : tone === 'info'
          ? 'bg-[var(--md-tertiary-container)] text-[var(--md-on-tertiary-container)] border-transparent rounded-full'
          : 'bg-[var(--accent-soft)] text-[var(--accent-ink)] border-[var(--accent-border)] rounded-full'

  return (
    <button
      type="button"
      data-testid={testId}
      aria-pressed={selected}
      onClick={onClick}
      className={`m3-pressable inline-flex items-center gap-1.5 border px-3.5 py-1.5 text-xs font-medium ${
        selected
          ? activeStyle
          : 'rounded-xl border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-primary)] hover:bg-[var(--md-surface-container-low)]'
      }`}
    >
      {icon}
      <span>{label}</span>
    </button>
  )
}

/**
 * Material 3 Expressive Linear Progress Indicator with separated track gap.
 */
export function M3LinearProgress({
  value,
  max = 100,
  tone = 'accent',
  height = 'md',
  label,
}: {
  value: number
  max?: number
  tone?: 'accent' | 'emerald' | 'amber' | 'rose'
  height?: 'sm' | 'md'
  label?: string
}) {
  const pct = max <= 0 ? 0 : Math.min(100, Math.max(0, (value / max) * 100))
  const barColor =
    tone === 'emerald'
      ? 'bg-emerald-600 dark:bg-emerald-400'
      : tone === 'amber'
        ? 'bg-amber-600 dark:bg-amber-400'
        : tone === 'rose'
          ? 'bg-rose-600 dark:bg-rose-400'
          : 'bg-[var(--accent)]'
  const hClass = height === 'sm' ? 'h-2' : 'h-3'

  return (
    <div
      role="progressbar"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={max}
      aria-valuenow={Math.round(value)}
      className={`flex w-full items-center gap-1 ${hClass}`}
    >
      {pct > 0 && (
        <div
          className={`h-full rounded-full ${barColor} transition-[width] duration-500 ease-[var(--ease-expressive)]`}
          style={{ width: `${pct}%` }}
        />
      )}
      {pct < 100 && (
        <div className="h-full flex-1 rounded-full bg-[var(--md-surface-container-high)]" />
      )}
    </div>
  )
}

/**
 * Material 3 Expressive 8-sided soft cookie rotating loading indicator.
 */
export function M3ShapeLoader({
  size = 24,
  label = 'Loading',
}: {
  size?: number
  label?: string
}) {
  return (
    <svg
      role="status"
      aria-label={label}
      width={size}
      height={size}
      viewBox="0 0 36 36"
      className="m3-loader-spin shrink-0 text-[var(--accent)]"
    >
      <path
        fill="currentColor"
        d="M18 2c2.5 0 3.7 2.8 6 3.7 2.3 1 5.1-.3 6.8 1.5 1.8 1.8.5 4.5 1.5 6.8.9 2.3 3.7 3.5 3.7 6s-2.8 3.7-3.7 6c-1 2.3.3 5.1-1.5 6.8-1.8 1.8-4.5.5-6.8 1.5-2.3.9-3.5 3.7-6 3.7s-3.7-2.8-6-3.7c-2.3-1-5.1.3-6.8-1.5-1.8-1.8-.5-4.5-1.5-6.8-.9-2.3-3.7-3.5-3.7-6s2.8-3.7 3.7-6c1-2.3-.3-5.1 1.5-6.8 1.8-1.8 4.5-.5 6.8-1.5C14.3 4.8 15.5 2 18 2z"
      />
    </svg>
  )
}

/**
 * Material 3 Expressive Snackbar / Toast feedback bar.
 */
export function M3Snackbar({
  message,
  tone = 'default',
  onClose,
}: {
  message: string
  tone?: 'default' | 'success' | 'error'
  onClose: () => void
}) {
  const toneClass =
    tone === 'success'
      ? 'bg-[var(--md-success-container)] text-[var(--md-on-success-container)]'
      : tone === 'error'
        ? 'bg-[var(--md-error-container)] text-[var(--md-on-error-container)]'
        : 'bg-[var(--text-primary)] text-[var(--bg-surface)]'

  return (
    <div
      role="status"
      aria-live="polite"
      className={`animate-snackbar fixed bottom-6 left-1/2 z-50 flex max-w-[90vw] -translate-x-1/2 items-center gap-3 rounded-2xl px-4 py-3 text-xs font-medium shadow-lg ${toneClass}`}
    >
      <Check className="h-4 w-4 shrink-0" />
      <span>{message}</span>
      <button
        type="button"
        onClick={onClose}
        className="rounded-full p-1 opacity-75 transition-opacity hover:opacity-100"
        aria-label="Dismiss notification"
      >
        <X className="h-3.5 w-3.5" />
      </button>
    </div>
  )
}
