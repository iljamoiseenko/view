import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// WayForPay's returnUrl redirect is a POST, not a GET. In production that lands on
// the same Express server as the API and gets caught by its app.all('*') SPA fallback;
// in dev the frontend is served by Vite instead, which only has a GET fallback for
// client-side routes — so treat non-API POSTs as GET before Vite's own middleware sees them.
function wayforpayPostFallback() {
  return {
    name: 'wayforpay-post-fallback',
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        if (req.method === 'POST' && !req.url.startsWith('/api') && !req.url.startsWith('/uploads')) {
          req.method = 'GET'
        }
        next()
      })
    },
  }
}

// API the dev server proxies to: local by default; API_PORT points a second dev
// server at a second local API, API_TARGET at any URL (e.g. the live site, read-only previews).
const apiTarget = process.env.API_TARGET || `http://localhost:${process.env.API_PORT || 3001}`

export default defineConfig({
  plugins: [react(), wayforpayPostFallback()],
  server: {
    proxy: {
      '/api': { target: apiTarget, changeOrigin: true },
      '/uploads': { target: apiTarget, changeOrigin: true },
    },
  },
})
