import { useState } from 'react'
import { createPortal } from 'react-dom'
import { useAuth } from '../../context/AuthContext'
import { useLanguage } from '../../context/LanguageContext'
import { api } from '../../api/client'
import { openAppleSubscriptions } from '../../native/iap'
import './DeleteAccount.css'

// Deleting one's own account → { start, deleting, error, dialog }. Deleting
// can't stop an App Store subscription (only its owner can, at Apple), so
// somebody who has one is told that first and gets a way to cancel it.
export function useDeleteAccount(onDeleted) {
  const { currentUser, logout, refreshCurrentUser } = useAuth()
  const { t } = useLanguage()
  const [deleting, setDeleting] = useState(false)
  const [error, setError] = useState('')
  const [warning, setWarning] = useState(false)

  const remove = async () => {
    setWarning(false)
    setDeleting(true)
    setError('')
    try {
      await api.delete('/auth/me')
      logout()
      onDeleted()
    } catch (err) {
      setError(err.message || t('deleteAccount.error'))
      setDeleting(false)
    }
  }

  const start = () => {
    const billedByApple = currentUser?.subscriptionSource === 'apple' && currentUser.subscriptionStatus === 'active'
    if (billedByApple) setWarning(true)
    else if (window.confirm(t('deleteAccount.confirm'))) remove()
  }

  const dialog = warning && createPortal(
    <div className="delete-dialog" onClick={() => setWarning(false)}>
      <div className="delete-dialog__box" role="alertdialog" aria-modal="true" aria-labelledby="delete-title" aria-describedby="delete-text" onClick={e => e.stopPropagation()}>
        <h2 id="delete-title">{t('deleteAccount.appleTitle')}</h2>
        <p id="delete-text">{t('deleteAccount.appleText')}</p>
        <button type="button" className="btn btn-dark" onClick={async () => { await openAppleSubscriptions(); refreshCurrentUser().catch(() => {}) }}>{t('deleteAccount.appleManage')}</button>
        <button type="button" className="btn delete-account__btn" onClick={remove}>{t('deleteAccount.appleDelete')}</button>
        <button type="button" className="delete-dialog__cancel" onClick={() => setWarning(false)}>{t('common.cancel')}</button>
      </div>
    </div>,
    document.body,
  )

  return { start, deleting, error, dialog }
}
