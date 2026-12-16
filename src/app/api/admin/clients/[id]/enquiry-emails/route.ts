import { NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { requireAdmin } from '@/lib/access'
import { canSendEmail, parseRecipients, sendEmail } from '@/lib/report'
import { renderAck, renderAlert } from '@/lib/enquiryEmails'

// The club's enquiry emails: the confirmation to the enquirer and the alert to staff.
// GET: settings (?preview=ack|alert shows the email). POST: save settings, or send a test ({ test, to }).

const FIELDS = { ackEnabled: true, ackReplyTo: true, ackFromEmail: true, ackMessage: true, alertEmails: true, alertEventEmails: true } as const

const sample = (clientId: string) => ({
  id: 'sample', clientId, type: 'MEMBERSHIP' as const, receivedAt: new Date(),
  name: 'Alex Sample', email: 'alex@example.com', phone: '07700 900123',
  message: 'Hi, I’m interested in a full membership and would love to look around the course. When could I come in?',
  sourceDetail: '/membership/join-club/', utmSource: 'google', utmMedium: 'organic', utmCampaign: null,
})

export async function GET(request: Request, { params }: { params: { id: string } }) {
  if (!await requireAdmin()) return NextResponse.json({ data: null, error: 'Forbidden' }, { status: 403 })
  const [settings, client] = await Promise.all([
    prisma.crmSettings.findUnique({ where: { clientId: params.id }, select: FIELDS }),
    prisma.client.findUnique({ where: { id: params.id }, select: { name: true } }),
  ])
  if (!client) return NextResponse.json({ data: null, error: 'Club not found' }, { status: 404 })
  const preview = new URL(request.url).searchParams.get('preview')
  if (preview) {
    const email = preview === 'alert' ? renderAlert(client.name, sample(params.id)) : renderAck(client.name, sample(params.id), settings?.ackMessage)
    return new NextResponse(email.html, { headers: { 'Content-Type': 'text/html; charset=utf-8' } })
  }
  return NextResponse.json({
    data: { ...(settings ?? { ackEnabled: false, ackReplyTo: null, ackFromEmail: null, ackMessage: null, alertEmails: null, alertEventEmails: null }), canSend: canSendEmail() },
    error: null,
  })
}

export async function POST(request: Request, { params }: { params: { id: string } }) {
  if (!await requireAdmin()) return NextResponse.json({ data: null, error: 'Forbidden' }, { status: 403 })
  const b = await request.json().catch(() => ({}))
  const client = await prisma.client.findUnique({ where: { id: params.id }, select: { name: true } })
  if (!client) return NextResponse.json({ data: null, error: 'Club not found' }, { status: 404 })

  if (b.test) {
    const to = parseRecipients(b.to)
    if (!to.length) return NextResponse.json({ data: null, error: 'Enter a valid email address for the test' }, { status: 400 })
    const settings = await prisma.crmSettings.findUnique({ where: { clientId: params.id }, select: FIELDS })
    try {
      if (b.test === 'alert') {
        const email = renderAlert(client.name, sample(params.id))
        await sendEmail(to, { ...email, subject: `[Test] ${email.subject}` })
      } else {
        const email = renderAck(client.name, sample(params.id), settings?.ackMessage)
        await sendEmail(to, { ...email, subject: `[Test] ${email.subject}` }, { fromName: client.name, fromAddress: settings?.ackFromEmail, replyTo: settings?.ackReplyTo })
      }
      return NextResponse.json({ data: { sentTo: to }, error: null })
    } catch (err: any) {
      return NextResponse.json({ data: null, error: err?.message ?? 'Couldn’t send the test' }, { status: 500 })
    }
  }

  const list = (v: unknown, label: string) => {
    if (typeof v !== 'string') return undefined
    const ok = parseRecipients(v)
    if (v.trim() && !ok.length) throw new Error(`Check the ${label}: none of them look like email addresses`)
    return ok.join(', ') || null
  }
  let data: Record<string, unknown>
  try {
    data = {
      ...(typeof b.ackEnabled === 'boolean' && { ackEnabled: b.ackEnabled }),
      ...(typeof b.ackMessage === 'string' && { ackMessage: b.ackMessage.trim().slice(0, 1000) || null }),
      ...(b.ackFromEmail !== undefined && { ackFromEmail: list(b.ackFromEmail, 'send-from address')?.split(', ')[0] ?? null }),
      ...(b.ackReplyTo !== undefined && { ackReplyTo: list(b.ackReplyTo, 'reply-to address')?.split(', ')[0] ?? null }),
      ...(b.alertEmails !== undefined && { alertEmails: list(b.alertEmails, 'alert addresses') }),
      ...(b.alertEventEmails !== undefined && { alertEventEmails: list(b.alertEventEmails, 'weddings, functions and clubhouse addresses') }),
    }
  } catch (err: any) {
    return NextResponse.json({ data: null, error: err.message }, { status: 400 })
  }
  const saved = await prisma.crmSettings.upsert({
    where: { clientId: params.id }, create: { clientId: params.id, ...data }, update: data, select: FIELDS,
  })
  return NextResponse.json({ data: saved, error: null })
}
