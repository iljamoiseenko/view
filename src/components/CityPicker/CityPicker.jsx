import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { useLocation } from 'react-router-dom'
import { Haptics, ImpactStyle } from '@capacitor/haptics'
import { useApp } from '../../context/AppContext'
import { useLanguage } from '../../context/LanguageContext'
import { isAppShell, isNative } from '../../native/platform'
import './CityPicker.css'

// The city in the header; a tap opens the list. Everything the visitor browses
// (venues, events, collections) follows this choice — see AppContext.
// In the app it's always there on the three browsing tabs; on the website it
// appears once there is more than one city to choose from.
const BROWSING = ['/', '/events', '/collections', '/search']

export default function CityPicker() {
  const { openCities, selectedCity, setSelectedCity, cityChosen, places, loading } = useApp()
  const { t, lang } = useLanguage()
  const { pathname } = useLocation()
  const [open, setOpen] = useState(false)
  const buttonRef = useRef(null)
  const sheetRef = useRef(null)
  const label = city => (lang === 'en' && city.nameEn) || city.name
  const current = openCities.find(c => c.name === selectedCity)
  const visible = !!current && BROWSING.includes(pathname) && (isAppShell || openCities.length > 1)

  // A new user of the app picks a city once there is a choice.
  const ask = isAppShell && !loading && !cityChosen && openCities.length > 1 && pathname === '/'
  useEffect(() => { if (ask) setOpen(true) }, [ask])
  useEffect(() => { setOpen(false) }, [pathname])

  useEffect(() => {
    if (!open) return
    sheetRef.current?.querySelector('[aria-checked="true"]')?.focus({ preventScroll: true })
    const onKey = (e) => { if (e.key === 'Escape') close(e) }
    document.addEventListener('keydown', onKey)
    document.documentElement.classList.add('is-picking-city')
    return () => {
      document.removeEventListener('keydown', onKey)
      document.documentElement.classList.remove('is-picking-city')
    }
  }, [open])

  if (!visible) return null

  // Closing without a choice keeps the city already shown, so it's not asked again.
  function close(e) {
    if (!cityChosen) setSelectedCity(selectedCity)
    finish(e)
  }
  // Keyboard users (Escape, or a click made with Enter) land back on the button;
  // after a tap that would only draw a focus ring around it.
  const finish = (e) => {
    setOpen(false)
    if (e.detail === 0 || e.type === 'keydown') buttonRef.current?.focus({ preventScroll: true })
  }
  const choose = (e, city) => {
    if (isNative) Haptics.impact({ style: ImpactStyle.Light }).catch(() => {})
    if (city.name !== selectedCity) window.scrollTo({ top: 0, behavior: 'instant' })
    setSelectedCity(city.name)
    finish(e)
  }

  return (
    <>
      <button type="button" ref={buttonRef} className="city-btn" onClick={() => setOpen(true)} aria-haspopup="dialog" aria-label={t('city.change', label(current))}>
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M12 21s-6.5-6-6.5-11a6.5 6.5 0 0 1 13 0c0 5-6.5 11-6.5 11z" /><circle cx="12" cy="10" r="2.2" />
        </svg>
        <span>{label(current)}</span>
        <svg className="city-btn__arrow" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="m6 9 6 6 6-6" /></svg>
      </button>

      {open && createPortal(
        <div className="city-overlay" onClick={close}>
          <div className="city-sheet" ref={sheetRef} role="dialog" aria-modal="true" aria-labelledby="city-title" onClick={e => e.stopPropagation()}>
            <div className="city-sheet__head">
              <h2 id="city-title">{t('city.title')}</h2>
              <button type="button" className="city-sheet__close" onClick={close} aria-label={t('common.close')}>
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18" /></svg>
              </button>
            </div>
            <div className="city-sheet__list" role="radiogroup" aria-labelledby="city-title">
              {openCities.map(city => (
                <button key={city.name} type="button" role="radio" aria-checked={city.name === selectedCity} className="city-row" onClick={e => choose(e, city)}>
                  <span>
                    <b>{label(city)}</b>
                    <small>{t('curated.placesCount', places.filter(p => p.published && p.city === city.name).length)}</small>
                  </span>
                  {city.name === selectedCity && (
                    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="m5 12.5 4.5 4.5L19 7.5" /></svg>
                  )}
                </button>
              ))}
            </div>
          </div>
        </div>,
        document.body,
      )}
    </>
  )
}
