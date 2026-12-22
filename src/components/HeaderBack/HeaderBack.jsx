import { useEffect, useState } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import { useLanguage } from '../../context/LanguageContext'
import { TABS, canGoBackInTab, goBackInTab, subscribe } from '../../native/tabNav'
import './HeaderBack.css'

// Screens that already have a back button of their own.
const OWN_BACK = /^\/(add-event|venue\/tables|book\/|collections\/|curated\/)/

// "‹ Back" in the app's header, on every screen opened from a tab (profile,
// settings, saved…). Goes where the swipe from the left edge goes.
export default function HeaderBack() {
  const { t } = useLanguage()
  const { pathname, search } = useLocation()
  const navigate = useNavigate()
  const [canGoBack, setCanGoBack] = useState(canGoBackInTab)
  useEffect(() => subscribe(() => setCanGoBack(canGoBackInTab())), [])

  const venueSection = pathname === '/venue' && !['home', null].includes(new URLSearchParams(search).get('tab'))
  if (!canGoBack || TABS.some(tab => tab.root === pathname) || OWN_BACK.test(pathname) || venueSection) return null
  return (
    <button type="button" className="header-back" onClick={() => goBackInTab(navigate)}>
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="m15 5-7 7 7 7" /></svg>
      {t('common.back')}
    </button>
  )
}
