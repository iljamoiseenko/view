const db = require('./db')
const { EVENT_TYPE_KEYS } = require('./instagram')

// A second, separate Telegram bot — distinct from server/telegram.js (the
// venue/guest-facing booking bot) — for the superadmin's own personal use:
// type up an event in a fixed text template, confirm in chat, it's live on
// the site. No AI involved at all (no ANTHROPIC_API_KEY needed) — the
// template is parsed deterministically. Nobody else can use this bot; every
// handler re-checks `role = 'superadmin'` by chat_id.
const BOT_TOKEN = process.env.TELEGRAM_ADMIN_BOT_TOKEN || ''
const BOT_USERNAME = process.env.TELEGRAM_ADMIN_BOT_USERNAME || ''
const API_BASE = `https://api.telegram.org/bot${BOT_TOKEN}`
const TOKEN_TTL_MS = 24 * 60 * 60 * 1000

const enabled = !!BOT_TOKEN

function randomToken() {
  return Math.random().toString(36).slice(2, 10) + Math.random().toString(36).slice(2, 10)
}
function newId(prefix) {
  return prefix + Date.now() + Math.random().toString(36).slice(2, 7)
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

async function sendMessage(chatId, text, replyMarkup) {
  if (!enabled || !chatId) return
  try {
    const res = await fetch(`${API_BASE}/sendMessage`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ chat_id: chatId, text, parse_mode: 'HTML', reply_markup: replyMarkup }),
    })
    if (!res.ok) {
      const body = await res.text().catch(() => '')
      console.error('[adminBot] sendMessage failed', res.status, body)
    }
  } catch (err) {
    console.error('[adminBot] sendMessage network error', err)
  }
}

async function answerCallbackQuery(id, text, showAlert) {
  if (!enabled) return
  try {
    await fetch(`${API_BASE}/answerCallbackQuery`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ callback_query_id: id, text, show_alert: !!showAlert }),
    })
  } catch {
    // Best-effort.
  }
}

async function editMessageText(chatId, messageId, text, replyMarkup) {
  if (!enabled) return
  try {
    const res = await fetch(`${API_BASE}/editMessageText`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ chat_id: chatId, message_id: messageId, text, parse_mode: 'HTML', reply_markup: replyMarkup }),
    })
    if (!res.ok) {
      const body = await res.text().catch(() => '')
      console.error('[adminBot] editMessageText failed', res.status, body)
    }
  } catch (err) {
    console.error('[adminBot] editMessageText network error', err)
  }
}

function getAdminByChatId(chatId) {
  return db.prepare("SELECT id, admin_bot_active_place_id FROM users WHERE admin_bot_chat_id = ? AND role = 'superadmin'").get(String(chatId))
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

// Mirrors the only fuzzy-matching style this codebase ever uses (plain
// lowercase .includes() in JS) — see SearchableSelect/HomePage/AppEventsView
// — rather than inventing a SQL LIKE query nothing else here does.
async function handleVenueCommand(chatId, query) {
  const admin = getAdminByChatId(chatId)
  if (!admin) { await sendMessage(chatId, notLinkedText()); return }

  const q = query.trim().toLowerCase()
  if (!q) {
    await sendMessage(chatId, 'Напишіть назву закладу: <code>/venue Назва</code>')
    return
  }

  const places = db.prepare('SELECT id, name, city FROM places').all()
  const matches = places.filter(p => p.name.toLowerCase().includes(q))

  if (matches.length === 0) {
    await sendMessage(chatId, `Не знайшов заклад за «${query.trim()}».`)
  } else if (matches.length === 1) {
    db.prepare('UPDATE users SET admin_bot_active_place_id = ? WHERE id = ?').run(matches[0].id, admin.id)
    await sendMessage(chatId, `✅ Активний заклад: <b>${matches[0].name}</b> (${matches[0].city})`)
  } else {
    const top = matches.slice(0, 8)
    await sendMessage(chatId, 'Знайшов декілька закладів, оберіть:', {
      inline_keyboard: top.map(p => [{ text: `${p.name} (${p.city})`, callback_data: `setvenue:${p.id}` }]),
    })
  }
}

async function handleSetVenueCallback(chatId, placeId) {
  const admin = getAdminByChatId(chatId)
  if (!admin) return null
  const place = db.prepare('SELECT id, name, city FROM places WHERE id = ?').get(placeId)
  if (!place) return null
  db.prepare('UPDATE users SET admin_bot_active_place_id = ? WHERE id = ?').run(placeId, admin.id)
  return place
}

function formatDraftSummary(d, place) {
  const lines = [`📝 <b>${d.title || 'Без назви'}</b>`]
  const dateLine = [d.date, d.end_date && d.end_date !== d.date ? `– ${d.end_date}` : '', d.time].filter(Boolean).join(' ')
  if (dateLine) lines.push(dateLine)
  if (d.price != null) lines.push(d.price > 0 ? `${d.price} грн` : 'Безкоштовно')
  if (d.type) lines.push(`Тип: ${d.type}`)
  if (d.description) lines.push(d.description)
  lines.push(`\n<b>${place.name}</b> (${place.city})`)
  return lines.join('\n')
}

const TEMPLATE_HELP = `Надішліть подію текстом у такому форматі (кожне поле з нового рядка):

Назва: Назва події
Дата: 25.12.2026
Час: 20:00
Ціна: 150
Тип: live_music
Опис: Короткий опис події

Обов'язково: Назва, Дата (ДД.ММ.РРРР), Час (ГГ:ХХ). Решта — необов'язково, Ціна за замовчуванням 0.
Тип (необов'язково, один з): ${EVENT_TYPE_KEYS.join(', ')}`

const FIELD_LABELS = {
  'назва': 'title', 'название': 'title', 'title': 'title',
  'дата': 'date', 'date': 'date',
  'час': 'time', 'время': 'time', 'time': 'time',
  'дата закінчення': 'endDate', 'дата окончания': 'endDate',
  'час закінчення': 'endTime', 'время окончания': 'endTime',
  'ціна': 'price', 'цена': 'price', 'price': 'price',
  'тип': 'type', 'type': 'type',
  'опис': 'description', 'описание': 'description', 'description': 'description',
}

function normalizeDate(raw) {
  if (!raw) return null
  const s = raw.trim()
  let m = /^(\d{2})\.(\d{2})\.(\d{4})$/.exec(s)
  if (m) return `${m[3]}-${m[2]}-${m[1]}`
  m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s)
  if (m) return s
  return null
}

// A line like "Назва: Джаз вечір" sets that field; once an "Опис:" line is
// seen, everything after it (including further newlines) is folded into the
// description instead of being scanned for more labels — a description is
// free text and may itself contain a colon or look like another field.
function parseAdminText(text) {
  const lines = text.split('\n')
  const raw = {}
  let descLines = null
  for (const line of lines) {
    if (descLines) { descLines.push(line); continue }
    const m = /^([^:]{1,30}):\s*(.*)$/.exec(line)
    if (!m) continue
    const key = FIELD_LABELS[m[1].trim().toLowerCase()]
    if (!key) continue
    if (key === 'description') descLines = [m[2]]
    else raw[key] = m[2].trim()
  }
  if (descLines) raw.description = descLines.join('\n').trim()
  return raw
}

async function handleTextSubmission(chatId, text) {
  const admin = getAdminByChatId(chatId)
  if (!admin) { await sendMessage(chatId, notLinkedText()); return }

  const raw = parseAdminText(text)
  if (!raw.title && !raw.date && !raw.time) {
    await sendMessage(chatId, TEMPLATE_HELP)
    return
  }

  if (!admin.admin_bot_active_place_id) {
    await sendMessage(chatId, 'Спочатку оберіть заклад: <code>/venue Назва</code>')
    return
  }
  const place = db.prepare('SELECT id, name, city FROM places WHERE id = ?').get(admin.admin_bot_active_place_id)
  if (!place) {
    await sendMessage(chatId, 'Обраний заклад більше не знайдено, оберіть ще раз: <code>/venue Назва</code>')
    return
  }

  const errors = []
  if (!raw.title) errors.push('бракує «Назва»')
  const date = normalizeDate(raw.date)
  if (!raw.date) errors.push('бракує «Дата»')
  else if (!date) errors.push('невірний формат «Дата» (потрібно ДД.ММ.РРРР)')
  if (!raw.time || !/^\d{2}:\d{2}$/.test(raw.time.trim())) errors.push('бракує або невірний формат «Час» (потрібно ГГ:ХХ)')
  if (errors.length) {
    await sendMessage(chatId, `⚠️ ${errors.join('; ')}.\n\n${TEMPLATE_HELP}`)
    return
  }

  const endDate = normalizeDate(raw.endDate)
  const price = raw.price ? (Number(raw.price) || 0) : 0
  const type = raw.type && EVENT_TYPE_KEYS.includes(raw.type.trim().toLowerCase()) ? raw.type.trim().toLowerCase() : 'other'

  const id = newId('ed')
  db.prepare(`
    INSERT INTO event_drafts
      (id, place_id, source_post_id, source_permalink, image, title, description, date, time, end_date, end_time, price, type, status, created_at, source)
    VALUES (?, ?, ?, NULL, NULL, ?, ?, ?, ?, ?, ?, ?, ?, 'pending', ?, 'telegram_admin')
  `).run(
    id, place.id, `tgadmin-text-${chatId}-${Date.now()}`,
    raw.title.trim(), raw.description || null, date, raw.time.trim(),
    endDate, raw.endTime ? raw.endTime.trim() : null,
    price, type,
    Date.now(),
  )

  const draft = db.prepare('SELECT * FROM event_drafts WHERE id = ?').get(id)
  await sendMessage(chatId, formatDraftSummary(draft, place), {
    inline_keyboard: [[
      { text: '✅ Опублікувати', callback_data: `adminpub:${id}` },
      { text: '❌ Скасувати', callback_data: `admincancel:${id}` },
    ]],
  })
}

// Publishes straight from the chat — the only path in the app that creates
// an `events` row outside routes/events.js's own POST handler, so this
// mirrors its insert field-for-field (server/routes/events.js) rather than
// going over HTTP to itself. Always superadmin by the time we get here, so
// none of that route's venue subscription/credit-check branch applies.
async function handlePublishCallback(chatId, draftId, callbackId, messageId) {
  const admin = getAdminByChatId(chatId)
  const draft = db.prepare('SELECT * FROM event_drafts WHERE id = ?').get(draftId)
  if (!admin || !draft || draft.status !== 'pending') {
    await answerCallbackQuery(callbackId, 'Вже оброблено або недоступно.', true)
    return
  }
  if (!draft.date || !draft.time) {
    await answerCallbackQuery(callbackId, 'Бракує дати або часу — відредагуйте на сайті (вкладка Instagram).', true)
    return
  }

  const id = newId('e')
  db.prepare(`
    INSERT INTO events (id, place_id, title, description, date, time, type, price, image, custom_type, registration_url, featured_on_home, address, end_date, end_time, is_donation, donation_min_amount)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, NULL, NULL, 0, NULL, ?, ?, 0, NULL)
  `).run(
    id, draft.place_id, draft.title || 'Без назви', draft.description || '', draft.date, draft.time,
    draft.type || 'other', Number(draft.price) || 0, draft.image || '',
    draft.end_date || null, draft.end_time || null,
  )
  db.prepare("UPDATE event_drafts SET status = 'approved', reviewed_at = ? WHERE id = ?").run(Date.now(), draftId)

  await editMessageText(chatId, messageId, `✅ Опубліковано: <b>${draft.title || 'Без назви'}</b>`)
  await answerCallbackQuery(callbackId, 'Опубліковано ✅')
}

async function handleCancelCallback(chatId, draftId, callbackId, messageId) {
  const draft = db.prepare('SELECT * FROM event_drafts WHERE id = ?').get(draftId)
  if (!draft || draft.status !== 'pending') {
    await answerCallbackQuery(callbackId, 'Вже оброблено.', true)
    return
  }
  db.prepare("UPDATE event_drafts SET status = 'rejected', reviewed_at = ? WHERE id = ?").run(Date.now(), draftId)
  await editMessageText(chatId, messageId, `❌ Скасовано: ${draft.title || 'без назви'}`)
  await answerCallbackQuery(callbackId, 'Скасовано')
}

async function handleUpdate(update) {
  if (update.callback_query) {
    const cb = update.callback_query
    const chatId = cb.message?.chat?.id
    const messageId = cb.message?.message_id
    const data = cb.data || ''
    let m

    if ((m = /^setvenue:(.+)$/.exec(data))) {
      const place = await handleSetVenueCallback(chatId, m[1])
      if (place) {
        await editMessageText(chatId, messageId, `✅ Активний заклад: <b>${place.name}</b> (${place.city})`)
        await answerCallbackQuery(cb.id)
      } else {
        await answerCallbackQuery(cb.id, 'Недоступно.', true)
      }
      return
    }
    if ((m = /^adminpub:(.+)$/.exec(data))) {
      await handlePublishCallback(chatId, m[1], cb.id, messageId)
      return
    }
    if ((m = /^admincancel:(.+)$/.exec(data))) {
      await handleCancelCallback(chatId, m[1], cb.id, messageId)
      return
    }
    await answerCallbackQuery(cb.id)
    return
  }

  const msg = update.message
  const chatId = msg?.chat?.id
  if (!chatId) return

  if (msg.photo?.length) {
    await sendMessage(chatId, `Фото поки не підтримується — опишіть подію текстом:\n\n${TEMPLATE_HELP}`)
    return
  }

  const text = msg.text || ''

  const startMatch = /^\/start(?:\s+(\S+))?/.exec(text)
  if (startMatch) {
    const token = startMatch[1]
    if (!token) { await sendMessage(chatId, notLinkedText()); return }
    const result = resolveStartToken(token, chatId)
    if (result.ok) {
      await sendMessage(chatId, `✅ Бот підключено!\n\nОберіть заклад: <code>/venue Назва</code>, потім надсилайте подію текстом.\n\n${TEMPLATE_HELP}`)
    } else if (result.expired) {
      await sendMessage(chatId, 'Посилання застаріло. Отримайте нове в супер-адмінці.')
    } else {
      await sendMessage(chatId, 'Посилання вже використано або недійсне.')
    }
    return
  }

  const venueMatch = /^\/venue(?:\s+(.*))?$/.exec(text)
  if (venueMatch) {
    await handleVenueCommand(chatId, venueMatch[1] || '')
    return
  }

  await handleTextSubmission(chatId, text)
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
