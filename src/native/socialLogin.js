import { SocialLogin } from '@capgo/capacitor-social-login'
import { isNative } from './platform'

// Sign in with Apple / Google in the iOS app. The ID token is sent to
// /api/auth/oauth, which verifies it (server/oauth.js).
//
// Google: the iOS OAuth client from Google Cloud Console (project "View").
// A client ID is public — it ships inside every app build anyway. The ID
// token's audience is this client, so the server's GOOGLE_CLIENT_IDS must
// include it. A web client (VITE_GOOGLE_WEB_CLIENT_ID) is only needed for
// server-side Google API access, which we don't use.
const GOOGLE_IOS_CLIENT_ID = import.meta.env.VITE_GOOGLE_IOS_CLIENT_ID
  || '619256511802-dkn4keql9cbnvtp58mssi7d9r1m1oahq.apps.googleusercontent.com'
const GOOGLE_WEB_CLIENT_ID = import.meta.env.VITE_GOOGLE_WEB_CLIENT_ID

export const appleSignInAvailable = isNative
export const googleSignInAvailable = isNative && !!GOOGLE_IOS_CLIENT_ID

let initPromise
function init() {
  initPromise ??= SocialLogin.initialize({
    apple: { useProperTokenExchange: true },
    ...(googleSignInAvailable && {
      google: { iOSClientId: GOOGLE_IOS_CLIENT_ID, ...(GOOGLE_WEB_CLIENT_ID && { iOSServerClientId: GOOGLE_WEB_CLIENT_ID }) },
    }),
  })
  return initPromise
}

// Returns the body for POST /api/auth/oauth, or null if the user cancelled.
export async function signInWith(provider) {
  await init()
  try {
    if (provider === 'apple') {
      const { result } = await SocialLogin.login({ provider: 'apple', options: { scopes: ['email', 'name'] } })
      // Apple sends the name only on the very first sign-in.
      const name = [result.profile?.givenName, result.profile?.familyName].filter(Boolean).join(' ')
      return { provider, idToken: result.idToken, authorizationCode: result.authorizationCode, name }
    }
    const { result } = await SocialLogin.login({ provider: 'google', options: { scopes: ['email', 'profile'] } })
    return { provider, idToken: result.idToken, name: result.profile?.name }
  } catch (err) {
    if (/cancel/i.test(err?.message || '') || err?.code === '1001') return null
    throw err
  }
}
