import { useEffect, useState } from 'react'

// The home page shows venues in a new random order on every visit, so that
// the recently added ones aren't always on top. Within a visit the order holds:
// paging, filters and coming back from a venue don't reshuffle it.
const AWAY = 30 * 60 * 1000   // back in the app after this long counts as a new visit

const newSeed = () => Math.floor(Math.random() * 2 ** 32)
let seed = newSeed()
let hiddenAt = 0
const listeners = new Set()

if (typeof document !== 'undefined') {
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) { hiddenAt = Date.now(); return }
    if (!hiddenAt || Date.now() - hiddenAt < AWAY) return
    seed = newSeed()
    listeners.forEach(listener => listener(seed))
  })
}

export function useVisitSeed() {
  const [value, setValue] = useState(seed)
  useEffect(() => {
    setValue(seed)
    listeners.add(setValue)
    return () => listeners.delete(setValue)
  }, [])
  return value
}

// A venue's random place in this visit: depends only on its id and the seed.
function rank(id, seed) {
  let h = seed ^ 0x9e3779b9
  for (const ch of String(id)) h = Math.imul(h ^ ch.codePointAt(0), 0x01000193)
  h = Math.imul(h ^ (h >>> 16), 0x85ebca6b)
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35)
  return (h ^ (h >>> 16)) >>> 0
}

// Venues raised to the top (a paid feature) stay first, latest first; then the
// rest at random, those without a photo last.
export function shufflePlaces(places, seed, now = Date.now()) {
  const group = p => (p.topUntil > now ? 0 : p.photos?.length ? 1 : 2)
  return places
    .map(p => ({ p, group: group(p), rank: rank(p.id, seed) }))
    .sort((a, b) => a.group - b.group || (a.group === 0 ? b.p.topUntil - a.p.topUntil : a.rank - b.rank))
    .map(x => x.p)
}
