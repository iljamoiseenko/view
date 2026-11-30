const express = require('express')
const multer = require('multer')
const db = require('../db')
const { verifyInitData } = require('../telegramWebApp')
const { createEventRecord } = require('../eventCreation')
const { saveProcessedImage } = require('../telegramFiles')

const router = express.Router()
const BOT_TOKEN = process.env.TELEGRAM_ADMIN_BOT_TOKEN || ''

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 8 * 1024 * 1024 },
  fileFilter: (req, file, cb) => {
    if (file.mimetype.startsWith('image/')) cb(null, true)
    else cb(new Error('Only image files allowed'))
  },
})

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
  const { placeId, title, description, date, time, type, price, image, endDate, endTime } = req.body
  if (!placeId || !title || !date || !time) {
    return res.status(400).json({ error: 'placeId, title, date, time required' })
  }
  if (endDate && endDate < date) {
    return res.status(400).json({ error: 'endDate must not be before date' })
  }
  const place = db.prepare('SELECT id FROM places WHERE id = ?').get(placeId)
  if (!place) return res.status(400).json({ error: 'Invalid placeId' })

  const id = createEventRecord({ placeId, title, description, date, time, type, price, image, endDate, endTime })
  res.status(201).json({ id })
})

// POST /upload — a photo picked directly on the admin's device. Same
// processing as the main site's own /api/upload, just authenticated via
// initData instead of a JWT since the Mini App has no site login at all.
router.post('/upload', requireTelegramAdmin, upload.single('image'), async (req, res) => {
  if (!req.file) return res.status(400).json({ error: 'No file uploaded' })
  try {
    const url = await saveProcessedImage(req.file.buffer)
    res.json({ url })
  } catch (err) {
    console.error('[adminBotWebApp] upload failed:', err.message)
    res.status(400).json({ error: 'Invalid or corrupt image' })
  }
})

// POST /fetch-instagram-image — body: { url }. Instagram doesn't expose a
// post's caption to an unauthenticated request (confirmed by hand), but it
// does still serve the Open Graph preview tags every link-unfurling feature
// (Telegram, WhatsApp, Slack…) relies on — og:image included. This reads
// only that public preview image, nothing requiring a login.
router.post('/fetch-instagram-image', requireTelegramAdmin, async (req, res) => {
  const { url } = req.body
  let parsed
  try {
    parsed = new URL(url)
  } catch {
    return res.status(400).json({ error: 'Invalid URL' })
  }
  if (!/^(www\.)?instagram\.com$/.test(parsed.hostname) || parsed.protocol !== 'https:') {
    return res.status(400).json({ error: 'URL must be an instagram.com post link' })
  }

  try {
    const pageRes = await fetch(parsed.toString(), {
      headers: { 'User-Agent': 'Mozilla/5.0 (compatible; facebookexternalhit/1.1; +http://www.facebook.com/externalhit_uatext.php)' },
    })
    if (!pageRes.ok) return res.status(502).json({ error: 'Could not reach Instagram' })
    const html = await pageRes.text()
    const match = /<meta property="og:image" content="([^"]+)"/.exec(html)
    if (!match) return res.status(404).json({ error: 'No image found on that post (private account, or Instagram changed its page)' })

    const imageUrl = match[1].replace(/&amp;/g, '&')
    const imgRes = await fetch(imageUrl)
    if (!imgRes.ok) return res.status(502).json({ error: 'Could not download the image' })
    const buffer = Buffer.from(await imgRes.arrayBuffer())

    const savedUrl = await saveProcessedImage(buffer)
    res.json({ url: savedUrl })
  } catch (err) {
    console.error('[adminBotWebApp] fetch-instagram-image failed:', err.message)
    res.status(502).json({ error: 'Could not fetch that post' })
  }
})

module.exports = router
