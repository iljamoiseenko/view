import { NativePurchases, PURCHASE_TYPE } from '@capgo/native-purchases'
import { api } from '../api/client'
import { isNative } from './platform'

// Apple In-App Purchases for venue plans in the iOS app (server/appleIap.js).
// A transaction is only finished (marked delivered to Apple) once our server
// has verified and applied it — if anything fails in between, StoreKit hands
// it back on the next launch (resumeUnfinished) instead of it being lost.

// Keep in sync with PRODUCTS in server/appleIap.js and App Store Connect.
export const PLAN_PERIODS = [1, 3, 6] // months
const PERIOD_SUFFIX = { 1: 'monthly', 3: '3months', 6: '6months' }
const TIERS = ['standard', 'pro', 'premium']
const subscriptionId = (tier, months = 1) => `site.viewtoday.app.${tier}.${PERIOD_SUFFIX[months]}`
export const IAP_SUBSCRIPTIONS = Object.fromEntries(TIERS.map(tier => [tier, subscriptionId(tier)]))
const ALL_SUBSCRIPTION_IDS = TIERS.flatMap(tier => PLAN_PERIODS.map(months => subscriptionId(tier, months)))
export const IAP_EVENT_CREDIT = 'site.viewtoday.app.event_credit'

export const iapAvailable = isNative

// StoreKit products with localized prices: products[tier] is the monthly
// plan, products.plans[tier][months] every period, products.event the
// one-off event placement. Missing ones (not set up in App Store Connect) are null.
export async function loadProducts() {
  const [subs, oneTime] = await Promise.all([
    NativePurchases.getProducts({ productIdentifiers: ALL_SUBSCRIPTION_IDS, productType: PURCHASE_TYPE.SUBS }),
    NativePurchases.getProducts({ productIdentifiers: [IAP_EVENT_CREDIT], productType: PURCHASE_TYPE.INAPP }),
  ])
  const byId = Object.fromEntries([...subs.products, ...oneTime.products].map(p => [p.identifier, p]))
  const plans = Object.fromEntries(TIERS.map(tier => [
    tier, Object.fromEntries(PLAN_PERIODS.map(months => [months, byId[subscriptionId(tier, months)] || null])),
  ]))
  return {
    ...Object.fromEntries(TIERS.map(tier => [tier, plans[tier][1]])),
    plans,
    event: byId[IAP_EVENT_CREDIT] || null,
  }
}

async function deliver(transaction) {
  if (!transaction?.jwsRepresentation) throw new Error('No signed transaction from the App Store')
  await api.post('/iap/apple/verify', { jws: transaction.jwsRepresentation })
  await NativePurchases.finishTransaction({ transactionId: transaction.transactionId })
}

const isCancel = (err) => /cancel/i.test(err?.message || '') || err?.code === 'USER_CANCELLED'

// Buy a plan ('standard' | 'pro' | 'premium', for `months` = 1 / 3 / 6) or
// 'event'. Resolves true when bought, false when the App Store sheet was cancelled.
export async function buy(item, months = 1) {
  const { token } = await api.get('/iap/apple/account-token')
  const isEvent = item === 'event'
  try {
    const transaction = await NativePurchases.purchaseProduct({
      productIdentifier: isEvent ? IAP_EVENT_CREDIT : subscriptionId(item, months),
      productType: isEvent ? PURCHASE_TYPE.INAPP : PURCHASE_TYPE.SUBS,
      appAccountToken: token,
      isConsumable: isEvent,
    })
    await deliver(transaction)
    return true
  } catch (err) {
    if (isCancel(err)) return false
    throw err
  }
}

// "Restore purchases" (required by Apple for subscriptions).
export async function restore() {
  await NativePurchases.restorePurchases()
  const { purchases } = await NativePurchases.getPurchases({ productType: PURCHASE_TYPE.SUBS, onlyCurrentEntitlements: true })
  for (const purchase of purchases) {
    if (purchase.jwsRepresentation) await api.post('/iap/apple/verify', { jws: purchase.jwsRepresentation })
  }
  return purchases.length
}

// Apple's own subscription sheet — the only place an App Store plan can be
// cancelled. Resolves once the sheet is closed.
export async function openAppleSubscriptions() {
  try {
    await NativePurchases.manageSubscriptions()
  } catch (err) {
    console.warn('[iap] subscription sheet failed, opening the App Store page', err)
    window.open('https://apps.apple.com/account/subscriptions', '_blank')
  }
}

// Whether the App Store plan on this iPhone will renew; null when unknown.
export async function appleWillRenew() {
  if (!isNative) return null
  try {
    const { purchases } = await NativePurchases.getPurchases({ productType: PURCHASE_TYPE.SUBS, onlyCurrentEntitlements: true })
    const plan = purchases.find(p => ALL_SUBSCRIPTION_IDS.includes(p.productIdentifier))
    return typeof plan?.willCancel === 'boolean' ? !plan.willCancel : null
  } catch {
    return null
  }
}

// On launch (signed-in venue): deliver anything bought but not yet confirmed —
// e.g. the app was closed or offline right after paying.
export async function resumeUnfinished() {
  if (!isNative) return
  try {
    const { transactions } = await NativePurchases.getUnfinishedTransactions()
    for (const transaction of transactions) {
      await deliver(transaction).catch(err => console.warn('[iap] could not deliver', transaction.transactionId, err))
    }
  } catch (err) {
    console.warn('[iap] resume failed', err)
  }
}
