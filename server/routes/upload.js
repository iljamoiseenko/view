const express = require('express')
const multer = require('multer')
const { requireAuth } = require('../middleware/auth')
const { saveProcessedImage } = require('../telegramFiles')
const { avatarPrefix } = require('../avatars')

const router = express.Router()

// Buffered in memory instead of written straight to disk — sharp needs the
// whole file to resize/recompress it before anything lands on the volume.
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 8 * 1024 * 1024 },
  fileFilter: (req, file, cb) => {
    if (file.mimetype.startsWith('image/')) cb(null, true)
    else cb(new Error('Only image files allowed'))
  },
})

// POST /api/upload  — requires auth; ?avatar=1 marks the file as one's profile photo
// Every upload (venue photos, event images, avatars) is a photo, never
// something that needs transparency, so re-encoding everything to JPEG is
// safe — a phone photo at full resolution/quality is easily 3-8MB; capping
// the longer side at 1600px and quality at 80 typically cuts that by 5-10x
// with no visible difference at the sizes these are actually displayed.
// Existing files already on disk are untouched — this only affects new
// uploads going forward.
router.post('/', requireAuth, upload.single('image'), async (req, res) => {
  if (!req.file) return res.status(400).json({ error: 'No file uploaded' })

  try {
    const url = await saveProcessedImage(req.file.buffer, req.query.avatar ? avatarPrefix(req.user.id) : '')
    res.json({ url })
  } catch (err) {
    console.error('[upload] Failed to process image:', err.message)
    res.status(400).json({ error: 'Invalid or corrupt image' })
  }
})

module.exports = router
