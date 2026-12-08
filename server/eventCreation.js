const db = require('./db')

function newEventId() {
  return 'e' + Date.now() + Math.random().toString(36).slice(2, 7)
}

// Mirrors routes/events.js's own POST handler field-for-field — the only
// other place that writes to `events` — for the admin bot's Mini App form,
// which creates events outside that HTTP route. It is always superadmin
// by the time it gets here, so none of that route's venue subscription /
// credit checks apply, and the event is published straight away (status
// and organizer_id take their column defaults).
function createEventRecord({ placeId, title, description, date, time, type, price, image, endDate, endTime, isDonation, donationMinAmount, registrationUrl }) {
  const id = newEventId()
  db.prepare(`
    INSERT INTO events (id, place_id, title, description, date, time, type, price, image, custom_type, registration_url, featured_on_home, address, end_date, end_time, is_donation, donation_min_amount)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, NULL, ?, 0, NULL, ?, ?, ?, ?)
  `).run(
    id, placeId, title || 'Без назви', description || '', date, time,
    type || 'other', Number(price) || 0, image || '', registrationUrl || null,
    endDate || null, endTime || null,
    isDonation ? 1 : 0, isDonation && donationMinAmount ? Number(donationMinAmount) : null,
  )
  return id
}

module.exports = { createEventRecord }
