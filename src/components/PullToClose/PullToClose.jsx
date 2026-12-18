import { useEffect } from 'react'
import { useNavigate } from 'react-router-dom'
import { Haptics, ImpactStyle } from '@capacitor/haptics'
import { goBackInTab } from '../../native/tabNav'
import './PullToClose.css'

// App, event and place pages: pull the page down from its very top and let go
// to close it. The page turns into a card that follows the finger; a short
// pull springs back. Same "back" as the round button (native/tabNav.js).

const EDGE = 24            // the left edge belongs to SwipeBack
const START_DISTANCE = 8   // px before the page starts to move
const CLOSE_DISTANCE = 120 // px of pull after which letting go closes the page
const DURATION = 240

export default function PullToClose() {
  const navigate = useNavigate()

  useEffect(() => {
    const root = document.documentElement
    let start = null   // finger position, while a pull is possible
    let pulling = null // null until the first move decides the direction
    let screen = null  // .main-content, once it moves
    let settling = false
    let dy = 0
    let velocity = 0
    let last = null
    let armed = false
    let timer = null

    const reset = () => {
      clearTimeout(timer)
      settling = false
      if (!screen) return
      screen.style.transition = ''
      screen.style.transform = ''
      screen.style.transformOrigin = ''
      root.classList.remove('is-pulling-close')
      root.style.removeProperty('--pull-progress')
      screen = null
    }

    const settle = (close) => {
      settling = true
      screen.style.transition = `transform ${DURATION}ms cubic-bezier(0.2, 0.8, 0.2, 1)`
      screen.style.transform = close ? `translateY(${window.innerHeight}px) scale(0.85)` : 'none'
      root.style.setProperty('--pull-progress', close ? '1' : '0')
      timer = setTimeout(() => {
        if (!close) { reset(); return }
        const closed = screen
        goBackInTab(navigate)
        // Let the previous screen render before putting the container back.
        requestAnimationFrame(() => requestAnimationFrame(() => {
          reset()
          closed.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 180 })
        }))
      }, DURATION)
    }

    const onStart = (e) => {
      if (settling) return
      if (e.touches.length !== 1) { // a second finger cancels the pull
        start = null
        if (screen) settle(false)
        return
      }
      const touch = e.touches[0]
      if (!root.classList.contains('is-detail') || root.classList.contains('is-swiping-back')) return
      if (window.scrollY > 0 || touch.clientX <= EDGE) return
      // Not from the floating buttons, nor from the full-screen photo viewer.
      if (!e.target.closest?.('.main-content') || e.target.closest('.lightbox')) return
      start = { x: touch.clientX, y: touch.clientY }
      last = { y: touch.clientY, t: e.timeStamp }
      pulling = null
      armed = false
      dy = 0
      velocity = 0
    }

    const onMove = (e) => {
      if (!start) return
      const touch = e.touches[0]
      const mx = touch.clientX - start.x
      const my = touch.clientY - start.y
      if (pulling === null) {
        if (!mx && !my) return
        // Decided on the very first move: once WebKit has started its own
        // scroll (the rubber band), it can no longer be prevented.
        pulling = my > Math.abs(mx) && e.cancelable
        if (!pulling) { start = null; return }
      }
      if (e.cancelable) e.preventDefault()
      if (!screen) {
        if (my < START_DISTANCE) return
        screen = document.querySelector('.main-content')
        if (!screen) { start = null; return }
        screen.style.transition = 'none'
        screen.style.transformOrigin = `${start.x}px ${start.y}px`
        root.classList.add('is-pulling-close')
      }
      dy = Math.max(0, my - START_DISTANCE)
      velocity = (touch.clientY - last.y) / Math.max(1, e.timeStamp - last.t)
      last = { y: touch.clientY, t: e.timeStamp }
      const progress = Math.min(1, dy / CLOSE_DISTANCE)
      screen.style.transform = `translateY(${dy * 0.75}px) scale(${1 - progress * 0.12})`
      root.style.setProperty('--pull-progress', String(progress))
      // A light tap tells the finger that letting go now closes the page.
      if (progress === 1 && !armed) Haptics.impact({ style: ImpactStyle.Light }).catch(() => {})
      armed = progress === 1
    }

    const onEnd = (e) => {
      if (!start) return
      start = null
      if (!screen) return
      if (e.cancelable) e.preventDefault() // no tap on whatever is under the finger
      const flick = velocity > 0.6 && dy > 40 && e.timeStamp - last.t < 80
      settle(e.type === 'touchend' && (armed || flick))
    }

    document.addEventListener('touchstart', onStart, { passive: true })
    document.addEventListener('touchmove', onMove, { passive: false })
    document.addEventListener('touchend', onEnd, { passive: false })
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
