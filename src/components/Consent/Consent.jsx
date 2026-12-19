import { Link } from 'react-router-dom'
import { useLanguage } from '../../context/LanguageContext'
import './Consent.css'

// "By signing up you agree to…" under every way to create an account.
export default function Consent({ className = '' }) {
  const { t } = useLanguage()
  return (
    <p className={`consent ${className}`}>
      {t('consent.before')} <Link to="/rules">{t('consent.rules')}</Link> {t('consent.and')} <Link to="/privacy">{t('consent.privacy')}</Link>.
    </p>
  )
}
