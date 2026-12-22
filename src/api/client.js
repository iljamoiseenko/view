const BASE = '/api'

export function getToken() {
  return localStorage.getItem('view_token')
}

export function setToken(token) {
  if (token) localStorage.setItem('view_token', token)
  else localStorage.removeItem('view_token')
}

async function request(method, path, body, extraHeaders) {
  const headers = { 'Content-Type': 'application/json', ...extraHeaders }
  const token = getToken()
  if (token) headers['Authorization'] = `Bearer ${token}`

  const res = await fetch(`${BASE}${path}`, {
    method,
    headers,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  })

  // A web page instead of data (the server doesn't know this request) is a
  // failure, even with status 200 — never treat it as an empty answer.
  if (res.ok && (res.headers.get('content-type') || '').includes('text/html')) throw new Error('BAD_RESPONSE')

  const data = await res.json().catch(() => ({}))
  if (!res.ok) throw Object.assign(new Error(data.error || `HTTP ${res.status}`), { status: res.status })
  return data
}

export const api = {
  get: (path, headers) => request('GET', path, undefined, headers),
  post: (path, body, headers) => request('POST', path, body, headers),
  put: (path, body) => request('PUT', path, body),
  delete: (path) => request('DELETE', path),
}
