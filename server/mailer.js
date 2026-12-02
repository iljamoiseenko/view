const fetch = require('node-fetch')

const MAIL_FROM = process.env.MAIL_FROM || 'VIEW <onboarding@resend.dev>'

async function sendEmail({ to, subject, html }) {
  const res = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: {
      'Authorization': `Bearer ${process.env.RESEND_API_KEY}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ from: MAIL_FROM, to, subject, html }),
  })
  if (!res.ok) {
    const body = await res.text()
    throw new Error(`Resend API error ${res.status}: ${body}`)
  }
  return res.json()
}

async function sendNewUserNotification({ userName, userEmail, placeName, city }) {
  if (!process.env.RESEND_API_KEY) {
    console.log('[mailer] Skipped — RESEND_API_KEY not configured in .env')
    return
  }

  const registeredAt = new Date().toLocaleString('uk-UA', { timeZone: 'Europe/Kyiv' })
  const subject = placeName
    ? `VIEW: новий заклад «${placeName}»`
    : `VIEW: новий користувач ${userName}`

  const html = `
    <div style="font-family: sans-serif; max-width: 480px; color: #111;">
      <h2 style="margin:0 0 16px; font-size:20px;">Нова реєстрація на VIEW</h2>
      <table style="border-collapse:collapse; width:100%;">
        <tr>
          <td style="padding:8px 12px; background:#f7f7f7; font-size:11px; font-weight:700; text-transform:uppercase; letter-spacing:.06em; color:#999; width:120px;">Ім'я</td>
          <td style="padding:8px 12px; font-size:14px;">${userName}</td>
        </tr>
        <tr>
          <td style="padding:8px 12px; background:#f7f7f7; font-size:11px; font-weight:700; text-transform:uppercase; letter-spacing:.06em; color:#999;">Email</td>
          <td style="padding:8px 12px; font-size:14px;"><a href="mailto:${userEmail}" style="color:#111;">${userEmail}</a></td>
        </tr>
        ${placeName ? `
        <tr>
          <td style="padding:8px 12px; background:#f7f7f7; font-size:11px; font-weight:700; text-transform:uppercase; letter-spacing:.06em; color:#999;">Заклад</td>
          <td style="padding:8px 12px; font-size:14px; font-weight:600;">${placeName}</td>
        </tr>` : ''}
        ${city ? `
        <tr>
          <td style="padding:8px 12px; background:#f7f7f7; font-size:11px; font-weight:700; text-transform:uppercase; letter-spacing:.06em; color:#999;">Місто</td>
          <td style="padding:8px 12px; font-size:14px;">${city}</td>
        </tr>` : ''}
        <tr>
          <td style="padding:8px 12px; background:#f7f7f7; font-size:11px; font-weight:700; text-transform:uppercase; letter-spacing:.06em; color:#999;">Час</td>
          <td style="padding:8px 12px; font-size:14px; color:#666;">${registeredAt}</td>
        </tr>
      </table>
    </div>
  `

  const info = await sendEmail({ to: process.env.NOTIFY_EMAIL || MAIL_FROM, subject, html })
  console.log(`[mailer] Notification sent → ${process.env.NOTIFY_EMAIL} id=${info.id}`)
}

async function sendPasswordReset({ toEmail, resetLink }) {
  if (!process.env.RESEND_API_KEY) {
    console.log('[mailer] Skipped password reset — RESEND_API_KEY not set')
    return
  }

  const html = `
    <div style="font-family: sans-serif; max-width: 480px; color: #111;">
      <h2 style="margin:0 0 16px; font-size:20px;">Відновлення пароля VIEW</h2>
      <p style="font-size:14px; color:#444; margin:0 0 24px;">Ви запросили відновлення пароля. Натисніть кнопку нижче — посилання діє <strong>1 годину</strong>.</p>
      <a href="${resetLink}" style="display:inline-block; background:#0A0A0A; color:#fff; text-decoration:none; padding:12px 28px; border-radius:8px; font-size:14px; font-weight:700;">Відновити пароль</a>
      <p style="font-size:12px; color:#999; margin:24px 0 0;">Якщо ви не запитували скидання — просто проігноруйте цей лист.</p>
    </div>
  `

  const info = await sendEmail({ to: toEmail, subject: 'VIEW: відновлення пароля', html })
  console.log(`[mailer] Password reset sent → ${toEmail} id=${info.id}`)
}

async function sendPaymentFailedNotification({ toEmail, tier, isRenewal, reason }) {
  if (!process.env.RESEND_API_KEY) {
    console.log('[mailer] Skipped payment-failed notice — RESEND_API_KEY not configured in .env')
    return
  }

  const subject = isRenewal
    ? 'VIEW: не вдалося продовжити підписку'
    : 'VIEW: оплату підписки не пройдено'
  const intro = isRenewal
    ? `Не вдалося списати оплату за продовження тарифу «${tier}». Найчастіша причина — нестача коштів на картці або її термін дії сплив.`
    : `Оплату тарифу «${tier}» не було завершено. Найчастіша причина — нестача коштів на картці або вона відхилила платіж.`

  const html = `
    <div style="font-family: sans-serif; max-width: 480px; color: #111;">
      <h2 style="margin:0 0 16px; font-size:20px;">Проблема з оплатою підписки</h2>
      <p style="font-size:14px; line-height:1.6; color:#444; margin:0 0 16px;">${intro}</p>
      ${reason ? `<p style="font-size:13px; color:#999; margin:0 0 16px;">Причина від платіжної системи: ${escapeHtml(reason)}</p>` : ''}
      <p style="font-size:14px; line-height:1.6; color:#444; margin:0 0 24px;">
        ${isRenewal
          ? 'Ваш доступ лишається активним до кінця вже оплаченого періоду. Оновіть спосіб оплати в кабінеті, щоб підписка не перервалась.'
          : 'Спробуйте оформити підписку ще раз з іншою карткою або зверніться до банку.'}
      </p>
      <a href="${process.env.APP_URL || 'https://viewtoday.site'}/venue" style="display:inline-block; background:#0A0A0A; color:#fff; text-decoration:none; padding:12px 28px; border-radius:8px; font-size:14px; font-weight:700;">Перейти в кабінет</a>
    </div>
  `

  const info = await sendEmail({ to: toEmail, subject, html })
  console.log(`[mailer] Payment-failed notice sent → ${toEmail} id=${info.id}`)
}

function escapeHtml(str) {
  return String(str)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
}

async function sendFeedbackNotification({ message }) {
  if (!process.env.RESEND_API_KEY) {
    console.log('[mailer] Skipped feedback — RESEND_API_KEY not configured in .env')
    return
  }

  const sentAt = new Date().toLocaleString('uk-UA', { timeZone: 'Europe/Kyiv' })
  const html = `
    <div style="font-family: sans-serif; max-width: 480px; color: #111;">
      <h2 style="margin:0 0 16px; font-size:20px;">Новий відгук з VIEW</h2>
      <p style="font-size:14px; line-height:1.6; white-space:pre-wrap; background:#f7f7f7; padding:14px 16px; border-radius:8px;">${escapeHtml(message)}</p>
      <p style="font-size:12px; color:#999; margin:16px 0 0;">${sentAt}</p>
    </div>
  `

  const info = await sendEmail({ to: process.env.NOTIFY_EMAIL || MAIL_FROM, subject: 'VIEW: новий відгук', html })
  console.log(`[mailer] Feedback sent → ${process.env.NOTIFY_EMAIL} id=${info.id}`)
}

// An organizer (guest account) submitted an event — it waits in the
// superadmin's review queue until approved.
async function sendEventReviewNotification({ title, date, organizerName, organizerEmail }) {
  await sendEmail({
    to: process.env.NOTIFY_EMAIL || MAIL_FROM,
    subject: `Новий івент на перевірку: ${title}`,
    html: `<p><b>${escapeHtml(title)}</b> — ${escapeHtml(date || '')}</p>
      <p>Організатор: ${escapeHtml(organizerName || '')} (${escapeHtml(organizerEmail || '')})</p>
      <p>Перевірте його в адмін-панелі View → «Івенти на перевірці».</p>`,
  })
}

module.exports = { sendNewUserNotification, sendPasswordReset, sendFeedbackNotification, sendPaymentFailedNotification, sendEventReviewNotification }
