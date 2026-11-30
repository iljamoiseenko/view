const db = require('./db')

// A second, separate Telegram bot — distinct from server/telegram.js (the
// venue/guest-facing booking bot) — for the superadmin's own personal use.
// Its only job in chat is linking the account and pointing at the Mini App
// (src/pages/TelegramAdminApp) via the chat's menu button — picking a venue
// and filling out the event itself all happens in that Mini App, which
// talks to server/routes/adminBotWebApp.js directly. Nobody else can use
// this bot; the one thing it still does server-side (linking) re-checks
// `role = 'superadmin'` by chat_id.
const BOT_TOKEN = process.env.TELEGRAM_ADMIN_BOT_TOKEN || ''
const BOT_USERNAME = process.env.TELEGRAM_ADMIN_BOT_USERNAME || ''
const API_BASE = `https://api.telegram.org/bot${BOT_TOKEN}`
const TOKEN_TTL_MS = 24 * 60 * 60 * 1000
const APP_URL = process.env.APP_URL || 'https://viewtoday.site'
// Telegram Mini Apps must be served over a real public https URL — a
// localhost APP_URL (local dev) can never actually open inside Telegram's
// client, so fall back to production for the button itself, same as
// server/telegram.js already does for its own inline-button URLs.
const MINI_APP_URL = `${/^https?:\/\/(localhost|127\.0\.0\.1)/.test(APP_URL) ? 'https://viewtoday.site' : APP_URL}/tg-admin`

const enabled = !!BOT_TOKEN

function randomToken() {
  return Math.random().toString(36).slice(2, 10) + Math.random().toString(36).slice(2, 10)
}

// Reuses the same `telegram_tokens` table as the booking bot's linking flow
// (kind: 'adminbot' instead of 'owner'/'booking') — it's just a generic
// one-time token table, not specific to either bot.
function createAdminLinkToken(userId) {
  if (!enabled) return null
  const token = randomToken()
  db.prepare('INSERT INTO telegram_tokens (token, kind, target_id, created_at) VALUES (?, ?, ?, ?)')
    .run(token, 'adminbot', userId, Date.now())
  return `https://t.me/${BOT_USERNAME}?start=${token}`
}

async function sendMessage(chatId, text) {
  if (!enabled || !chatId) return
  try {
    const res = await fetch(`${API_BASE}/sendMessage`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ chat_id: chatId, text, parse_mode: 'HTML' }),
    })
    if (!res.ok) {
      const body = await res.text().catch(() => '')
      console.error('[adminBot] sendMessage failed', res.status, body)
    }
  } catch (err) {
    console.error('[adminBot] sendMessage network error', err)
  }
}

// Gives this one chat a persistent "menu" button next to the message box
// that opens the Mini App directly — set once per chat right after linking,
// not per-message (Telegram remembers it for the chat going forward).
async function setMenuButton(chatId) {
  if (!enabled) return
  try {
    const res = await fetch(`${API_BASE}/setChatMenuButton`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        chat_id: chatId,
        menu_button: { type: 'web_app', text: 'Додати івент', web_app: { url: MINI_APP_URL } },
      }),
    })
    if (!res.ok) {
      const body = await res.text().catch(() => '')
      console.error('[adminBot] setChatMenuButton failed', res.status, body)
    }
  } catch (err) {
    console.error('[adminBot] setChatMenuButton network error', err)
  }
}

function notLinkedText() {
  return 'Цей бот — тільки для адміністратора View. Підключіть його в супер-адмінці: вкладка «Instagram» → «Підключити бот для публікації».'
}

function resolveStartToken(token, chatId) {
  const row = db.prepare('SELECT * FROM telegram_tokens WHERE token = ? AND kind = ?').get(token, 'adminbot')
  if (!row || row.used_at) return { ok: false }
  if (Date.now() - row.created_at > TOKEN_TTL_MS) return { ok: false, expired: true }
  const user = db.prepare("SELECT id FROM users WHERE id = ? AND role = 'superadmin'").get(row.target_id)
  if (!user) return { ok: false }

  db.prepare('UPDATE telegram_tokens SET used_at = ? WHERE token = ?').run(Date.now(), token)
  db.prepare('UPDATE users SET admin_bot_chat_id = ? WHERE id = ?').run(String(chatId), row.target_id)
  return { ok: true }
}

async function handleUpdate(update) {
  const msg = update.message
  const chatId = msg?.chat?.id
  if (!chatId) return

  const text = msg.text || ''
  const startMatch = /^\/start(?:\s+(\S+))?/.exec(text)
  if (startMatch) {
    const token = startMatch[1]
    if (!token) { await sendMessage(chatId, notLinkedText()); return }
    const result = resolveStartToken(token, chatId)
    if (result.ok) {
      await setMenuButton(chatId)
      await sendMessage(chatId, '✅ Бот підключено!\n\nНатисніть кнопку меню (☰ поруч із полем вводу), щоб додати подію.')
    } else if (result.expired) {
      await sendMessage(chatId, 'Посилання застаріло. Отримайте нове в супер-адмінці.')
    } else {
      await sendMessage(chatId, 'Посилання вже використано або недійсне.')
    }
    return
  }

  await sendMessage(chatId, 'Щоб додати подію, натисніть кнопку меню (☰ поруч із полем вводу).')
}

let offset = 0
let polling = false

async function pollOnce() {
  const res = await fetch(`${API_BASE}/getUpdates?timeout=25&offset=${offset}`)
  const data = await res.json()
  if (!data.ok) return
  for (const update of data.result) {
    offset = update.update_id + 1
    try {
      await handleUpdate(update)
    } catch (err) {
      console.error('[adminBot] Failed to handle update', update.update_id, err)
    }
  }
}

async function pollLoop() {
  while (polling) {
    try {
      await pollOnce()
    } catch {
      await new Promise(r => setTimeout(r, 3000))
    }
  }
}

function startPolling() {
  if (!enabled || polling) return
  polling = true
  pollLoop()
  console.log('[adminBot] Bot polling started')
}

module.exports = { enabled, createAdminLinkToken, startPolling }
