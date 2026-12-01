const express = require('express')
const db = require('../db')
const { requireAuth } = require('../middleware/auth')
const threads = require('../threads')
const { APP_URL } = require('../seo')

const router = express.Router()

function newId(prefix) {
  return prefix + Date.now() + Math.random().toString(36).slice(2, 7)
}

function assertSuperadmin(req, res) {
  if (req.user.role !== 'superadmin') {
    res.status(403).json({ error: 'Forbidden' })
    return false
  }
  return true
}

// Edit this list to tune what View looks for — each keyword search counts
// separately against Meta's 2,200-queries/24h limit, so a handful of terms
// run a few times a day is nowhere close to the ceiling.
const SEARCH_KEYWORDS = ['куди піти харків', 'афіша харків', 'харків подія', 'харків вечір', 'чим зайнятися харків']

function getConnection() {
  return db.prepare('SELECT * FROM threads_connections WHERE id = ?').get('main')
}

// GET /api/threads/status
router.get('/status', requireAuth, (req, res) => {
  if (!assertSuperadmin(req, res)) return
  const conn = getConnection()
  res.json({
    enabled: threads.enabled,
    connected: !!conn,
    username: conn?.threads_username || null,
    last_synced_at: conn?.last_synced_at || null,
  })
})

// GET /api/threads/connect-url
router.get('/connect-url', requireAuth, (req, res) => {
  if (!assertSuperadmin(req, res)) return
  if (!threads.enabled) return res.status(503).json({ error: 'THREADS_NOT_CONFIGURED' })
  res.json({ url: threads.getAuthorizeUrl() })
})

// GET /api/threads/callback — Meta redirects the admin's own browser here
// after they approve the connection; no Bearer token arrives with it, so
// the signed `state` (see threads.js) just proves this round-trip started
// from a connect-url call we actually made.
router.get('/callback', async (req, res) => {
  const { code, state, error } = req.query
  if (error || !code || !state) return res.redirect(`${APP_URL}/admin?tab=threads&ig_error=1`)
  try {
    threads.verifyState(state)
  } catch {
    return res.redirect(`${APP_URL}/admin?tab=threads&ig_error=1`)
  }
  try {
    const { threadsUserId, threadsUsername, accessToken, expiresInSeconds } = await threads.connectAccount(code)
    const now = Date.now()
    db.prepare(`
      INSERT INTO threads_connections (id, threads_user_id, threads_username, access_token, token_expires_at, connected_at)
      VALUES ('main', ?, ?, ?, ?, ?)
      ON CONFLICT(id) DO UPDATE SET
        threads_user_id = excluded.threads_user_id, threads_username = excluded.threads_username,
        access_token = excluded.access_token, token_expires_at = excluded.token_expires_at,
        connected_at = excluded.connected_at
    `).run(threadsUserId, threadsUsername, accessToken, now + expiresInSeconds * 1000, now)
    res.redirect(`${APP_URL}/admin?tab=threads&connected=1`)
  } catch (err) {
    console.error('[threads] connect failed', err.detail || err.message)
    res.redirect(`${APP_URL}/admin?tab=threads&ig_error=1`)
  }
})

// DELETE /api/threads/connection
router.delete('/connection', requireAuth, (req, res) => {
  if (!assertSuperadmin(req, res)) return
  db.prepare("DELETE FROM threads_connections WHERE id = 'main'").run()
  res.json({ ok: true })
})

// POST /api/threads/sync — searches every configured keyword, skips posts
// already seen (unique source_post_id), drafts a reply for each new one via
// Claude, and stores the result either as a pending draft or (the AI's own
// call) a no-action-needed 'skipped' row.
router.post('/sync', requireAuth, async (req, res) => {
  if (!assertSuperadmin(req, res)) return
  let conn = getConnection()
  if (!conn) return res.status(400).json({ error: 'NOT_CONNECTED' })

  // Refresh if the token is within 5 days of expiring, so a sync run never
  // fails midway through just because nobody happened to sync recently.
  if (conn.token_expires_at && conn.token_expires_at - Date.now() < 5 * 24 * 60 * 60 * 1000) {
    try {
      const refreshed = await threads.refreshToken(conn.access_token)
      db.prepare('UPDATE threads_connections SET access_token = ?, token_expires_at = ? WHERE id = ?')
        .run(refreshed.accessToken, Date.now() + refreshed.expiresInSeconds * 1000, 'main')
      conn = getConnection()
    } catch (err) {
      console.error('[threads] token refresh failed', err.detail || err.message)
    }
  }

  const seen = new Set(db.prepare('SELECT source_post_id FROM thread_reply_drafts').all().map(r => r.source_post_id))
  const created = []
  let aiUnavailable = false

  for (const keyword of SEARCH_KEYWORDS) {
    let posts
    try {
      posts = await threads.keywordSearch(conn.access_token, keyword)
    } catch (err) {
      console.error('[threads] search failed for keyword', keyword, err.detail || err.message)
      continue
    }

    for (const post of posts) {
      if (seen.has(post.id) || post.is_reply) continue
      seen.add(post.id)

      let drafted
      try {
        drafted = await threads.draftReply({ postText: post.text || '', username: post.username })
      } catch (err) {
        if (err.code === 'NO_AI_KEY') { aiUnavailable = true; break }
        console.error('[threads] draft failed for post', post.id, err.message)
        continue
      }

      const id = newId('tr')
      db.prepare(`
        INSERT INTO thread_reply_drafts
          (id, source_post_id, source_permalink, source_username, source_text, matched_keyword, drafted_reply, status, found_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
      `).run(
        id, post.id, post.permalink || null, post.username || null, post.text || null, keyword,
        drafted.shouldReply ? drafted.reply : null,
        drafted.shouldReply ? 'pending' : 'skipped',
        Date.now(),
      )
      if (drafted.shouldReply) created.push(id)
    }
    if (aiUnavailable) break
  }

  db.prepare('UPDATE threads_connections SET last_synced_at = ? WHERE id = ?').run(Date.now(), 'main')
  if (aiUnavailable) return res.status(503).json({ error: 'AI_NOT_CONFIGURED' })

  const drafts = db.prepare("SELECT * FROM thread_reply_drafts WHERE status = 'pending' ORDER BY found_at DESC").all()
  res.json({ newCount: created.length, drafts })
})

// GET /api/threads/drafts
router.get('/drafts', requireAuth, (req, res) => {
  if (!assertSuperadmin(req, res)) return
  const drafts = db.prepare("SELECT * FROM thread_reply_drafts WHERE status = 'pending' ORDER BY found_at DESC").all()
  res.json(drafts)
})

// POST /api/threads/drafts/:id/approve — body: { reply? } to post an edited
// version instead of the AI's draft verbatim.
router.post('/drafts/:id/approve', requireAuth, async (req, res) => {
  if (!assertSuperadmin(req, res)) return
  const draft = db.prepare('SELECT * FROM thread_reply_drafts WHERE id = ?').get(req.params.id)
  if (!draft) return res.status(404).json({ error: 'Draft not found' })
  if (draft.status !== 'pending') return res.status(400).json({ error: 'Already reviewed' })

  const conn = getConnection()
  if (!conn) return res.status(400).json({ error: 'NOT_CONNECTED' })

  const replyText = (req.body?.reply || draft.drafted_reply || '').trim()
  if (!replyText) return res.status(400).json({ error: 'Reply text required' })

  try {
    const publishedId = await threads.postReply(conn.access_token, conn.threads_user_id, replyText, draft.source_post_id)
    db.prepare("UPDATE thread_reply_drafts SET status = 'approved', drafted_reply = ?, reviewed_at = ?, published_reply_id = ? WHERE id = ?")
      .run(replyText, Date.now(), publishedId, draft.id)
    res.json({ ok: true, publishedId })
  } catch (err) {
    console.error('[threads] publish reply failed', err.detail || err.message)
    res.status(502).json({ error: 'PUBLISH_FAILED' })
  }
})

router.post('/drafts/:id/reject', requireAuth, (req, res) => {
  if (!assertSuperadmin(req, res)) return
  const draft = db.prepare('SELECT * FROM thread_reply_drafts WHERE id = ?').get(req.params.id)
  if (!draft) return res.status(404).json({ error: 'Draft not found' })
  db.prepare("UPDATE thread_reply_drafts SET status = 'rejected', reviewed_at = ? WHERE id = ?").run(Date.now(), draft.id)
  res.json({ ok: true })
})

module.exports = router
