import { isAppShell } from './platform'

// Light / dark theme of the iOS app (Settings → Тема). 'system' follows the
// phone's appearance setting. Applied as <html data-theme="dark">, which swaps
// the colour tokens in theme.css; the website never sets it.

const KEY = 'view_theme'
const media = typeof window !== 'undefined' && window.matchMedia
  ? window.matchMedia('(prefers-color-scheme: dark)')
  : null
const listeners = new Set()

export function getThemePref() {
  try {
    const value = localStorage.getItem(KEY)
    return value === 'light' || value === 'dark' ? value : 'system'
  } catch {
    return 'system'
  }
}

export const isDarkTheme = () => isAppShell && document.documentElement.dataset.theme === 'dark'

function apply() {
  const pref = getThemePref()
  const dark = pref === 'dark' || (pref === 'system' && !!media?.matches)
  const root = document.documentElement
  if (dark) root.dataset.theme = 'dark'
  else delete root.dataset.theme
  root.style.colorScheme = dark ? 'dark' : 'light'
  listeners.forEach(fn => fn(dark))
}

export function setThemePref(pref) {
  try {
    if (pref === 'system') localStorage.removeItem(KEY)
    else localStorage.setItem(KEY, pref)
  } catch { /* private mode: applies for this session only */ }
  apply()
}

export function onThemeChange(fn) {
  listeners.add(fn)
  return () => listeners.delete(fn)
}

export function setupTheme() {
  if (!isAppShell) return
  apply()
  media?.addEventListener?.('change', () => { if (getThemePref() === 'system') apply() })
}
