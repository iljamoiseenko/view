const crypto = require('crypto')
const fs = require('fs')
const path = require('path')
const { UPLOADS_DIR } = require('./telegramFiles')

// Profile photos carry their owner's mark in the file name, so an old one can be
// deleted for sure without touching anybody else's picture.
const avatarPrefix = userId => `avatar-${crypto.createHash('sha256').update(String(userId)).digest('hex').slice(0, 16)}-`

// Deletes the file behind a user's previous photo (replaced, removed, or the account is gone).
function deleteAvatarFile(userId, url) {
  const name = path.basename(String(url || ''))
  if (!name.startsWith(avatarPrefix(userId))) return
  fs.unlink(path.join(UPLOADS_DIR, name), err => {
    if (err && err.code !== 'ENOENT') console.error('[avatar] Failed to delete', name, err.message)
  })
}

module.exports = { avatarPrefix, deleteAvatarFile }
