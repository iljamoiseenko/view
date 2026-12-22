const path = require('path')
const sharp = require('sharp')

const UPLOADS_DIR = process.env.UPLOADS_PATH || path.join(__dirname, '..', 'data', 'uploads')

// Shared by both Telegram bots (server/telegram.js, server/adminBot.js) — each
// has its own token/API base, so the download call still takes those in, but
// the getFile → file-bytes round trip and the image pipeline afterward are
// identical either way.
async function downloadTelegramFile(apiBase, botToken, fileId) {
  const metaRes = await fetch(`${apiBase}/getFile?file_id=${fileId}`)
  const meta = await metaRes.json()
  if (!meta.ok) throw Object.assign(new Error('Telegram getFile failed'), { detail: meta })

  const fileRes = await fetch(`https://api.telegram.org/file/bot${botToken}/${meta.result.file_path}`)
  if (!fileRes.ok) throw new Error('Telegram file download failed')
  const buffer = Buffer.from(await fileRes.arrayBuffer())
  const mediaType = meta.result.file_path.toLowerCase().endsWith('.png') ? 'image/png' : 'image/jpeg'
  return { buffer, mediaType }
}

// Mirrors routes/upload.js's processing exactly, so a bot-sourced image
// behaves identically to any other uploaded photo in the app (same
// directory, same /uploads/ URL scheme, same size on disk).
async function saveProcessedImage(buffer, prefix = '') {
  const filename = `${prefix}${Date.now()}-${Math.random().toString(36).slice(2)}.jpg`
  await sharp(buffer)
    .rotate()
    .resize({ width: 1600, height: 1600, fit: 'inside', withoutEnlargement: true })
    .jpeg({ quality: 80 })
    .toFile(path.join(UPLOADS_DIR, filename))
  return `/uploads/${filename}`
}

module.exports = { downloadTelegramFile, saveProcessedImage, UPLOADS_DIR }
