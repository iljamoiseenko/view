import { Capacitor } from '@capacitor/core'

// True inside the iOS app (Capacitor), false on the website.
export const isNative = Capacitor.isNativePlatform()

// App look and feel (tab bar, .is-native styles, no hover). On in the iOS app,
// and on the local dev server after opening any page with ?app=1 — so the app
// UI can be designed in a desktop browser. Never on the live website.
export const isAppShell = isNative || (import.meta.env.DEV && (() => {
  try {
    const param = new URLSearchParams(window.location.search).get('app')
    if (param !== null) sessionStorage.setItem('view_app_shell', param === '0' ? '0' : '1')
    return sessionStorage.getItem('view_app_shell') === '1'
  } catch {
    return false
  }
})())

// Public site origin. On the web everything is same-origin, so relative URLs
// just work. In the app the bundle is served from capacitor://localhost, so API
// calls and /uploads images have to point at the real server explicitly.
export const SITE_ORIGIN = import.meta.env.VITE_SITE_ORIGIN || 'https://viewtoday.site'
export const API_ORIGIN = isNative ? SITE_ORIGIN : ''

// Links meant to be shared/opened by other people (booking links etc.) must
// always use the public domain — window.location.origin is capacitor://localhost
// inside the app.
export const publicOrigin = () => (isNative ? SITE_ORIGIN : window.location.origin)
