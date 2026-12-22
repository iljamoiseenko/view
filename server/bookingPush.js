const { pushToUser } = require('./push')

// What a guest with an account hears about their booking on their iPhone.
// `booking` is a table_bookings row with place_name joined in.
const when = b => `${b.date.slice(8)}.${b.date.slice(5, 7)}, ${b.time}`
const send = (booking, uk, en) => pushToUser(booking.user_id, {
  uk: { title: booking.place_name, body: uk },
  en: { title: booking.place_name, body: en },
}, { path: '/my-bookings', thread: `booking-${booking.id}` })

module.exports = {
  pushBookingConfirmed: b => send(b, `Бронювання підтверджено ✅ ${when(b)}`, `Booking confirmed ✅ ${when(b)}`),
  pushBookingCancelled: b => send(b, `На жаль, заклад скасував ваше бронювання: ${when(b)}`, `Sorry, the venue cancelled your booking: ${when(b)}`),
  pushBookingReminder: b => send(b, `Чекаємо на вас сьогодні о ${b.time}`, `See you today at ${b.time}`),
}
