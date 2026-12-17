import { prisma } from './prisma'
import { appUrl, canSendEmail, parseRecipients, sendEmail } from './report'
import { logEvent, type Actor } from './crm'
import { whatsappLink } from './whatsapp'
import type { EnquiryType } from '@/generated/prisma/client'

// Emails that go out when a website enquiry arrives:
//  1. a confirmation to the person who enquired ("we've got it, we'll be in touch"), and
//  2. an alert to the club staff who handle that kind of enquiry.
// Both are set per club in Admin → club → Enquiry emails, and both are recorded
// on the enquiry's history. A failure never stops the enquiry being saved.

const SYSTEM: Actor = { id: null, name: 'Automatic' }

/** Weddings, functions and clubhouse enquiries can go to different staff (e.g. the clubhouse team) from golf and membership. */
const EVENT_TYPES: EnquiryType[] = ['WEDDING', 'FUNCTION', 'CLUBHOUSE']

const TYPE_NOUN: Record<EnquiryType, string> = {
  MEMBERSHIP: 'membership', GOLF: 'golf', WEDDING: 'wedding', SOCIETY: 'society', DRIVING_RANGE: 'driving range', FUNCTION: 'event', LESSONS: 'golf tuition and driving range', WELLNESS: 'health and wellness', CLUBHOUSE: 'clubhouse', GENERAL: '',
}
const TYPE_LABEL: Record<EnquiryType, string> = {
  MEMBERSHIP: 'Membership', GOLF: 'Golf', WEDDING: 'Wedding', SOCIETY: 'Society', DRIVING_RANGE: 'Driving range', FUNCTION: 'Function / party', LESSONS: 'Tuition & driving range', WELLNESS: 'Health & wellness', CLUBHOUSE: 'Clubhouse', GENERAL: 'General',
}

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]!))

/** First name only, tidied, so a form can't be used to put someone else's words into our emails. */
function firstName(name?: string | null) {
  const first = (name ?? '').trim().split(/\s+/)[0]?.replace(/[^A-Za-zÀ-ÖØ-öø-ÿ'\-]/g, '').slice(0, 30)
  return first ? first.charAt(0).toUpperCase() + first.slice(1) : ''
}

export interface EnquiryForEmail {
  id: string
  clientId: string
  type: EnquiryType
  receivedAt: Date
  name?: string | null
  email?: string | null
  phone?: string | null
  message?: string | null
  eventDate?: string | null
  sourceDetail?: string | null
  /** The website page the form was sent from, e.g. /membership/join-club/ */
  page?: string | null
  utmSource?: string | null
  utmMedium?: string | null
  utmCampaign?: string | null
}

export interface EnquiryEmailSettings {
  ackEnabled: boolean
  ackReplyTo: string | null
  ackFromEmail: string | null
  ackMessage: string | null
  alertEmails: string | null
  alertEventEmails: string | null
}

/** Who gets the staff alert for this kind of enquiry. */
export function alertRecipientsFor(type: EnquiryType, s: Pick<EnquiryEmailSettings, 'alertEmails' | 'alertEventEmails'>) {
  const events = parseRecipients(s.alertEventEmails)
  return EVENT_TYPES.includes(type) && events.length ? events : parseRecipients(s.alertEmails)
}

/** The email to the person who enquired. Plain and short, from the club, replies going to the club. */
export function renderAck(clubName: string, e: Pick<EnquiryForEmail, 'name' | 'type'>, extra?: string | null) {
  const hi = firstName(e.name)
  const noun = TYPE_NOUN[e.type]
  const thanks = `Thank you for your ${noun ? `${noun} ` : ''}enquiry. We’ve received it, and a member of our team will be in touch with you soon.`
  const more = extra?.trim() ? extra.trim().slice(0, 1000) : ''
  const subject = `We’ve received your enquiry – ${clubName}`
  const p = (t: string) => `<p style="margin:0 0 16px">${esc(t).replace(/\n/g, '<br>')}</p>`
  const html = `<!doctype html><html><body style="margin:0;padding:24px;background:#f6f6f4;font-family:Arial,Helvetica,sans-serif;color:#1c1c1c;font-size:15px;line-height:1.55">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;margin:0 auto;background:#ffffff;border-radius:8px"><tr><td style="padding:28px 32px">
${p(hi ? `Hi ${hi},` : 'Hello,')}
${p(thanks)}
${more ? p(more) : ''}
${p(`Kind regards,\n${clubName}`)}
</td></tr></table>
<p style="max-width:560px;margin:12px auto 0;font-size:12px;color:#888;text-align:center">You’re receiving this because you sent an enquiry through the ${esc(clubName)} website. Just reply to this email if you need to add anything.</p>
</body></html>`
  const text = [hi ? `Hi ${hi},` : 'Hello,', thanks, more, `Kind regards,\n${clubName}`, '—', `You’re receiving this because you sent an enquiry through the ${clubName} website. Just reply to this email if you need to add anything.`]
    .filter(Boolean).join('\n\n')
  return { subject, html, text }
}

/** The alert to club staff: who, how to reach them, what they asked, and a link to the board. */
export function renderAlert(clubName: string, e: EnquiryForEmail) {
  const who = e.name?.trim() || e.email || e.phone || 'Someone'
  const label = TYPE_LABEL[e.type]
  const board = `${appUrl()}/dashboard/enquiries`
  // One-tap WhatsApp reply from whoever opens the email (they're not known here, so "the team")
  const wa = whatsappLink({ phone: e.phone, name: e.name, club: clubName, type: e.type })
  const when = e.receivedAt.toLocaleString('en-GB', { timeZone: 'Europe/London', weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })
  const found = [e.utmSource, e.utmMedium].filter(Boolean).join(' / ') + (e.utmCampaign ? ` (${e.utmCampaign})` : '')
  const rows: [string, string, string?][] = [
    ['Name', e.name?.trim() || '—'],
    ['Phone', e.phone || '—', e.phone ? `tel:${e.phone.replace(/[^\d+]/g, '')}` : undefined],
    ['Email', e.email || '—', e.email ? `mailto:${e.email}` : undefined],
    ['Type', label],
    ...(e.eventDate ? [['Date wanted', e.eventDate] as [string, string]] : []),
    ['Sent from', e.page || e.sourceDetail || 'Website form'],
    ...(found ? [['How they found you', found] as [string, string]] : []),
    ['Received', when],
  ]
  const subject = `New ${label.toLowerCase()} enquiry: ${who.slice(0, 60)}`
  const cell = 'padding:6px 12px 6px 0;vertical-align:top;border-bottom:1px solid #eee'
  const html = `<!doctype html><html><body style="margin:0;padding:24px;background:#f6f6f4;font-family:Arial,Helvetica,sans-serif;color:#1c1c1c;font-size:14px;line-height:1.5">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;margin:0 auto;background:#ffffff;border-radius:8px"><tr><td style="padding:24px 28px">
<p style="margin:0 0 4px;font-size:12px;color:#084724;font-weight:bold">${esc(clubName)} · new enquiry</p>
<h1 style="margin:0 0 16px;font-size:20px;color:#084724">${esc(label)} enquiry from ${esc(who.slice(0, 80))}</h1>
<table role="presentation" cellpadding="0" cellspacing="0" style="width:100%;font-size:14px;margin-bottom:16px">
${rows.map(([k, v, href]) => `<tr><td style="${cell};color:#666;width:150px">${esc(k)}</td><td style="${cell}">${href ? `<a href="${esc(href)}" style="color:#084724">${esc(v)}</a>` : esc(v)}</td></tr>`).join('\n')}
</table>
${e.message?.trim() ? `<p style="margin:0 0 6px;color:#666">Their message</p><p style="margin:0 0 20px;padding:12px 14px;background:#f6f6f4;border-radius:6px;white-space:pre-wrap">${esc(e.message.trim().slice(0, 3000))}</p>` : ''}
<p style="margin:0 0 18px">${wa ? `<a href="${esc(wa)}" style="display:inline-block;background:#25D366;color:#ffffff;text-decoration:none;padding:10px 18px;border-radius:6px;font-weight:bold;margin:0 8px 8px 0">WhatsApp ${esc(firstName(e.name) || 'them')}</a>` : ''}<a href="${board}" style="display:inline-block;background:#084724;color:#ffffff;text-decoration:none;padding:10px 18px;border-radius:6px;font-weight:bold;margin:0 0 8px">Open the enquiries board</a></p>
<p style="margin:0;font-size:12px;color:#888">Reply within 48 hours: after that the enquiry turns red on the board. When you’ve been in touch, move it to “Contacted”.</p>
</td></tr></table>
</body></html>`
  const text = [
    `New ${label.toLowerCase()} enquiry for ${clubName}`, '',
    ...rows.map(([k, v]) => `${k}: ${v}`),
    ...(e.message?.trim() ? ['', 'Their message:', e.message.trim().slice(0, 3000)] : []),
    ...(wa ? ['', `WhatsApp them: ${wa}`] : []),
    '', `Open the enquiries board: ${board}`,
    'Reply within 48 hours: after that the enquiry turns red on the board. When you’ve been in touch, move it to “Contacted”.',
  ].join('\n')
  return { subject, html, text }
}

const withTimeout = <T,>(p: Promise<T>, ms: number) =>
  Promise.race([p, new Promise<never>((_, reject) => setTimeout(() => reject(new Error('Timed out')), ms))])

/**
 * Send the confirmation and the staff alert for a new enquiry, if the club has them
 * turned on and email sending is set up. Never throws.
 */
export async function sendEnquiryEmails(e: EnquiryForEmail): Promise<void> {
  try {
    if (!canSendEmail()) return
    const [settings, client] = await Promise.all([
      prisma.crmSettings.findUnique({ where: { clientId: e.clientId } }),
      prisma.client.findUnique({ where: { id: e.clientId }, select: { name: true } }),
    ])
    if (!settings || !client) return
    const jobs: Promise<void>[] = []

    if (settings.ackEnabled && e.email && parseRecipients(e.email).length) {
      jobs.push(withTimeout(sendEmail([e.email], renderAck(client.name, e, settings.ackMessage), { fromName: client.name, fromAddress: settings.ackFromEmail, replyTo: settings.ackReplyTo }), 8000)
        .then(() => logEvent(prisma, { enquiryId: e.id, clientId: e.clientId }, SYSTEM, 'ack', null, null, 'Confirmation email sent to the enquirer'))
        .catch(async (err) => {
          console.error('[enquiry-emails] confirmation', err?.message ?? err)
          await logEvent(prisma, { enquiryId: e.id, clientId: e.clientId }, SYSTEM, 'ack', null, null, 'Confirmation email couldn’t be sent').catch(() => {})
        }))
    }

    const staff = alertRecipientsFor(e.type, settings)
    if (staff.length) {
      jobs.push(withTimeout(sendEmail(staff, renderAlert(client.name, e), { replyTo: e.email && parseRecipients(e.email).length ? e.email : undefined }), 8000)
        .then(() => logEvent(prisma, { enquiryId: e.id, clientId: e.clientId }, SYSTEM, 'alert', null, null, `Alert emailed to ${staff.length === 1 ? '1 person' : `${staff.length} people`} at the club`))
        .catch(async (err) => {
          console.error('[enquiry-emails] alert', err?.message ?? err)
          await logEvent(prisma, { enquiryId: e.id, clientId: e.clientId }, SYSTEM, 'alert', null, null, 'Staff alert email couldn’t be sent').catch(() => {})
        }))
    }
    await Promise.allSettled(jobs)
  } catch (err: any) {
    console.error('[enquiry-emails]', err?.message ?? err)
  }
}
