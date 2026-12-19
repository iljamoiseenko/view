const express = require('express')
const { sendFeedbackNotification } = require('../mailer')

const router = express.Router()

// POST /api/feedback — public, no auth required. Fire-and-forget email to the
// site owner via the existing Resend mailer; nothing is stored in the DB.
router.post('/', async (req, res) => {
  const message = String(req.body?.message || '').trim()
  const isReport = req.body?.report === true
  if (!message) return res.status(400).json({ error: 'message required' })
  if (message.length > 4000) return res.status(400).json({ error: 'message too long' })

  try {
    await sendFeedbackNotification({ message, isReport })
  } catch (err) {
    console.error('[feedback] Failed to send notification:', err.message)
    // A complaint has to reach us: let the person try again.
    if (isReport) return res.status(502).json({ error: 'NOT_SENT' })
    // Still respond ok — the user's feedback shouldn't fail just because the
    // owner's inbox notification did.
  }

  res.json({ ok: true })
})

module.exports = router
