const db = require('./db')

function newEventId() {
  return 'e' + Date.now() + Math.random().toString(36).slice(2, 7)
}

// Mirrors routes/events.js's own POST handler field-for-field — the only
// other place that writes to `events` — for the two paths that create an
// event outside that HTTP route itself (the admin bot's chat confirm button
// and its Mini App form). Both are always superadmin by the time they reach
// here, so none of that route's venue subscription/credit-check branch
// applies.
function createEventRecord({ placeId, title, description, date, time, type, price, image, endDate, endTime }) {
  const id = newEventId()
  db.prepare(`
    INSERT INTO events (id, place_id, title, description, date, time, type, price, image, custom_type, registration_url, featured_on_home, address, end_date, end_time, is_donation, donation_min_amount)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, NULL, NULL, 0, NULL, ?, ?, 0, NULL)
  `).run(
    id, placeId, title || 'Без назви', description || '', date, time,
    type || 'other', Number(price) || 0, image || '',
    endDate || null, endTime || null,
  )
  return id
}

module.exports = { createEventRecord }
