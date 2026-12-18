import { PushNotifications } from '@capacitor/push-notifications'
import { isNative } from './platform'
import { api, getToken } from '../api/client'

// Push notifications of the iOS app. The phone's token is sent to our server
// (server/push.js), which talks to Apple. No-op on the website.
let deviceToken = null
let listening = false

function listen() {
  if (listening) return
  listening = true
  PushNotifications.addListener('registration', ({ value }) => {
    deviceToken = value
    if (!getToken()) return
    const lang = localStorage.getItem('view_lang') === 'en' ? 'en' : 'uk'
    api.post('/push/register', { token: value, lang }).catch(err => console.warn('[push] register', err.message))
  })
  PushNotifications.addListener('registrationError', err => console.warn('[push] registration failed', err.error))
  // App open: the banner still shows, and the open plan refreshes itself.
  PushNotifications.addListener('pushNotificationReceived', () => window.dispatchEvent(new Event('view:push')))
}

// ask: show the system permission prompt. Only right after the person made or
// joined a plan, when it's clear what the notifications are for.
export async function enablePush({ ask = false } = {}) {
  if (!isNative) return
  try {
    let { receive } = await PushNotifications.checkPermissions()
    if (receive !== 'granted' && receive !== 'denied' && ask) ({ receive } = await PushNotifications.requestPermissions())
    if (receive !== 'granted') return
    listen()
    await PushNotifications.register()
  } catch (err) {
    console.warn('[push] setup failed', err)
  }
}

// Signing out: call before the account's token is dropped.
export function disablePush() {
  if (deviceToken) api.post('/push/unregister', { token: deviceToken }).catch(() => {})
}

// Tapping a notification opens its screen.
export function onPushTap(handler) {
  if (!isNative) return () => {}
  const listener = PushNotifications.addListener('pushNotificationActionPerformed', ({ notification }) => {
    const path = notification.data?.path
    if (typeof path === 'string' && path.startsWith('/')) handler(path)
  })
  return () => { listener.then(l => l.remove()) }
}
