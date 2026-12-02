import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { useAuth } from '../../context/AuthContext'
import { useLanguage } from '../../context/LanguageContext'
import { SUBSCRIPTION_TIERS } from '../../data/initialData'
import { buy, restore, manageSubscriptions, loadProducts, iapAvailable } from '../../native/iap'
import './AppPlans.css'

// Plans tab of the venue dashboard in the iOS app: the same plans as on the
// website, but bought through Apple (App Store prices, auto-renewal terms and
// links Apple requires next to a subscription purchase).

const APPLE_EULA = 'https://www.apple.com/legal/internet-services/itunes/dev/stdeula/'

let productsPromise
export function useIapProducts() {
  const [products, setProducts] = useState(null)
  const [failed, setFailed] = useState(false)
  useEffect(() => {
    if (!iapAvailable) return
    productsPromise ??= loadProducts().catch(err => { productsPromise = null; throw err })
    let alive = true
    productsPromise.then(p => alive && setProducts(p)).catch(() => alive && setFailed(true))
    return () => { alive = false }
  }, [])
  return { products, failed }
}

function Features({ tierKey }) {
  const { t } = useLanguage()
  const tier = SUBSCRIPTION_TIERS[tierKey]
  const items = [
    tier.eventsPerMonth ? t('venueAdmin.eventsLimitText', tier.eventsPerMonth) : t('venueAdmin.eventsUnlimitedText'),
    tier.boostsPerMonth > 0 && t('venueAdmin.boostsLimitText', tier.boostsPerMonth),
    (tierKey === 'pro' || tierKey === 'premium') && t('venueAdmin.analyticsFeatureText'),
    tier.bookingEnabled && t('venueAdmin.bookingFeatureText'),
    t('venueAdmin.supportFeatureText'),
  ].filter(Boolean)
  return (
    <ul className="va-plan-card__features">
      {items.map(text => <li key={text}><span className="va-plan-card__check">✓</span>{text}</li>)}
    </ul>
  )
}

export default function AppPlans() {
  const { currentUser, refreshCurrentUser } = useAuth()
  const { t, lang } = useLanguage()
  const { products, failed } = useIapProducts()
  const [busy, setBusy] = useState(null)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')

  const active = currentUser?.subscriptionStatus === 'active'
  const viaApple = currentUser?.subscriptionSource === 'apple'
  // A plan paid outside the App Store is shown as-is; buying another one here
  // would charge twice.
  const lockedElsewhere = active && !viaApple
  const until = currentUser?.subscriptionRenewsAt
    ? new Date(currentUser.subscriptionRenewsAt).toLocaleDateString(lang === 'uk' ? 'uk-UA' : 'en-US', { day: '2-digit', month: '2-digit', year: 'numeric' })
    : null

  const run = async (key, action) => {
    setBusy(key)
    setError('')
    setNotice('')
    try {
      await action()
      await refreshCurrentUser()
    } catch (err) {
      setError(err.message || t('appPlans.error'))
    } finally {
      setBusy(null)
    }
  }

  const handleBuy = (tierKey) => run(tierKey, async () => {
    const bought = await buy(tierKey)
    if (bought) setNotice(t('appPlans.thanks'))
  })

  const handleRestore = () => run('restore', async () => {
    const count = await restore()
    setNotice(count ? t('appPlans.restored') : t('appPlans.nothingToRestore'))
  })

  return (
    <div className="app-plans">
      <div style={{ padding: '20px 28px 0' }}>
        <p className="va-plans-sub">{t('venueAdmin.subscriptionSub')}</p>
        {active && until && (
          <p className="va-plans-renewal">{t('appPlans.activeUntil', t(`subscriptionTiers.${currentUser.subscriptionTier}`), until)}</p>
        )}
      </div>

      {failed ? (
        <p className="va-plans-notice va-plans-notice--error" style={{ margin: '16px 28px' }}>{t('appPlans.unavailable')}</p>
      ) : (
        <div className="va-plans">
          {Object.keys(SUBSCRIPTION_TIERS).map(tierKey => {
            const product = products?.[tierKey]
            const isCurrent = active && currentUser?.subscriptionTier === tierKey
            return (
              <div key={tierKey} className={`va-plan-card ${isCurrent ? 'current' : ''} ${tierKey === 'premium' ? 'popular' : ''}`}>
                {tierKey === 'premium' && <span className="va-plan-card__badge">{t('venueAdmin.popularBadge')}</span>}
                {isCurrent && tierKey !== 'premium' && <span className="va-plan-card__badge va-plan-card__badge--current">{t('venueAdmin.currentPlanBadge')}</span>}
                <div className="va-plan-card__name va-plan-card__name--vivid">{t(`subscriptionTiers.${tierKey}`)}</div>
                <div className="va-plan-card__price">
                  <span className="va-plan-card__price-amount">{product?.priceString ?? '…'}</span>
                  <span className="va-plan-card__price-period">{t('venueAdmin.perMonth')}</span>
                </div>
                <Features tierKey={tierKey} />
                <button
                  type="button"
                  className={`btn ${isCurrent ? 'btn-outline' : 'btn-dark'} va-plan-card__btn`}
                  disabled={isCurrent || lockedElsewhere || !product || !!busy}
                  onClick={() => handleBuy(tierKey)}
                >
                  {busy === tierKey ? t('appPlans.buying') : isCurrent ? t('venueAdmin.currentPlanBtn') : t('venueAdmin.choosePlanBtn')}
                </button>
              </div>
            )
          })}
        </div>
      )}

      {error && <p className="va-plans-notice va-plans-notice--error" style={{ margin: '0 28px 12px' }}>{error}</p>}
      {notice && <p className="va-plans-notice" style={{ margin: '0 28px 12px' }}>{notice}</p>}

      <div className="app-plans__actions">
        <button type="button" className="btn btn-outline" disabled={!!busy} onClick={handleRestore}>
          {busy === 'restore' ? t('appPlans.restoring') : t('appPlans.restore')}
        </button>
        {viaApple && (
          <button type="button" className="btn btn-outline" onClick={() => manageSubscriptions().catch(() => {})}>
            {t('appPlans.manage')}
          </button>
        )}
      </div>

      <p className="app-plans__legal">
        {t('appPlans.legal')}{' '}
        <a href={APPLE_EULA} target="_blank" rel="noreferrer">{t('appPlans.terms')}</a>
        {' · '}
        <Link to="/privacy">{t('footer.privacy')}</Link>
      </p>
    </div>
  )
}
