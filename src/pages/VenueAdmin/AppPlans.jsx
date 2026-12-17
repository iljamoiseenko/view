import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { useAuth } from '../../context/AuthContext'
import { useLanguage } from '../../context/LanguageContext'
import { SUBSCRIPTION_TIERS } from '../../data/initialData'
import { buy, restore, loadProducts, iapAvailable, PLAN_PERIODS } from '../../native/iap'
import { isAppShell } from '../../native/platform'
import SubscriptionManage from './SubscriptionManage'
import './AppPlans.css'

// Plans tab of the venue dashboard in the iOS app: the same plans as on the
// website, but bought through Apple (App Store prices, auto-renewal terms and
// links Apple requires next to a subscription purchase).

const APPLE_EULA = 'https://www.apple.com/legal/internet-services/itunes/dev/stdeula/'

// ?app=1 browser preview only: sample App Store prices so the screen can be
// designed without a device. Never used in a real build.
const DEV_PRICES = { standard: [11.99, 26.99, 46.99], pro: [22.99, 51.99, 89.99], premium: [28.99, 64.99, 112.99] }
const devProduct = price => ({ price, priceString: `$${price}`, currencyCode: 'USD' })
const devProducts = () => {
  const plans = Object.fromEntries(Object.entries(DEV_PRICES).map(([tier, prices]) => [
    tier, Object.fromEntries(PLAN_PERIODS.map((m, i) => [m, devProduct(prices[i])])),
  ]))
  return { ...Object.fromEntries(Object.keys(plans).map(tier => [tier, plans[tier][1]])), plans, event: devProduct(4.99) }
}

let productsPromise
export function useIapProducts() {
  const [products, setProducts] = useState(null)
  const [failed, setFailed] = useState(false)
  useEffect(() => {
    if (!iapAvailable) {
      if (import.meta.env.DEV && isAppShell) setProducts(devProducts())
      return
    }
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

const money = (amount, currency, lang) => {
  try {
    return new Intl.NumberFormat(lang === 'uk' ? 'uk-UA' : 'en-US', { style: 'currency', currency: currency || 'USD' }).format(amount)
  } catch {
    return amount.toFixed(2)
  }
}

// Discount of a longer plan against paying monthly, from the App Store's own
// prices (so it stays right in every country and after price changes).
function periodDeal(plans, months, lang) {
  const product = plans?.[months]
  const monthly = plans?.[1]
  if (!product || months === 1 || !monthly?.price || !product.price) return null
  const full = monthly.price * months
  const percent = Math.round((1 - product.price / full) * 100)
  return {
    perMonth: money(product.price / months, product.currencyCode, lang),
    percent: percent > 0 ? percent : 0,
    saved: money(full - product.price, product.currencyCode, lang),
  }
}

export default function AppPlans() {
  const { currentUser, refreshCurrentUser } = useAuth()
  const { t, lang } = useLanguage()
  const { products, failed } = useIapProducts()
  const [busy, setBusy] = useState(null)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [months, setMonths] = useState(1)
  // Discount every plan gets at least for a period — shown on the period switch.
  const periodBadge = m => {
    const deals = ['standard', 'pro', 'premium'].map(tier => periodDeal(products?.plans?.[tier], m, lang)).filter(Boolean)
    const least = deals.length ? Math.min(...deals.map(d => d.percent)) : 0
    return least > 0 ? t('appPlans.save', least) : null
  }

  const active = currentUser?.subscriptionStatus === 'active'
  const viaApple = currentUser?.subscriptionSource === 'apple'
  // A plan paid outside the App Store is shown as-is; buying another one here
  // would charge twice. A plan given by a superadmin isn't paid for, so it doesn't lock.
  const lockedElsewhere = active && !viaApple && currentUser.subscriptionSource !== 'admin'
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
    const bought = await buy(tierKey, months)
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
        {active && until && !currentUser.subscriptionSource && (
          <p className="va-plans-renewal">{t('appPlans.activeUntil', t(`subscriptionTiers.${currentUser.subscriptionTier}`), until)}</p>
        )}
      </div>

      <SubscriptionManage />

      {!failed && (
        <div className="app-plans__periods" role="radiogroup">
          {PLAN_PERIODS.map(m => (
            <button key={m} type="button" role="radio" aria-checked={months === m}
              className={`app-plans__period ${months === m ? 'is-active' : ''}`} onClick={() => setMonths(m)}>
              {t('appPlans.period', m)}
              {periodBadge(m) && <span className="app-plans__period-badge">{periodBadge(m)}</span>}
            </button>
          ))}
        </div>
      )}

      {failed ? (
        <p className="va-plans-notice va-plans-notice--error" style={{ margin: '16px 28px' }}>{t('appPlans.unavailable')}</p>
      ) : (
        <div className="va-plans">
          {Object.keys(SUBSCRIPTION_TIERS).map(tierKey => {
            const product = products?.plans?.[tierKey]?.[months] ?? null
            const deal = periodDeal(products?.plans?.[tierKey], months, lang)
            const isCurrent = active && currentUser?.subscriptionTier === tierKey
            return (
              <div key={tierKey} className={`va-plan-card ${isCurrent ? 'current' : ''} ${tierKey === 'premium' ? 'popular' : ''}`}>
                {tierKey === 'premium' && <span className="va-plan-card__badge">{t('venueAdmin.popularBadge')}</span>}
                {isCurrent && tierKey !== 'premium' && <span className="va-plan-card__badge va-plan-card__badge--current">{t('venueAdmin.currentPlanBadge')}</span>}
                <div className="va-plan-card__name va-plan-card__name--vivid">{t(`subscriptionTiers.${tierKey}`)}</div>
                <div className="va-plan-card__price">
                  <span className="va-plan-card__price-amount">{product?.priceString ?? '…'}</span>
                  <span className="va-plan-card__price-period">{t('appPlans.perPeriod', months)}</span>
                </div>
                {deal && (
                  <div className="app-plans__deal">
                    <span>{t('appPlans.perMonthApprox', deal.perMonth)}</span>
                    {deal.percent > 0 && <b>{t('appPlans.saveLong', deal.percent, deal.saved)}</b>}
                  </div>
                )}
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
