import { useNavigate } from 'react-router-dom'
import { useLanguage } from '../../context/LanguageContext'
import { useDeleteAccount } from './useDeleteAccount'
import './DeleteAccount.css'

// Self-service account deletion — the App Store requires it for any app with sign-up.
export default function DeleteAccount() {
  const { t } = useLanguage()
  const navigate = useNavigate()
  const { start, deleting, error, dialog } = useDeleteAccount(() => navigate('/'))

  return (
    <div className="delete-account">
      <p className="delete-account__title">{t('deleteAccount.title')}</p>
      <p className="delete-account__text">{t('deleteAccount.text')}</p>
      <button type="button" className="btn delete-account__btn" disabled={deleting} onClick={start}>
        {deleting ? '…' : t('deleteAccount.btn')}
      </button>
      {error && <p className="delete-account__error">{error}</p>}
      {dialog}
    </div>
  )
}
