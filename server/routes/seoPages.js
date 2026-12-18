const path = require('path')
const express = require('express')
const db = require('../db')
const { renderPageHtml, buildSitemapXml, APP_URL, escapeHtml, formatDateUk } = require('../seo')
const { placeJsonLd, eventJsonLd } = require('../structuredData')
const { kyivDateString } = require('../kyivDate')

const router = express.Router()

// ── Pre-rendered page content (see renderPageHtml's bodyHtml) ──────────────
// Every page links onward to related pages (event -> its venue and that
// venue's other events, venue -> its events, home/events -> every upcoming
// event and venue). Without these, the only way a crawler ever found an
// event page was the sitemap — no page linked to any event in the HTML it
// actually receives, which Google reads as "nothing considers this page
// important" and indexes it last, if at all.

const HOME_TITLE = 'View — Заклади та івенти'
const HOME_DESCRIPTION = "View — афіша закладів та івентів у твоєму місті. Ресторани, бари, кав'ярні та заходи — знайди де провести час просто зараз."

// Still on (or not yet over, for a multi-day event) as of today, Kyiv time.
const UPCOMING_SQL = "status = 'published' AND COALESCE(NULLIF(end_date, ''), date) >= ?"

function priceLabel(event) {
  if (event.is_donation) return event.donation_min_amount ? `донат від ${event.donation_min_amount} грн` : 'донат'
  return event.price > 0 ? `${event.price} грн` : 'вхід вільний'
}

function timeLabel(event) {
  return event.time && event.time !== 'allday' ? ` о ${event.time}` : ''
}

function placesById() {
  return Object.fromEntries(db.prepare('SELECT id, name, city FROM places').all().map(p => [p.id, p]))
}

function eventListHtml(events, places) {
  return `<ul>${events.map(e => {
    const place = places[e.place_id]
    const venue = place ? `, <a href="/place/${escapeHtml(place.id)}">${escapeHtml(place.name)}</a>` : ''
    return `<li><a href="/event/${escapeHtml(e.id)}">${escapeHtml(e.title)}</a> — ${escapeHtml(formatDateUk(e.date) + timeLabel(e))}${venue}</li>`
  }).join('')}</ul>`
}

function upcomingEvents(limit) {
  return db.prepare(`SELECT * FROM events WHERE ${UPCOMING_SQL} ORDER BY date, time LIMIT ?`).all(kyivDateString(), limit)
}

function eventsPageBody() {
  const events = upcomingEvents(300)
  return `<main class="ssr"><h1>Афіша івентів</h1>`
    + `<p>Концерти, вечірки, DJ-сети, майстер-класи, стендапи та інші події — усе, що відбувається найближчим часом.</p>`
    + (events.length ? eventListHtml(events, placesById()) : '<p>Найближчих подій поки немає.</p>')
    + '</main>'
}

function homePageBody() {
  const places = placesById()
  const events = upcomingEvents(40)
  const published = db.prepare('SELECT id, name, city FROM places WHERE published = 1 ORDER BY name').all()
  return `<main class="ssr"><h1>View — заклади та івенти твого міста</h1>`
    + `<p>Ресторани, бари, кав'ярні та афіша подій — де провести час просто зараз.</p>`
    + (events.length ? `<h2>Найближчі події</h2>${eventListHtml(events, places)}<p><a href="/events">Уся афіша</a></p>` : '')
    + (published.length ? `<h2>Заклади</h2><ul>${published.map(p => `<li><a href="/place/${escapeHtml(p.id)}">${escapeHtml(p.name)}</a> — ${escapeHtml(p.city)}</li>`).join('')}</ul>` : '')
    + '</main>'
}

// ids are 'e'/'p' + Date.now() at creation (some with a random suffix after)
// — there's no updated_at column, so creation time is the best real
// "last changed" signal available, and still far more useful to Google than
// no <lastmod> at all (it ignores changefreq/priority entirely).
function lastmodFromId(id) {
  const m = /^[a-z]+(\d{13})/.exec(String(id))
  return m ? new Date(Number(m[1])).toISOString().slice(0, 10) : undefined
}

// Mirrors src/data/initialData.js's COLLECTIONS slugs — duplicated here
// because that file is an ES module the CommonJS server can't require, and
// the category list changes rarely enough that keeping two short arrays in
// sync by hand is simpler than wiring up a build step to share it.
const COLLECTION_SLUGS = [
  'romantic_evening', 'business_lunch_spot', 'corporate_party', 'morning_coffee',
  'live_music_night', 'summer_terrace_spot', 'karaoke_night', 'dance_night',
  'date_spot', 'beer_spot', 'pizza_spot', 'burger_spot', 'hookah_spot',
  'sushi_spot', 'cocktail_spot', 'board_games_spot', 'playstation_spot', 'cultural_event',
]

const STATIC_PAGES = ['/', '/events', '/collections', '/about', '/contacts', '/terms', '/refund-policy', '/privacy']

// Title/description for every STATIC_PAGES entry except '/' — the home page
// keeps index.html's own default tags (which already self-reference), so it
// needs no route here. Without a route, each of these fell through to the
// SPA catch-all and got index.html's unmodified <link rel="canonical"> —
// which points at '/', not at the page itself. Google reads that as "this
// page is just a variant of the home page" and drops it from the index
// (the Search Console "Alternate page with canonical tag" report) — not a
// crawl-budget or timing issue, a straight-up wrong tag on every one of
// these pages.
const STATIC_PAGE_META = {
  '/events': {
    title: 'Афіша івентів — View',
    description: 'Усі найближчі івенти у твоєму місті: концерти, вечірки, майстер-класи, стендапи та інше.',
  },
  '/collections': {
    title: 'Добірки закладів — View',
    description: 'Кращі заклади за категоріями та авторські добірки на будь-який привід.',
  },
  '/about': {
    title: 'Про View',
    description: 'Заклади, івенти та афіша твого міста — в одному місці, оновлюється щодня.',
  },
  '/contacts': {
    title: 'Контакти — View',
    description: "Зв'яжіться з командою View.",
  },
  '/terms': {
    title: 'Умови надання послуг — View',
    description: 'Публічна оферта та умови користування сервісом View.',
  },
  '/refund-policy': {
    title: 'Повернення коштів — View',
    description: 'Умови повернення коштів за підписку на View.',
  },
  '/privacy': {
    title: 'Політика конфіденційності — View',
    description: 'Як View обробляє та захищає персональні дані користувачів.',
  },
}

module.exports = function seoPagesRouter(distPath) {
  const sendDefault = (res) => res.sendFile(path.join(distPath, 'index.html'))

  // /place/:id — swaps in the venue's real name/description/photo so a
  // shared link previews correctly instead of showing the generic site tags.
  // The home page used to be served straight from express.static's
  // index.html (see server/index.js, now `index: false`), so it never got
  // any content or links either — and it's the page Google trusts most.
  router.get('/', (_req, res) => {
    res.send(renderPageHtml(distPath, {
      title: HOME_TITLE,
      description: HOME_DESCRIPTION,
      url: `${APP_URL}/`,
      bodyHtml: homePageBody(),
    }))
  })

  router.get('/place/:id', (req, res) => {
    const place = db.prepare('SELECT * FROM places WHERE id = ? AND published = 1').get(req.params.id)
    if (!place) return sendDefault(res)
    const photos = JSON.parse(place.photos || '[]')
    const events = db.prepare(`SELECT * FROM events WHERE place_id = ? AND ${UPCOMING_SQL} ORDER BY date, time LIMIT 30`)
      .all(place.id, kyivDateString())
    const address = [place.address, place.city].filter(Boolean).join(', ')

    const bodyHtml = '<main class="ssr">'
      + `<h1>${escapeHtml(place.name)}</h1>`
      + (address ? `<p class="meta">${escapeHtml(address)}</p>` : '')
      + (place.description ? `<p>${escapeHtml(place.description)}</p>` : '')
      + (events.length ? `<h2>Найближчі події в ${escapeHtml(place.name)}</h2>${eventListHtml(events, { [place.id]: place })}` : '')
      + '<p><a href="/events">Уся афіша</a></p></main>'

    const html = renderPageHtml(distPath, {
      title: `${place.name} — ${place.city} | View`,
      description: place.description || `${place.name} у ${place.city} — фото, адреса та контакти на View.`,
      image: photos[0],
      url: `${APP_URL}/place/${place.id}`,
      jsonLd: placeJsonLd(place),
      bodyHtml,
    })
    res.send(html)
  })

  router.get('/event/:id', (req, res) => {
    // Pending (organizer submissions awaiting review) and rejected events are
    // hidden from the public API — they must not get an indexable page either.
    const event = db.prepare("SELECT * FROM events WHERE id = ? AND status = 'published'").get(req.params.id)
    if (!event) return sendDefault(res)
    const place = event.place_id ? db.prepare('SELECT * FROM places WHERE id = ?').get(event.place_id) : null

    const dateUk = formatDateUk(event.date)
    // A recurring series (e.g. "B-sides в M22") repeats the exact same title
    // every edition — without the date in it, every page got an identical
    // <title> and Google folded them together as duplicates of each other.
    const venueAlreadyInTitle = place && event.title.toLowerCase().includes(place.name.toLowerCase())
    const titleTail = [dateUk, place && !venueAlreadyInTitle ? place.name : null, place?.city].filter(Boolean).join(', ')
    const where = place
      ? [place.name, place.address, place.city].filter(Boolean).join(', ')
      : (event.address || '')
    // Leads with the facts people actually search for (when / where / price),
    // so the snippet differs per edition even when the description doesn't.
    const lead = `${dateUk}${timeLabel(event)}${where ? ` · ${where}` : ''} · ${priceLabel(event)}.`

    const otherEvents = place
      ? db.prepare(`SELECT * FROM events WHERE place_id = ? AND id != ? AND ${UPCOMING_SQL} ORDER BY date, time LIMIT 10`)
        .all(place.id, event.id, kyivDateString())
      : []

    const venueLine = place
      ? `<a href="/place/${escapeHtml(place.id)}">${escapeHtml(place.name)}</a>${place.address ? `, ${escapeHtml(place.address)}` : ''}${place.city ? `, ${escapeHtml(place.city)}` : ''}`
      : escapeHtml(event.address || '')
    const bodyHtml = '<main class="ssr"><article>'
      + `<h1>${escapeHtml(event.title)}</h1>`
      + `<p class="meta">${escapeHtml(dateUk + timeLabel(event))}${venueLine ? ` · ${venueLine}` : ''} · ${escapeHtml(priceLabel(event))}</p>`
      + (event.description ? `<p>${escapeHtml(event.description)}</p>` : '')
      + (event.registration_url ? `<p><a href="${escapeHtml(event.registration_url)}" rel="nofollow noopener">Реєстрація</a></p>` : '')
      + '</article>'
      + (otherEvents.length ? `<h2>Інші події в ${escapeHtml(place.name)}</h2>${eventListHtml(otherEvents, { [place.id]: place })}` : '')
      + '<p><a href="/events">Уся афіша</a></p></main>'

    const html = renderPageHtml(distPath, {
      title: `${event.title} — ${titleTail} | View`,
      description: `${lead} ${event.description || ''}`,
      image: event.image,
      url: `${APP_URL}/event/${event.id}`,
      type: 'article',
      jsonLd: eventJsonLd(event, place),
      bodyHtml,
    })
    res.send(html)
  })

  // Invitation link ("Йдемо?"): the preview in a chat shows who invites, to what
  // and the event's poster. Private, so never indexed.
  router.get('/p/:id', (req, res) => {
    res.set('X-Robots-Tag', 'noindex')
    const plan = db.prepare(`
      SELECT p.*, u.name AS owner_name, e.title, e.image, pl.name AS place_name FROM plans p
      JOIN users u ON u.id = p.owner_id JOIN events e ON e.id = p.event_id LEFT JOIN places pl ON pl.id = e.place_id
      WHERE p.id = ? AND p.cancelled = 0 AND e.status = 'published'
    `).get(req.params.id)
    if (!plan) return sendDefault(res)
    res.send(renderPageHtml(distPath, {
      title: `Йдемо? ${plan.owner_name} кличе тебе: ${plan.title}`,
      description: [`${formatDateUk(plan.date)}, зустріч о ${plan.meet_time}`, plan.place_name].filter(Boolean).join(' · '),
      image: plan.image,
      url: `${APP_URL}/p/${plan.id}`,
    }))
  })

  router.get('/curated/:id', (req, res) => {
    const list = db.prepare('SELECT * FROM curated_lists WHERE id = ? AND active = 1').get(req.params.id)
    if (!list) return sendDefault(res)
    const html = renderPageHtml(distPath, {
      title: `${list.title} — підбірка від ${list.author_name} | View`,
      description: `Підбірка закладів «${list.title}» від ${list.author_name} на View.`,
      image: list.cover_image,
      url: `${APP_URL}/curated/${list.id}`,
    })
    res.send(html)
  })

  // Every STATIC_PAGES entry except '/' (see STATIC_PAGE_META above) gets a
  // route so its canonical/title/description actually describe that page
  // instead of silently inheriting index.html's unmodified home-page tags.
  for (const [pagePath, meta] of Object.entries(STATIC_PAGE_META)) {
    router.get(pagePath, (_req, res) => {
      const bodyHtml = pagePath === '/events' ? eventsPageBody() : undefined
      res.send(renderPageHtml(distPath, { ...meta, url: `${APP_URL}${pagePath}`, bodyHtml }))
    })
  }

  // /collections/:slug — same bug, same fix. No per-category copy yet (the
  // labels only exist client-side, in src/data/initialData.js) — just a
  // correct self-referencing canonical instead of the home page's.
  router.get('/collections/:slug', (req, res) => {
    if (!COLLECTION_SLUGS.includes(req.params.slug)) return sendDefault(res)
    const html = renderPageHtml(distPath, {
      title: 'Добірка закладів — View',
      description: 'Кращі заклади цієї категорії, зібрані на View.',
      url: `${APP_URL}/collections/${req.params.slug}`,
    })
    res.send(html)
  })

  router.get('/sitemap.xml', (_req, res) => {
    const places = db.prepare('SELECT id FROM places WHERE published = 1').all()
    const events = db.prepare("SELECT id FROM events WHERE status = 'published'").all()
    const curatedLists = db.prepare('SELECT id FROM curated_lists WHERE active = 1').all()

    const entries = [
      ...STATIC_PAGES.map(p => ({ path: p, changefreq: 'daily', priority: p === '/' ? 1.0 : 0.6 })),
      ...COLLECTION_SLUGS.map(slug => ({ path: `/collections/${slug}`, changefreq: 'weekly', priority: 0.5 })),
      ...places.map(p => ({ path: `/place/${p.id}`, lastmod: lastmodFromId(p.id), changefreq: 'weekly', priority: 0.8 })),
      ...events.map(e => ({ path: `/event/${e.id}`, lastmod: lastmodFromId(e.id), changefreq: 'daily', priority: 0.7 })),
      ...curatedLists.map(l => ({ path: `/curated/${l.id}`, changefreq: 'weekly', priority: 0.5 })),
    ]

    res.type('application/xml').send(buildSitemapXml(entries))
  })

  return router
}
