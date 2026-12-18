// Where to go after signing in, when a page sent the visitor to sign in first
// (inviting friends needs an account). Sign-in can take several screens, so it
// is kept in sessionStorage, and forgotten after half an hour.
const KEY = 'view_return_to'

export function setReturnTo(path) {
  try { sessionStorage.setItem(KEY, JSON.stringify({ path, at: Date.now() })) } catch { /* private mode */ }
}

export function getReturnTo() {
  try {
    const { path, at } = JSON.parse(sessionStorage.getItem(KEY)) || {}
    return path?.startsWith('/') && Date.now() - at < 30 * 60 * 1000 ? path : null
  } catch {
    return null
  }
}

export function clearReturnTo() {
  try { sessionStorage.removeItem(KEY) } catch { /* private mode */ }
}
