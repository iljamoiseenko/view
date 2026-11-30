const express = require('express')
const db = require('../db')
const { requireAuth } = require('../middleware/auth')
const ig = require('../instagram')
const { APP_URL } = require('../seo')

const router = express.Router()

function newId(prefix) {
  return prefix + Date.now() + Math.random().toString(36).slice(2, 7)
}

// A venue account may only touch its own place; superadmin may touch any —
// same rule as the table-booking routes.
function assertOwnerOrSuperadmin(req, res, placeId) {
  const user = req.user
  if (user.role !== 'superadmin' && user.placeId !== placeId) {
    res.status(403).json({ error: 'Forbidden' })
    return false
  }
  return true
}

// GET /api/instagram/status?placeId= — whether the feature is configured at
// all (Meta app credentials present) and whether this place has connected
// its own account yet.
router.get('/status', requireAuth, (req, res) => {
  const { placeId } = req.query
  if (!placeId || !assertOwnerOrSuperadmin(req, res, placeId)) return
  const conn = db.prepare('SELECT ig_username, connected_at, last_synced_at FROM instagram_connections WHERE place_id = ?').get(placeId)
  res.json({ enabled: ig.enabled, connected: !!conn, ...conn })
})

// GET /api/instagram/connect-url?placeId= — the frontend navigates the whole
// page to the returned url itself; this route just computes it (it needs
// requireAuth, which a bare browser redirect can't carry a Bearer header
// for, so the URL build happens behind a normal authenticated fetch first).
router.get('/connect-url', requireAuth, (req, res) => {
  const { placeId } = req.query
  if (!placeId || !assertOwnerOrSuperadmin(req, res, placeId)) return
  if (!ig.enabled) return res.status(503).json({ error: 'INSTAGRAM_NOT_CONFIGURED' })
  res.json({ url: ig.getAuthorizeUrl(placeId) })
})

// GET /api/instagram/callback — Instagram redirects the guest's own browser
// here after they approve the connection; no Bearer token arrives with it,
// so the signed `state` param (see instagram.js) is what ties this back to
// a specific place instead.
router.get('/callback', async (req, res) => {
  const { code, state, error } = req.query
  if (error || !code || !state) return res.redirect(`${APP_URL}/venue?tab=instagram&ig_error=1`)
  let placeId
  try {
    placeId = ig.verifyState(state)
  } catch {
    return res.redirect(`${APP_URL}/venue?tab=instagram&ig_error=1`)
  }
  try {
    const { igUserId, igUsername, accessToken, expiresInSeconds } = await ig.connectAccount(code)
    const now = Date.now()
    db.prepare(`
      INSERT INTO instagram_connections (place_id, ig_user_id, ig_username, access_token, token_expires_at, connected_at)
      VALUES (?, ?, ?, ?, ?, ?)
      ON CONFLICT(place_id) DO UPDATE SET
        ig_user_id = excluded.ig_user_id, ig_username = excluded.ig_username,
        access_token = excluded.access_token, token_expires_at = excluded.token_expires_at,
        connected_at = excluded.connected_at
    `).run(placeId, igUserId, igUsername, accessToken, now + expiresInSeconds * 1000, now)
    res.redirect(`${APP_URL}/venue?tab=instagram&connected=1`)
  } catch (err) {
    console.error('[instagram] connect failed', err.detail || err.message)
    res.redirect(`${APP_URL}/venue?tab=instagram&ig_error=1`)
  }
})

// DELETE /api/instagram/connections/:placeId
router.delete('/connections/:placeId', requireAuth, (req, res) => {
  if (!assertOwnerOrSuperadmin(req, res, req.params.placeId)) return
  db.prepare('DELETE FROM instagram_connections WHERE place_id = ?').run(req.params.placeId)
  res.json({ ok: true })
})

// POST /api/instagram/sync — body { placeId }. Pulls recent posts, skips
// ones already seen (unique place_id+source_post_id), AI-parses the rest,
// and stores anything that looks like an event as a pending draft. Never
// touches the public `events` table directly — see event_drafts' own
// comment in db.js.
router.post('/sync', requireAuth, async (req, res) => {
  const { placeId } = req.body
  if (!placeId || !assertOwnerOrSuperadmin(req, res, placeId)) return

  const conn = db.prepare('SELECT * FROM instagram_connections WHERE place_id = ?').get(placeId)
  if (!conn) return res.status(400).json({ error: 'NOT_CONNECTED' })

  let media
  try {
    media = await ig.fetchRecentMedia(conn.access_token)
  } catch (err) {
    console.error('[instagram] media fetch failed', err.detail || err.message)
    return res.status(502).json({ error: 'INSTAGRAM_FETCH_FAILED' })
  }

  const seen = new Set(
    db.prepare('SELECT source_post_id FROM event_drafts WHERE place_id = ?').all(placeId).map(r => r.source_post_id)
  )
  const created = []
  for (const post of media) {
    if (seen.has(post.id)) continue
    let parsed
    try {
      parsed = await ig.parseEventFromPost({
        imageUrl: post.media_type === 'VIDEO' ? post.thumbnail_url : post.media_url,
        caption: post.caption,
      })
    } catch (err) {
      if (err.code === 'NO_AI_KEY') return res.status(503).json({ error: 'AI_NOT_CONFIGURED' })
      console.error('[instagram] AI parse failed for post', post.id, err.message)
      continue
    }
    if (!parsed || !parsed.isEvent) continue

    const id = newId('ed')
    db.prepare(`
      INSERT INTO event_drafts
        (id, place_id, source_post_id, source_permalink, image, title, description, date, time, end_date, end_time, price, type, status, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending', ?)
    `).run(
      id, placeId, post.id, post.permalink || null, post.media_url || null,
      parsed.title || null, parsed.description || null, parsed.date || null, parsed.time || null,
      parsed.endDate || null, parsed.endTime || null,
      parsed.isDonation ? 0 : (parsed.price ?? null), parsed.type || null,
      Date.now()
    )
    created.push(id)
  }

  db.prepare('UPDATE instagram_connections SET last_synced_at = ? WHERE place_id = ?').run(Date.now(), placeId)
  const drafts = db.prepare("SELECT * FROM event_drafts WHERE place_id = ? AND status = 'pending' ORDER BY created_at DESC").all(placeId)
  res.json({ newCount: created.length, drafts })
})

// GET /api/instagram/drafts?placeId=
router.get('/drafts', requireAuth, (req, res) => {
  const { placeId } = req.query
  if (!placeId || !assertOwnerOrSuperadmin(req, res, placeId)) return
  const drafts = db.prepare("SELECT * FROM event_drafts WHERE place_id = ? AND status = 'pending' ORDER BY created_at DESC").all(placeId)
  res.json(drafts)
})

// POST /api/instagram/drafts/:id/approve — just marks the draft handled; the
// frontend creates the actual event itself via the normal POST /api/events
// (reusing all its existing validation/subscription checks) and only calls
// this afterward, once that succeeds.
router.post('/drafts/:id/approve', requireAuth, (req, res) => {
  const draft = db.prepare('SELECT * FROM event_drafts WHERE id = ?').get(req.params.id)
  if (!draft) return res.status(404).json({ error: 'Draft not found' })
  if (!assertOwnerOrSuperadmin(req, res, draft.place_id)) return
  db.prepare("UPDATE event_drafts SET status = 'approved', reviewed_at = ? WHERE id = ?").run(Date.now(), draft.id)
  res.json({ ok: true })
})

router.post('/drafts/:id/reject', requireAuth, (req, res) => {
  const draft = db.prepare('SELECT * FROM event_drafts WHERE id = ?').get(req.params.id)
  if (!draft) return res.status(404).json({ error: 'Draft not found' })
  if (!assertOwnerOrSuperadmin(req, res, draft.place_id)) return
  db.prepare("UPDATE event_drafts SET status = 'rejected', reviewed_at = ? WHERE id = ?").run(Date.now(), draft.id)
  res.json({ ok: true })
})

module.exports = router
