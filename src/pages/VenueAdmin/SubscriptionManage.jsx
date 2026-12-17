import { useCallback, useEffect, useState } from 'react'
import { useAuth } from '../../context/AuthContext'
import { useLanguage } from '../../context/LanguageContext'
import { api } from '../../api/client'
import { appleWillRenew, openAppleSubscriptions } from '../../native/iap'
import './SubscriptionManage.css'

// iOS app: the current paid plan and its cancellation. A plan bought through
// Apple is cancelled in Apple's own sheet (apps can't do it themselves); one
// paid on the website (WayForPay) is cancelled right here. Either way access
// stays until the end of the paid period.
export default function SubscriptionManage() {
  const { currentUser, refreshCurrentUser } = useAuth()
  const { t, lang } = useLanguage()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  // What StoreKit says right now: it knows about a cancellation before
  // Apple's notification reaches our server. null = ask the server instead.
  const [storeRenews, setStoreRenews] = useState(null)

  const active = currentUser?.subscriptionStatus === 'active'
  const source = currentUser?.subscriptionSource
  const viaApple = source === 'apple'

  const checkStore = useCallback(async () => {
    setStoreRenews(viaApple ? await appleWillRenew() : null)
  }, [viaApple])

  useEffect(() => { checkStore() }, [checkStore, currentUser?.subscriptionRenewsAt])

  if (!active || !source) return null

  const renews = storeRenews ?? currentUser.subscriptionAutoRenew
  const until = currentUser.subscriptionRenewsAt
    ? new Date(currentUser.subscriptionRenewsAt).toLocaleDateString(lang === 'uk' ? 'uk-UA' : 'en-US', { day: '2-digit', month: '2-digit', year: 'numeric' })
    : null

  // Given by a superadmin: there is no payment behind it to cancel.
  if (source === 'admin') {
    return (
      <div className="sub-manage">
        <b className="sub-manage__plan">{t('appPlans.currentPlan', t(`subscriptionTiers.${currentUser.subscriptionTier}`))}</b>
        <span className="sub-manage__date">{until ? t('appPlans.givenUntil', until) : t('appPlans.givenForever')}</span>
      </div>
    )
  }

  const openApple = async () => {
    setBusy(true)
    setError('')
    try {
      await openAppleSubscriptions()
      await checkStore()
      await refreshCurrentUser().catch(() => {})
    } catch {
      setError(t('appPlans.manageError'))
    } finally {
      setBusy(false)
    }
  }

  const cancelWebsitePlan = async () => {
    if (!window.confirm(t('venueAdmin.cancelPlanConfirm'))) return
    setBusy(true)
    setError('')
    try {
      await api.post('/subscriptions/cancel', {})
      await refreshCurrentUser()
    } catch (err) {
      setError(err.message || t('venueAdmin.cancelPlanError'))
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="sub-manage">
      <b className="sub-manage__plan">{t('appPlans.currentPlan', t(`subscriptionTiers.${currentUser.subscriptionTier}`))}</b>
      {until && <span className="sub-manage__date">{t(renews ? 'venueAdmin.nextRenewalOn' : 'venueAdmin.activeUntilCancelled', until)}</span>}
      {renews && (
        <>
          <button type="button" className="sub-manage__btn sub-manage__btn--danger" disabled={busy} onClick={viaApple ? openApple : cancelWebsitePlan}>
            {t('venueAdmin.cancelPlanBtn')}
          </button>
          <small>{t(viaApple ? 'appPlans.cancelHintApple' : 'appPlans.cancelHint')}</small>
        </>
      )}
      {!renews && viaApple && (
        <button type="button" className="sub-manage__btn" disabled={busy} onClick={openApple}>{t('appPlans.resume')}</button>
      )}
      {error && <p className="sub-manage__error">{error}</p>}
    </div>
  )
}
