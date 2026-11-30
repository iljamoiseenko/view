const crypto = require('crypto')

// Telegram keeps initData valid indefinitely by itself — this is just our
// own replay-window choice, same order of magnitude as the /start link TTL
// used elsewhere (server/adminBot.js).
const MAX_AGE_SECONDS = 24 * 60 * 60

// Telegram's documented algorithm for verifying Mini App initData: it proves
// a request actually came from Telegram's client for THIS bot, standing in
// for a login step the Mini App itself never needs.
// https://core.telegram.org/bots/webapps#validating-data-received-via-the-mini-app
function verifyInitData(initData, botToken) {
  if (!initData || !botToken) return null

  const params = new URLSearchParams(initData)
  const hash = params.get('hash')
  if (!hash) return null
  params.delete('hash')

  const pairs = []
  for (const [key, value] of params.entries()) pairs.push(`${key}=${value}`)
  pairs.sort()
  const dataCheckString = pairs.join('\n')

  const secretKey = crypto.createHmac('sha256', 'WebAppData').update(botToken).digest()
  const computedHash = crypto.createHmac('sha256', secretKey).update(dataCheckString).digest('hex')
  if (computedHash !== hash) return null

  const authDate = Number(params.get('auth_date') || 0)
  if (!authDate || Date.now() / 1000 - authDate > MAX_AGE_SECONDS) return null

  let user = null
  try { user = JSON.parse(params.get('user') || 'null') } catch { /* malformed, ignore */ }
  if (!user?.id) return null

  return { telegramUserId: String(user.id), firstName: user.first_name, username: user.username }
}

module.exports = { verifyInitData }
