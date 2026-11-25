import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { useNavigate } from 'react-router-dom'
import { useLanguage } from '../../context/LanguageContext'
import ShareButton from '../ShareButton/ShareButton'
import FavoriteButton from '../FavoriteButton/FavoriteButton'
import { setStatusBarText } from '../../native/bootstrap'
import { goBackInTab } from '../../native/tabNav'
import './AppDetailChrome.css'

// Chrome for event/place pages in the iOS app: the page's photo runs full-screen
// up under the status bar (the regular header is hidden, see .is-detail in
// native.css), with round back/share buttons floating over it. Once the photo
// (the element marked data-app-hero) scrolls away, a pink bar with the title
// fades in behind the buttons.
export default function AppDetailChrome({ title, sharePath, favorite }) {
  const { t } = useLanguage()
  const navigate = useNavigate()
  const barRef = useRef(null)
  const [overHero, setOverHero] = useState(true)

  useEffect(() => {
    const root = document.documentElement
    root.classList.add('is-detail')
    const update = () => {
      const hero = document.querySelector('[data-app-hero]')
      const barHeight = barRef.current?.offsetHeight ?? 0
      setOverHero(!hero || hero.getBoundingClientRect().bottom > barHeight)
    }
    update()
    window.addEventListener('scroll', update, { passive: true })
    window.addEventListener('resize', update)
    return () => {
      window.removeEventListener('scroll', update)
      window.removeEventListener('resize', update)
      root.classList.remove('is-detail')
      setStatusBarText('dark')
    }
  }, [])

  // White status bar text over the photo, dark on the pink bar.
  useEffect(() => {
    setStatusBarText(overHero ? 'light' : 'dark')
  }, [overHero])

  // Rendered into <body>, outside the page: the swipe-back gesture slides the
  // page with a transform, which would otherwise drag these fixed buttons along.
  return createPortal(
    <div className={`adc ${overHero ? '' : 'adc--bar'}`}>
      <div className="adc__bar" ref={barRef} aria-hidden={overHero}>
        <span className="adc__title">{title}</span>
      </div>
      <button type="button" className="adc__btn adc__btn--back" onClick={() => goBackInTab(navigate)} aria-label={t('common.back')}>
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round">
          <path d="m15 5-7 7 7 7" />
        </svg>
      </button>
      <div className="adc__actions">
        {favorite && <FavoriteButton type={favorite.type} id={favorite.id} className="adc__btn" />}
        {sharePath && <ShareButton icon className="adc__btn" title={title} text={title} path={sharePath} />}
      </div>
    </div>,
    document.body,
  )
}
