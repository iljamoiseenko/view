const jwt = require('jsonwebtoken')
const fetch = require('node-fetch')
const { JWT_SECRET } = require('./middleware/auth')

// Instagram API with Instagram Login (the current Meta-documented flow for
// a creator/business account connecting its OWN content — not the older
// Facebook-Login-required version). Requires a Meta developer app with the
// Instagram product added; these three must be set once that app exists —
// see the venue-facing setup note this feature ships with.
const APP_ID = process.env.INSTAGRAM_APP_ID || ''
const APP_SECRET = process.env.INSTAGRAM_APP_SECRET || ''
const REDIRECT_URI = process.env.INSTAGRAM_REDIRECT_URI || ''
const ANTHROPIC_API_KEY = process.env.ANTHROPIC_API_KEY || ''

const enabled = !!(APP_ID && APP_SECRET && REDIRECT_URI)

// Mirrors src/data/initialData.js's EVENT_TYPES keys — duplicated for the
// same reason as seoPages.js's COLLECTION_SLUGS: that file is an ES module
// the CommonJS server can't require.
const EVENT_TYPE_KEYS = [
  'live_music', 'dj', 'jazz', 'wine', 'beer', 'master_class', 'theme_night',
  'cocktail', 'cultural_event', 'anniversary', 'quiz', 'standup', 'theater_show', 'market',
  'gastro_event', 'movie_night', 'special', 'board_games', 'other',
]

// The state param carries which place is connecting (signed, short-lived —
// this is the only thing standing in for a session across the redirect to
// Instagram and back, so it must not be guessable or reusable after the
// fact).
function signState(placeId) {
  return jwt.sign({ placeId }, JWT_SECRET, { expiresIn: '10m' })
}
function verifyState(state) {
  return jwt.verify(state, JWT_SECRET).placeId
}

function getAuthorizeUrl(placeId) {
  const params = new URLSearchParams({
    client_id: APP_ID,
    redirect_uri: REDIRECT_URI,
    response_type: 'code',
    scope: 'instagram_business_basic',
    state: signState(placeId),
  })
  return `https://www.instagram.com/oauth/authorize?${params}`
}

// code -> short-lived token -> long-lived token (the short-lived one expires
// in ~1h, useless for "sync whenever the venue clicks the button" days
// later), then the connected account's own id/username.
async function connectAccount(code) {
  const form = new URLSearchParams({
    client_id: APP_ID,
    client_secret: APP_SECRET,
    grant_type: 'authorization_code',
    redirect_uri: REDIRECT_URI,
    code,
  })
  const shortRes = await fetch('https://api.instagram.com/oauth/access_token', { method: 'POST', body: form })
  const shortData = await shortRes.json()
  if (!shortRes.ok || !shortData.access_token) {
    throw Object.assign(new Error('Instagram token exchange failed'), { detail: shortData })
  }

  const longParams = new URLSearchParams({
    grant_type: 'ig_exchange_token',
    client_secret: APP_SECRET,
    access_token: shortData.access_token,
  })
  const longRes = await fetch(`https://graph.instagram.com/access_token?${longParams}`)
  const longData = await longRes.json()
  if (!longRes.ok || !longData.access_token) {
    throw Object.assign(new Error('Instagram long-lived token exchange failed'), { detail: longData })
  }

  const meRes = await fetch(`https://graph.instagram.com/v21.0/me?fields=user_id,username&access_token=${longData.access_token}`)
  const me = await meRes.json()
  if (!meRes.ok) throw Object.assign(new Error('Instagram account lookup failed'), { detail: me })

  return {
    igUserId: String(me.user_id || shortData.user_id),
    igUsername: me.username || null,
    accessToken: longData.access_token,
    expiresInSeconds: longData.expires_in || 60 * 24 * 60 * 60, // ~60 days, per Meta's docs
  }
}

async function fetchRecentMedia(accessToken, limit = 10) {
  const params = new URLSearchParams({
    fields: 'id,caption,media_type,media_url,thumbnail_url,permalink,timestamp',
    limit: String(limit),
    access_token: accessToken,
  })
  const res = await fetch(`https://graph.instagram.com/v21.0/me/media?${params}`)
  const data = await res.json()
  if (!res.ok) throw Object.assign(new Error('Instagram media fetch failed'), { detail: data })
  return data.data || []
}

// Shared by the Instagram-sync flow (fetches its own image) and the
// Telegram-forwarded-poster flow (server/telegram.js, which already has the
// photo bytes in hand) — only the bytes/caption and the prompt's framing
// sentence differ between the two callers.
async function parseEventFromImage({ imageBuffer, imageMediaType, caption, promptIntro }) {
  if (!ANTHROPIC_API_KEY) {
    throw Object.assign(new Error('ANTHROPIC_API_KEY not configured'), { code: 'NO_AI_KEY' })
  }

  const content = []
  if (imageBuffer) {
    content.push({ type: 'image', source: { type: 'base64', media_type: imageMediaType || 'image/jpeg', data: imageBuffer.toString('base64') } })
  }
  content.push({
    type: 'text',
    text: `${promptIntro} Витягни дані про подію, якщо вона тут є.
Підпис:
"""${caption || '(без підпису)'}"""

Поверни ТІЛЬКИ JSON-об'єкт (без пояснень, без markdown) з полями:
{
  "isEvent": boolean,
  "title": string | null,
  "description": string | null,
  "date": "YYYY-MM-DD" | null,
  "time": "HH:MM" | null,
  "endDate": "YYYY-MM-DD" | null,
  "endTime": "HH:MM" | null,
  "price": number | null,
  "isDonation": boolean,
  "type": one of [${EVENT_TYPE_KEYS.map(k => `"${k}"`).join(', ')}] | null
}
Якщо рік не вказано явно, візьми найближчу майбутню дату з такими днем і місяцем. Якщо поле не вдається визначити — null. "isEvent": false, якщо пост не про конкретну подію із датою.`,
  })

  const res = await fetch('https://api.anthropic.com/v1/messages', {
    method: 'POST',
    headers: {
      'x-api-key': ANTHROPIC_API_KEY,
      'anthropic-version': '2023-06-01',
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      model: 'claude-sonnet-5',
      max_tokens: 1024,
      messages: [{ role: 'user', content }],
    }),
  })
  const data = await res.json()
  if (!res.ok) throw Object.assign(new Error('Anthropic API request failed'), { detail: data })

  const text = (data.content || []).map(b => b.text || '').join('')
  const jsonText = text.replace(/^```(?:json)?\s*/i, '').replace(/```\s*$/, '').trim()
  let parsed
  try {
    parsed = JSON.parse(jsonText)
  } catch {
    throw Object.assign(new Error('Could not parse AI response as JSON'), { raw: text })
  }
  return parsed
}

// Downloads the post's own image (IG access tokens aren't reusable as a
// generic image proxy — Claude needs the actual bytes) and asks Claude to
// read it alongside the caption, returning a best-effort draft. Any field
// it can't actually tell from the post comes back null rather than guessed.
async function parseEventFromPost({ imageUrl, caption }) {
  let imageBuffer, imageMediaType
  if (imageUrl) {
    const imgRes = await fetch(imageUrl)
    if (imgRes.ok) {
      imageBuffer = Buffer.from(await imgRes.arrayBuffer())
      imageMediaType = imgRes.headers.get('content-type') || 'image/jpeg'
    }
  }
  return parseEventFromImage({
    imageBuffer, imageMediaType, caption,
    promptIntro: 'Це пост із Instagram закладу (можливо, афіша івенту).',
  })
}

module.exports = {
  enabled,
  getAuthorizeUrl,
  verifyState,
  connectAccount,
  fetchRecentMedia,
  parseEventFromPost,
  parseEventFromImage,
  EVENT_TYPE_KEYS,
}
