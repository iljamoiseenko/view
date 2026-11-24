import { LocalNotifications } from '@capacitor/local-notifications'
import { isNative } from './platform'
import { buildEventTimes } from '../utils/calendar'

// Local reminders for saved events: a notification 2 hours before the start
// (all-day events: 10:00 that morning). Rebuilt from the saved list every time
// it changes, so adding/removing a saved event just re-syncs everything.

const REMINDER_ID_BASE = 700000
const LEAD_MS = 2 * 60 * 60 * 1000

let permission = null
async function ensurePermission() {
  if (permission !== null) return permission
  const status = await LocalNotifications.checkPermissions()
  permission = status.display === 'granted'
    || (status.display !== 'denied' && (await LocalNotifications.requestPermissions()).display === 'granted')
  return permission
}

function reminderTime(event) {
  const { start, allDay } = buildEventTimes(event.date, event.time, { endDate: event.endDate, endTime: event.endTime })
  if (allDay) return new Date(start.getFullYear(), start.getMonth(), start.getDate(), 10)
  return new Date(start.getTime() - LEAD_MS)
}

// savedEvents: full event objects. askPermission: only when the user just
// saved an event — never pop the permission prompt on app start.
export async function syncEventReminders(savedEvents, { askPermission = false, title } = {}) {
  if (!isNative) return
  try {
    const status = await LocalNotifications.checkPermissions()
    if (status.display !== 'granted') {
      if (!askPermission || !(await ensurePermission())) return
    }
    const pending = await LocalNotifications.getPending()
    const ours = pending.notifications.filter(n => n.id >= REMINDER_ID_BASE && n.id < REMINDER_ID_BASE + 100000)
    if (ours.length) await LocalNotifications.cancel({ notifications: ours.map(n => ({ id: n.id })) })

    const now = Date.now()
    const notifications = savedEvents
      .map((event, i) => ({ event, at: reminderTime(event), id: REMINDER_ID_BASE + i }))
      .filter(({ at }) => at.getTime() > now)
      .map(({ event, at, id }) => ({
        id,
        title: title ? title(event) : event.title,
        body: event.title,
        schedule: { at },
        extra: { path: `/event/${event.id}` },
      }))
    if (notifications.length) await LocalNotifications.schedule({ notifications })
  } catch (err) {
    console.warn('[reminders] sync failed', err)
  }
}

// Tapping a reminder opens its event.
export function onReminderTap(handler) {
  if (!isNative) return () => {}
  const listener = LocalNotifications.addListener('localNotificationActionPerformed', ({ notification }) => {
    if (notification.extra?.path) handler(notification.extra.path)
  })
  return () => { listener.then(l => l.remove()) }
}
