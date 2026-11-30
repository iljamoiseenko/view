const express = require('express')
const db = require('../db')
const { verifyInitData } = require('../telegramWebApp')
const { createEventRecord } = require('../eventCreation')

const router = express.Router()
const BOT_TOKEN = process.env.TELEGRAM_ADMIN_BOT_TOKEN || ''

// There's no site login here at all — Telegram's initData (verified against
// our bot token) IS the auth, and it only ever proves "this is a Telegram
// account", so the second check (admin_bot_chat_id -> a superadmin row) is
// what actually authorizes anything.
function requireTelegramAdmin(req, res, next) {
  const initData = req.header('X-Telegram-Init-Data') || ''
  const verified = verifyInitData(initData, BOT_TOKEN)
  if (!verified) return res.status(401).json({ error: 'INVALID_INIT_DATA' })

  const admin = db.prepare("SELECT id FROM users WHERE admin_bot_chat_id = ? AND role = 'superadmin'").get(verified.telegramUserId)
  if (!admin) return res.status(403).json({ error: 'NOT_LINKED' })

  req.adminUserId = admin.id
  next()
}

router.get('/places', requireTelegramAdmin, (req, res) => {
  const places = db.prepare('SELECT id, name, city FROM places ORDER BY name').all()
  res.json(places)
})

router.post('/events', requireTelegramAdmin, (req, res) => {
  const { placeId, title, description, date, time, type, price, endDate, endTime } = req.body
  if (!placeId || !title || !date || !time) {
    return res.status(400).json({ error: 'placeId, title, date, time required' })
  }
  if (endDate && endDate < date) {
    return res.status(400).json({ error: 'endDate must not be before date' })
  }
  const place = db.prepare('SELECT id FROM places WHERE id = ?').get(placeId)
  if (!place) return res.status(400).json({ error: 'Invalid placeId' })

  const id = createEventRecord({ placeId, title, description, date, time, type, price, endDate, endTime })
  res.status(201).json({ id })
})

module.exports = router
