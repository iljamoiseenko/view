import { NativePurchases, PURCHASE_TYPE } from '@capgo/native-purchases'
import { api } from '../api/client'
import { isNative } from './platform'

// Apple In-App Purchases for venue plans in the iOS app (server/appleIap.js).
// A transaction is only finished (marked delivered to Apple) once our server
// has verified and applied it — if anything fails in between, StoreKit hands
// it back on the next launch (resumeUnfinished) instead of it being lost.

// Keep in sync with PRODUCTS in server/appleIap.js and App Store Connect.
export const IAP_SUBSCRIPTIONS = {
  standard: 'site.viewtoday.app.standard.monthly',
  pro: 'site.viewtoday.app.pro.monthly',
  premium: 'site.viewtoday.app.premium.monthly',
}
export const IAP_EVENT_CREDIT = 'site.viewtoday.app.event_credit'

export const iapAvailable = isNative

// StoreKit products with localized prices, keyed by our tier / 'event'.
export async function loadProducts() {
  const [subs, oneTime] = await Promise.all([
    NativePurchases.getProducts({ productIdentifiers: Object.values(IAP_SUBSCRIPTIONS), productType: PURCHASE_TYPE.SUBS }),
    NativePurchases.getProducts({ productIdentifiers: [IAP_EVENT_CREDIT], productType: PURCHASE_TYPE.INAPP }),
  ])
  const byId = Object.fromEntries([...subs.products, ...oneTime.products].map(p => [p.identifier, p]))
  return {
    ...Object.fromEntries(Object.entries(IAP_SUBSCRIPTIONS).map(([tier, id]) => [tier, byId[id] || null])),
    event: byId[IAP_EVENT_CREDIT] || null,
  }
}

async function deliver(transaction) {
  if (!transaction?.jwsRepresentation) throw new Error('No signed transaction from the App Store')
  await api.post('/iap/apple/verify', { jws: transaction.jwsRepresentation })
  await NativePurchases.finishTransaction({ transactionId: transaction.transactionId })
}

const isCancel = (err) => /cancel/i.test(err?.message || '') || err?.code === 'USER_CANCELLED'

// Buy a plan ('standard' | 'pro' | 'premium') or 'event'. Resolves true when
// bought, false when the person cancelled the App Store sheet.
export async function buy(item) {
  const { token } = await api.get('/iap/apple/account-token')
  const isEvent = item === 'event'
  try {
    const transaction = await NativePurchases.purchaseProduct({
      productIdentifier: isEvent ? IAP_EVENT_CREDIT : IAP_SUBSCRIPTIONS[item],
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

export const manageSubscriptions = () => NativePurchases.manageSubscriptions()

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
