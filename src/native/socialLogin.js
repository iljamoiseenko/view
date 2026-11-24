import { SocialLogin } from '@capgo/capacitor-social-login'
import { isNative } from './platform'

// Sign in with Apple / Google in the iOS app. The ID token is sent to
// /api/auth/oauth, which verifies it (server/oauth.js).
//
// Google needs OAuth client IDs from Google Cloud Console — VITE_GOOGLE_IOS_CLIENT_ID
// (iOS client) and VITE_GOOGLE_WEB_CLIENT_ID (web client, the token audience
// the server checks). Until they're set the Google button stays hidden.
const GOOGLE_IOS_CLIENT_ID = import.meta.env.VITE_GOOGLE_IOS_CLIENT_ID
const GOOGLE_WEB_CLIENT_ID = import.meta.env.VITE_GOOGLE_WEB_CLIENT_ID

export const appleSignInAvailable = isNative
export const googleSignInAvailable = isNative && !!GOOGLE_IOS_CLIENT_ID && !!GOOGLE_WEB_CLIENT_ID

let initPromise
function init() {
  initPromise ??= SocialLogin.initialize({
    apple: { useProperTokenExchange: true },
    ...(googleSignInAvailable && {
      google: { iOSClientId: GOOGLE_IOS_CLIENT_ID, iOSServerClientId: GOOGLE_WEB_CLIENT_ID },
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
