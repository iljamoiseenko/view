const express = require('express')
const jwt = require('jsonwebtoken')
const db = require('../db')
const { requireAuth, requireRole, JWT_SECRET } = require('../middleware/auth')
const { expireIfPastDue } = require('../subscriptionTiers')
const { sendEventReviewNotification } = require('../mailer')

const router = express.Router()

function parseEvent(row) {
  return {
    ...row,
    placeId: row.place_id, place_id: undefined,
    customType: row.custom_type, custom_type: undefined,
    registrationUrl: row.registration_url, registration_url: undefined,
    featuredOnHome: row.featured_on_home === 1, featured_on_home: undefined,
    views: row.views_count ?? 0, views_count: undefined,
    endDate: row.end_date, end_date: undefined,
    endTime: row.end_time, end_time: undefined,
    isDonation: row.is_donation === 1, is_donation: undefined,
    donationMinAmount: row.donation_min_amount, donation_min_amount: undefined,
    organizerId: row.organizer_id ?? null, organizer_id: undefined,
  }
}

// The signed-in user, if the request carries a valid token — for public
// routes that show a bit more to the author or superadmin.
function optionalUser(req) {
  const header = req.headers.authorization
  if (!header?.startsWith('Bearer ')) return null
  try { return jwt.verify(header.slice(7), JWT_SECRET) } catch { return null }
}

const WITH_VIEWS = `
  SELECT e.*, (SELECT COUNT(*) FROM event_views v WHERE v.event_id = e.id) AS views_count
  FROM events e
`

// GET /api/events  — optional ?placeId=
// Only published events are public — organizers' submissions waiting for
// review (or rejected) are visible to their author and superadmin only.
router.get('/', (req, res) => {
  const { placeId } = req.query
  const rows = placeId
    ? db.prepare(`${WITH_VIEWS} WHERE e.place_id = ? AND e.status = 'published' ORDER BY e.date, e.time`).all(placeId)
    : db.prepare(`${WITH_VIEWS} WHERE e.status = 'published' ORDER BY e.date, e.time`).all()
  res.json(rows.map(parseEvent))
})

// GET /api/events/mine — events this account submitted as an organizer
router.get('/mine', requireAuth, (req, res) => {
  const rows = db.prepare(`${WITH_VIEWS} WHERE e.organizer_id = ? ORDER BY e.date DESC, e.time DESC`).all(req.user.id)
  res.json(rows.map(parseEvent))
})

// GET /api/events/pending — superadmin review queue
router.get('/pending', requireAuth, requireRole('superadmin'), (req, res) => {
  const rows = db.prepare(`
    ${WITH_VIEWS}
    WHERE e.status = 'pending'
    ORDER BY e.date, e.time
  `).all()
  const organizers = Object.fromEntries(db.prepare("SELECT id, name, email FROM users WHERE id IN (SELECT organizer_id FROM events WHERE status = 'pending')").all().map(u => [u.id, u]))
  res.json(rows.map(row => ({ ...parseEvent(row), organizer: organizers[row.organizer_id] || null })))
})

// POST /api/events/:id/approve | /reject — superadmin decision on a submission
router.post('/:id/:decision(approve|reject)', requireAuth, requireRole('superadmin'), (req, res) => {
  const row = db.prepare('SELECT id, status FROM events WHERE id = ?').get(req.params.id)
  if (!row) return res.status(404).json({ error: 'Event not found' })
  const status = req.params.decision === 'approve' ? 'published' : 'rejected'
  db.prepare('UPDATE events SET status = ? WHERE id = ?').run(status, row.id)
  res.json(parseEvent(db.prepare(`${WITH_VIEWS} WHERE e.id = ?`).get(row.id)))
})

// GET /api/events/:id
router.get('/:id', (req, res) => {
  const row = db.prepare(`${WITH_VIEWS} WHERE e.id = ?`).get(req.params.id)
  if (!row) return res.status(404).json({ error: 'Event not found' })
  if (row.status !== 'published') {
    const viewer = optionalUser(req)
    if (viewer?.role !== 'superadmin' && viewer?.id !== row.organizer_id) return res.status(404).json({ error: 'Event not found' })
  }
  res.json(parseEvent(row))
})

// POST /api/events/:id/view  — public, logs one view of the event's detail page
router.post('/:id/view', (req, res) => {
  const { id } = req.params
  const existing = db.prepare('SELECT id FROM events WHERE id = ?').get(id)
  if (!existing) return res.status(404).json({ error: 'Event not found' })
  db.prepare('INSERT INTO event_views (event_id, viewed_at) VALUES (?, ?)').run(id, Date.now())
  res.json({ ok: true })
})

// POST /api/events  — venue can only create for their own place; a venue-less
// ("standalone") event — e.g. a one-off community event with no registered
// place — can only be created by superadmin, since there's no venue owner to
// scope it to.
router.post('/', requireAuth, (req, res) => {
  const { placeId, title, description, date, time, type, price, image, customType, registrationUrl, featuredOnHome, address, endDate, endTime, isDonation, donationMinAmount } = req.body
  if (!title || !date || !time || !type) {
    return res.status(400).json({ error: 'title, date, time, type required' })
  }
  // endDate marks a multi-day event ("2-3 жовтня") — must not precede the
  // start date. endTime (e.g. start 12:00, end 19:00) has no such check:
  // it's the end-of-day wrap time on whichever day the event finishes, not
  // required to be "later" than the start time string.
  if (endDate && endDate < date) {
    return res.status(400).json({ error: 'endDate must not be before date' })
  }

  const user = req.user
  // Organizers (guest accounts) can submit an event at any listed venue, or
  // at their own address — it goes to superadmin review instead of straight
  // to the public listing.
  const isOrganizer = user.role === 'user'
  if (isOrganizer) {
    if (placeId && !db.prepare('SELECT id FROM places WHERE id = ?').get(placeId)) {
      return res.status(400).json({ error: 'Unknown venue' })
    }
    if (!placeId && !address?.trim()) return res.status(400).json({ error: 'address required' })
  } else if (!placeId) {
    if (user.role !== 'superadmin') return res.status(403).json({ error: 'Forbidden' })
  } else if (user.role !== 'superadmin' && user.placeId !== placeId) {
    return res.status(403).json({ error: 'Forbidden' })
  }

  let spendEventCredit = false
  if (user.role === 'venue' || isOrganizer) {
    expireIfPastDue(db, user.id)
    const owner = db.prepare('SELECT subscription_status, event_credits FROM users WHERE id = ?').get(user.id)
    if (owner?.subscription_status !== 'active') {
      // No subscription — fall back to a one-time event-publish credit
      // bought via /subscriptions/checkout-event, if they have one.
      if (!(owner?.event_credits > 0)) return res.status(403).json({ error: 'SUBSCRIPTION_REQUIRED' })
      spendEventCredit = true
    }
  }

  const id = 'e' + Date.now()
  db.prepare(`
    INSERT INTO events (id, place_id, title, description, date, time, type, price, image, custom_type, registration_url, featured_on_home, address, end_date, end_time, is_donation, donation_min_amount, status, organizer_id)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    id, placeId || null, title, description ?? '', date, time, type, Number(price) || 0, image ?? '', customType ?? null, registrationUrl || null,
    // Only superadmin can pin an event to the homepage slider.
    user.role === 'superadmin' && featuredOnHome ? 1 : 0,
    placeId ? null : (address?.trim() || null),
    endDate || null, endTime || null,
    isDonation ? 1 : 0, isDonation && donationMinAmount ? Number(donationMinAmount) : null,
    isOrganizer ? 'pending' : 'published', isOrganizer ? user.id : null
  )

  if (spendEventCredit) {
    db.prepare('UPDATE users SET event_credits = event_credits - 1 WHERE id = ?').run(user.id)
  }

  if (isOrganizer) {
    const organizer = db.prepare('SELECT name, email FROM users WHERE id = ?').get(user.id)
    sendEventReviewNotification({ title, date, organizerName: organizer?.name, organizerEmail: organizer?.email })
      .catch(err => console.error('[mailer] Failed to send event review notification:', err.message))
  }

  const created = db.prepare('SELECT * FROM events WHERE id = ?').get(id)
  res.status(201).json(parseEvent(created))
})

// PUT /api/events/:id
router.put('/:id', requireAuth, (req, res) => {
  const row = db.prepare('SELECT * FROM events WHERE id = ?').get(req.params.id)
  if (!row) return res.status(404).json({ error: 'Event not found' })

  const user = req.user
  if (user.role !== 'superadmin' && user.placeId !== row.place_id) {
    return res.status(403).json({ error: 'Forbidden' })
  }

  const { placeId, title, description, date, time, type, price, image, customType, registrationUrl, featuredOnHome, address, endDate, endTime, isDonation, donationMinAmount } = req.body

  // A partial update (e.g. just toggling featuredOnHome) omits `placeId`
  // entirely — that must leave the venue untouched, not clear it. Only an
  // update that actually includes the field (even as '' / null, to detach
  // the venue) should change it. Same reasoning for endDate/endTime — a
  // toggle-only PUT must not silently clear a multi-day range or end time.
  const placeIdProvided = 'placeId' in req.body
  const nextPlaceId = placeIdProvided ? (placeId || null) : row.place_id
  const endDateProvided = 'endDate' in req.body
  const nextEndDate = endDateProvided ? (endDate || null) : row.end_date
  const endTimeProvided = 'endTime' in req.body
  const nextEndTime = endTimeProvided ? (endTime || null) : row.end_time
  const isDonationProvided = 'isDonation' in req.body
  const nextIsDonation = isDonationProvided ? (isDonation ? 1 : 0) : row.is_donation
  const donationMinAmountProvided = 'donationMinAmount' in req.body
  const nextDonationMinAmount = donationMinAmountProvided
    ? (nextIsDonation && donationMinAmount ? Number(donationMinAmount) : null)
    : row.donation_min_amount

  // Only superadmin may reassign an event to a different venue — or to/from
  // no venue at all — a venue owner's own placeId is fixed client-side
  // anyway, but reject a mismatched one here too rather than silently
  // ignoring it.
  if (placeIdProvided && nextPlaceId !== row.place_id && user.role !== 'superadmin' && nextPlaceId !== user.placeId) {
    return res.status(403).json({ error: 'Forbidden' })
  }

  if (nextEndDate && nextEndDate < (date || row.date)) {
    return res.status(400).json({ error: 'endDate must not be before date' })
  }

  db.prepare(`
    UPDATE events SET
      place_id = ?,
      title = COALESCE(?, title),
      description = COALESCE(?, description),
      date = COALESCE(?, date),
      time = COALESCE(?, time),
      type = COALESCE(?, type),
      price = COALESCE(?, price),
      image = COALESCE(?, image),
      custom_type = COALESCE(?, custom_type),
      registration_url = ?,
      featured_on_home = COALESCE(?, featured_on_home),
      address = ?,
      end_date = ?,
      end_time = ?,
      is_donation = ?,
      donation_min_amount = ?
    WHERE id = ?
  `).run(
    nextPlaceId, title ?? null, description ?? null, date ?? null,
    time ?? null, type ?? null,
    price !== undefined ? Number(price) : null,
    image ?? null, customType ?? null, registrationUrl || null,
    // Only superadmin can change the homepage-slider pin.
    user.role === 'superadmin' && featuredOnHome !== undefined ? (featuredOnHome ? 1 : 0) : null,
    nextPlaceId ? null : (placeIdProvided ? (address || null) : row.address),
    nextEndDate, nextEndTime,
    nextIsDonation, nextDonationMinAmount,
    req.params.id
  )

  const updated = db.prepare('SELECT * FROM events WHERE id = ?').get(req.params.id)
  res.json(parseEvent(updated))
})

// DELETE /api/events/:id
router.delete('/:id', requireAuth, (req, res) => {
  const row = db.prepare('SELECT * FROM events WHERE id = ?').get(req.params.id)
  if (!row) return res.status(404).json({ error: 'Event not found' })

  const user = req.user
  const isAuthor = row.organizer_id && row.organizer_id === user.id
  if (user.role !== 'superadmin' && !isAuthor && user.placeId !== row.place_id) {
    return res.status(403).json({ error: 'Forbidden' })
  }

  db.prepare('DELETE FROM events WHERE id = ?').run(req.params.id)
  res.json({ ok: true })
})

module.exports = router
