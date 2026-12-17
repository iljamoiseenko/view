// In-App Purchases from the iOS app (StoreKit 2).
//
// The app sends the signed transaction (JWS) it got from StoreKit; Apple also
// posts App Store Server Notifications V2 for renewals, expirations and
// refunds. Both are verified with Apple's official library against Apple's
// root certificates, so only purchases Apple actually signed for this app are
// ever trusted. A verified purchase updates the same user columns a WayForPay
// payment does (subscription_tier / _status / _renews_at, event_credits).
//
// Env:
//   APPLE_BUNDLE_ID      default site.viewtoday.app
//   APPLE_APP_APPLE_ID   the app's numeric Apple ID (App Store Connect → App
//                        Information). Needed to verify Production (App Store)
//                        purchases; Sandbox (TestFlight) works without it.

const db = require('./db')
const wfp = require('./wayforpay')

const BUNDLE_ID = process.env.APPLE_BUNDLE_ID || 'site.viewtoday.app'
const APP_APPLE_ID = Number(process.env.APPLE_APP_APPLE_ID) || undefined

// Product IDs as created in App Store Connect — keep in sync with src/native/iap.js.
const PRODUCTS = {
  'site.viewtoday.app.standard.monthly': { kind: 'subscription', tier: 'standard' },
  'site.viewtoday.app.pro.monthly': { kind: 'subscription', tier: 'pro' },
  'site.viewtoday.app.premium.monthly': { kind: 'subscription', tier: 'premium' },
  // Same plans paid for 3 / 6 months at once (cheaper per month). The period
  // itself comes from the transaction's expiresDate.
  'site.viewtoday.app.standard.3months': { kind: 'subscription', tier: 'standard' },
  'site.viewtoday.app.pro.3months': { kind: 'subscription', tier: 'pro' },
  'site.viewtoday.app.premium.3months': { kind: 'subscription', tier: 'premium' },
  'site.viewtoday.app.standard.6months': { kind: 'subscription', tier: 'standard' },
  'site.viewtoday.app.pro.6months': { kind: 'subscription', tier: 'pro' },
  'site.viewtoday.app.premium.6months': { kind: 'subscription', tier: 'premium' },
  'site.viewtoday.app.event_credit': { kind: 'event' },
}

const ROOT_CERT_URLS = [
  'https://www.apple.com/certificateauthority/AppleRootCA-G3.cer',
  'https://www.apple.com/certificateauthority/AppleRootCA-G2.cer',
  'https://www.apple.com/appleca/AppleIncRootCertificate.cer',
]

let verifiersPromise
function verifiers() {
  verifiersPromise ??= (async () => {
    const { SignedDataVerifier, Environment } = require('@apple/app-store-server-library')
    const certs = await Promise.all(ROOT_CERT_URLS.map(async url => {
      const res = await fetch(url)
      if (!res.ok) throw new Error(`Failed to fetch Apple root certificate ${url}: HTTP ${res.status}`)
      return Buffer.from(await res.arrayBuffer())
    }))
    const list = [new SignedDataVerifier(certs, true, Environment.SANDBOX, BUNDLE_ID)]
    if (APP_APPLE_ID) list.unshift(new SignedDataVerifier(certs, true, Environment.PRODUCTION, BUNDLE_ID, APP_APPLE_ID))
    return list
  })().catch(err => { verifiersPromise = null; throw err })
  return verifiersPromise
}

// Tries the Production verifier first (when configured), then Sandbox.
async function verify(method, jws) {
  let lastError
  for (const verifier of await verifiers()) {
    try {
      return await verifier[method](jws)
    } catch (err) {
      lastError = err
    }
  }
  throw lastError
}

const verifyTransaction = jws => verify('verifyAndDecodeTransaction', jws)
const verifyRenewalInfo = jws => verify('verifyAndDecodeRenewalInfo', jws)
const verifyNotification = payload => verify('verifyAndDecodeNotification', payload)

// Record a transaction in `payments` once (Apple may deliver it more than
// once). Returns true when it's new.
function recordPayment(userId, tx, tier, status) {
  const ref = `apple:${tx.transactionId}`
  const existing = db.prepare('SELECT id FROM payments WHERE order_reference = ?').get(ref)
  if (existing) {
    db.prepare('UPDATE payments SET status = ?, raw_response = ? WHERE order_reference = ?').run(status, JSON.stringify(tx), ref)
    return false
  }
  db.prepare(`
    INSERT INTO payments (id, user_id, order_reference, tier, amount, currency, status, raw_response, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run('pay' + Date.now() + Math.floor(Math.random() * 1000), userId, ref, tier,
    tx.price != null ? tx.price / 1000 : 0, tx.currency || 'USD', status, JSON.stringify(tx), Date.now())
  return true
}

// Which of our users a transaction belongs to: the appAccountToken the app
// attached at purchase time, else an earlier transaction of the same subscription.
function userForTransaction(tx) {
  if (tx.appAccountToken) {
    const user = db.prepare('SELECT * FROM users WHERE apple_account_token = ?').get(tx.appAccountToken.toLowerCase())
    if (user) return user
  }
  if (tx.originalTransactionId) {
    return db.prepare('SELECT * FROM users WHERE apple_original_transaction_id = ?').get(String(tx.originalTransactionId)) || null
  }
  return null
}

// Apply a verified transaction to the user's account. `revoked` forces the
// purchase to be treated as gone (refund / revoke / expiry notifications).
function applyTransaction(user, tx, { revoked = false, endedStatus = 'refunded' } = {}) {
  if (tx.bundleId !== BUNDLE_ID) throw new Error(`Transaction for another app: ${tx.bundleId}`)
  const product = PRODUCTS[tx.productId]
  if (!product) throw new Error(`Unknown product: ${tx.productId}`)
  const gone = revoked || !!tx.revocationDate
  const goneStatus = tx.revocationDate ? 'refunded' : endedStatus

  if (product.kind === 'event') {
    const isNew = recordPayment(user.id, tx, 'event', gone ? goneStatus : 'approved')
    if (gone) {
      db.prepare('UPDATE users SET event_credits = MAX(event_credits - 1, 0) WHERE id = ?').run(user.id)
    } else if (isNew) {
      db.prepare('UPDATE users SET event_credits = event_credits + 1 WHERE id = ?').run(user.id)
    }
    return
  }

  const expiresAt = Number(tx.expiresDate) || 0
  const active = !gone && expiresAt > Date.now()
  recordPayment(user.id, tx, product.tier, gone ? goneStatus : 'approved')

  // An older transaction arriving late must not roll back a newer one. Compared
  // by purchase date, not expiry: upgrading from a 6-month plan to a monthly
  // one gives a newer transaction that expires sooner.
  const purchasedAt = Number(tx.purchaseDate) || 0
  const current = db.prepare('SELECT subscription_source, subscription_status, subscription_renews_at, apple_purchased_at, plan_granted_at FROM users WHERE id = ?').get(user.id)
  // A plan given by a superadmin stays until its own end date: an older App
  // Store subscription ending (or being restored) must not take it away. A new
  // purchase made after the grant does replace it.
  const grantActive = current.subscription_source === 'admin' && current.subscription_status === 'active' &&
    (!current.subscription_renews_at || current.subscription_renews_at > Date.now())
  if (grantActive && (!active || purchasedAt <= (current.plan_granted_at || 0))) return
  const currentAt = current.subscription_source === 'apple' ? current.apple_purchased_at || 0 : 0
  if (!gone && currentAt > purchasedAt) return
  // Buying or renewing means it renews; restoring the same purchase again must
  // not undo a cancellation (that state comes from Apple's notifications).
  if (active && purchasedAt > currentAt) {
    db.prepare('UPDATE users SET apple_auto_renew = 1 WHERE id = ?').run(user.id)
  }

  db.prepare(`
    UPDATE users SET subscription_tier = ?, subscription_status = ?, subscription_renews_at = ?,
      subscription_source = 'apple', apple_original_transaction_id = ?, apple_purchased_at = ?
    WHERE id = ?
  `).run(product.tier, active ? 'active' : 'inactive', expiresAt || null, String(tx.originalTransactionId), purchasedAt, user.id)

  // Never bill twice: an App Store subscription replaces a WayForPay one.
  if (active && user.wayforpay_rec_token) {
    wfp.regularRemove(user.wayforpay_rec_token).catch(err =>
      console.error('[apple-iap] Failed to close WayForPay regular payment for', user.id, err.message))
    db.prepare('UPDATE users SET wayforpay_rec_token = NULL WHERE id = ?').run(user.id)
  }
}

const NOTIFICATIONS_REVOKING = new Set(['EXPIRED', 'GRACE_PERIOD_EXPIRED', 'REVOKE', 'REFUND'])

// App Store Server Notification V2 → account update. Unknown or irrelevant
// types are acknowledged and ignored.
async function handleNotification(signedPayload) {
  const notification = await verifyNotification(signedPayload)
  const type = notification.notificationType
  const signedTx = notification.data?.signedTransactionInfo
  if (!signedTx) {
    console.log(`[apple-iap] ${type} notification without a transaction`)
    return
  }
  const tx = await verifyTransaction(signedTx)
  const user = userForTransaction(tx)
  if (!user) {
    console.warn(`[apple-iap] ${type} for unknown user (transaction ${tx.transactionId})`)
    return
  }
  applyTransaction(user, tx, {
    revoked: NOTIFICATIONS_REVOKING.has(type),
    endedStatus: type === 'EXPIRED' || type === 'GRACE_PERIOD_EXPIRED' ? 'expired' : 'refunded',
  })
  // Cancelled (or resumed) in the App Store: access stays until the paid
  // period ends, only the renewal changes.
  const signedRenewal = notification.data?.signedRenewalInfo
  if (signedRenewal) {
    const renewal = await verifyRenewalInfo(signedRenewal)
    db.prepare('UPDATE users SET apple_auto_renew = ? WHERE id = ? AND apple_original_transaction_id = ?')
      .run(renewal.autoRenewStatus === 1 ? 1 : 0, user.id, String(tx.originalTransactionId))
  }
  console.log(`[apple-iap] ${type}${notification.subtype ? `/${notification.subtype}` : ''} → user ${user.id}, ${tx.productId}`)
}

module.exports = { PRODUCTS, verifyTransaction, applyTransaction, handleNotification }
