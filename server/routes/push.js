const express = require('express')
const db = require('../db')
const { requireAuth } = require('../middleware/auth')

// Which phones belong to which account (see server/push.js).
const router = express.Router()
const isToken = token => /^[0-9a-f]{64,200}$/i.test(String(token || ''))

// POST /api/push/register { token, lang } — on every app start while signed in
router.post('/register', requireAuth, (req, res) => {
  const { token, lang } = req.body
  if (!isToken(token)) return res.status(400).json({ error: 'Invalid token' })
  if (!db.prepare('SELECT id FROM users WHERE id = ?').get(req.user.id)) return res.status(401).json({ error: 'Unauthorized' })
  // The same phone may have been signed in to another account before.
  db.prepare(`
    INSERT INTO push_tokens (token, user_id, lang, updated_at) VALUES (?, ?, ?, ?)
    ON CONFLICT(token) DO UPDATE SET user_id = excluded.user_id, lang = excluded.lang, updated_at = excluded.updated_at
  `).run(token, req.user.id, lang === 'en' ? 'en' : 'uk', Date.now())
  res.json({ ok: true })
})

// POST /api/push/unregister { token } — on sign-out
router.post('/unregister', requireAuth, (req, res) => {
  db.prepare('DELETE FROM push_tokens WHERE token = ? AND user_id = ?').run(String(req.body.token || ''), req.user.id)
  res.json({ ok: true })
})

module.exports = router
