import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { Haptics, ImpactStyle } from '@capacitor/haptics'
import { useLanguage } from '../../context/LanguageContext'
import FavoriteButton from '../../components/FavoriteButton/FavoriteButton'
import ShareButton from '../../components/ShareButton/ShareButton'
import { setStatusBarText } from '../../native/bootstrap'
import { formatEventTimeRange } from '../../utils/eventTime'
import { eventPriceLabel, isEventFreeDisplay } from '../../utils/eventPrice'
import { getEventTypeLabel } from '../../utils/eventType'
import './EventReels.css'

// Reels / TikTok-style events feed (Events tab of the iOS app, "Стрічка" mode):
// one full-screen poster per screen, swipe up/down to move between events.
// Scrolling and snapping are native CSS scroll-snap, so the motion is the
// system's own. The position survives opening an event and coming back.

const INDEX_KEY = 'view_reels_index'

function Slide({ event, place, dayLabel }) {
  const { t } = useLanguage()
  const [expanded, setExpanded] = useState(false)
  const [clamped, setClamped] = useState(false)
  const descRef = useRef(null)

  // Show "ще" only when the description is actually cut off.
  useEffect(() => {
    const el = descRef.current
    if (el) setClamped(el.scrollHeight > el.clientHeight + 1)
  }, [event.description])

  return (
    <section className="reel" data-id={event.id}>
      {event.image && <img src={event.image} alt="" aria-hidden="true" className="reel__bg" />}
      {event.image
        ? <img src={event.image} alt={event.title} className="reel__poster" loading="lazy" />
        : <div className="reel__poster reel__poster--empty" />}

      <div className="reel__actions">
        <FavoriteButton type="event" id={event.id} className="reel__btn" />
        <ShareButton icon className="reel__btn" title={event.title} text={event.title} path={`/event/${event.id}`} />
        <Link to={`/event/${event.id}`} className="reel__btn" aria-label={t('events.reelOpen')}>
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
            <path d="M7 17 17 7M9 7h8v8" />
          </svg>
        </Link>
      </div>

      <div className={`reel__info ${expanded ? 'reel__info--open' : ''}`}>
        <div className="reel__tags">
          <span className="reel__badge">{dayLabel} · {formatEventTimeRange(event, t)}</span>
          <span className={`reel__price ${isEventFreeDisplay(event) ? 'free' : ''}`}>{eventPriceLabel(event, t)}</span>
        </div>
        <Link to={`/event/${event.id}`} className="reel__title">{event.title}</Link>
        <span className="reel__meta">
          {getEventTypeLabel(event, t)}{(place || event.address) ? ` · ${place?.name || event.address}` : ''}
        </span>
        {event.description && (
          <div className="reel__desc-wrap">
            <p ref={descRef} className={`reel__desc ${expanded ? '' : 'reel__desc--clamped'}`}>{event.description}</p>
            {(clamped || expanded) && (
              <button type="button" className="reel__more" onClick={() => setExpanded(v => !v)}>
                {expanded ? t('events.reelLess') : t('events.reelMore')}
              </button>
            )}
          </div>
        )}
      </div>
    </section>
  )
}

export default function EventReels({ events, placeById, dayLabel, onClose }) {
  const { t } = useLanguage()
  const scrollerRef = useRef(null)
  const [index, setIndex] = useState(0)

  // Full-screen and dark: light status bar text, page underneath frozen.
  useEffect(() => {
    const root = document.documentElement
    root.classList.add('is-reels')
    setStatusBarText('light')
    return () => {
      root.classList.remove('is-reels')
      setStatusBarText('auto')
    }
  }, [])

  // Return to the event that was on screen before opening it.
  useEffect(() => {
    const scroller = scrollerRef.current
    let saved = 0
    try { saved = Number(sessionStorage.getItem(INDEX_KEY)) || 0 } catch { /* private mode */ }
    if (scroller && saved > 0 && saved < events.length) {
      scroller.scrollTop = saved * scroller.clientHeight
      setIndex(saved)
    }
  }, [])

  const handleScroll = () => {
    const scroller = scrollerRef.current
    const next = Math.round(scroller.scrollTop / scroller.clientHeight)
    if (next !== index) {
      setIndex(next)
      Haptics.impact({ style: ImpactStyle.Light }).catch(() => {})
      try { sessionStorage.setItem(INDEX_KEY, String(next)) } catch { /* private mode */ }
    }
  }

  return (
    <div className="reels">
      <div className="reels__top">
        <button type="button" className="reels__close" onClick={onClose} aria-label={t('events.viewList')}>
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round">
            <path d="M4 6h16M4 12h16M4 18h16" />
          </svg>
          {t('events.viewList')}
        </button>
        {events.length > 0 && <span className="reels__counter">{index + 1} / {events.length}</span>}
      </div>

      <div className="reels__scroller" ref={scrollerRef} onScroll={handleScroll}>
        {events.length === 0 ? (
          <div className="reels__empty">
            <span>🎟️</span>
            <p>{t('events.emptyTitle')}</p>
          </div>
        ) : events.map(event => (
          <Slide key={event.id} event={event} place={placeById[event.placeId]} dayLabel={dayLabel(event)} />
        ))}
      </div>
    </div>
  )
}

export const resetReelsPosition = () => {
  try { sessionStorage.removeItem(INDEX_KEY) } catch { /* private mode */ }
}
