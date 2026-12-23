const jwt = require('jsonwebtoken')
const db = require('./db')
const { JWT_SECRET } = require('./middleware/auth')

// Photos, posters and texts are shown in the iOS app only when the venue agreed
// to it (places.content_ok; events without a venue have their own content_ok).
// Until then the app gets a View cover and no description. The originals stay in
// the database, and the website keeps showing them.
const APP_ORIGIN = 'capacitor://localhost'
// Under /uploads/, because the app turns those paths into full addresses.
const COVER_PATH = '/uploads/view-covers/'
const COVER_COUNT = 4

const fromApp = req => req.headers.origin === APP_ORIGIN
const isCover = url => typeof url === 'string' && url.includes(COVER_PATH)

function coverFor(id) {
  let sum = 0
  for (const ch of String(id)) sum = (sum * 31 + ch.charCodeAt(0)) >>> 0
  return `${COVER_PATH}${(sum % COVER_COUNT) + 1}.png`
}

// A venue always sees its own materials: it edits them in the app.
function ownPlaceId(req) {
  const header = req.headers.authorization
  if (!header?.startsWith('Bearer ')) return null
  try {
    const user = jwt.verify(header.slice(7), JWT_SECRET)
    return user.role === 'venue' ? user.placeId : null
  } catch { return null }
}

// Both return a function for database rows, so a list needs one lookup only.
function placeRowsFor(req) {
  if (!fromApp(req)) return row => row
  const own = ownPlaceId(req)
  return row => (row.content_ok || row.id === own
    ? row
    : { ...row, photos: JSON.stringify([coverFor(row.id)]), description: '' })
}

function eventRowsFor(req) {
  if (!fromApp(req)) return row => row
  const own = ownPlaceId(req)
  const agreed = new Set(db.prepare('SELECT id FROM places WHERE content_ok = 1').all().map(p => p.id))
  return row => ((row.place_id ? agreed.has(row.place_id) || row.place_id === own : row.content_ok)
    ? row
    : { ...row, image: coverFor(row.id), description: '' })
}

// A collection's cover is usually made of its venues' photos: all have to agree.
function listRowsFor(req) {
  if (!fromApp(req)) return row => row
  const agreed = new Set(db.prepare('SELECT id FROM places WHERE content_ok = 1').all().map(p => p.id))
  return row => (!row.cover_image || JSON.parse(row.place_ids || '[]').every(id => agreed.has(id))
    ? row
    : { ...row, cover_image: coverFor(row.id) })
}

// A form filled with a cover must never overwrite the original it stands for.
function keepOriginalPhotos(body, row) {
  if (!Array.isArray(body.photos) || !body.photos.some(isCover)) return
  const added = body.photos.filter(url => url && !isCover(url))
  body.photos = [...JSON.parse(row.photos || '[]'), ...added]
  if (!body.description) delete body.description
}

function keepOriginalImage(body) {
  if (!isCover(body.image)) return
  delete body.image
  if (!body.description) delete body.description
}

module.exports = { placeRowsFor, eventRowsFor, listRowsFor, isCover, keepOriginalPhotos, keepOriginalImage }
