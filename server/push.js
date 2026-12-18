// Push notifications to the iOS app, sent straight to Apple (APNs, HTTP/2).
//
// Env:
//   APNS_KEY_ID, APNS_PRIVATE_KEY  an APNs key (contents of the .p8 file) —
//                                  fall back to APPLE_KEY_ID / APPLE_PRIVATE_KEY,
//                                  since one Apple key can serve both services
//   APPLE_TEAM_ID                  default: View's team
// Without a key nothing is sent and everything else works as usual.
const http2 = require('http2')
const jwt = require('jsonwebtoken')
const db = require('./db')

const TOPIC = 'site.viewtoday.app'
const TEAM_ID = process.env.APPLE_TEAM_ID || '7SSW8MR8ZG'
const HOSTS = {
  production: process.env.APNS_HOST || 'https://api.push.apple.com',
  sandbox: process.env.APNS_HOST_SANDBOX || 'https://api.sandbox.push.apple.com',
}

const keyId = () => process.env.APNS_KEY_ID || process.env.APPLE_KEY_ID
const privateKey = () => (process.env.APNS_PRIVATE_KEY || process.env.APPLE_PRIVATE_KEY || '').replace(/\\n/g, '\n')
const pushConfigured = () => !!(keyId() && privateKey())

// Apple wants the same provider token reused for 20–60 minutes.
let provider = null
function providerToken() {
  if (!provider || Date.now() - provider.at > 45 * 60 * 1000) {
    provider = { at: Date.now(), value: jwt.sign({}, privateKey(), { algorithm: 'ES256', keyid: keyId(), issuer: TEAM_ID }) }
  }
  return provider.value
}

const sessions = {}
function session(env) {
  const open = sessions[env]
  if (open && !open.closed && !open.destroyed) return open
  const created = http2.connect(HOSTS[env])
  created.on('error', err => console.error(`[push] ${env} connection:`, err.message))
  created.on('goaway', () => created.close())
  created.unref()
  sessions[env] = created
  return created
}

// → { status, reason }
function sendOnce(env, token, payload) {
  return new Promise((resolve, reject) => {
    const req = session(env).request({
      ':method': 'POST',
      ':path': `/3/device/${token}`,
      authorization: `bearer ${providerToken()}`,
      'apns-topic': TOPIC,
      'apns-push-type': 'alert',
      'apns-priority': '10',
      'apns-expiration': String(Math.floor(Date.now() / 1000) + 12 * 3600),
    })
    let status = 0
    let body = ''
    req.setEncoding('utf8')
    req.setTimeout(10000, () => { req.close(); reject(new Error('APNs timeout')) })
    req.on('response', headers => { status = headers[':status'] })
    req.on('data', chunk => { body += chunk })
    req.on('end', () => {
      let reason = ''
      try { reason = JSON.parse(body).reason } catch { /* 200 has no body */ }
      resolve({ status, reason })
    })
    req.on('error', reject)
    req.end(JSON.stringify(payload))
  })
}

// A build run from Xcode has a sandbox token, TestFlight and the App Store a
// production one, and the app can't tell which: try one, remember what worked.
async function sendToDevice(row, payload) {
  const order = row.environment === 'sandbox' ? ['sandbox', 'production'] : ['production', 'sandbox']
  for (const env of order) {
    const { status, reason } = await sendOnce(env, row.token, payload)
    if (status === 200) {
      if (row.environment !== env) db.prepare('UPDATE push_tokens SET environment = ? WHERE token = ?').run(env, row.token)
      return true
    }
    if (status === 400 && reason === 'BadDeviceToken') continue
    if (status === 410) break // the app was removed from this phone
    console.error(`[push] APNs ${env}: ${status} ${reason}`)
    return false
  }
  db.prepare('DELETE FROM push_tokens WHERE token = ?').run(row.token)
  return false
}

// texts: { uk: { title, body }, en: { title, body } }. Never throws and never
// holds up the request that caused it.
function pushToUser(userId, texts, { path, thread } = {}) {
  if (!pushConfigured() || !userId) return
  const rows = db.prepare('SELECT * FROM push_tokens WHERE user_id = ?').all(userId)
  for (const row of rows) {
    const payload = {
      aps: { alert: texts[row.lang] || texts.uk, sound: 'default', ...(thread ? { 'thread-id': thread } : {}) },
      ...(path ? { path } : {}),
    }
    Promise.resolve()
      .then(() => sendToDevice(row, payload))
      .catch(err => console.error('[push] failed:', err.message))
  }
}

module.exports = { pushToUser, pushConfigured }
