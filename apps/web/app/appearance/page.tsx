'use client'

import React, { useState } from 'react'
import { Check, Monitor, Moon, Sun } from 'lucide-react'
import { useDemo } from '@/components/DemoContext'
import {
  M3Button,
  M3Chip,
  M3LinearProgress,
  M3SegmentedGroup,
  M3ShapeLoader,
  M3Slider,
  M3Switch,
} from '@/components/m3/ExpressiveControls'
import { PageIntro } from '@/components/PageIntro'
import { StatusBadge } from '@/components/StatusBadge'
import {
  ACCENT_THEMES,
  type AccentThemeId,
  type MotionScheme,
  type ThemeMode,
} from '@/lib/appearance'

const MOTION_OPTIONS: Array<{ value: MotionScheme; label: string; detail: string }> = [
  {
    value: 'expressive',
    label: 'Expressive',
    detail: 'Bouncy Material 3 spring curves and shape morphing when buttons and switches react.',
  },
  {
    value: 'standard',
    label: 'Standard',
    detail: 'Crisp, fast transitions with minimal overshoot for focused work.',
  },
  {
    value: 'reduced',
    label: 'Reduced',
    detail: 'Minimal motion across panels, loaders, and controls.',
  },
]

export default function AppearancePage() {
  const {
    theme,
    themeMode,
    setThemeMode,
    accent,
    setAccent,
    motion,
    setMotion,
    showToast,
  } = useDemo()

  const [demoSwitch, setDemoSwitch] = useState(true)
  const [demoSlider, setDemoSlider] = useState(64)
  const [demoChip, setDemoChip] = useState<'privacy' | 'safety' | 'speed'>('privacy')
  const [bounceCount, setBounceCount] = useState(0)

  const handleAccentSelect = (id: AccentThemeId, name: string) => {
    setAccent(id)
    showToast(`Switched accent to ${name}`, 'success')
  }

  const handleMotionSelect = (next: MotionScheme) => {
    setMotion(next)
    showToast(`Motion set to ${next}`, 'default')
  }

  const activeMotionMeta = MOTION_OPTIONS.find((m) => m.value === motion) ?? MOTION_OPTIONS[0]

  return (
    <div className="space-y-8 animate-enter">
      <PageIntro
        title="Appearance"
        description="Personalize SetuKavach with Material 3 Expressive color palettes, light or dark mode, and motion physics. Changes apply immediately and stay saved in your browser."
      />

      {/* Theme Mode */}
      <section className="rounded-3xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-6 space-y-4">
        <div className="space-y-1">
          <h2 className="text-base font-semibold text-[var(--text-primary)]">Theme mode</h2>
          <p className="text-xs text-[var(--text-secondary)]">
            Choose bright daylight, calm dark mode, or follow your device setting automatically.
          </p>
        </div>

        <M3SegmentedGroup<ThemeMode>
          ariaLabel="Theme mode selector"
          value={themeMode}
          onChange={(mode) => {
            setThemeMode(mode)
            showToast(`Theme set to ${mode}`)
          }}
          options={[
            { value: 'light', label: 'Light', icon: <Sun className="h-3.5 w-3.5" /> },
            { value: 'dark', label: 'Dark', icon: <Moon className="h-3.5 w-3.5" /> },
            { value: 'system', label: 'System', icon: <Monitor className="h-3.5 w-3.5" /> },
          ]}
        />
      </section>

      {/* Material 3 Expressive Accent Themes */}
      <section className="rounded-3xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-6 space-y-5">
        <div className="space-y-1">
          <h2 className="text-base font-semibold text-[var(--text-primary)]">
            Expressive accent palette
          </h2>
          <p className="text-xs text-[var(--text-secondary)]">
            Each palette harmonizes buttons, active navigation pills, tonal surfaces, and dark mode
            contrast together.
          </p>
        </div>

        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {ACCENT_THEMES.map((item) => {
            const active = accent === item.id
            const primaryColor = theme === 'dark' ? item.swatchDark : item.swatchLight
            return (
              <button
                key={item.id}
                type="button"
                data-testid={`accent-${item.id}`}
                aria-pressed={active}
                onClick={() => handleAccentSelect(item.id, item.name)}
                className={`m3-pressable group flex items-center justify-between gap-3 rounded-3xl border p-4 text-left ${
                  active
                    ? 'border-[var(--accent)] bg-[var(--accent-soft)]'
                    : 'border-[var(--border-subtle)] bg-[var(--md-surface-container-low)] hover:bg-[var(--md-surface-container)]'
                }`}
              >
                <div className="flex items-center gap-3.5 min-w-0">
                  {/* Overlapping M3 Tonal Swatch */}
                  <div className="relative flex h-11 w-11 shrink-0 items-center justify-center">
                    <span
                      className="h-11 w-11 rounded-2xl transition-transform duration-200 ease-[var(--ease-expressive)] group-hover:rotate-6"
                      style={{ backgroundColor: item.swatchSoftLight }}
                    />
                    <span
                      className="absolute h-6 w-6 rounded-full ring-2 ring-white dark:ring-zinc-900"
                      style={{ backgroundColor: primaryColor }}
                    />
                  </div>
                  <div className="min-w-0">
                    <div className="truncate text-sm font-semibold text-[var(--text-primary)]">
                      {item.name}
                    </div>
                    <div className="truncate text-xs text-[var(--text-secondary)]">
                      {item.mood}
                    </div>
                  </div>
                </div>

                {active && (
                  <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-[var(--accent)] text-[var(--accent-on)]">
                    <Check className="h-4 w-4" strokeWidth={2.5} />
                  </span>
                )}
              </button>
            )
          })}
        </div>
      </section>

      {/* Motion Physics Scheme */}
      <section className="rounded-3xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-6 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="space-y-1">
            <h2 className="text-base font-semibold text-[var(--text-primary)]">
              Motion physics
            </h2>
            <p className="text-xs text-[var(--text-secondary)]">
              {activeMotionMeta.detail}
            </p>
          </div>
          <M3Button
            type="button"
            variant="tonal"
            size="sm"
            onClick={() => {
              setBounceCount((c) => c + 1)
              showToast(`Spring preview triggered (${motion})`)
            }}
          >
            Test spring feel
          </M3Button>
        </div>

        <M3SegmentedGroup<MotionScheme>
          ariaLabel="Motion physics selector"
          value={motion}
          onChange={handleMotionSelect}
          options={MOTION_OPTIONS.map((m) => ({ value: m.value, label: m.label }))}
        />
      </section>

      {/* Live Component Preview */}
      <section className="rounded-3xl bg-[var(--md-surface-container-low)] p-6 space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="space-y-1">
            <h2 className="text-base font-semibold text-[var(--text-primary)]">
              Live component preview
            </h2>
            <p className="text-xs text-[var(--text-secondary)]">
              Press and toggle these controls to feel your chosen palette and spring timing.
            </p>
          </div>
          <M3ShapeLoader key={bounceCount} size={32} label="Expressive loader preview" />
        </div>

        <div className="grid gap-5 lg:grid-cols-2">
          <div className="rounded-2xl bg-[var(--bg-surface)] p-5 space-y-4">
            <div className="flex flex-wrap gap-2">
              <M3Button
                type="button"
                variant="filled"
                size="sm"
                onClick={() => showToast('Primary button pressed')}
              >
                Filled action
              </M3Button>
              <M3Button
                type="button"
                variant="tonal"
                size="sm"
                onClick={() => showToast('Tonal button pressed')}
              >
                Tonal action
              </M3Button>
              <M3Button
                type="button"
                variant="outlined"
                size="sm"
                onClick={() => showToast('Outlined button pressed')}
              >
                Outlined
              </M3Button>
            </div>

            <div className="flex flex-wrap gap-2">
              <M3Chip
                label="Privacy"
                selected={demoChip === 'privacy'}
                onClick={() => setDemoChip('privacy')}
              />
              <M3Chip
                label="Safety"
                selected={demoChip === 'safety'}
                onClick={() => setDemoChip('safety')}
              />
              <M3Chip
                label="Speed"
                selected={demoChip === 'speed'}
                onClick={() => setDemoChip('speed')}
              />
              <StatusBadge tone="teal">Tonal chip</StatusBadge>
            </div>

            <div className="border-t border-[var(--border-subtle)] pt-3">
              <M3Switch
                id="appearance-demo-switch"
                checked={demoSwitch}
                onChange={setDemoSwitch}
                label="Morphing switch"
                description="Icon thumb springs cleanly between off and on states."
              />
            </div>
          </div>

          <div className="rounded-2xl bg-[var(--bg-surface)] p-5 space-y-5">
            <M3Slider
              id="appearance-demo-slider"
              label="Progress & slider coupling"
              valueLabel={`${demoSlider}%`}
              min={0}
              max={100}
              step={1}
              value={demoSlider}
              onChange={setDemoSlider}
              minLabel="0%"
              maxLabel="100%"
            />
            <div className="space-y-2">
              <div className="text-xs font-medium text-[var(--text-secondary)]">
                Gap-separated linear progress
              </div>
              <M3LinearProgress value={demoSlider} max={100} label="Demo progress bar" />
            </div>
          </div>
        </div>
      </section>
    </div>
  )
}
