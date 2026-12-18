import { useEffect } from 'react'
import { useNavigate } from 'react-router-dom'
import { Haptics, ImpactStyle } from '@capacitor/haptics'
import { canGoBackInTab, goBackInTab } from '../../native/tabNav'
import './SwipeBack.css'

// iOS-style "swipe from the left edge to go back" for the app. WKWebView's own
// back gesture walks the shared browser history (which jumps between tabs), so
// this drives the per-tab back of native/tabNav.js instead: the screen follows
// the finger, and is dismissed past a third of the width or on a quick flick.

const EDGE = 24          // px from the left edge where the gesture can start
const LOCK_DISTANCE = 10 // px of movement before deciding horizontal vs vertical
const DURATION = 220

export default function SwipeBack() {
  const navigate = useNavigate()

  useEffect(() => {
    const root = document.documentElement
    let start = null
    let horizontal = null
    let dx = 0
    let velocity = 0
    let last = null
    let screen = null

    const reset = () => {
      if (!screen) return
      screen.style.transition = 'none'
      screen.style.transform = ''
      screen.style.willChange = ''
      root.classList.remove('is-swiping-back')
      root.style.removeProperty('--swipe-progress')
      screen = null
    }

    const onStart = (e) => {
      if (e.touches.length !== 1 || screen || root.classList.contains('is-pulling-close')) return
      const touch = e.touches[0]
      if (touch.clientX > EDGE || !canGoBackInTab()) return
      start = { x: touch.clientX, y: touch.clientY }
      last = { x: touch.clientX, t: e.timeStamp }
      horizontal = null
      dx = 0
      velocity = 0
    }

    const onMove = (e) => {
      if (!start) return
      const touch = e.touches[0]
      const mx = touch.clientX - start.x
      const my = touch.clientY - start.y
      if (horizontal === null) {
        if (Math.abs(mx) < LOCK_DISTANCE && Math.abs(my) < LOCK_DISTANCE) return
        horizontal = mx > 0 && Math.abs(mx) > Math.abs(my)
        if (!horizontal) { start = null; return }
        screen = document.querySelector('.main-content')
        if (!screen) { start = null; return }
        screen.style.transition = 'none'
        screen.style.willChange = 'transform'
        root.classList.add('is-swiping-back')
      }
      e.preventDefault() // keep the page from scrolling while swiping
      dx = Math.max(0, mx)
      velocity = (touch.clientX - last.x) / Math.max(1, e.timeStamp - last.t)
      last = { x: touch.clientX, t: e.timeStamp }
      screen.style.transform = `translateX(${dx}px)`
      root.style.setProperty('--swipe-progress', String(Math.min(1, dx / window.innerWidth)))
    }

    const onEnd = () => {
      if (!start) return
      start = null
      if (!horizontal || !screen) return
      const width = window.innerWidth
      // Past a third of the screen, or a quick flick that has actually moved.
      const commit = dx > width / 3 || (velocity > 0.6 && dx > 40)
      screen.style.transition = `transform ${DURATION}ms cubic-bezier(0.2, 0.8, 0.2, 1)`
      screen.style.transform = `translateX(${commit ? width : 0}px)`
      root.style.setProperty('--swipe-progress', commit ? '1' : '0')
      setTimeout(() => {
        if (commit) {
          Haptics.impact({ style: ImpactStyle.Light }).catch(() => {})
          goBackInTab(navigate)
          // Let the previous screen render before putting the container back.
          requestAnimationFrame(() => requestAnimationFrame(reset))
        } else {
          reset()
        }
      }, DURATION)
    }

    document.addEventListener('touchstart', onStart, { passive: true })
    document.addEventListener('touchmove', onMove, { passive: false })
    document.addEventListener('touchend', onEnd)
    document.addEventListener('touchcancel', onEnd)
    return () => {
      document.removeEventListener('touchstart', onStart)
      document.removeEventListener('touchmove', onMove)
      document.removeEventListener('touchend', onEnd)
      document.removeEventListener('touchcancel', onEnd)
      reset()
    }
  }, [navigate])

  return null
}
