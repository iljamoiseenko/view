import { useState, useMemo, useEffect } from 'react'
import { useApp } from '../../context/AppContext'
import { useLanguage } from '../../context/LanguageContext'
import PlaceCard from '../../components/PlaceCard/PlaceCard'
import EventCard from '../../components/EventCard/EventCard'
import TodayStrip from '../../components/TodayStrip/TodayStrip'
import BannerSlider from '../../components/BannerSlider/BannerSlider'
import { shufflePlaces, useVisitSeed } from '../../utils/shufflePlaces'
import HeaderSnow, { isSnowSeason } from '../../components/HeaderSnow/HeaderSnow'
import Pagination from '../../components/Pagination/Pagination'
import { isAllDay, isEventUpcoming } from '../../utils/eventTime'
import { kyivDateString } from '../../utils/kyivDate'
import { isAppShell } from '../../native/platform'
import './HomePage.css'

const PLACES_PER_PAGE = 16
const EVENTS_PER_PAGE = 8

const TYPE_FILTER_VALUES = ['all', 'restaurant', 'bar', 'coffee', 'pub', 'lounge', 'theater', 'exhibition']
const EVENT_DATE_FILTER_VALUES = ['all', 'today', 'tomorrow', 'week']
const EVENT_TYPE_VALUES = ['live_music', 'dj', 'jazz', 'wine', 'beer', 'master_class', 'theme_night', 'cocktail', 'cultural_event', 'anniversary', 'quiz', 'standup', 'theater_show', 'market', 'gastro_event', 'movie_night', 'special', 'board_games', 'other']

const TODAY    = kyivDateString()
const TOMORROW = kyivDateString(new Date(Date.now() + 86_400_000))
const WEEK_END = kyivDateString(new Date(Date.now() + 7 * 86_400_000))

function isHappeningNow(time) {
  if (!time) return false
  if (isAllDay(time)) return true
  const now = new Date()
  const [h, m] = time.split(':').map(Number)
  const evMin  = h * 60 + m
  const nowMin = now.getHours() * 60 + now.getMinutes()
  return evMin <= nowMin && nowMin <= evMin + 180
}

export default function HomePage() {
  const { filteredPlaces: cityPlaces, cityEvents: events, cityBanners: banners } = useApp()
  const { t } = useLanguage()
  const seed = useVisitSeed()
  const filteredPlaces = useMemo(() => shufflePlaces(cityPlaces, seed), [cityPlaces, seed])
  const tickerFull = [...t('home.ticker'), ...t('home.ticker')]

  const [activeTab, setActiveTab] = useState('venues')
  const [filterModalOpen, setFilterModalOpen] = useState(false)

  // ── Venues tab state ──────────────────────────────
  const [typeFilter,  setTypeFilter]  = useState('all')
  const [quickFilter, setQuickFilter] = useState('all')
  const [search,      setSearch]      = useState('')
  const [placePage,   setPlacePage]   = useState(1)

  // ── Events tab state ──────────────────────────────
  const [evDate,     setEvDate]     = useState('all')
  const [evType,     setEvType]     = useState('all')
  const [eventPage,  setEventPage]  = useState(1)

  // Reset page when filters change
  useEffect(() => { setPlacePage(1) }, [typeFilter, quickFilter, search])
  useEffect(() => { setEventPage(1) }, [evDate, evType])
  useEffect(() => { setPlacePage(1); setEventPage(1) }, [activeTab])

  // Places with events today / now — for quick filters
  const placesWithToday = useMemo(() => {
    const s = new Set()
    events.filter(e => e.date === TODAY).forEach(e => s.add(e.placeId))
    return s
  }, [events])

  const placesWithNow = useMemo(() => {
    const s = new Set()
    events.filter(e => e.date === TODAY && isHappeningNow(e.time)).forEach(e => s.add(e.placeId))
    return s
  }, [events])

  // Per-place event counts for PlaceCard badges (computed once, not per card)
  const todayCountByPlace = useMemo(() => {
    const m = {}
    events.filter(e => e.date === TODAY).forEach(e => { m[e.placeId] = (m[e.placeId] || 0) + 1 })
    return m
  }, [events])

  // Filtered venues (full list)
  const allFilteredPlaces = useMemo(() => {
    let r = filteredPlaces
    if (typeFilter  !== 'all')     r = r.filter(p => p.type === typeFilter)
    if (quickFilter === 'today')   r = r.filter(p => placesWithToday.has(p.id))
    if (quickFilter === 'now')     r = r.filter(p => placesWithNow.has(p.id))
    if (search.trim()) {
      const q = search.toLowerCase()
      r = r.filter(p =>
        p.name.toLowerCase().includes(q) ||
        p.cuisine?.toLowerCase().includes(q) ||
        p.address?.toLowerCase().includes(q)
      )
    }
    return r
  }, [filteredPlaces, typeFilter, quickFilter, search, placesWithToday, placesWithNow])

  // Paginated venues
  const displayedPlaces = useMemo(() => {
    const start = (placePage - 1) * PLACES_PER_PAGE
    return allFilteredPlaces.slice(start, start + PLACES_PER_PAGE)
  }, [allFilteredPlaces, placePage])

  // Filtered events (full list) — isEventUpcoming keeps a multi-day event
  // around for the whole list until its last day is over, not just the day
  // it started.
  const allFilteredEvents = useMemo(() => {
    let r = events.filter(e => isEventUpcoming(e, TODAY))
    if (evDate === 'today')    r = r.filter(e => e.date === TODAY)
    if (evDate === 'tomorrow') r = r.filter(e => e.date === TOMORROW)
    if (evDate === 'week')     r = r.filter(e => e.date <= WEEK_END)
    if (evType !== 'all')      r = r.filter(e => e.type === evType)
    return r.sort((a, b) => a.date.localeCompare(b.date) || (a.time || '').localeCompare(b.time || ''))
  }, [events, evDate, evType])

  // Paginated events
  const displayedEvents = useMemo(() => {
    const start = (eventPage - 1) * EVENTS_PER_PAGE
    return allFilteredEvents.slice(start, start + EVENTS_PER_PAGE)
  }, [allFilteredEvents, eventPage])

  const scrollToListing = () => {
    document.querySelector('.home__listing')?.scrollIntoView({ behavior: 'smooth', block: 'start' })
  }

  const handlePageChange = (setter) => (page) => {
    setter(page)
    scrollToListing()
  }

  const resetVenues = () => { setTypeFilter('all'); setQuickFilter('all'); setSearch('') }
  const resetEvents = () => { setEvDate('all'); setEvType('all') }
  const hasVenueFilters = typeFilter !== 'all' || quickFilter !== 'all' || search
  const hasEventFilters = evDate !== 'all' || evType !== 'all'

  // Shared between the inline desktop filter row and the mobile filter popup.
  const renderQuickFilters = () => (
    <div className="home__quick">
      <button
        className={`home__quick-btn ${quickFilter === 'now' ? 'active' : ''}`}
        onClick={() => setQuickFilter(q => q === 'now' ? 'all' : 'now')}
      >
        <span className="home__live-dot" />
        {t('home.quickNow')}
      </button>
      <button
        className={`home__quick-btn ${quickFilter === 'today' ? 'active' : ''}`}
        onClick={() => setQuickFilter(q => q === 'today' ? 'all' : 'today')}
      >
        {t('home.quickToday')}
      </button>
    </div>
  )

  const renderTypeFilters = () => (
    <>
      {TYPE_FILTER_VALUES.map(v => (
        <button
          key={v}
          className={`home__filter-btn ${typeFilter === v ? 'active' : ''}`}
          onClick={() => setTypeFilter(v)}
        >
          {t(`home.typeFilter.${v}`)}
        </button>
      ))}
    </>
  )

  const renderDateFilters = () => (
    <>
      {EVENT_DATE_FILTER_VALUES.map(v => (
        <button
          key={v}
          className={`home__filter-btn ${evDate === v ? 'active' : ''}`}
          onClick={() => setEvDate(v)}
        >
          {t(`home.dateFilter.${v}`)}
        </button>
      ))}
    </>
  )

  const renderEventTypeFilters = () => (
    <>
      <button
        className={`home__filter-btn ${evType === 'all' ? 'active' : ''}`}
        onClick={() => setEvType('all')}
      >
        {t('home.eventTypeAll')}
      </button>
      {EVENT_TYPE_VALUES.map(val => (
        <button
          key={val}
          className={`home__filter-btn ${evType === val ? 'active' : ''}`}
          onClick={() => setEvType(val)}
        >
          {t(`eventTypes.${val}`)}
        </button>
      ))}
    </>
  )

  return (
    <div className="home">

      {/* ── Hero ── */}
      <section className="home__hero">
        {isSnowSeason() && <HeaderSnow color="rgba(255, 255, 255, 0.5)" />}
        <div className="home__ticker" aria-hidden="true">
          <div className="home__ticker-track">
            {tickerFull.map((item, i) => (
              <span key={i} className="home__ticker-item">
                {item} <span className="home__ticker-sep">—</span>
              </span>
            ))}
          </div>
        </div>
        <div className="container home__hero-inner">
          <div className="home__hero-left">
            <h1 className="home__hero-title">
              {t('home.heroLine1')}<br/>{t('home.heroLine2')}<br/>{t('home.heroLine3')}
            </h1>
            <p className="home__hero-sub">{t('home.heroSub')}</p>
          </div>
        </div>
      </section>

      {/* ── Banner Slider ── */}
      <BannerSlider banners={banners} />

      {/* ── Today strip ── */}
      <TodayStrip />

      {/* ── Listing ── */}
      <div className="home__listing">
        <div className="container">

          {/* Section tabs */}
          <div className="home__section-tabs">
            <button
              className={`home__section-tab ${activeTab === 'venues' ? 'active' : ''}`}
              onClick={() => setActiveTab('venues')}
            >
              {t('home.tabVenues')}
              <span className="home__section-tab__count">{filteredPlaces.length}</span>
            </button>
            <button
              className={`home__section-tab ${activeTab === 'events' ? 'active' : ''}`}
              onClick={() => setActiveTab('events')}
            >
              {t('home.tabEvents')}
              <span className="home__section-tab__count">{events.filter(e => isEventUpcoming(e, TODAY)).length}</span>
            </button>
          </div>

          {/* ── VENUES tab ── */}
          {activeTab === 'venues' && (
            <>
              <div className="home__filters">
                <div className="home__filter-group">
                  {renderQuickFilters()}
                  <div className="home__filter-divider" />
                  {renderTypeFilters()}
                </div>
                <button
                  type="button"
                  className={`home__filter-icon-btn ${hasVenueFilters ? 'has-active' : ''}`}
                  onClick={() => setFilterModalOpen(true)}
                >
                  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
                    <line x1="4" y1="6" x2="20" y2="6"/>
                    <circle cx="9" cy="6" r="2" fill="var(--bg)"/>
                    <line x1="4" y1="12" x2="20" y2="12"/>
                    <circle cx="16" cy="12" r="2" fill="var(--bg)"/>
                    <line x1="4" y1="18" x2="20" y2="18"/>
                    <circle cx="11" cy="18" r="2" fill="var(--bg)"/>
                  </svg>
                  {t('home.filtersTitle')}
                  {hasVenueFilters && <span className="home__filter-icon-btn__dot" />}
                </button>
                {/* In the app search has its own tab. */}
                {(!isAppShell || hasVenueFilters) && <div className="home__filter-right">
                  {!isAppShell && <div className="home__search">
                    <svg className="home__search-icon" width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
                      <circle cx="11" cy="11" r="8"/><path d="m21 21-4.35-4.35"/>
                    </svg>
                    <input
                      className="home__search-input"
                      type="text"
                      placeholder={t('home.searchPlaceholder')}
                      value={search}
                      onChange={e => setSearch(e.target.value)}
                    />
                    {search && <button className="home__search-clear" onClick={() => setSearch('')}>✕</button>}
                  </div>}
                  {hasVenueFilters && (
                    <button className="home__reset" onClick={resetVenues}>{t('common.reset')}</button>
                  )}
                </div>}
              </div>

              {allFilteredPlaces.length > 0 ? (
                <>
                  <div className="home__grid">
                    {displayedPlaces.map(place => (
                      <PlaceCard
                        key={place.id}
                        place={place}
                        todayEventCount={todayCountByPlace[place.id] || 0}
                        hasNow={placesWithNow.has(place.id)}
                      />
                    ))}
                  </div>
                  <Pagination
                    total={allFilteredPlaces.length}
                    page={placePage}
                    perPage={PLACES_PER_PAGE}
                    onChange={handlePageChange(setPlacePage)}
                  />
                </>
              ) : (
                <div className="empty-state">
                  <span className="empty-state__icon">🔍</span>
                  <h3>{t('home.noVenuesTitle')}</h3>
                  <p>{t('home.noVenuesText')}</p>
                  <button className="btn btn-dark" onClick={resetVenues}>{t('common.showAll')}</button>
                </div>
              )}
            </>
          )}

          {/* ── EVENTS tab ── */}
          {activeTab === 'events' && (
            <>
              <div className="home__filters">
                <div className="home__filter-group">
                  {renderDateFilters()}
                  <div className="home__filter-divider" />
                  {renderEventTypeFilters()}
                </div>
                <button
                  type="button"
                  className={`home__filter-icon-btn ${hasEventFilters ? 'has-active' : ''}`}
                  onClick={() => setFilterModalOpen(true)}
                >
                  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
                    <line x1="4" y1="6" x2="20" y2="6"/>
                    <circle cx="9" cy="6" r="2" fill="var(--bg)"/>
                    <line x1="4" y1="12" x2="20" y2="12"/>
                    <circle cx="16" cy="12" r="2" fill="var(--bg)"/>
                    <line x1="4" y1="18" x2="20" y2="18"/>
                    <circle cx="11" cy="18" r="2" fill="var(--bg)"/>
                  </svg>
                  {t('home.filtersTitle')}
                  {hasEventFilters && <span className="home__filter-icon-btn__dot" />}
                </button>
                <div className="home__filter-right">
                  <span className="home__count">
                    {t('home.countEvents', allFilteredEvents.length)}
                  </span>
                  {hasEventFilters && (
                    <button className="home__reset" onClick={resetEvents}>{t('common.reset')}</button>
                  )}
                </div>
              </div>

              {allFilteredEvents.length > 0 ? (
                <>
                  <div className="home__events-grid">
                    {displayedEvents.map(e => <EventCard key={e.id} event={e} />)}
                  </div>
                  <Pagination
                    total={allFilteredEvents.length}
                    page={eventPage}
                    perPage={EVENTS_PER_PAGE}
                    onChange={handlePageChange(setEventPage)}
                  />
                </>
              ) : (
                <div className="empty-state">
                  <span className="empty-state__icon">🎵</span>
                  <h3>{t('home.noEventsTitle')}</h3>
                  <p>{t('home.noEventsText')}</p>
                  <button className="btn btn-dark" onClick={resetEvents}>{t('common.showAll')}</button>
                </div>
              )}
            </>
          )}

        </div>
      </div>

      {/* ── Mobile filter popup ── */}
      {filterModalOpen && (
        <div className="home__filter-modal-overlay" onClick={() => setFilterModalOpen(false)}>
          <div className="home__filter-modal" onClick={e => e.stopPropagation()}>
            <div className="home__filter-modal__head">
              <h3>{t('home.filtersTitle')}</h3>
              <button className="home__filter-modal__close" onClick={() => setFilterModalOpen(false)}>✕</button>
            </div>
            <div className="home__filter-modal__body">
              {activeTab === 'venues' ? (
                <>
                  {renderQuickFilters()}
                  <div className="home__filter-modal__group">{renderTypeFilters()}</div>
                </>
              ) : (
                <>
                  <div className="home__filter-modal__group">{renderDateFilters()}</div>
                  <div className="home__filter-modal__group">{renderEventTypeFilters()}</div>
                </>
              )}
            </div>
            <div className="home__filter-modal__foot">
              <button type="button" className="btn btn-dark" onClick={() => setFilterModalOpen(false)}>
                {t('common.apply')}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
