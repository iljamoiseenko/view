const express = require('express')
const db = require('../db')
const { requireAuth, requireRole } = require('../middleware/auth')

const router = express.Router()
const admin = [requireAuth, requireRole('superadmin')]

// places.city / events.city / banners.city hold the Ukrainian name, so a
// rename has to go through all of them.
const USED_BY = ['places', 'events', 'banners']

const parseCity = row => ({ id: row.id, name: row.name, nameEn: row.name_en || '', open: row.is_open === 1, sortOrder: row.sort_order })
const getCity = id => db.prepare('SELECT * FROM cities WHERE id = ?').get(id)
const clean = value => (typeof value === 'string' ? value.trim().replace(/\s+/g, ' ').slice(0, 60) : '')
// SQLite's own case folding only covers Latin letters.
const taken = (name, exceptId) => db.prepare('SELECT id, name FROM cities').all()
  .some(c => c.id !== exceptId && c.name.toLocaleLowerCase('uk') === name.toLocaleLowerCase('uk'))

// GET /api/cities — public. Closed cities are included (a venue may register
// in one before it opens); the app offers visitors only the open ones.
router.get('/', (_req, res) => {
  res.json(db.prepare('SELECT * FROM cities ORDER BY sort_order, id').all().map(parseCity))
})

// POST /api/cities — a new city starts closed
router.post('/', ...admin, (req, res) => {
  const name = clean(req.body?.name)
  if (!name) return res.status(400).json({ error: 'CITY_NAME_REQUIRED' })
  if (taken(name)) return res.status(409).json({ error: 'CITY_EXISTS' })
  const { next } = db.prepare('SELECT COALESCE(MAX(sort_order), 0) + 1 AS next FROM cities').get()
  const { lastInsertRowid } = db.prepare('INSERT INTO cities (name, name_en, is_open, sort_order) VALUES (?, ?, 0, ?)').run(name, clean(req.body.nameEn), next)
  res.status(201).json(parseCity(getCity(lastInsertRowid)))
})

// PUT /api/cities/:id — { name?, nameEn?, open? }
router.put('/:id', ...admin, (req, res) => {
  const row = getCity(req.params.id)
  if (!row) return res.status(404).json({ error: 'CITY_NOT_FOUND' })
  const name = 'name' in req.body ? clean(req.body.name) : row.name
  const nameEn = 'nameEn' in req.body ? clean(req.body.nameEn) : row.name_en
  const open = 'open' in req.body ? (req.body.open ? 1 : 0) : row.is_open
  if (!name) return res.status(400).json({ error: 'CITY_NAME_REQUIRED' })
  if (taken(name, row.id)) return res.status(409).json({ error: 'CITY_EXISTS' })
  if (row.is_open && !open && db.prepare('SELECT COUNT(*) AS n FROM cities WHERE is_open = 1').get().n === 1) {
    return res.status(409).json({ error: 'LAST_OPEN_CITY' })
  }
  db.transaction(() => {
    db.prepare('UPDATE cities SET name = ?, name_en = ?, is_open = ? WHERE id = ?').run(name, nameEn, open, row.id)
    if (name !== row.name) for (const table of USED_BY) db.prepare(`UPDATE ${table} SET city = ? WHERE city = ?`).run(name, row.name)
  })()
  res.json(parseCity(getCity(row.id)))
})

// DELETE /api/cities/:id — only a closed city nothing refers to
router.delete('/:id', ...admin, (req, res) => {
  const row = getCity(req.params.id)
  if (!row) return res.status(404).json({ error: 'CITY_NOT_FOUND' })
  const used = USED_BY.some(table => db.prepare(`SELECT 1 FROM ${table} WHERE city = ? LIMIT 1`).get(row.name))
  if (row.is_open || used) return res.status(409).json({ error: 'CITY_IN_USE' })
  db.prepare('DELETE FROM cities WHERE id = ?').run(row.id)
  res.json({ ok: true })
})

module.exports = router
