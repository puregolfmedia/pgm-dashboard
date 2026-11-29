import { NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { requireAdmin } from '@/lib/access'
import { buildMonthlyReport, renderReport, sendEmail, parseRecipients } from '@/lib/report'

// The club's monthly report email: settings, a preview, and a test send.

export const maxDuration = 60

/** ?preview=1 shows last month's email as it would arrive; otherwise the settings. */
export async function GET(request: Request, { params }: { params: { id: string } }) {
  if (!await requireAdmin()) return NextResponse.json({ data: null, error: 'Forbidden' }, { status: 403 })
  if (new URL(request.url).searchParams.get('preview')) {
    const { html } = renderReport(await buildMonthlyReport(params.id))
    return new NextResponse(html, { headers: { 'Content-Type': 'text/html; charset=utf-8' } })
  }
  const c = await prisma.dataSourceConfig.findUnique({
    where: { clientId: params.id }, select: { reportEnabled: true, reportRecipients: true, reportLastSentFor: true },
  })
  return NextResponse.json({
    data: { ...(c ?? { reportEnabled: false, reportRecipients: null, reportLastSentFor: null }), canSend: !!(process.env.RESEND_API_KEY && process.env.REPORT_FROM_EMAIL), hasCron: !!process.env.CRON_SECRET },
    error: null,
  })
}

/** Save settings ({ enabled, recipients }) or send a test ({ testTo }). */
export async function POST(request: Request, { params }: { params: { id: string } }) {
  if (!await requireAdmin()) return NextResponse.json({ data: null, error: 'Forbidden' }, { status: 403 })
  const b = await request.json().catch(() => ({}))

  if (b.testTo !== undefined) {
    const to = parseRecipients(b.testTo)
    if (!to.length) return NextResponse.json({ data: null, error: 'Enter a valid email address for the test' }, { status: 400 })
    try {
      const email = renderReport(await buildMonthlyReport(params.id))
      await sendEmail(to, { ...email, subject: `[Test] ${email.subject}` })
      return NextResponse.json({ data: { sentTo: to }, error: null })
    } catch (err: any) {
      return NextResponse.json({ data: null, error: err?.message ?? 'Couldn’t send the test' }, { status: 500 })
    }
  }

  const recipients = typeof b.recipients === 'string' ? parseRecipients(b.recipients) : undefined
  if (b.recipients !== undefined && typeof b.recipients === 'string' && b.recipients.trim() && !recipients?.length) {
    return NextResponse.json({ data: null, error: 'Check the email addresses: none of them look valid' }, { status: 400 })
  }
  const data = {
    ...(typeof b.enabled === 'boolean' && { reportEnabled: b.enabled }),
    ...(recipients && { reportRecipients: recipients.join(', ') || null }),
  }
  const saved = await prisma.dataSourceConfig.upsert({
    where: { clientId: params.id }, create: { clientId: params.id, ...data }, update: data,
    select: { reportEnabled: true, reportRecipients: true, reportLastSentFor: true },
  })
  return NextResponse.json({ data: saved, error: null })
}
