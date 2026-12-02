const express = require('express')
const crypto = require('crypto')
const db = require('../db')
const { requireAuth, requireRole } = require('../middleware/auth')
const { verifyTransaction, applyTransaction, handleNotification } = require('../appleIap')

// Apple In-App Purchases (iOS app). See server/appleIap.js.
const router = express.Router()

// GET /api/iap/apple/account-token — the UUID the app attaches to every
// purchase (StoreKit appAccountToken), so Apple's later notifications can be
// matched back to this account.
router.get('/apple/account-token', requireAuth, requireRole('venue', 'user'), (req, res) => {
  let user = db.prepare('SELECT apple_account_token FROM users WHERE id = ?').get(req.user.id)
  if (!user) return res.status(404).json({ error: 'User not found' })
  if (!user.apple_account_token) {
    const token = crypto.randomUUID()
    db.prepare('UPDATE users SET apple_account_token = ? WHERE id = ?').run(token, req.user.id)
    user = { apple_account_token: token }
  }
  res.json({ token: user.apple_account_token })
})

// POST /api/iap/apple/verify { jws } — the app just bought or restored
// something; verify Apple's signature and apply it to this account.
router.post('/apple/verify', requireAuth, requireRole('venue', 'user'), async (req, res) => {
  const { jws } = req.body || {}
  if (!jws) return res.status(400).json({ error: 'jws is required' })

  let tx
  try {
    tx = await verifyTransaction(jws)
  } catch (err) {
    console.error('[apple-iap] Transaction verification failed:', err.message)
    return res.status(400).json({ error: 'Не вдалося підтвердити покупку' })
  }

  const user = db.prepare('SELECT * FROM users WHERE id = ?').get(req.user.id)
  // A purchase made from another View account must not unlock this one.
  if (tx.appAccountToken && tx.appAccountToken.toLowerCase() !== user.apple_account_token) {
    return res.status(403).json({ error: 'Ця покупка належить іншому акаунту' })
  }

  try {
    applyTransaction(user, tx)
  } catch (err) {
    console.error('[apple-iap] Could not apply transaction:', err.message)
    return res.status(400).json({ error: 'Невідома покупка' })
  }
  res.json({ ok: true })
})

// POST /api/iap/apple/notifications — App Store Server Notifications V2
// (set this URL in App Store Connect → App Information). Answer 200 once the
// payload is verified, otherwise Apple keeps retrying.
router.post('/apple/notifications', async (req, res) => {
  const signedPayload = req.body?.signedPayload
  if (!signedPayload) return res.status(400).json({ error: 'signedPayload is required' })
  try {
    await handleNotification(signedPayload)
    res.json({ ok: true })
  } catch (err) {
    console.error('[apple-iap] Notification rejected:', err.message)
    res.status(400).json({ error: 'Invalid notification' })
  }
})

module.exports = router
