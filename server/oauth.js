// Sign in with Google / Apple for guest accounts (iOS app).
//
// The app gets an ID token (a JWT) from Google or Apple and posts it to
// /api/auth/oauth; here it's verified against the provider's public keys, so
// nothing the client says about who the user is is trusted.
//
// Env:
//   GOOGLE_CLIENT_IDS  comma-separated OAuth client IDs whose tokens are
//                      accepted (the iOS client and the web/server client)
//   APPLE_CLIENT_IDS   accepted Apple audiences, default the app's bundle ID
//   APPLE_TEAM_ID, APPLE_KEY_ID, APPLE_PRIVATE_KEY (contents of the .p8 key)
//                      — optional; when set, Apple refresh tokens are kept so
//                      they can be revoked on account deletion, which the App
//                      Store requires for apps offering Sign in with Apple.

const GOOGLE_ISSUERS = ['https://accounts.google.com', 'accounts.google.com']
const APPLE_ISSUER = 'https://appleid.apple.com'

const list = value => (value || '').split(',').map(s => s.trim()).filter(Boolean)
const appleClientId = () => list(process.env.APPLE_CLIENT_IDS || 'site.viewtoday.app')[0]

// jose is ESM-only — load it lazily from this CommonJS server.
let josePromise
const jose = () => (josePromise ??= import('jose'))

let googleKeys
let appleKeys

async function verifyIdToken(provider, idToken) {
  const { createRemoteJWKSet, jwtVerify } = await jose()
  if (provider === 'google') {
    const audience = list(process.env.GOOGLE_CLIENT_IDS)
    if (!audience.length) throw new Error('Google sign-in is not configured (GOOGLE_CLIENT_IDS)')
    googleKeys ??= createRemoteJWKSet(new URL('https://www.googleapis.com/oauth2/v3/certs'))
    const { payload } = await jwtVerify(idToken, googleKeys, { issuer: GOOGLE_ISSUERS, audience })
    return payload
  }
  if (provider === 'apple') {
    appleKeys ??= createRemoteJWKSet(new URL('https://appleid.apple.com/auth/keys'))
    const { payload } = await jwtVerify(idToken, appleKeys, {
      issuer: APPLE_ISSUER,
      audience: list(process.env.APPLE_CLIENT_IDS || 'site.viewtoday.app'),
    })
    return payload
  }
  throw new Error(`Unknown provider: ${provider}`)
}

const appleRevocationConfigured = () =>
  !!(process.env.APPLE_TEAM_ID && process.env.APPLE_KEY_ID && process.env.APPLE_PRIVATE_KEY)

// Apple's "client secret" is a short-lived JWT signed with the .p8 key.
async function appleClientSecret() {
  const { SignJWT, importPKCS8 } = await jose()
  const key = await importPKCS8(process.env.APPLE_PRIVATE_KEY.replace(/\\n/g, '\n'), 'ES256')
  return new SignJWT({})
    .setProtectedHeader({ alg: 'ES256', kid: process.env.APPLE_KEY_ID })
    .setIssuer(process.env.APPLE_TEAM_ID)
    .setIssuedAt()
    .setExpirationTime('5m')
    .setAudience(APPLE_ISSUER)
    .setSubject(appleClientId())
    .sign(key)
}

async function appleRequest(path, params) {
  const body = new URLSearchParams({
    client_id: appleClientId(),
    client_secret: await appleClientSecret(),
    ...params,
  })
  const res = await fetch(`${APPLE_ISSUER}/auth/${path}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body,
  })
  if (!res.ok) throw new Error(`Apple ${path} failed: HTTP ${res.status} ${await res.text().catch(() => '')}`)
  return res.status === 200 && path === 'token' ? res.json() : null
}

// Authorization code (from the app's sign-in) → refresh token, kept for revocation.
async function exchangeAppleCode(code) {
  if (!appleRevocationConfigured() || !code) return null
  const data = await appleRequest('token', { code, grant_type: 'authorization_code' })
  return data?.refresh_token || null
}

async function revokeAppleToken(refreshToken) {
  if (!appleRevocationConfigured() || !refreshToken) return
  await appleRequest('revoke', { token: refreshToken, token_type_hint: 'refresh_token' })
}

module.exports = { verifyIdToken, exchangeAppleCode, revokeAppleToken }
