import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { App as CapApp } from '@capacitor/app'
import { useAuth } from '../../context/AuthContext'
import { useLanguage } from '../../context/LanguageContext'
import { api } from '../../api/client'
import { isAppShell, isNative } from '../../native/platform'
import FeedbackModal from '../../components/Footer/FeedbackModal'
import { Row } from '../AccountPage/AccountPage'
import '../AccountPage/AccountPage.css'
import './SettingsPage.css'

// Account tab → "Налаштування": the secondary things that used to crowd the
// account screen — language, feedback, about / legal pages, deleting the
// account — grouped the way iOS Settings screens are.
export default function SettingsPage() {
  const { currentUser, logout } = useAuth()
  const { lang, setLang, t } = useLanguage()
  const navigate = useNavigate()
  const [feedbackOpen, setFeedbackOpen] = useState(false)
  const [version, setVersion] = useState('')
  const [deleting, setDeleting] = useState(false)

  useEffect(() => {
    if (!isNative) return
    CapApp.getInfo().then(info => setVersion(`${info.version} (${info.build})`)).catch(() => {})
  }, [])

  // Required by the App Store for apps with sign-up; still behind a confirm.
  const handleDelete = async () => {
    if (!window.confirm(t('deleteAccount.confirm'))) return
    setDeleting(true)
    try {
      await api.delete('/auth/me')
      logout()
      navigate('/account', { replace: true })
    } catch (err) {
      alert(err.message || t('deleteAccount.error'))
      setDeleting(false)
    }
  }

  return (
    <div className="acc-page">
      <div className="container acc-inner">
        <h1 className="acc-title">{t('settings.title')}</h1>

        <p className="set-caption">{t('settings.general')}</p>
        <div className="acc-group">
          <Row
            onClick={() => setLang(lang === 'uk' ? 'en' : 'uk')}
            label={t('account.language')}
            value={lang === 'uk' ? 'Українська' : 'English'}
          />
          <Row onClick={() => setFeedbackOpen(true)} label={t('settings.feedback')} />
        </div>

        <p className="set-caption">{t('settings.about')}</p>
        <div className="acc-group">
          <Row to="/about" label={t('header.about')} />
          <Row href="https://www.instagram.com/theview_events/" label="Instagram" />
          <Row to="/contacts" label={t('footer.contacts')} />
        </div>

        <p className="set-caption">{t('settings.legal')}</p>
        <div className="acc-group">
          <Row to="/privacy" label={t('footer.privacy')} />
          {/* The public offer / refund policy describe website (WayForPay)
              payments — in the app purchases go through Apple. */}
          {!isAppShell && <Row to="/terms" label={t('footer.terms')} />}
          {!isAppShell && <Row to="/refund-policy" label={t('footer.refundPolicy')} />}
        </div>

        {currentUser && currentUser.role !== 'superadmin' && (
          <>
            <div className="acc-group">
              <Row onClick={deleting ? undefined : handleDelete} label={deleting ? '…' : t('settings.deleteAccount')} danger />
            </div>
            <p className="set-footnote">{t('settings.deleteHint')}</p>
          </>
        )}

        <div className="set-about">
          <span className="set-about__logo">VIEW</span>
          <span>{version ? t('settings.version', version) : ''}</span>
          <span>© 2026 View</span>
        </div>
      </div>

      {feedbackOpen && <FeedbackModal onClose={() => setFeedbackOpen(false)} />}
    </div>
  )
}
