import { useEffect, useState } from 'react'
import { useLocation, useNavigate, useNavigationType } from 'react-router-dom'
import { Haptics, ImpactStyle } from '@capacitor/haptics'
import { useLanguage } from '../../context/LanguageContext'
import { TABS, getCurrentTab, pressTab, recordLocation, subscribe } from '../../native/tabNav'
import { onReminderTap } from '../../native/reminders'
import { onPushTap } from '../../native/push'
import './TabBar.css'

// Bottom tab bar of the iOS app (rendered only in the app shell, see App.jsx).
// Which tab is active and what each tab remembers lives in native/tabNav.js.

const icons = {
  home: (active) => (
    <svg viewBox="0 0 24 24" fill={active ? 'currentColor' : 'none'} stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round">
      <path d="M3.5 10.2 12 3.5l8.5 6.7V19a1.5 1.5 0 0 1-1.5 1.5h-4.2v-6h-5.6v6H5A1.5 1.5 0 0 1 3.5 19z" />
    </svg>
  ),
  events: (active) => (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
      <rect x="3.5" y="5" width="17" height="15.5" rx="2.5" fill={active ? 'currentColor' : 'none'} />
      <path d="M8 3v4M16 3v4" />
      <path d="M3.5 10h17" stroke={active ? 'var(--bg)' : 'currentColor'} />
    </svg>
  ),
  // Collections: a card with a bookmark ribbon, stacked on another card.
  collections: (active) => (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
      <path d="M7 3.5h11a2 2 0 0 1 2 2V17" />
      <rect x="4" y="6.5" width="13" height="14" rx="2" fill={active ? 'currentColor' : 'none'} />
      <path d="M8 6.5v6l2.5-1.6 2.5 1.6v-6" stroke={active ? 'var(--bg)' : 'currentColor'} />
    </svg>
  ),
  search: (active) => (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={active ? 2.8 : 1.8} strokeLinecap="round">
      <circle cx="10.8" cy="10.8" r="6.8" /><path d="m20.5 20.5-4.8-4.8" />
    </svg>
  ),
  account: (active) => (
    <svg viewBox="0 0 24 24" fill={active ? 'currentColor' : 'none'} stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round">
      <circle cx="12" cy="8" r="4" />
      <path d="M4 20.5c.6-3.9 3.9-6.5 8-6.5s7.4 2.6 8 6.5z" />
    </svg>
  ),
}

export default function TabBar() {
  const { t } = useLanguage()
  const location = useLocation()
  const navigationType = useNavigationType()
  const navigate = useNavigate()
  const [current, setCurrent] = useState(getCurrentTab)

  useEffect(() => subscribe(() => setCurrent(getCurrentTab())), [])

  // Tapping an event reminder notification opens that event.
  useEffect(() => onReminderTap(path => navigate(path)), [navigate])
  useEffect(() => onPushTap(path => navigate(path)), [navigate])

  useEffect(() => {
    recordLocation(location.pathname + location.search, location.pathname, navigationType)
  }, [location.pathname, location.search, navigationType])

  const handlePress = (key) => {
    Haptics.impact({ style: ImpactStyle.Light }).catch(() => {})
    // Search pressed again: start typing.
    if (key === 'search' && location.pathname === '/search') document.getElementById('search-input')?.focus({ preventScroll: true })
    pressTab(key, navigate)
  }

  return (
    <nav className="tabbar" aria-label="Main">
      {TABS.map(({ key }) => {
        const active = key === current
        return (
          <button
            key={key}
            type="button"
            className={`tabbar__item ${active ? 'active' : ''}`}
            aria-current={active ? 'page' : undefined}
            onClick={() => handlePress(key)}
          >
            {icons[key](active)}
            <span>{t(`tabs.${key}`)}</span>
          </button>
        )
      })}
    </nav>
  )
}
