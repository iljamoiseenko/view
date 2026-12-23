const crypto = require('crypto')
const express = require('express')
const jwt = require('jsonwebtoken')
const db = require('../db')
const { JWT_SECRET } = require('../middleware/auth')
const { kyivDateString } = require('../kyivDate')
const { formatDateUk } = require('../seo')
const { pushToUser } = require('../push')
const { hasBadWords } = require('../contentFilter')
const { eventRowsFor } = require('../contentRights')

// "Йдемо?" — going to an event together. Somebody with an account makes a plan
// (where and when to meet) and sends its link; friends answer on that page
// with just a name, no account needed. The unguessable id in the link is the
// only way in: plans are never listed publicly.
const router = express.Router()

const ANSWERS = ['yes', 'maybe', 'no']
const NOTES = ['onway', 'late', 'here']
const MAX_MEMBERS = 50
const MAX_ACTIVE_PLANS = 30

const newId = () => crypto.randomBytes(9).toString('base64url')
const hash = key => crypto.createHash('sha256').update(String(key)).digest('hex')
// eslint-disable-next-line no-control-regex
const clean = (text, max) => String(text ?? '').replace(/[\u0000-\u001f\u007f\u200b-\u200f\u202a-\u202e\u2066-\u2069]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max)
const isTime = time => /^([01]\d|2[0-3]):[0-5]\d$/.test(String(time))

// The account behind the request, if any.
router.use((req, _res, next) => {
  const header = req.headers.authorization
  if (header?.startsWith('Bearer ')) {
    try {
      const { id } = jwt.verify(header.slice(7), JWT_SECRET)
      req.account = db.prepare('SELECT id, name FROM users WHERE id = ?').get(id) || null
    } catch { /* signed out */ }
  }
  next()
})

const needAccount = (req, res, next) => (req.account ? next() : res.status(401).json({ error: 'Unauthorized' }))

// Answers are open to anyone with the link, so keep one address from flooding.
const hits = new Map()
const WINDOW = 10 * 60 * 1000
function limited(req, max = 40) {
  const now = Date.now()
  const fresh = (hits.get(req.ip) || []).filter(at => now - at < WINDOW)
  fresh.push(now)
  hits.set(req.ip, fresh)
  return fresh.length > max
}
setInterval(() => {
  for (const [ip, list] of hits) if (Date.now() - list[list.length - 1] > WINDOW) hits.delete(ip)
}, WINDOW).unref()

const getPlan = id => db.prepare('SELECT * FROM plans WHERE id = ?').get(id)
const getEvent = id => db.prepare(`
  SELECT e.id, e.title, e.image, e.content_ok, e.date, e.end_date, e.time, e.address, e.place_id, p.name AS place_name, p.address AS place_address, p.city AS place_city
  FROM events e LEFT JOIN places p ON p.id = e.place_id WHERE e.id = ? AND e.status = 'published'
`).get(id)
const lastDay = event => event.end_date || event.date
const membersOf = planId => db.prepare(`
  SELECT m.*, u.avatar_url FROM plan_members m LEFT JOIN users u ON u.id = m.user_id
  WHERE m.plan_id = ? AND m.removed = 0 ORDER BY m.created_at, m.rowid
`).all(planId)

// Who is asking: by account, or by the key this browser got when it answered.
function findMe(req, plan) {
  if (req.account) {
    const mine = db.prepare('SELECT * FROM plan_members WHERE plan_id = ? AND user_id = ?').get(plan.id, req.account.id)
    if (mine) return mine
  }
  const key = req.headers['x-plan-guest']
  return key ? db.prepare('SELECT * FROM plan_members WHERE plan_id = ? AND guest_key = ?').get(plan.id, hash(key)) : undefined
}

function eventJson(req, event) {
  if (!event) return null
  event = eventRowsFor(req)(event)
  return {
    id: event.id, title: event.title, image: event.image, date: event.date, endDate: event.end_date || null, time: event.time,
    placeId: event.place_id, placeName: event.place_name || null,
    address: event.place_id ? [event.place_address, event.place_city].filter(Boolean).join(', ') : event.address || '',
  }
}

function planJson(req, plan) {
  const me = findMe(req, plan)
  const isOwner = !!req.account && req.account.id === plan.owner_id
  // "Can't make it" and "hasn't answered" are for the one who invited, not for everyone.
  const members = membersOf(plan.id).filter(m => isOwner || m.id === me?.id || m.answer === 'yes' || m.answer === 'maybe')
  const booking = plan.booking_id
    ? db.prepare("SELECT date, time, party_size, owner_confirmed_at FROM table_bookings WHERE id = ? AND status = 'confirmed'").get(plan.booking_id)
    : null
  return {
    id: plan.id,
    event: eventJson(req, getEvent(plan.event_id)),
    date: plan.date, meetTime: plan.meet_time, spot: plan.spot,
    cancelled: plan.cancelled === 1,
    past: plan.date < kyivDateString(),
    ownerName: db.prepare('SELECT name FROM users WHERE id = ?').get(plan.owner_id)?.name || '',
    isOwner,
    me: me && !me.removed ? { id: me.id, name: me.name, answer: me.answer, note: me.note, hasAccount: !!me.user_id } : null,
    members: members.map(m => ({ id: m.id, name: m.name, avatarUrl: m.avatar_url || null, answer: m.answer, note: m.note, isOwner: m.user_id === plan.owner_id, isMe: m.id === me?.id, accountId: isOwner ? m.user_id || undefined : undefined })),
    booking: booking ? { date: booking.date, time: booking.time, partySize: booking.party_size, confirmed: !!booking.owner_confirmed_at } : null,
  }
}

// ── Notifications ────────────────────────────────────────────────────────
function notify(userIds, plan, texts) {
  for (const id of new Set(userIds)) pushToUser(id, texts, { path: `/p/${plan.id}`, thread: plan.id })
}
const othersComing = (plan, exceptUserId) => membersOf(plan.id)
  .filter(m => m.user_id && m.user_id !== exceptUserId && (m.answer === 'yes' || m.answer === 'maybe'))
  .map(m => m.user_id)

// ── Friends: people with accounts who agreed to go somewhere with you ────
// Only they can be invited straight from the app; blocking cuts it both ways.
const friendsOf = userId => db.prepare(`
  SELECT DISTINCT u.id, u.name, u.avatar_url FROM plan_members mine
  JOIN plan_members theirs ON theirs.plan_id = mine.plan_id AND theirs.user_id != mine.user_id
  JOIN users u ON u.id = theirs.user_id
  WHERE mine.user_id = @me AND mine.answer = 'yes' AND theirs.answer = 'yes' AND mine.removed = 0 AND theirs.removed = 0
    AND NOT EXISTS (SELECT 1 FROM user_blocks b WHERE (b.user_id = @me AND b.blocked_id = u.id) OR (b.user_id = u.id AND b.blocked_id = @me))
  ORDER BY u.name LIMIT 100
`).all({ me: userId })

function inviteFriends(plan, account, friendIds) {
  const wanted = new Set(Array.isArray(friendIds) ? friendIds.map(String) : [])
  if (!wanted.size) return
  const room = MAX_MEMBERS - membersOf(plan.id).length
  const invited = friendsOf(account.id).filter(f => wanted.has(f.id)).slice(0, Math.max(0, room)).filter(friend =>
    db.prepare(`
      INSERT OR IGNORE INTO plan_members (id, plan_id, user_id, name, answer, created_at, updated_at) VALUES (?, ?, ?, ?, 'invited', ?, ?)
    `).run(newId(), plan.id, friend.id, friend.name, Date.now(), Date.now()).changes)
  const event = getEvent(plan.event_id)
  notify(invited.map(f => f.id), plan, {
    uk: { title: `${account.name} кличе тебе`, body: `${event.title}. ${formatDateUk(plan.date)}, зустріч о ${plan.meet_time}` },
    en: { title: `${account.name} invites you`, body: `${event.title}. ${plan.date}, meeting at ${plan.meet_time}` },
  })
}

// Meeting day, time and place from a request → { error } or the clean values.
function readMeeting(body, event) {
  const date = String(body.date || event.date)
  const meetTime = String(body.meetTime || '')
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || date < event.date || date > lastDay(event) || date < kyivDateString()) return { error: 'INVALID_DATE' }
  if (!isTime(meetTime)) return { error: 'INVALID_TIME' }
  const spot = clean(body.spot, 80)
  return hasBadWords(spot) ? { error: 'BAD_WORDS' } : { date, meetTime, spot }
}

// ── Routes ───────────────────────────────────────────────────────────────

// GET /api/plans — plans I made, joined or was invited to
router.get('/', needAccount, (req, res) => {
  const rows = db.prepare(`
    SELECT p.* FROM plans p JOIN plan_members m ON m.plan_id = p.id
    WHERE m.user_id = ? AND m.removed = 0 AND m.answer != 'no' AND p.cancelled = 0 ORDER BY p.date DESC, p.meet_time DESC LIMIT 100
  `).all(req.account.id)
  res.json(rows.map(plan => planJson(req, plan)).filter(plan => plan.event))
})

router.get('/friends', needAccount, (req, res) => {
  res.json(friendsOf(req.account.id).map(f => ({ id: f.id, name: f.name, avatarUrl: f.avatar_url || null })))
})

// GET /api/plans/for-event/:eventId — my current plan for this event, or null
router.get('/for-event/:eventId', needAccount, (req, res) => {
  const plan = db.prepare(`
    SELECT p.* FROM plans p JOIN plan_members m ON m.plan_id = p.id
    WHERE p.event_id = ? AND m.user_id = ? AND m.removed = 0 AND m.answer != 'no' AND p.cancelled = 0 AND p.date >= ?
    ORDER BY p.created_at DESC LIMIT 1
  `).get(req.params.eventId, req.account.id, kyivDateString())
  res.json({ plan: plan ? planJson(req, plan) : null })
})

// POST /api/plans { eventId, date, meetTime, spot, friendIds }
router.post('/', needAccount, (req, res) => {
  const event = getEvent(String(req.body.eventId || ''))
  if (!event) return res.status(404).json({ error: 'EVENT_NOT_FOUND' })
  const meeting = readMeeting(req.body, event)
  if (meeting.error) return res.status(400).json({ error: meeting.error })
  const active = db.prepare('SELECT COUNT(*) AS c FROM plans WHERE owner_id = ? AND cancelled = 0 AND date >= ?').get(req.account.id, kyivDateString()).c
  if (active >= MAX_ACTIVE_PLANS) return res.status(429).json({ error: 'TOO_MANY_PLANS' })

  const id = newId()
  const now = Date.now()
  db.transaction(() => {
    db.prepare('INSERT INTO plans (id, event_id, owner_id, date, meet_time, spot, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)')
      .run(id, event.id, req.account.id, meeting.date, meeting.meetTime, meeting.spot, now)
    db.prepare("INSERT INTO plan_members (id, plan_id, user_id, name, answer, created_at, updated_at) VALUES (?, ?, ?, ?, 'yes', ?, ?)")
      .run(newId(), id, req.account.id, req.account.name, now, now)
  })()
  const plan = getPlan(id)
  inviteFriends(plan, req.account, req.body.friendIds)
  res.status(201).json(planJson(req, plan))
})

// Everything below is about one plan.
router.use('/:id', (req, res, next) => {
  const plan = getPlan(req.params.id)
  if (!plan || !getEvent(plan.event_id)) return res.status(404).json({ error: 'PLAN_NOT_FOUND' })
  req.plan = plan
  next()
})
const ownerOnly = (req, res, next) => (req.account?.id === req.plan.owner_id ? next() : res.status(403).json({ error: 'Forbidden' }))
const openOnly = (req, res, next) => (req.plan.cancelled || req.plan.date < kyivDateString() ? res.status(409).json({ error: 'PLAN_CLOSED' }) : next())

router.get('/:id', (req, res) => res.json(planJson(req, req.plan)))

// PUT /api/plans/:id { date, meetTime, spot, friendIds } — the owner changes
// the meeting and/or invites more friends
router.put('/:id', ownerOnly, openOnly, (req, res) => {
  const old = req.plan
  const event = getEvent(old.event_id)
  const meeting = readMeeting(req.body, event)
  if (meeting.error) return res.status(400).json({ error: meeting.error })
  db.prepare('UPDATE plans SET date = ?, meet_time = ?, spot = ? WHERE id = ?').run(meeting.date, meeting.meetTime, meeting.spot, old.id)
  const plan = getPlan(old.id)
  if (old.date !== plan.date || old.meet_time !== plan.meet_time || old.spot !== plan.spot) {
    const spot = plan.spot ? `, ${plan.spot}` : ''
    notify(othersComing(plan, req.account.id), plan, {
      uk: { title: 'Зустріч змінилась', body: `${event.title}. ${formatDateUk(plan.date)} о ${plan.meet_time}${spot}` },
      en: { title: 'The meeting has changed', body: `${event.title}. ${plan.date} at ${plan.meet_time}${spot}` },
    })
  }
  inviteFriends(plan, req.account, req.body.friendIds)
  res.json(planJson(req, plan))
})

// DELETE /api/plans/:id — the owner calls it off
router.delete('/:id', ownerOnly, openOnly, (req, res) => {
  const event = getEvent(req.plan.event_id)
  db.prepare('UPDATE plans SET cancelled = 1 WHERE id = ?').run(req.plan.id)
  notify(othersComing(req.plan, req.account.id), req.plan, {
    uk: { title: 'План скасовано', body: `${event.title}. ${req.account.name} скасовує зустріч` },
    en: { title: 'Plan called off', body: `${event.title}. ${req.account.name} called the meeting off` },
  })
  res.json({ ok: true })
})

// POST /api/plans/:id/answer { answer, name } — anyone with the link. Without
// an account the reply carries a guestKey; the browser keeps it and sends it
// back as X-Plan-Guest to change the answer later.
router.post('/:id/answer', openOnly, (req, res) => {
  if (limited(req)) return res.status(429).json({ error: 'RATE_LIMITED' })
  const { plan, account } = req
  const { answer } = req.body
  if (!ANSWERS.includes(answer)) return res.status(400).json({ error: 'INVALID_ANSWER' })
  if (account?.id === plan.owner_id) return res.status(400).json({ error: 'OWNER_IS_GOING' })

  const me = findMe(req, plan)
  if (me?.removed) return res.status(403).json({ error: 'REMOVED' })
  const name = account ? account.name : clean(req.body.name, 40) || me?.name
  if (!name) return res.status(400).json({ error: 'NAME_REQUIRED' })
  if (!account && hasBadWords(name)) return res.status(400).json({ error: 'BAD_WORDS' })

  let guestKey
  const now = Date.now()
  if (me) {
    // Answered in the browser first and signed in later: the answer moves to the account.
    db.prepare('UPDATE plan_members SET answer = ?, name = ?, user_id = COALESCE(user_id, ?), note = CASE WHEN ? = \'yes\' THEN note END, updated_at = ? WHERE id = ?')
      .run(answer, name, account?.id ?? null, answer, now, me.id)
  } else {
    if (membersOf(plan.id).length >= MAX_MEMBERS) return res.status(409).json({ error: 'PLAN_FULL' })
    if (!account) guestKey = crypto.randomBytes(24).toString('base64url')
    db.prepare('INSERT INTO plan_members (id, plan_id, user_id, guest_key, name, answer, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)')
      .run(newId(), plan.id, account?.id ?? null, guestKey ? hash(guestKey) : null, name, answer, now, now)
  }
  if (me?.answer !== answer) {
    const event = getEvent(plan.event_id)
    const uk = { yes: `${name} йде з тобою`, maybe: `${name}: може, прийде`, no: `${name} не може прийти` }
    const en = { yes: `${name} is going with you`, maybe: `${name} might come`, no: `${name} can't make it` }
    notify([plan.owner_id], plan, { uk: { title: uk[answer], body: event.title }, en: { title: en[answer], body: event.title } })
  }
  if (guestKey) req.headers['x-plan-guest'] = guestKey
  res.json({ plan: planJson(req, plan), guestKey })
})

// POST /api/plans/:id/note { note: 'onway' | 'late' | 'here' | null } — "tell everyone"
router.post('/:id/note', openOnly, (req, res) => {
  if (limited(req)) return res.status(429).json({ error: 'RATE_LIMITED' })
  const note = req.body.note ?? null
  if (note !== null && !NOTES.includes(note)) return res.status(400).json({ error: 'INVALID_NOTE' })
  const me = findMe(req, req.plan)
  if (!me || me.removed || me.answer !== 'yes') return res.status(403).json({ error: 'Forbidden' })
  db.prepare('UPDATE plan_members SET note = ?, updated_at = ? WHERE id = ?').run(note, Date.now(), me.id)
  if (note && note !== me.note) {
    const event = getEvent(req.plan.event_id)
    const uk = { onway: 'вже їду', late: 'запізнююсь', here: 'я на місці' }
    const en = { onway: 'on my way', late: 'running late', here: "I'm here" }
    notify(othersComing(req.plan, me.user_id), req.plan, {
      uk: { title: `${me.name}: ${uk[note]}`, body: event.title },
      en: { title: `${me.name}: ${en[note]}`, body: event.title },
    })
  }
  res.json(planJson(req, req.plan))
})

// DELETE /api/plans/:id/members/:memberId — the owner removes somebody
router.delete('/:id/members/:memberId', ownerOnly, (req, res) => {
  db.prepare('UPDATE plan_members SET removed = 1 WHERE id = ? AND plan_id = ? AND (user_id IS NULL OR user_id != ?)')
    .run(req.params.memberId, req.plan.id, req.plan.owner_id)
  res.json(planJson(req, req.plan))
})

// POST /api/plans/:id/block — no more invitations from this plan's owner
router.post('/:id/block', needAccount, (req, res) => {
  if (req.account.id === req.plan.owner_id) return res.status(400).json({ error: 'Forbidden' })
  db.prepare('INSERT OR IGNORE INTO user_blocks (user_id, blocked_id, created_at) VALUES (?, ?, ?)').run(req.account.id, req.plan.owner_id, Date.now())
  db.prepare('DELETE FROM plan_members WHERE plan_id = ? AND user_id = ?').run(req.plan.id, req.account.id)
  res.json({ ok: true })
})

// POST /api/plans/:id/booking { bookingId } — the owner booked a table for everyone
router.post('/:id/booking', ownerOnly, openOnly, (req, res) => {
  const booking = db.prepare("SELECT * FROM table_bookings WHERE id = ? AND user_id = ? AND status = 'confirmed'").get(String(req.body.bookingId || ''), req.account.id)
  if (!booking || booking.place_id !== getEvent(req.plan.event_id).place_id) return res.status(404).json({ error: 'BOOKING_NOT_FOUND' })
  db.prepare('UPDATE plans SET booking_id = ? WHERE id = ?').run(booking.id, req.plan.id)
  const plan = getPlan(req.plan.id)
  const event = getEvent(plan.event_id)
  notify(othersComing(plan, req.account.id), plan, {
    uk: { title: `${req.account.name} бронює стіл`, body: `${event.place_name}, ${formatDateUk(booking.date)} о ${booking.time}` },
    en: { title: `${req.account.name} is booking a table`, body: `${event.place_name}, ${booking.date} at ${booking.time}` },
  })
  res.json(planJson(req, plan))
})

module.exports = router
