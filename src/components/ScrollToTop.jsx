import { useEffect } from 'react'
import { useLocation } from 'react-router-dom'
import { takePendingScroll } from '../native/tabNav'

export default function ScrollToTop() {
  const { pathname } = useLocation()
  useEffect(() => {
    // In the iOS app, going back to a screen (or to another tab) restores
    // where it was scrolled; otherwise every new screen starts at the top.
    const top = takePendingScroll() ?? 0
    // 'instant' overrides the global `scroll-behavior: smooth` — a smooth scroll
    // started here gets cut off while the new page lays out (in the iOS app that
    // left detail pages opened scrolled to the bottom).
    window.scrollTo({ top, left: 0, behavior: 'instant' })
    // A restored list may still be laying out on this frame — apply it again.
    if (top) requestAnimationFrame(() => window.scrollTo({ top, left: 0, behavior: 'instant' }))
  }, [pathname])
  return null
}
