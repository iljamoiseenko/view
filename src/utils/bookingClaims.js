import { api } from '../api/client'

// Bookings made on this phone without an account. After signing in they are
// handed over to the account, so they show up in "My bookings".
const KEY = 'view_booking_claims'

const read = () => {
  try { return JSON.parse(localStorage.getItem(KEY)) || [] } catch { return [] }
}
const write = tokens => {
  try { tokens.length ? localStorage.setItem(KEY, JSON.stringify(tokens)) : localStorage.removeItem(KEY) } catch { /* storage off */ }
}

export function rememberBooking(token) {
  if (token) write([...read(), token].slice(-10))
}

let running = null
// Only for a signed-in guest account. Never throws.
export function claimBookings() {
  const tokens = read()
  if (running || !tokens.length) return running || Promise.resolve()
  running = api.post('/table-booking/my/bookings/claim', { tokens })
    .then(() => write(read().filter(token => !tokens.includes(token))))
    .catch(() => {})
    .finally(() => { running = null })
  return running
}
