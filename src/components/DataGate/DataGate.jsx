import { useEffect } from 'react'
import { useLocation } from 'react-router-dom'
import { useApp } from '../../context/AppContext'
import { useLanguage } from '../../context/LanguageContext'
import { isAppShell } from '../../native/platform'
import './DataGate.css'

const LISTS = /^\/(events|search|collections)?$/
const DETAILS = /^\/(place|event|curated|collections|invite)\/./

// Venues and events are loaded once for the whole site. Until they are here,
// their pages can't tell "still loading" or "no connection" from "not found".
export default function DataGate({ children }) {
  const { pathname } = useLocation()
  const { loading, loadFailed, reload } = useApp()
  const { t } = useLanguage()
  const needsData = LISTS.test(pathname) || DETAILS.test(pathname)

  useEffect(() => {
    if (!loadFailed) return
    const again = () => { if (document.visibilityState === 'visible') reload() }
    window.addEventListener('online', again)
    document.addEventListener('visibilitychange', again)
    return () => {
      window.removeEventListener('online', again)
      document.removeEventListener('visibilitychange', again)
    }
  }, [loadFailed, reload])

  if (needsData && loadFailed) {
    return (
      <div className="data-gate" role="alert">
        <h1>{t('common.offlineTitle')}</h1>
        <p>{t('common.offlineText')}</p>
        <button type="button" className="btn btn-dark" onClick={reload}>{t('plans.retry')}</button>
      </div>
    )
  }
  // On the website the lists have a header worth showing right away.
  if (loading && (DETAILS.test(pathname) || (isAppShell && needsData))) {
    return <div className="data-gate" role="status" aria-label={t('plans.sending')}><span className="data-gate__spinner" /></div>
  }
  return children
}
