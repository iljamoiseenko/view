import { App } from '@capacitor/app'
import { StatusBar, Style } from '@capacitor/status-bar'
import { SplashScreen } from '@capacitor/splash-screen'
import { isNative, isAppShell, API_ORIGIN, SITE_ORIGIN } from './platform'
import { setupTheme, onThemeChange, isDarkTheme } from './theme'

// Everything the iOS app needs before React renders. No-op on the website.
export function setupNative() {
  if (isAppShell) {
    document.documentElement.classList.add('is-native')
    setupTheme()
    stripHoverStyles()
    window.addEventListener('load', stripHoverStyles)
    trackScroll()
  }
  if (!isNative) return

  const viewport = document.querySelector('meta[name="viewport"]')
  if (viewport) viewport.content = 'width=device-width, initial-scale=1.0, maximum-scale=1.0, viewport-fit=cover'

  patchFetch()

  // The status bar is transparent and sits over the web view: the header (and
  // the full-screen photo on detail pages) extends up under it — see the
  // safe-area padding in native.css. Only its text colour is set from here.
  StatusBar.setOverlaysWebView({ overlay: true }).catch(() => {})
  refreshStatusBar()
  onThemeChange(refreshStatusBar)

  // Universal links (https://viewtoday.site/event/123) open the matching
  // in-app route instead of the website.
  App.addListener('appUrlOpen', ({ url }) => {
    try {
      const u = new URL(url)
      const path = u.pathname + u.search + u.hash
      if (path && path !== window.location.pathname + window.location.search) {
        window.history.pushState({}, '', path)
        window.dispatchEvent(new PopStateEvent('popstate'))
      }
    } catch { /* ignore malformed urls */ }
  })

  // Hide the splash once the first frame is painted.
  requestAnimationFrame(() => SplashScreen.hide().catch(() => {}))
}

// The app bundle is served from capacitor://localhost, so every '/api/...' and
// '/uploads/...' request is rewritten to the real server. Image paths stored as
// '/uploads/x.jpg' come back absolute (so <img src> works) and are made
// relative again on the way out, so the DB keeps the same values the website writes.
function patchFetch() {
  const originalFetch = window.fetch.bind(window)
  const uploadsAbs = `"${SITE_ORIGIN}/uploads/`

  window.fetch = async (input, init = {}) => {
    if (typeof input === 'string' && (input.startsWith('/api/') || input.startsWith('/uploads/'))) {
      input = API_ORIGIN + input
      if (typeof init.body === 'string') {
        init = { ...init, body: init.body.split(uploadsAbs).join('"/uploads/') }
      }
      const res = await originalFetch(input, init)
      const json = res.json.bind(res)
      res.json = async () => {
        const text = await res.clone().text().catch(() => null)
        if (text == null) return json()
        return JSON.parse(text.split('"/uploads/').join(uploadsAbs))
      }
      return res
    }
    return originalFetch(input, init)
  }
}

// Touch screens have no hover: iOS applies :hover on tap and leaves it stuck
// until you tap somewhere else. Drop every :hover selector from the app's own
// stylesheets (pressed feedback comes from :active in native.css instead).
function stripHoverStyles() {
  for (const sheet of document.styleSheets) {
    let rules
    try { rules = sheet.cssRules } catch { continue } // cross-origin, e.g. Google Fonts
    stripHoverRules(sheet, rules)
  }
}

function stripHoverRules(parent, rules) {
  for (let i = rules.length - 1; i >= 0; i--) {
    const rule = rules[i]
    if (rule.cssRules) stripHoverRules(rule, rule.cssRules) // @media, @supports, nesting
    if (!rule.selectorText?.includes(':hover')) continue
    const kept = rule.selectorText.split(',').filter(sel => !sel.includes(':hover'))
    if (kept.length) rule.selectorText = kept.join(',')
    else parent.deleteRule(i)
  }
}

// Pink header once the page is scrolled (.is-scrolled in native.css). The
// status bar is transparent over the header, so it changes colour with it.
function trackScroll() {
  let scrolled = null
  const update = () => {
    const next = window.scrollY > 8
    if (next === scrolled) return
    scrolled = next
    document.documentElement.classList.toggle('is-scrolled', next)
    refreshStatusBar()
  }
  window.addEventListener('scroll', update, { passive: true })
  update()
}

// Colour of the status bar text (time, battery): 'dark' on the white/pink
// header, 'light' over photos on detail pages.
// Status bar text colour. Screens that draw their own top (a photo, the
// reels feed, the pink bar of a detail page) set 'light' or 'dark'; 'auto'
// hands it back to the header: dark text on white or pink, light on the dark
// theme's header until it turns pink on scroll.
let statusOverride = null
let statusApplied = null
export function setStatusBarText(color) {
  statusOverride = color === 'auto' ? null : color
  refreshStatusBar()
}
function refreshStatusBar() {
  if (!isNative) return
  const scrolled = document.documentElement.classList.contains('is-scrolled')
  const color = statusOverride ?? (isDarkTheme() && !scrolled ? 'light' : 'dark')
  if (color === statusApplied) return
  statusApplied = color
  StatusBar.setStyle({ style: color === 'light' ? Style.Dark : Style.Light }).catch(() => {})
}
