const express = require('express')
const bcrypt = require('bcryptjs')
const db = require('../db')
const { requireAuth, requireRole } = require('../middleware/auth')
const { SUBSCRIPTION_TIERS, expireIfPastDue } = require('../subscriptionTiers')

const { hasBadWords, BAD_WORDS_MESSAGE } = require('../contentFilter')
const { deleteAvatarFile } = require('../avatars')

const router = express.Router()

function publicUser(u) {
  return {
    id: u.id,
    email: u.email,
    username: u.username,
    role: u.role,
    name: u.name,
    placeId: u.place_id,
    isActive: !!u.is_active,
    createdAt: u.created_at,
    avatarUrl: u.avatar_url || null,
    subscriptionTier: u.subscription_tier || 'basic',
    subscriptionStatus: u.subscription_status || 'inactive',
    subscriptionRenewsAt: u.subscription_renews_at || null,
    subscriptionSource: u.subscription_source || null,
    billingActive: hasLiveBilling(u),
    eventCredits: u.event_credits || 0,
  }
}

// The owner is being charged for this plan right now (App Store or WayForPay).
// A superadmin can't replace or remove such a plan: the charges would go on.
function hasLiveBilling(u) {
  if (u.subscription_status !== 'active') return false
  return u.subscription_source === 'apple' ? u.apple_auto_renew !== 0 : !!u.wayforpay_rec_token
}

// Give a plan for free until `until` (ms timestamp, null = no end date), or
// take the current one away with tier 'basic'. Throws with `.status` on bad input.
function setPlan(user, tier, until) {
  const fail = (status, message) => { throw Object.assign(new Error(message), { status }) }
  if (tier !== 'basic' && !Object.keys(SUBSCRIPTION_TIERS).includes(tier)) fail(400, 'Невідомий тариф')
  if (hasLiveBilling(user)) fail(409, 'PLAN_IS_PAID')
  if (tier === 'basic') {
    db.prepare(`
      UPDATE users SET subscription_tier = 'basic', subscription_status = 'inactive', subscription_renews_at = NULL,
        subscription_source = NULL, plan_granted_at = NULL WHERE id = ?
    `).run(user.id)
    return
  }
  if (until !== null && !(Number.isFinite(until) && until > Date.now())) fail(400, 'Дата закінчення має бути в майбутньому')
  db.prepare(`
    UPDATE users SET subscription_tier = ?, subscription_status = 'active', subscription_renews_at = ?,
      subscription_source = 'admin', plan_granted_at = ? WHERE id = ?
  `).run(tier, until, Date.now(), user.id)
}

// GET /api/users  — superadmin only
router.get('/', requireAuth, requireRole('superadmin'), (req, res) => {
  // Plans lapse lazily (no cron) — do it here too so the list shows the truth.
  db.prepare("SELECT id FROM users WHERE subscription_status = 'active'").all().forEach(u => expireIfPastDue(db, u.id))
  const rows = db.prepare('SELECT * FROM users ORDER BY created_at DESC').all()
  res.json(rows.map(publicUser))
})

// POST /api/users  — superadmin creates a venue account
router.post('/', requireAuth, requireRole('superadmin'), (req, res) => {
  const { username, password, name, placeId } = req.body
  if (!username || !password || !name) return res.status(400).json({ error: 'username, password, name required' })

  const clean = username.toLowerCase().trim()
  const exists = db.prepare('SELECT id FROM users WHERE username = ? OR email = ?').get(clean, clean)
  if (exists) return res.status(409).json({ error: 'Цей логін вже зайнятий' })

  const id = 'u' + Date.now()
  const hash = bcrypt.hashSync(password, 10)
  db.prepare(`
    INSERT INTO users (id, email, username, password_hash, role, name, place_id, is_active, created_at)
    VALUES (?, ?, ?, ?, 'venue', ?, ?, 1, ?)
  `).run(id, clean, clean, hash, name.trim(), placeId || null, new Date().toISOString())

  const user = db.prepare('SELECT * FROM users WHERE id = ?').get(id)
  res.status(201).json(publicUser(user))
})

// PUT /api/users/:id  — superadmin or self
router.put('/:id', requireAuth, (req, res) => {
  const { id } = req.params
  const isSelf = req.user.id === id
  const isAdmin = req.user.role === 'superadmin'
  if (!isSelf && !isAdmin) return res.status(403).json({ error: 'Forbidden' })

  const user = db.prepare('SELECT * FROM users WHERE id = ?').get(id)
  if (!user) return res.status(404).json({ error: 'User not found' })

  const { password, placeId, isActive, username, currentPassword, avatarUrl } = req.body
  // Friends see the name in plans and notifications: one line, not too long.
  const name = req.body.name === undefined ? undefined : String(req.body.name ?? '').replace(/\s+/g, ' ').trim().slice(0, isAdmin ? 120 : 40)

  if (isSelf && name === '') return res.status(400).json({ error: "Вкажіть ім'я" })
  // Only a photo uploaded here: a link to another site would let its owner watch who opens a plan.
  if (avatarUrl && !/^\/uploads\/[\w.-]+$/.test(avatarUrl)) return res.status(400).json({ error: 'Некоректне фото' })

  if (!isAdmin && hasBadWords(name)) return res.status(400).json({ error: BAD_WORDS_MESSAGE })

  // Self-service login/password changes must confirm the current password first
  if (isSelf && (username || password)) {
    if (!currentPassword || !bcrypt.compareSync(currentPassword, user.password_hash)) {
      return res.status(403).json({ error: 'Невірний поточний пароль' })
    }
  }

  if (avatarUrl !== undefined) {
    db.prepare('UPDATE users SET avatar_url = ? WHERE id = ?').run(avatarUrl || null, id)
    if (user.avatar_url !== (avatarUrl || null)) deleteAvatarFile(id, user.avatar_url)
  }

  if (username) {
    const clean = username.toLowerCase().trim()
    if (clean !== user.username) {
      const exists = db.prepare('SELECT id FROM users WHERE (username = ? OR email = ?) AND id != ?').get(clean, clean, id)
      if (exists) return res.status(409).json({ error: 'Цей логін вже зайнятий' })
      db.prepare('UPDATE users SET username = ?, email = ? WHERE id = ?').run(clean, clean, id)
    }
  }

  if (password) {
    if (password.length < 6) return res.status(400).json({ error: 'Password too short' })
    db.prepare('UPDATE users SET password_hash = ?, plain_pass = NULL WHERE id = ?').run(bcrypt.hashSync(password, 10), id)
  }
  if (name) {
    db.prepare('UPDATE users SET name = ? WHERE id = ?').run(name, id)
    db.prepare('UPDATE plan_members SET name = ? WHERE user_id = ?').run(name, id)
  }
  if (isAdmin && placeId !== undefined) db.prepare('UPDATE users SET place_id = ? WHERE id = ?').run(placeId || null, id)
  if (isAdmin && isActive !== undefined) db.prepare('UPDATE users SET is_active = ? WHERE id = ?').run(isActive ? 1 : 0, id)

  const updated = db.prepare('SELECT * FROM users WHERE id = ?').get(id)
  res.json(publicUser(updated))
})

// PUT /api/users/:id/plan { tier, until } — superadmin gives a plan for free
// (until = ms timestamp, null = no end date) or removes it (tier 'basic').
router.put('/:id/plan', requireAuth, requireRole('superadmin'), (req, res) => {
  const user = db.prepare('SELECT * FROM users WHERE id = ?').get(req.params.id)
  if (!user) return res.status(404).json({ error: 'User not found' })
  if (user.role !== 'venue') return res.status(400).json({ error: 'Тариф можна дати лише акаунту закладу' })
  const { tier, until } = req.body || {}
  try {
    setPlan(user, tier, until === null || until === undefined ? null : Number(until))
  } catch (err) {
    if (err.status) return res.status(err.status).json({ error: err.message })
    throw err
  }
  console.log(`[admin] ${req.user.id} set plan ${tier}${until ? ` until ${new Date(Number(until)).toISOString()}` : ''} for ${user.id}`)
  res.json(publicUser(db.prepare('SELECT * FROM users WHERE id = ?').get(user.id)))
})

// POST /api/users/:id/event-credits { delta } — superadmin gives (or takes
// back) one-time event publications; the balance never goes below zero.
router.post('/:id/event-credits', requireAuth, requireRole('superadmin'), (req, res) => {
  const user = db.prepare('SELECT * FROM users WHERE id = ?').get(req.params.id)
  if (!user) return res.status(404).json({ error: 'User not found' })
  if (user.role !== 'venue') return res.status(400).json({ error: 'Публікації можна дати лише акаунту закладу' })
  const delta = Number(req.body?.delta)
  if (!Number.isInteger(delta) || delta === 0 || Math.abs(delta) > 100) return res.status(400).json({ error: 'Некоректна кількість' })
  db.prepare('UPDATE users SET event_credits = MAX(event_credits + ?, 0) WHERE id = ?').run(delta, user.id)
  console.log(`[admin] ${req.user.id} changed event credits by ${delta} for ${user.id}`)
  res.json(publicUser(db.prepare('SELECT * FROM users WHERE id = ?').get(user.id)))
})

// DELETE /api/users/:id  — superadmin only
router.delete('/:id', requireAuth, requireRole('superadmin'), (req, res) => {
  const user = db.prepare('SELECT id, avatar_url FROM users WHERE id = ?').get(req.params.id)
  if (!user) return res.status(404).json({ error: 'User not found' })
  db.prepare('DELETE FROM users WHERE id = ?').run(user.id)
  deleteAvatarFile(user.id, user.avatar_url)
  res.json({ ok: true })
})

module.exports = router
