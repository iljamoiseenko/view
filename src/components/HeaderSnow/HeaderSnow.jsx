import { useEffect, useRef } from 'react'
import './HeaderSnow.css'

// Gently falling snow behind the app header (iOS app, winter only — see
// isSnowSeason). One small canvas, ~1 flake per 10px of width; paused while the
// app is in the background and off for "Reduce Motion".

// December through February.
export const isSnowSeason = (date = new Date()) => [11, 0, 1].includes(date.getMonth())

// White on the pink (scrolled) and the dark-theme header, soft blue-grey on
// the white one.
function headerSnowColor() {
  const root = document.documentElement
  const onWhite = !root.classList.contains('is-scrolled') && root.dataset.theme !== 'dark'
  return onWhite ? 'rgba(150, 168, 196, 0.75)' : 'rgba(255, 255, 255, 0.95)'
}

// `color` fixes the flake color for a background that never changes (e.g.
// the home page's black hero); without it, it follows the header's state.
export default function HeaderSnow({ color }) {
  const canvasRef = useRef(null)

  useEffect(() => {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return
    const canvas = canvasRef.current
    const ctx = canvas.getContext('2d')
    let width = 0
    let height = 0
    let flakes = []
    let frame = 0

    const makeFlake = (anywhere) => ({
      x: Math.random() * width,
      y: anywhere ? Math.random() * height : -4,
      r: 0.8 + Math.random() * 1.8,
      speed: 0.25 + Math.random() * 0.55,
      sway: 0.3 + Math.random() * 0.6,
      phase: Math.random() * Math.PI * 2,
    })

    const resize = () => {
      const dpr = window.devicePixelRatio || 1
      width = canvas.clientWidth
      height = canvas.clientHeight
      canvas.width = Math.round(width * dpr)
      canvas.height = Math.round(height * dpr)
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
      const count = Math.round(width / 10)
      flakes = Array.from({ length: count }, (_, i) => flakes[i] || makeFlake(true))
    }

    const draw = (time) => {
      frame = requestAnimationFrame(draw)
      if (document.hidden) return
      ctx.clearRect(0, 0, width, height)
      ctx.fillStyle = color ?? headerSnowColor()
      ctx.beginPath()
      for (const flake of flakes) {
        flake.y += flake.speed
        flake.x += Math.sin(time / 1000 * flake.sway + flake.phase) * 0.35
        if (flake.y - flake.r > height) Object.assign(flake, makeFlake(false))
        if (flake.x < -4) flake.x = width + 4
        if (flake.x > width + 4) flake.x = -4
        ctx.moveTo(flake.x + flake.r, flake.y)
        ctx.arc(flake.x, flake.y, flake.r, 0, Math.PI * 2)
      }
      ctx.fill()
    }

    const observer = new ResizeObserver(resize)
    observer.observe(canvas)
    resize()
    frame = requestAnimationFrame(draw)
    return () => {
      cancelAnimationFrame(frame)
      observer.disconnect()
    }
  }, [color])

  return <canvas ref={canvasRef} className="header-snow" aria-hidden="true" />
}
