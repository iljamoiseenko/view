const express = require('express')
const db = require('../db')
const { requireAuth } = require('../middleware/auth')

// Saved places and events ("Збережене" in the app's Account tab).
const router = express.Router()
const TYPES = ['place', 'event']

// GET /api/favorites → { places: [id…], events: [id…] }, newest first
router.get('/', requireAuth, (req, res) => {
  const rows = db.prepare('SELECT item_type, item_id FROM favorites WHERE user_id = ? ORDER BY created_at DESC').all(req.user.id)
  res.json({
    places: rows.filter(r => r.item_type === 'place').map(r => r.item_id),
    events: rows.filter(r => r.item_type === 'event').map(r => r.item_id),
  })
})

// PUT /api/favorites/:type/:id — save (idempotent)
router.put('/:type/:id', requireAuth, (req, res) => {
  const { type, id } = req.params
  if (!TYPES.includes(type)) return res.status(400).json({ error: 'Unknown type' })
  const table = type === 'place' ? 'places' : 'events'
  if (!db.prepare(`SELECT id FROM ${table} WHERE id = ?`).get(id)) return res.status(404).json({ error: 'Not found' })
  db.prepare('INSERT OR IGNORE INTO favorites (user_id, item_type, item_id, created_at) VALUES (?, ?, ?, ?)')
    .run(req.user.id, type, id, Date.now())
  res.json({ ok: true })
})

// DELETE /api/favorites/:type/:id — unsave
router.delete('/:type/:id', requireAuth, (req, res) => {
  const { type, id } = req.params
  if (!TYPES.includes(type)) return res.status(400).json({ error: 'Unknown type' })
  db.prepare('DELETE FROM favorites WHERE user_id = ? AND item_type = ? AND item_id = ?').run(req.user.id, type, id)
  res.json({ ok: true })
})

module.exports = router
