const path = require('path')
require('dotenv').config({ path: path.join(__dirname, '.env') })
const express = require('express')
const cors = require('cors')

const app = express()
const PORT = process.env.PORT || 3001
const isProd = process.env.NODE_ENV === 'production'

// Railway/production sits behind a reverse proxy — without this, req.ip is
// always the proxy's own address, which would make any per-IP rate limiting
// (e.g. on the booking endpoint) bucket every visitor together.
if (isProd) app.set('trust proxy', 1)

// CORS — в prod фронт і бек на одному домені, тож потрібен лише для локальної
// розробки та для iOS-застосунку (Capacitor віддає бандл з capacitor://localhost).
const corsOrigins = ['capacitor://localhost']
if (!isProd) corsOrigins.push('http://localhost:5173', 'http://localhost:5174', 'http://localhost:5175')
app.use(cors({ origin: corsOrigins }))

// WayForPay's webhook sends Content-Type: application/x-www-form-urlencoded but the
// body is actually raw JSON text — read it as text here, before the generic parsers
// below would otherwise swallow it as one giant urlencoded key with no value.
app.use('/api/subscriptions/callback', express.text({ type: () => true }))

app.use(express.json())
app.use(express.urlencoded({ extended: true }))
const uploadsPath = process.env.UPLOADS_PATH || path.join(__dirname, '..', 'data', 'uploads')
app.use('/uploads/view-covers', express.static(path.join(__dirname, 'covers'), { maxAge: '7d' }))
app.use('/uploads', express.static(uploadsPath))

app.use('/api/auth', require('./routes/auth'))
app.use('/api/places', require('./routes/places'))
app.use('/api/events', require('./routes/events'))
app.use('/api/cities', require('./routes/cities'))
app.use('/api/users', require('./routes/users'))
app.use('/api/upload', require('./routes/upload'))
app.use('/api/banners', require('./routes/banners'))
app.use('/api/curated-lists', require('./routes/curatedLists'))
app.use('/api/subscriptions', require('./routes/subscriptions'))
app.use('/api/feedback', require('./routes/feedback'))
app.use('/api/favorites', require('./routes/favorites'))
app.use('/api/plans', require('./routes/plans'))
app.use('/api/push', require('./routes/push'))
app.use('/api/iap', require('./routes/iap'))
app.use('/api/table-booking', require('./routes/tableBooking'))
app.use('/api/telegram', require('./routes/telegramLink'))
app.use('/api/adminbot', require('./routes/adminBotWebApp'))
app.use('/api/instagram', require('./routes/instagram'))
app.use('/api/threads', require('./routes/threads'))

// Universal links: iOS opens these site links straight in the app when it's installed.
app.get('/.well-known/apple-app-site-association', (_, res) => res.json({
  applinks: {
    details: [{
      appIDs: ['7SSW8MR8ZG.site.viewtoday.app'],
      components: [{ '/': '/p/*' }, { '/': '/event/*' }, { '/': '/place/*' }],
    }],
  },
}))

app.get('/api/health', (_, res) => res.json({ ok: true }))

// Unknown API address: an error, not the site's page from the catch-all below.
app.use('/api', (_, res) => res.status(404).json({ error: 'NOT_FOUND' }))

// В продакшні роздаємо зібраний фронтенд
if (isProd) {
  const distPath = path.join(__dirname, '../dist')
  // index: false — otherwise express.static answers "/" with the bare
  // index.html itself, and the home page never reaches seoPages below to get
  // its pre-rendered content and links.
  app.use(express.static(distPath, { index: false }))
  // Serves /place/:id, /event/:id, /curated/:id with real title/OG tags
  // swapped in server-side (see server/seo.js), and /sitemap.xml — must sit
  // before the catch-all below so those routes don't just fall through to
  // the generic index.html.
  app.use(require('./routes/seoPages')(distPath))
  // WayForPay's returnUrl redirect comes back as a POST, not GET — accept both
  app.all('*', (req, res) => {
    res.sendFile(path.join(distPath, 'index.html'))
  })
}

app.listen(PORT, () => console.log(`View API running on http://localhost:${PORT}`))

// Telegram's getUpdates polling has exactly one legitimate consumer at a
// time — running it from a local dev server AND production simultaneously
// makes each bot update land on whichever one happens to call getUpdates
// first, so confirmations/cancellations randomly go missing. Local dev
// never needs to actually receive bot updates, so it stays off by default;
// set DISABLE_TELEGRAM_POLLING=0 locally only if you're deliberately
// testing the bot outside of production.
if (process.env.DISABLE_TELEGRAM_POLLING !== '1') {
  require('./telegram').startPolling()
  // Now deployed to production too (viewtoday.site) — same race applies,
  // so it shares the same disable flag. Never start this locally while
  // production is live without flipping DISABLE_TELEGRAM_POLLING=0 first,
  // and stop the local server again as soon as you're done testing.
  require('./adminBot').startPolling()
} else {
  console.log('[telegram] Polling disabled (DISABLE_TELEGRAM_POLLING=1) — avoids racing production for bot updates')
}
