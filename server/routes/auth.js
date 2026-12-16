const express = require('express')
const bcrypt = require('bcryptjs')
const jwt = require('jsonwebtoken')
const db = require('../db')
const { requireAuth, JWT_SECRET } = require('../middleware/auth')
const crypto = require('crypto')
const { sendNewUserNotification, sendPasswordReset } = require('../mailer')
const { expireIfPastDue } = require('../subscriptionTiers')
const { verifyIdToken, exchangeAppleCode, revokeAppleToken } = require('../oauth')

const router = express.Router()

// Ensure reset token columns exist (migration)
;(function migrate() {
  const cols = db.prepare('PRAGMA table_info(users)').all().map(c => c.name)
  if (!cols.includes('reset_token')) {
    db.prepare('ALTER TABLE users ADD COLUMN reset_token TEXT').run()
    db.prepare('ALTER TABLE users ADD COLUMN reset_expires INTEGER').run()
    console.log('[db] Migration: added reset_token / reset_expires columns')
  }
})()

function makeToken(user) {
  return jwt.sign(
    { id: user.id, email: user.email, role: user.role, placeId: user.place_id, name: user.name },
    JWT_SECRET,
    { expiresIn: '30d' }
  )
}

function publicUser(user) {
  return {
    id: user.id,
    email: user.email,
    username: user.username,
    role: user.role,
    name: user.name,
    placeId: user.place_id,
    isActive: !!user.is_active,
    avatarUrl: user.avatar_url || null,
    subscriptionTier: user.subscription_tier || 'basic',
    subscriptionStatus: user.subscription_status || 'inactive',
    subscriptionRenewsAt: user.subscription_renews_at || null,
    subscriptionAutoRenew: user.subscription_source === 'apple'
      ? user.apple_auto_renew !== 0
      : !!user.wayforpay_rec_token,
    // 'apple' when the plan was bought in the iOS app (managed in the App Store)
    subscriptionSource: user.subscription_source || null,
    telegramLinked: !!user.telegram_chat_id,
    eventCredits: user.event_credits || 0,
    authProvider: user.oauth_provider || null,
  }
}

// POST /api/auth/login  — accepts username or email
router.post('/login', (req, res) => {
  const { username, email, password } = req.body
  const login = (username || email || '').toLowerCase().trim()
  if (!login || !password) return res.status(400).json({ error: 'Логін і пароль обовʼязкові' })

  const user = db.prepare('SELECT * FROM users WHERE username = ? OR email = ?').get(login, login)
  if (!user || !bcrypt.compareSync(password, user.password_hash)) {
    return res.status(401).json({ error: 'Невірний логін або пароль' })
  }
  if (!user.is_active) {
    return res.status(403).json({ error: 'Акаунт заблоковано' })
  }

  expireIfPastDue(db, user.id)
  user.subscription_status = db.prepare('SELECT subscription_status FROM users WHERE id = ?').get(user.id).subscription_status

  res.json({ token: makeToken(user), user: publicUser(user) })
})

// POST /api/auth/register
router.post('/register', (req, res) => {
  const { username, password, name, place } = req.body
  if (!username || !password) return res.status(400).json({ error: 'Логін і пароль обовʼязкові' })
  if (password.length < 6) return res.status(400).json({ error: 'Пароль має бути мінімум 6 символів' })

  const clean = username.toLowerCase().trim()
  const exists = db.prepare('SELECT id FROM users WHERE username = ?').get(clean)
  if (exists) return res.status(409).json({ error: 'Цей логін вже зайнятий' })

  const now = new Date().toISOString()
  const userId = 'u' + Date.now()
  const hash = bcrypt.hashSync(password, 10)
  const displayName = name?.trim() || clean

  let placeId = null
  let createdPlace = null

  const register = db.transaction(() => {
    placeId = 'p' + Date.now()
    db.prepare(`
      INSERT INTO places (id, name, type, city, address, description, cuisine, phone, working_hours, website, photos, tags, rating)
      VALUES (?, ?, ?, ?, ?, '', '', '', '', '', '[]', '[]', NULL)
    `).run(placeId, 'Мій заклад', place?.type || 'restaurant', place?.city || 'Харків', '')
    createdPlace = db.prepare('SELECT * FROM places WHERE id = ?').get(placeId)

    db.prepare(`
      INSERT INTO users (id, email, username, password_hash, plain_pass, role, name, place_id, is_active, created_at)
      VALUES (?, ?, ?, ?, ?, 'venue', ?, ?, 1, ?)
    `).run(userId, clean, clean, hash, password, displayName, placeId, now)
  })

  register()

  const user = db.prepare('SELECT * FROM users WHERE id = ?').get(userId)

  sendNewUserNotification({
    userName: displayName,
    userEmail: clean,
    placeName: 'Мій заклад',
    city: place?.city || 'Харків',
  }).catch(err => console.error('[mailer] Failed to send notification:', err.message))

  res.status(201).json({
    token: makeToken(user),
    user: publicUser(user),
    place: createdPlace ? { ...createdPlace, photos: JSON.parse(createdPlace.photos), tags: JSON.parse(createdPlace.tags), workingHours: createdPlace.working_hours } : null,
  })
})

// POST /api/auth/become-venue — "+ Додати заклад" from a guest account: the
// same account becomes a venue owner (keeps its login, Sign in with Apple,
// bookings and saved items) and gets an empty place to fill in onboarding.
router.post('/become-venue', requireAuth, (req, res) => {
  const user = db.prepare('SELECT * FROM users WHERE id = ?').get(req.user.id)
  if (!user) return res.status(404).json({ error: 'User not found' })
  if (user.role !== 'user') return res.status(409).json({ error: 'Акаунт уже є акаунтом закладу' })

  const { type, city } = req.body || {}
  const placeId = 'p' + Date.now()
  db.transaction(() => {
    db.prepare(`
      INSERT INTO places (id, name, type, city, address, description, cuisine, phone, working_hours, website, photos, tags, rating)
      VALUES (?, ?, ?, ?, ?, '', '', '', '', '', '[]', '[]', NULL)
    `).run(placeId, 'Мій заклад', type || 'restaurant', city || 'Харків', '')
    db.prepare("UPDATE users SET role = 'venue', place_id = ? WHERE id = ?").run(placeId, user.id)
  })()

  sendNewUserNotification({ userName: user.name, userEmail: user.email, placeName: 'Мій заклад', city: city || 'Харків' })
    .catch(err => console.error('[mailer] Failed to send notification:', err.message))

  const updated = db.prepare('SELECT * FROM users WHERE id = ?').get(user.id)
  const place = db.prepare('SELECT * FROM places WHERE id = ?').get(placeId)
  // The role is in the JWT, so the app needs a fresh token.
  res.json({
    token: makeToken(updated),
    user: publicUser(updated),
    place: { ...place, photos: JSON.parse(place.photos), tags: JSON.parse(place.tags), workingHours: place.working_hours },
  })
})

// POST /api/auth/register-guest — a lightweight account for people booking
// tables (not venue owners): just email + password, no place gets created.
// Lets them see/cancel their bookings later without losing a one-off link.
router.post('/register-guest', (req, res) => {
  const { email, password, name } = req.body
  if (!email || !password) return res.status(400).json({ error: 'Email і пароль обовʼязкові' })
  if (password.length < 6) return res.status(400).json({ error: 'Пароль має бути мінімум 6 символів' })

  const clean = email.toLowerCase().trim()
  if (!/^\S+@\S+\.\S+$/.test(clean)) return res.status(400).json({ error: 'Некоректний email' })

  const exists = db.prepare('SELECT id FROM users WHERE username = ? OR email = ?').get(clean, clean)
  if (exists) return res.status(409).json({ error: 'Цей email вже зареєстровано' })

  const now = new Date().toISOString()
  const userId = 'u' + Date.now()
  const hash = bcrypt.hashSync(password, 10)
  const displayName = name?.trim() || clean.split('@')[0]

  db.prepare(`
    INSERT INTO users (id, email, username, password_hash, plain_pass, role, name, place_id, is_active, created_at)
    VALUES (?, ?, ?, ?, ?, 'user', ?, NULL, 1, ?)
  `).run(userId, clean, clean, hash, password, displayName, now)

  const user = db.prepare('SELECT * FROM users WHERE id = ?').get(userId)
  res.status(201).json({ token: makeToken(user), user: publicUser(user) })
})

// POST /api/auth/oauth — Sign in with Google / Apple (iOS app, guest accounts).
// Body: { provider: 'google' | 'apple', idToken, authorizationCode?, name? }.
// The ID token is verified against the provider's keys (server/oauth.js); the
// account is found by that provider identity, else linked by verified email,
// else created as a guest ('user') account.
router.post('/oauth', async (req, res) => {
  const { provider, idToken, authorizationCode, name } = req.body || {}
  if (!['google', 'apple'].includes(provider) || !idToken) {
    return res.status(400).json({ error: 'provider and idToken are required' })
  }

  let claims
  try {
    claims = await verifyIdToken(provider, idToken)
  } catch (err) {
    console.error(`[oauth] ${provider} token rejected:`, err.message)
    return res.status(401).json({ error: 'Не вдалося підтвердити вхід. Спробуйте ще раз.' })
  }

  const sub = String(claims.sub)
  const email = typeof claims.email === 'string' ? claims.email.toLowerCase().trim() : null
  const emailVerified = claims.email_verified === true || claims.email_verified === 'true'

  let user = db.prepare('SELECT * FROM users WHERE oauth_provider = ? AND oauth_sub = ?').get(provider, sub)

  if (!user && email && emailVerified) {
    user = db.prepare('SELECT * FROM users WHERE email = ? OR username = ?').get(email, email)
    if (user && !user.oauth_sub) {
      db.prepare('UPDATE users SET oauth_provider = ?, oauth_sub = ? WHERE id = ?').run(provider, sub, user.id)
    }
  }

  if (!user) {
    // Apple can withhold the email entirely — the column is NOT NULL UNIQUE,
    // so such accounts get a placeholder tied to the Apple identity.
    const accountEmail = email || `${provider}-${sub}@users.viewtoday.site`
    const displayName = (typeof name === 'string' && name.trim())
      || (typeof claims.name === 'string' && claims.name.trim())
      || (email ? email.split('@')[0] : 'Гість')
    const userId = 'u' + Date.now()
    // No password: these accounts only sign in through the provider. A random
    // hash keeps the NOT NULL column filled without ever matching a login.
    const hash = bcrypt.hashSync(crypto.randomBytes(32).toString('hex'), 10)
    db.prepare(`
      INSERT INTO users (id, email, username, password_hash, plain_pass, role, name, place_id, is_active, created_at, oauth_provider, oauth_sub)
      VALUES (?, ?, ?, ?, NULL, 'user', ?, NULL, 1, ?, ?, ?)
    `).run(userId, accountEmail, accountEmail, hash, displayName, new Date().toISOString(), provider, sub)
    user = db.prepare('SELECT * FROM users WHERE id = ?').get(userId)
  }

  if (!user.is_active) return res.status(403).json({ error: 'Акаунт деактивовано' })

  if (provider === 'apple' && authorizationCode) {
    try {
      const refreshToken = await exchangeAppleCode(authorizationCode)
      if (refreshToken) db.prepare('UPDATE users SET apple_refresh_token = ? WHERE id = ?').run(refreshToken, user.id)
    } catch (err) {
      console.error('[oauth] Apple code exchange failed:', err.message)
    }
  }

  user = db.prepare('SELECT * FROM users WHERE id = ?').get(user.id)
  res.json({ token: makeToken(user), user: publicUser(user) })
})

// POST /api/auth/forgot-password
router.post('/forgot-password', async (req, res) => {
  const { email } = req.body
  if (!email) return res.status(400).json({ error: 'Email required' })

  const user = db.prepare('SELECT * FROM users WHERE email = ?').get(email.toLowerCase().trim())
  // Always respond with success to avoid email enumeration
  if (!user) return res.json({ ok: true })

  const token = crypto.randomBytes(32).toString('hex')
  const expires = Date.now() + 60 * 60 * 1000 // 1 hour

  db.prepare('UPDATE users SET reset_token = ?, reset_expires = ? WHERE id = ?').run(token, expires, user.id)

  const baseUrl = process.env.APP_URL || 'https://viewtoday.site'
  const resetLink = `${baseUrl}/reset-password?token=${token}`

  try {
    await sendPasswordReset({ toEmail: user.email, resetLink })
  } catch (err) {
    console.error('[mailer] Failed to send password reset:', err.message)
  }

  res.json({ ok: true })
})

// POST /api/auth/reset-password
router.post('/reset-password', (req, res) => {
  const { token, password } = req.body
  if (!token || !password) return res.status(400).json({ error: 'Token and password required' })
  if (password.length < 6) return res.status(400).json({ error: 'Пароль має бути мінімум 6 символів' })

  const user = db.prepare('SELECT * FROM users WHERE reset_token = ?').get(token)
  if (!user || !user.reset_expires || user.reset_expires < Date.now()) {
    return res.status(400).json({ error: 'Посилання недійсне або вже закінчилось' })
  }

  const hash = bcrypt.hashSync(password, 10)
  db.prepare('UPDATE users SET password_hash = ?, reset_token = NULL, reset_expires = NULL WHERE id = ?').run(hash, user.id)

  res.json({ ok: true })
})

// GET /api/auth/test-mail — тимчасовий endpoint для перевірки пошти
router.get('/test-mail', async (req, res) => {
  const { sendPasswordReset } = require('../mailer')
  try {
    await sendPasswordReset({
      toEmail: process.env.NOTIFY_EMAIL || process.env.MAIL_USER,
      resetLink: 'https://viewtoday.site/reset-password?token=test123',
    })
    res.json({ ok: true, to: process.env.NOTIFY_EMAIL || process.env.MAIL_USER })
  } catch (err) {
    res.status(500).json({ ok: false, error: err.message, code: err.code })
  }
})

// GET /api/auth/me
router.get('/me', requireAuth, (req, res) => {
  expireIfPastDue(db, req.user.id)
  const user = db.prepare('SELECT * FROM users WHERE id = ?').get(req.user.id)
  if (!user) return res.status(404).json({ error: 'User not found' })
  res.json({ user: publicUser(user) })
})

// DELETE /api/auth/me — self-service account deletion (required by the App Store
// for any app that lets people register). Payments cascade with the user,
// bookings keep their guest name/phone but lose the user link (ON DELETE SET NULL),
// and the saved WayForPay recurring token goes with the row, so no further charges.
// Saved places/events cascade too; a Sign in with Apple link is revoked at Apple.
// A venue's place and events stay — they're managed by the superadmin.
router.delete('/me', requireAuth, async (req, res) => {
  const user = db.prepare('SELECT id, role, apple_refresh_token FROM users WHERE id = ?').get(req.user.id)
  if (!user) return res.status(404).json({ error: 'User not found' })
  if (user.role === 'superadmin') return res.status(403).json({ error: 'Superadmin account cannot be deleted' })
  // Sign in with Apple accounts: revoke the app's access on Apple's side too.
  if (user.apple_refresh_token) {
    await revokeAppleToken(user.apple_refresh_token).catch(err => console.error('[oauth] Apple revoke failed:', err.message))
  }
  db.prepare('DELETE FROM users WHERE id = ?').run(user.id)
  res.json({ ok: true })
})

module.exports = router
