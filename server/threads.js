const jwt = require('jsonwebtoken')
const { JWT_SECRET } = require('./middleware/auth')

// Threads API — one single connected account for the whole site (View's own
// Threads profile), not per-venue like server/instagram.js. Searches public
// posts by keyword (needs Meta's review for the public-search behavior —
// until then this only ever searches the connected account's own posts) and
// drafts a reply for a human to approve before anything gets posted.
const APP_ID = process.env.THREADS_APP_ID || ''
const APP_SECRET = process.env.THREADS_APP_SECRET || ''
const REDIRECT_URI = process.env.THREADS_REDIRECT_URI || ''
const ANTHROPIC_API_KEY = process.env.ANTHROPIC_API_KEY || ''

const enabled = !!(APP_ID && APP_SECRET && REDIRECT_URI)

// A single fixed nonce check (not per-venue like Instagram's state) — this
// just proves the redirect came from an authorize() call we actually made,
// not a forged callback hit directly.
function signState() {
  return jwt.sign({ purpose: 'threads_connect' }, JWT_SECRET, { expiresIn: '10m' })
}
function verifyState(state) {
  const payload = jwt.verify(state, JWT_SECRET)
  if (payload.purpose !== 'threads_connect') throw new Error('Invalid state purpose')
  return true
}

function getAuthorizeUrl() {
  const params = new URLSearchParams({
    client_id: APP_ID,
    redirect_uri: REDIRECT_URI,
    response_type: 'code',
    scope: 'threads_basic,threads_content_publish,threads_keyword_search',
    state: signState(),
  })
  return `https://threads.net/oauth/authorize?${params}`
}

// code -> short-lived token -> long-lived token (short one expires in ~1h,
// useless for a background keyword-search job running hours/days later).
async function connectAccount(code) {
  const form = new URLSearchParams({
    client_id: APP_ID,
    client_secret: APP_SECRET,
    grant_type: 'authorization_code',
    redirect_uri: REDIRECT_URI,
    code,
  })
  const shortRes = await fetch('https://graph.threads.net/oauth/access_token', { method: 'POST', body: form })
  const shortData = await shortRes.json()
  if (!shortRes.ok || !shortData.access_token) {
    throw Object.assign(new Error('Threads token exchange failed'), { detail: shortData })
  }

  const longParams = new URLSearchParams({
    grant_type: 'th_exchange_token',
    client_secret: APP_SECRET,
    access_token: shortData.access_token,
  })
  const longRes = await fetch(`https://graph.threads.net/access_token?${longParams}`)
  const longData = await longRes.json()
  if (!longRes.ok || !longData.access_token) {
    throw Object.assign(new Error('Threads long-lived token exchange failed'), { detail: longData })
  }

  const meRes = await fetch(`https://graph.threads.net/v1.0/me?fields=id,username&access_token=${longData.access_token}`)
  const me = await meRes.json()
  if (!meRes.ok) throw Object.assign(new Error('Threads account lookup failed'), { detail: me })

  return {
    threadsUserId: String(me.id),
    threadsUsername: me.username || null,
    accessToken: longData.access_token,
    expiresInSeconds: longData.expires_in || 60 * 24 * 60 * 60, // ~60 days, per Meta's docs
  }
}

// Long-lived tokens last ~60 days but can be refreshed for another ~60 any
// time before they expire — called opportunistically before a sync if the
// token is getting old, so a background job never silently goes stale.
async function refreshToken(accessToken) {
  const params = new URLSearchParams({ grant_type: 'th_refresh_token', access_token: accessToken })
  const res = await fetch(`https://graph.threads.net/refresh_access_token?${params}`)
  const data = await res.json()
  if (!res.ok || !data.access_token) throw Object.assign(new Error('Threads token refresh failed'), { detail: data })
  return { accessToken: data.access_token, expiresInSeconds: data.expires_in || 60 * 24 * 60 * 60 }
}

// Until Meta approves threads_keyword_search for public search, this only
// returns the connected account's own posts matching the keyword — still
// useful to verify the call itself works end to end before review completes.
async function keywordSearch(accessToken, query, { searchType = 'RECENT' } = {}) {
  const params = new URLSearchParams({
    q: query,
    search_type: searchType,
    fields: 'id,text,permalink,timestamp,username,media_type,has_replies,is_quote_post,is_reply',
    access_token: accessToken,
  })
  const res = await fetch(`https://graph.threads.net/v1.0/keyword_search?${params}`)
  const data = await res.json()
  if (!res.ok) throw Object.assign(new Error('Threads keyword search failed'), { detail: data })
  return data.data || []
}

// Posting is a two-step container-then-publish flow, same shape as
// Instagram's own content publishing API — create a draft container tied
// to the target post via reply_to_id, then publish that container.
async function postReply(accessToken, threadsUserId, text, replyToId) {
  const createParams = new URLSearchParams({
    media_type: 'TEXT',
    text,
    reply_to_id: replyToId,
    access_token: accessToken,
  })
  const createRes = await fetch(`https://graph.threads.net/v1.0/${threadsUserId}/threads?${createParams}`, { method: 'POST' })
  const created = await createRes.json()
  if (!createRes.ok || !created.id) throw Object.assign(new Error('Threads reply creation failed'), { detail: created })

  const publishParams = new URLSearchParams({ creation_id: created.id, access_token: accessToken })
  const publishRes = await fetch(`https://graph.threads.net/v1.0/${threadsUserId}/threads_publish?${publishParams}`, { method: 'POST' })
  const published = await publishRes.json()
  if (!publishRes.ok || !published.id) throw Object.assign(new Error('Threads reply publish failed'), { detail: published })

  return published.id
}

// Drafts a short, helpful reply pointing the poster at View — same
// lightweight-fetch-to-Anthropic style as server/instagram.js's
// parseEventFromImage, just text-only (no image block at all).
async function draftReply({ postText, username }) {
  if (!ANTHROPIC_API_KEY) {
    throw Object.assign(new Error('ANTHROPIC_API_KEY not configured'), { code: 'NO_AI_KEY' })
  }

  const res = await fetch('https://api.anthropic.com/v1/messages', {
    method: 'POST',
    headers: {
      'x-api-key': ANTHROPIC_API_KEY,
      'anthropic-version': '2023-06-01',
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      model: 'claude-sonnet-5',
      max_tokens: 512,
      messages: [{
        role: 'user',
        content: `Це публічний допис у Threads від користувача @${username}, який шукає, куди піти у Харкові (дозвілля, події).
Текст допису:
"""${postText}"""

Напиши коротку, доброзичливу й ненав'язливу відповідь від імені View (сайт афіш та закладів Харкова, viewtoday.site), яка допомагає людині — наприклад, підказує, що на View можна знайти актуальні події/заклади за її запитом. Без емодзі-спаму, без хештегів, 1-2 речення, українською, в дружньому тоні, без прямої реклами "купи"/"переходь зараз".
Якщо допис на чутливу тему (війна, збори коштів, трагедія, похорон, hate speech) або явно не про пошук дозвілля — поверни ТІЛЬКИ JSON {"shouldReply": false, "reason": "коротко чому"}.
Інакше поверни ТІЛЬКИ JSON (без пояснень, без markdown): {"shouldReply": true, "reply": "текст відповіді"}`,
      }],
    }),
  })
  const data = await res.json()
  if (!res.ok) throw Object.assign(new Error('Anthropic API request failed'), { detail: data })

  const text = (data.content || []).map(b => b.text || '').join('')
  const jsonText = text.replace(/^```(?:json)?\s*/i, '').replace(/```\s*$/, '').trim()
  try {
    return JSON.parse(jsonText)
  } catch {
    throw Object.assign(new Error('Could not parse AI response as JSON'), { raw: text })
  }
}

module.exports = {
  enabled,
  getAuthorizeUrl,
  verifyState,
  connectAccount,
  refreshToken,
  keywordSearch,
  postReply,
  draftReply,
}
