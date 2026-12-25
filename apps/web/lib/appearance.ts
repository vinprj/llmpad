export type AccentThemeId = 'teal' | 'indigo' | 'forest' | 'terracotta' | 'plum' | 'amber'
export type ThemeMode = 'light' | 'dark' | 'system'
export type MotionScheme = 'expressive' | 'standard' | 'reduced'

export interface AccentPaletteMeta {
  id: AccentThemeId
  name: string
  mood: string
  swatchLight: string
  swatchSoftLight: string
  swatchDark: string
}

export const ACCENT_STORAGE_KEY = 'setukavach_accent_v1'
export const MOTION_STORAGE_KEY = 'setukavach_motion_v1'
export const THEME_MODE_STORAGE_KEY = 'setukavach_theme_mode_v1'

export const ACCENT_THEMES: AccentPaletteMeta[] = [
  {
    id: 'teal',
    name: 'Teal Shield',
    mood: 'Calm privacy default',
    swatchLight: '#0f766e',
    swatchSoftLight: '#d5f0ec',
    swatchDark: '#4fd1c5',
  },
  {
    id: 'indigo',
    name: 'Cobalt',
    mood: 'Crisp analytical focus',
    swatchLight: '#3730a3',
    swatchSoftLight: '#e0e7ff',
    swatchDark: '#a5b4fc',
  },
  {
    id: 'forest',
    name: 'Botanical',
    mood: 'Grounded sage harmony',
    swatchLight: '#166534',
    swatchSoftLight: '#dcfce7',
    swatchDark: '#86efac',
  },
  {
    id: 'terracotta',
    name: 'Terracotta',
    mood: 'Warm expressive clay',
    swatchLight: '#b45309',
    swatchSoftLight: '#ffedd5',
    swatchDark: '#fdba74',
  },
  {
    id: 'plum',
    name: 'Berry Plum',
    mood: 'Bold creative violet',
    swatchLight: '#7e22ce',
    swatchSoftLight: '#f3e8ff',
    swatchDark: '#d8b4fe',
  },
  {
    id: 'amber',
    name: 'Marigold',
    mood: 'Sunny high-clarity gold',
    swatchLight: '#a16207',
    swatchSoftLight: '#fef3c7',
    swatchDark: '#fde047',
  },
]

export const DEFAULT_ACCENT: AccentThemeId = 'teal'
export const DEFAULT_MOTION: MotionScheme = 'expressive'
export const DEFAULT_THEME_MODE: ThemeMode = 'light'

export function isAccentTheme(value: unknown): value is AccentThemeId {
  return typeof value === 'string' && ACCENT_THEMES.some((t) => t.id === value)
}

export function isMotionScheme(value: unknown): value is MotionScheme {
  return value === 'expressive' || value === 'standard' || value === 'reduced'
}

export function isThemeMode(value: unknown): value is ThemeMode {
  return value === 'light' || value === 'dark' || value === 'system'
}

export function applyAccentAttribute(accent: AccentThemeId): void {
  if (typeof document === 'undefined') return
  document.documentElement.dataset.accent = accent
}

export function applyMotionAttribute(motion: MotionScheme): void {
  if (typeof document === 'undefined') return
  document.documentElement.dataset.motion = motion
}

export function resolveIsDark(mode: ThemeMode): boolean {
  if (mode === 'dark') return true
  if (mode === 'light') return false
  if (typeof window === 'undefined') return false
  return window.matchMedia('(prefers-color-scheme: dark)').matches
}
