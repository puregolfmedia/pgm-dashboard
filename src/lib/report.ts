import { prisma } from './prisma'
import { buildRange, type DateRange } from './dateRange'
import { fetchGA4Overview, fetchGA4Visitors, fetchGA4ClickTypes } from './ga4'
import { fetchMailchimpMetrics } from './mailchimp'
import { fetchMetaOverview } from './meta'
import { trackingDates, canCompare } from './tracking'
import { areaEvents, areaLabel } from './areas'
import { memberWords } from './members'

// The monthly report email: last month's key figures against the month
// before, with a few plain-English highlights and a link to the dashboard.
// Each source is fetched on its own; one that fails or isn't connected is
// left out rather than stopping the report.

export interface ReportFigure { label: string; value: string; change: number | null; note?: string }

export interface MonthlyReport {
  clubName: string
  month: string // e.g. "November 2026"
  monthKey: string // "2026-11", to avoid sending twice
  previousMonth: string // "October"
  figures: ReportFigure[]
  highlights: string[]
  dashboardUrl: string
}

const nf = (n: number) => new Intl.NumberFormat('en-GB').format(Math.round(n))
const gbp = (n: number) => new Intl.NumberFormat('en-GB', { style: 'currency', currency: 'GBP', maximumFractionDigits: 0 }).format(n)
const change = (now: number, before: number) => (before > 0 ? Math.round(((now - before) / before) * 100) : null)
const monthName = (iso: string, year = false) => new Date(`${iso}T12:00:00Z`).toLocaleDateString('en-GB', { month: 'long', ...(year && { year: 'numeric' }), timeZone: 'UTC' })

/** The last whole calendar month before `today`, compared with the month before it. */
export function lastMonthRange(today = new Date()): DateRange {
  const first = new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth() - 1, 1, 12))
  const last = new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), 0, 12))
  return buildRange({ from: first.toISOString().slice(0, 10), to: last.toISOString().slice(0, 10), compare: 'month' })
}

async function safe<T>(label: string, f: () => Promise<T>): Promise<T | null> {
  try { return await f() } catch (err: any) { console.error(`[report] ${label}`, err?.details ?? err?.message ?? err); return null }
}

/** The dashboard's own address, for links in emails. */
export function appUrl() {
  return process.env.APP_URL || (process.env.CANONICAL_HOST ? `https://${process.env.CANONICAL_HOST}` : null)
    || (process.env.VERCEL_PROJECT_PRODUCTION_URL ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}` : 'https://pgm-dashboard-qw11.vercel.app')
}

export async function buildMonthlyReport(clientId: string, range: DateRange = lastMonthRange()): Promise<MonthlyReport> {
  const client = await prisma.client.findUniqueOrThrow({ where: { id: clientId }, select: { name: true, dataConfig: true } })
  const config = client.dataConfig
  const tracking = config ? trackingDates(config) : {}
  const compare = canCompare(range, tracking)
  const figures: ReportFigure[] = []
  const highlights: string[] = []

  // Website
  if (config?.ga4PropertyId && config.ga4ServiceAccountJson) {
    const events = areaEvents('all', config)
    const label = areaLabel('all', config)
    const [overview, visitors, clicks] = await Promise.all([
      safe('overview', () => fetchGA4Overview(config.ga4PropertyId!, config.ga4ServiceAccountJson!, events, range, tracking)),
      safe('visitors', () => fetchGA4Visitors(config.ga4PropertyId!, config.ga4ServiceAccountJson!, events, range, tracking, memberWords(config.memberPageWords))),
      safe('clicks', () => fetchGA4ClickTypes(config.ga4PropertyId!, config.ga4ServiceAccountJson!, events, range, tracking)),
    ])
    if (visitors) {
      const vc = compare.visits ? change(visitors.sessions, visitors.previous.sessions) : null
      figures.push({ label: 'Website visits', value: nf(visitors.sessions), change: vc })
      figures.push({ label: 'People', value: nf(visitors.totalUsers), change: compare.visits ? change(visitors.totalUsers, visitors.previous.totalUsers) : null })
      if (visitors.members) {
        const others = Math.max(visitors.sessions - visitors.members.sessions, 0)
        figures.push({ label: 'Visits from non-members', value: nf(others), change: null, note: `${nf(visitors.members.sessions)} were members using the Members Area` })
      }
      if (vc != null && Math.abs(vc) >= 5) highlights.push(`Website visits ${vc > 0 ? 'rose' : 'fell'} ${Math.abs(vc)}% on ${monthName(range.prevStart)}, to ${nf(visitors.sessions)}.`)
      const top = visitors.channelBreakdown.find((c) => c.channel !== 'Direct')
      if (top) highlights.push(`${top.channel === 'Organic Search' ? 'Google search' : top.channel} brought in ${nf(top.sessions)} visits.`)
    }
    if (overview) {
      const cc = compare.bookings ? change(overview.current.bookingStarts, overview.previous.bookingStarts) : null
      figures.push({ label, value: nf(overview.current.bookingStarts), change: cc, note: 'Clicks to book or enquire on the website' })
    }
    if (clicks?.length) {
      const top = clicks.slice(0, 3).map((c) => `${c.label.replace(/ \(.*\)$/, '').toLowerCase()} (${nf(c.count)})`)
      highlights.push(`What people clicked most: ${top.join(', ')}.`)
    }
  }

  // Enquiries on the club's board
  const enquiries = await prisma.enquiry.findMany({
    where: { clientId, receivedAt: { gte: new Date(`${range.start}T00:00:00Z`), lte: new Date(`${range.end}T23:59:59Z`) } },
    select: { status: true, bookedValue: true },
  })
  if (enquiries.length) {
    const won = enquiries.filter((e) => e.status === 'BOOKED')
    const value = won.reduce((s, e) => s + (e.bookedValue ?? 0), 0)
    figures.push({ label: 'Enquiries', value: nf(enquiries.length), change: null, note: won.length ? `${won.length} joined or booked${value ? `, worth ${gbp(value)}` : ''}` : undefined })
  }

  // Email
  if (config?.mailchimpApiKey && config.mailchimpListId) {
    const email = await safe('email', () => fetchMailchimpMetrics(config.mailchimpApiKey!, config.mailchimpListId!, range))
    if (email && email.campaigns.length) {
      figures.push({ label: 'Emails sent', value: String(email.campaigns.length), change: null, note: `to ${nf(email.totalSent)} inboxes` })
      figures.push({ label: 'Email open rate', value: `${email.avgOpenRate}%`, change: null })
      figures.push({ label: 'Email click rate', value: `${email.avgClickRate}%`, change: null })
      const best = [...email.campaigns].sort((a, b) => b.clickRate - a.clickRate)[0]
      if (best) highlights.push(`Best email: “${best.name}”, opened by ${best.openRate}% and clicked by ${best.clickRate}%.`)
    }
  }

  // Facebook & Instagram ads
  if (config?.metaAdAccountId && config.metaAccessToken) {
    const ads = await safe('ads', () => fetchMetaOverview(config.metaAdAccountId!, config.metaAccessToken!, range))
    if (ads && ads.current.spend > 0) {
      figures.push({ label: 'Ad spend', value: gbp(ads.current.spend), change: null })
      figures.push({ label: 'People reached by ads', value: nf(ads.current.reach), change: change(ads.current.reach, ads.previous.reach) })
      if (ads.current.leads) figures.push({ label: 'Leads from ads', value: nf(ads.current.leads), change: change(ads.current.leads, ads.previous.leads), note: `${gbp(ads.current.spend / ads.current.leads)} each` })
    }
  }

  const base = appUrl()
  return {
    clubName: client.name,
    month: monthName(range.start, true),
    monthKey: range.start.slice(0, 7),
    previousMonth: monthName(range.prevStart),
    figures,
    highlights: highlights.slice(0, 3),
    dashboardUrl: `${base}/dashboard`,
  }
}

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]!))

/** The email itself: plain, table-based HTML that displays the same in every email app, plus a text version. */
export function renderReport(r: MonthlyReport): { subject: string; html: string; text: string } {
  const subject = `${r.clubName}: your marketing results for ${r.month}`
  const arrow = (c: number | null) => c == null ? '' : c === 0 ? 'no change' : `${c > 0 ? '▲' : '▼'} ${Math.abs(c)}% on ${r.previousMonth}`
  const rows = r.figures.map((f) => `
        <tr>
          <td style="padding:12px 0;border-bottom:1px solid #E3E8E4;font-size:14px;color:#3B463F;">${esc(f.label)}${f.note ? `<br><span style="font-size:12px;color:#8A948D;">${esc(f.note)}</span>` : ''}</td>
          <td style="padding:12px 0;border-bottom:1px solid #E3E8E4;text-align:right;white-space:nowrap;">
            <span style="font-size:18px;font-weight:600;color:#142019;">${esc(f.value)}</span>
            ${f.change != null ? `<br><span style="font-size:12px;color:${f.change >= 0 ? '#1E7A45' : '#B4432F'};">${esc(arrow(f.change))}</span>` : ''}
          </td>
        </tr>`).join('')
  const highlights = r.highlights.length ? `
      <tr><td style="padding:24px 32px 4px;">
        <p style="margin:0 0 8px;font-size:15px;font-weight:600;color:#142019;">In brief</p>
        <ul style="margin:0;padding-left:18px;font-size:14px;line-height:1.6;color:#3B463F;">
          ${r.highlights.map((h) => `<li style="margin-bottom:4px;">${esc(h)}</li>`).join('')}
        </ul>
      </td></tr>` : ''

  const html = `<!doctype html>
<html lang="en-GB"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(subject)}</title></head>
<body style="margin:0;padding:0;background:#F3F5F2;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Helvetica,Arial,sans-serif;">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#F3F5F2;padding:24px 12px;">
    <tr><td align="center">
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;background:#FFFFFF;border:1px solid #D9DFDA;border-radius:12px;overflow:hidden;">
        <tr><td style="background:#084724;padding:24px 32px;">
          <p style="margin:0;font-size:13px;color:#BFD3C5;">Monthly marketing results</p>
          <p style="margin:4px 0 0;font-size:22px;font-weight:600;color:#FFFFFF;font-family:Georgia,'Times New Roman',serif;">${esc(r.clubName)}, ${esc(r.month)}</p>
        </td></tr>
        ${highlights}
        <tr><td style="padding:16px 32px 8px;">
          <table role="presentation" width="100%" cellpadding="0" cellspacing="0">${rows}</table>
          ${r.figures.length === 0 ? '<p style="font-size:14px;color:#8A948D;">No figures were available for this month.</p>' : ''}
        </td></tr>
        <tr><td style="padding:16px 32px 32px;">
          <a href="${esc(r.dashboardUrl)}" style="display:inline-block;background:#084724;color:#FFFFFF;text-decoration:none;font-size:14px;font-weight:600;padding:12px 20px;border-radius:8px;">See the full dashboard</a>
          <p style="margin:16px 0 0;font-size:12px;color:#8A948D;">Changes compare ${esc(r.month)} with ${esc(r.previousMonth)}. Prepared by Pure Golf Media.</p>
        </td></tr>
      </table>
    </td></tr>
  </table>
</body></html>`

  const text = [
    `${r.clubName}: marketing results for ${r.month}`, '',
    ...(r.highlights.length ? ['In brief:', ...r.highlights.map((h) => `- ${h}`), ''] : []),
    ...r.figures.map((f) => `${f.label}: ${f.value}${f.change != null ? ` (${arrow(f.change)})` : ''}${f.note ? ` — ${f.note}` : ''}`),
    '', `See the full dashboard: ${r.dashboardUrl}`, '', 'Prepared by Pure Golf Media.',
  ].join('\n')

  return { subject, html, text }
}

/** Whether emails can be sent at all (Resend is set up in Vercel). */
export const canSendEmail = () => !!(process.env.RESEND_API_KEY && process.env.REPORT_FROM_EMAIL)

/**
 * Send through Resend (resend.com). Needs RESEND_API_KEY and REPORT_FROM_EMAIL
 * (e.g. "Pure Golf Media <reports@puregolfmedia.com>", on a domain verified in Resend).
 * `fromName` swaps the display name (e.g. the club's name) while keeping that address;
 * `replyTo` sends replies somewhere else, such as the club's own inbox.
 * `fromAddress` sends from another address altogether (its domain must be verified in Resend).
 */
export async function sendEmail(
  to: string[],
  email: { subject: string; html: string; text: string },
  opts: { fromName?: string; replyTo?: string | null; fromAddress?: string | null } = {},
) {
  const key = process.env.RESEND_API_KEY
  let from = process.env.REPORT_FROM_EMAIL
  if (!key || !from) throw new Error('Email sending isn’t set up yet: add RESEND_API_KEY and REPORT_FROM_EMAIL in Vercel → Settings → Environment Variables.')
  if (opts.fromName || opts.fromAddress) {
    const address = opts.fromAddress || (from.match(/<([^>]+)>/)?.[1] ?? from.trim())
    const name = opts.fromName ?? from.match(/^"?([^"<]+?)"?\s*</)?.[1] ?? ''
    from = name ? `"${name.replace(/["<>\r\n]/g, '').slice(0, 80)}" <${address}>` : address
  }
  // RESEND_API_URL is only for local testing against a stand-in server
  const res = await fetch(process.env.RESEND_API_URL || 'https://api.resend.com/emails', {
    method: 'POST',
    headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ from, to, subject: email.subject, html: email.html, text: email.text, reply_to: opts.replyTo || process.env.REPORT_REPLY_TO || undefined }),
  })
  if (!res.ok) throw new Error(`Resend refused the email (${res.status}): ${(await res.text()).slice(0, 300)}`)
}

export const parseRecipients = (s?: string | null) =>
  (s ?? '').split(/[,;\s]+/).map((e) => e.trim()).filter((e) => /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(e))
