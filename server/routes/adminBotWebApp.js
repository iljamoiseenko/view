const express = require('express')
const multer = require('multer')
const db = require('../db')
const { verifyInitData } = require('../telegramWebApp')
const { createEventRecord } = require('../eventCreation')
const { saveProcessedImage } = require('../telegramFiles')
const { fetchPost, guessEventFields } = require('../instagramPost')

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
  const { placeId, title, description, date, time, type, price, image, endDate, endTime, isDonation, donationMinAmount, registrationUrl } = req.body
  if (!placeId || !title || !date || !time) {
    return res.status(400).json({ error: 'placeId, title, date, time required' })
  }
  if (endDate && endDate < date) {
    return res.status(400).json({ error: 'endDate must not be before date' })
  }
  const place = db.prepare('SELECT id FROM places WHERE id = ?').get(placeId)
  if (!place) return res.status(400).json({ error: 'Invalid placeId' })

  const id = createEventRecord({ placeId, title, description, date, time, type, price, image, endDate, endTime, isDonation, donationMinAmount, registrationUrl })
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

// The venue whose saved Instagram profile is the post's author, if any —
// matched on the exact username, so "scena_5" never picks "scena_55".
function findPlaceByInstagram(username) {
  if (!username) return null
  const re = new RegExp(`instagram\\.com/${username.replace(/[.]/g, '\\.')}(?:[/?#]|$)`, 'i')
  return db.prepare("SELECT id, name, city, instagram_url FROM places WHERE instagram_url IS NOT NULL AND instagram_url != ''").all()
    .find(p => re.test(p.instagram_url)) || null
}

// POST /fetch-instagram-post — body: { url }. Reads one public post (see
// server/instagramPost.js): saves its full-size image like any upload,
// returns the caption as the description, the venue if the author's profile
// is one of ours, and best-guess event fields parsed from the caption.
router.post('/fetch-instagram-post', requireTelegramAdmin, async (req, res) => {
  let post
  try {
    post = await fetchPost(req.body?.url)
  } catch (err) {
    if (err.code === 'BAD_URL') return res.status(400).json({ error: 'Це не посилання на пост в Instagram' })
    if (err.code === 'NOTHING_FOUND') return res.status(404).json({ error: 'Не вдалося прочитати пост — можливо, акаунт закритий' })
    console.error('[adminBotWebApp] fetch-instagram-post failed:', err.message)
    return res.status(502).json({ error: 'Instagram не відповідає, спробуйте ще раз' })
  }

  let image = null
  if (post.imageUrl) {
    try {
      const imgRes = await fetch(post.imageUrl)
      if (imgRes.ok) image = await saveProcessedImage(Buffer.from(await imgRes.arrayBuffer()))
    } catch (err) {
      console.error('[adminBotWebApp] instagram image download failed:', err.message)
    }
  }

  const place = findPlaceByInstagram(post.username)
  res.json({
    image,
    description: post.caption,
    username: post.username,
    venue: place ? { id: place.id, name: place.name, city: place.city } : null,
    fields: guessEventFields(post.caption),
  })
})

module.exports = router
