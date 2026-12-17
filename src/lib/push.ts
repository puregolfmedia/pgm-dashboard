import webpush from 'web-push'
import { prisma } from './prisma'
import { logEvent } from './crm'
import type { EnquiryType } from '@/generated/prisma/client'

// Phone notifications ("web push") for new enquiries. Staff turn them on from the
// enquiries page on each phone; the dashboard then buzzes that phone when an enquiry
// of a kind they chose arrives. Needs VAPID_PUBLIC_KEY and VAPID_PRIVATE_KEY in Vercel.

export const pushPublicKey = () => process.env.VAPID_PUBLIC_KEY || null
export const canPush = () => !!(process.env.VAPID_PUBLIC_KEY && process.env.VAPID_PRIVATE_KEY)

let configured = false
function configure() {
  if (configured || !canPush()) return canPush()
  webpush.setVapidDetails(process.env.VAPID_SUBJECT || 'mailto:hello@puregolfmedia.com', process.env.VAPID_PUBLIC_KEY!, process.env.VAPID_PRIVATE_KEY!)
  configured = true
  return true
}

const LABEL: Record<EnquiryType, string> = {
  MEMBERSHIP: 'Membership', GOLF: 'Golf', WEDDING: 'Wedding', SOCIETY: 'Society', DRIVING_RANGE: 'Driving range',
  FUNCTION: 'Function / party', LESSONS: 'Tuition & driving range', WELLNESS: 'Health & wellness', CLUBHOUSE: 'Clubhouse', GENERAL: 'General',
}

export interface PushMessage { title: string; body: string; url: string; tag?: string }

type Sub = { id: string; endpoint: string; p256dh: string; auth: string }

/** Send to these devices; forget any that have been switched off or uninstalled. Returns how many got it. */
export async function sendToSubscriptions(subs: Sub[], msg: PushMessage): Promise<number> {
  if (!subs.length || !configure()) return 0
  const payload = JSON.stringify(msg)
  const results = await Promise.allSettled(subs.map((s) =>
    webpush.sendNotification({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, payload, { TTL: 24 * 3600, urgency: 'high' }),
  ))
  const gone: string[] = [], ok: string[] = []
  results.forEach((r, i) => {
    if (r.status === 'fulfilled') ok.push(subs[i].id)
    else if ([404, 410].includes((r.reason as any)?.statusCode)) gone.push(subs[i].id)
    else console.error('[push]', (r.reason as any)?.statusCode, (r.reason as any)?.body ?? (r.reason as any)?.message)
  })
  await Promise.all([
    gone.length ? prisma.pushSubscription.deleteMany({ where: { id: { in: gone } } }) : null,
    ok.length ? prisma.pushSubscription.updateMany({ where: { id: { in: ok } }, data: { lastSentAt: new Date() } }) : null,
  ])
  return ok.length
}

/** Does this device want this kind of enquiry? Empty means everything. */
export const wantsType = (types: string | null, type: EnquiryType) => !types || types.split(',').includes(type)

/** Notify everyone at the club who asked for this kind of enquiry. Never throws. */
export async function sendEnquiryPush(e: { id: string; clientId: string; type: EnquiryType; name?: string | null; message?: string | null }) {
  try {
    if (!canPush()) return
    const subs = (await prisma.pushSubscription.findMany({ where: { clientId: e.clientId } })).filter((s) => wantsType(s.types, e.type))
    if (!subs.length) return
    const who = e.name?.trim() || 'Someone'
    const sent = await sendToSubscriptions(subs, {
      title: `New ${LABEL[e.type].toLowerCase()} enquiry`,
      body: `${who.slice(0, 60)}${e.message?.trim() ? `: ${e.message.trim().replace(/\s+/g, ' ').slice(0, 120)}` : ''}`,
      url: `/dashboard/enquiries?enquiry=${e.id}`,
      tag: `enquiry-${e.id}`,
    })
    if (sent) await logEvent(prisma, { enquiryId: e.id, clientId: e.clientId }, { id: null, name: 'Automatic' }, 'push', null, null,
      `Phone notification sent to ${sent === 1 ? '1 device' : `${sent} devices`}`)
  } catch (err: any) {
    console.error('[push]', err?.message ?? err)
  }
}
