import { NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { resolveClientAccess } from '@/lib/access'
import { canPush, pushPublicKey, sendToSubscriptions } from '@/lib/push'
import { ENQUIRY_TYPES } from '@/lib/crm'

// This device's phone notifications for the club's new enquiries.
// GET ?endpoint=… : the key the browser needs, and whether this device is signed up.
// POST { subscription, types } : sign this device up (or change its types).
// POST { test: true, endpoint } : send this device a test notification.
// DELETE { endpoint } : stop notifications on this device.

const cleanTypes = (v: unknown) => {
  if (!Array.isArray(v)) return null
  const ok = v.filter((t) => ENQUIRY_TYPES.some((x) => x.value === t))
  return ok.length && ok.length < ENQUIRY_TYPES.length ? ok.join(',') : null
}

export async function GET(request: Request) {
  const access = await resolveClientAccess(request)
  if (access instanceof NextResponse) return access
  const endpoint = new URL(request.url).searchParams.get('endpoint')
  const sub = endpoint ? await prisma.pushSubscription.findUnique({ where: { endpoint } }) : null
  const mine = sub && sub.userId === access.user.id && sub.clientId === access.clientId
  return NextResponse.json({
    data: {
      available: canPush(), publicKey: pushPublicKey(),
      subscribed: !!mine, types: mine ? (sub!.types?.split(',') ?? null) : null,
    },
    error: null,
  })
}

export async function POST(request: Request) {
  const access = await resolveClientAccess(request)
  if (access instanceof NextResponse) return access
  if (!canPush()) return NextResponse.json({ data: null, error: 'Phone notifications aren’t set up yet (VAPID keys missing in Vercel).' }, { status: 503 })
  const b = await request.json().catch(() => ({}))

  if (b.test) {
    const sub = typeof b.endpoint === 'string' ? await prisma.pushSubscription.findUnique({ where: { endpoint: b.endpoint } }) : null
    if (!sub || sub.userId !== access.user.id) return NextResponse.json({ data: null, error: 'Turn notifications on for this device first' }, { status: 404 })
    const sent = await sendToSubscriptions([sub], { title: 'Notifications are working', body: 'You’ll get one like this whenever a new enquiry arrives.', url: '/dashboard/enquiries', tag: 'test' })
    return sent ? NextResponse.json({ data: { sent }, error: null })
      : NextResponse.json({ data: null, error: 'This device didn’t accept the test. Turn notifications off and on again.' }, { status: 502 })
  }

  const s = b.subscription
  const endpoint = s?.endpoint, p256dh = s?.keys?.p256dh, auth = s?.keys?.auth
  if (typeof endpoint !== 'string' || !/^https:\/\//.test(endpoint) || endpoint.length > 1000 || typeof p256dh !== 'string' || typeof auth !== 'string')
    return NextResponse.json({ data: null, error: 'This browser sent an unusable subscription' }, { status: 400 })
  const data = {
    userId: access.user.id, clientId: access.clientId, p256dh: p256dh.slice(0, 200), auth: auth.slice(0, 100),
    types: cleanTypes(b.types), device: (request.headers.get('user-agent') ?? '').slice(0, 200),
  }
  await prisma.pushSubscription.upsert({ where: { endpoint }, create: { endpoint, ...data }, update: data })
  return NextResponse.json({ data: { subscribed: true, types: data.types?.split(',') ?? null }, error: null })
}

export async function DELETE(request: Request) {
  const access = await resolveClientAccess(request)
  if (access instanceof NextResponse) return access
  const b = await request.json().catch(() => ({}))
  if (typeof b.endpoint === 'string') await prisma.pushSubscription.deleteMany({ where: { endpoint: b.endpoint, userId: access.user.id } })
  return NextResponse.json({ data: { subscribed: false }, error: null })
}
