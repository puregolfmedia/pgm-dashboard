import { NextResponse } from 'next/server'
import { rangeFromParams } from '@/lib/dateRange'
import { auth } from '@/lib/auth'
import { prisma } from '@/lib/prisma'
import { landingPageFor } from '@/lib/landingPages'

// Visits and button clicks on the club's own enquiry site (see lib/landingPages).
// Read live each time: the site counts them itself, so there's no delay.

const DEMO = {
  views: 1840, visitors: 1312, clicks: 655, teeTimeClicks: 402, enquiries: 58,
  previous: { views: 1505, visitors: 1090, clicks: 540, teeTimeClicks: 318, enquiries: 44 },
  today: { views: 61, visitors: 47, clicks: 22, teeTimeClicks: 14, enquiries: 2 },
  buttons: [
    { label: 'Book a tee time (BRS)', count: 402 }, { label: 'Membership – Enquire now', count: 96 },
    { label: 'Societies – Enquire now', count: 61 }, { label: 'Lessons – Enquire now', count: 38 },
    { label: 'Call the club', count: 27 }, { label: 'Event hire – Enquire now', count: 19 },
    { label: 'Hennerton main website (Home)', count: 12 },
  ],
  pages: [
    { page: '/', views: 1290 }, { page: '/enquire/membership', views: 211 }, { page: '/enquire/societies', views: 148 },
    { page: '/enquire/lessons', views: 102 }, { page: '/enquire/events', views: 89 },
  ],
  sources: [
    { source: 'facebook', count: 702 }, { source: 'instagram', count: 455 },
    { source: 'Direct (typed in, a link in an app or a QR code)', count: 390 }, { source: 'google.com', count: 160 },
  ],
  daily: [], teeTimeLabel: 'Book a tee time (BRS)',
  forms: [
    { form: 'Societies', page: '/enquire/societies', views: 148, visitors: 121, enquiries: 14, conversionRate: 11.6 },
    { form: 'Membership', page: '/enquire/membership', views: 211, visitors: 170, enquiries: 26, conversionRate: 15.3 },
    { form: 'Lessons', page: '/enquire/lessons', views: 102, visitors: 88, enquiries: 9, conversionRate: 10.2 },
    { form: 'Event hire', page: '/enquire/events', views: 89, visitors: 74, enquiries: 9, conversionRate: 12.2 },
  ],
}
const DEMO_CTAS = [
  { label: 'Societies – Enquire now' }, { label: 'Membership – Enquire now' }, { label: 'Book a tee time (BRS)', name: 'Tee Times – Book Now (to BRS)' },
  { label: 'Lessons – Enquire now' }, { label: 'Event hire – Enquire now' }, { label: 'Call the club', name: 'Phone number (tapped)' },
  { label: 'Hennerton main website (Home)', name: 'Home (main website)' },
]

// Every day in the range, with nothing recorded counted as zero, so the chart shows quiet days
function fillDays(daily: any[] | undefined, start: string, end: string) {
  const byDay = new Map((daily ?? []).map((d: any) => [String(d.date).slice(0, 10), d]))
  const out: { date: string; views: number; visitors: number; clicks: number }[] = []
  for (let d = new Date(`${start}T12:00:00Z`); d <= new Date(`${end}T12:00:00Z`); d.setUTCDate(d.getUTCDate() + 1)) {
    const key = d.toISOString().slice(0, 10)
    const r: any = byDay.get(key)
    out.push({ date: key, views: r?.views ?? 0, visitors: r?.visitors ?? 0, clicks: r?.clicks ?? 0 })
  }
  return out
}

// A believable shape for the demo club: busier at weekends
function demoDaily(start: string, end: string) {
  return fillDays([], start, end).map((d, i) => {
    const wd = new Date(`${d.date}T12:00:00Z`).getUTCDay()
    const views = Math.round(48 + (wd === 0 || wd === 6 ? 22 : 0) + 9 * Math.sin(i / 2.3))
    return { ...d, views, visitors: Math.round(views * 0.72), clicks: Math.round(views * 0.35) }
  })
}

const pct = (now: number, before?: number | null) => (before ? Math.round(((now - before) / before) * 100) : 0)

export async function GET(request: Request) {
  const session = await auth()
  if (!session?.user) return NextResponse.json({ data: null, error: 'Unauthorized' }, { status: 401 })
  const user = session.user as any
  const url = new URL(request.url)
  const clientId = url.searchParams.get('clientId') ?? user.clientId
  if (user.role !== 'ADMIN' && clientId !== user.clientId) return NextResponse.json({ data: null, error: 'Forbidden' }, { status: 403 })
  const range = rangeFromParams(url.searchParams)

  const client = clientId ? await prisma.client.findUnique({ where: { id: clientId }, select: { name: true, slug: true, isDemo: true } }) : null
  if (!client) return NextResponse.json({ data: null, error: 'Not found' }, { status: 404 })
  const site = client.isDemo ? { name: 'Landing page', url: '', ctas: DEMO_CTAS } : landingPageFor(client)
  if (!site) return NextResponse.json({ data: null, error: 'Enquiry page not configured' }, { status: 404 })
  // Every main button, including any not clicked yet, most clicked first
  const ctaClicks = (d: any) => site.ctas
    .map((c) => {
      const b = (d.buttons ?? []).find((x: any) => x.label === c.label)
      // Each person counts once a day per button, however often they click it
      // (older figures without a people count fall back to clicks)
      const people = b?.people ?? b?.count ?? 0
      return { name: c.name ?? c.label, count: people, people, allClicks: b?.count ?? 0 }
    })
    .sort((a, b) => b.count - a.count)
  const withChanges = (d: any) => ({
    ...d, daily: client.isDemo ? demoDaily(range.start, range.end) : fillDays(d.daily, range.start, range.end), site: { name: site.name, url: site.url }, ctas: ctaClicks(d),
    changes: {
      views: pct(d.views, d.previous?.views), visitors: pct(d.visitors, d.previous?.visitors),
      teeTimeClicks: pct(d.teeTimeClicks, d.previous?.teeTimeClicks), enquiries: pct(d.enquiries, d.previous?.enquiries),
      clicks: pct(d.clicks, d.previous?.clicks),
    },
  })
  if (client.isDemo) return NextResponse.json({ data: withChanges(DEMO), error: null })

  const secret = process.env.INTAKE_RELAY_SECRET
  if (!secret || !('statsUrl' in site)) return NextResponse.json({ data: null, error: 'Enquiry page not configured' }, { status: 503 })
  const statsUrl = new URL(site.statsUrl)
  statsUrl.search = new URLSearchParams({ from: range.start, to: range.end, prevFrom: range.prevStart, prevTo: range.prevEnd }).toString()
  try {
    const res = await fetch(statsUrl, { headers: { 'x-pgm-relay-secret': secret }, cache: 'no-store', signal: AbortSignal.timeout(10_000) })
    const body = await res.json().catch(() => null)
    if (!res.ok || !body?.ok) throw new Error(body?.error ?? `HTTP ${res.status}`)
    return NextResponse.json({ data: withChanges(body.data), error: null })
  } catch (err: any) {
    console.error('[landing]', err)
    return NextResponse.json({ data: null, error: user.role === 'ADMIN' ? `Couldn’t load ${site.name}: ${err?.message}` : `Couldn’t load ${site.name} — please refresh.` }, { status: 503 })
  }
}
