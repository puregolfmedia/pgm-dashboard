import { NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { type Area, DEFAULT_WORDS, matchesArea } from '@/lib/areas'

// Sample data for a demo club, so prospects can be shown a realistic
// dashboard without connecting any of their accounts. Numbers are made up but
// stable (seeded), and shaped exactly like each tab's real data.

type Kind = 'overview' | 'visitors' | 'membership' | 'email' | 'paid-social' | 'pages' | 'utms' | 'seo'

/** Return sample data if this club is a demo club, otherwise null. */
export async function demoResponse(clientId: string | null | undefined, kind: Kind, days: number, area: Area = 'all') {
  if (!clientId) return null
  const client = await prisma.client.findUnique({ where: { id: clientId }, select: { isDemo: true } })
  if (!client?.isDemo) return null
  return NextResponse.json({ data: demoData(kind, days, area), lastUpdated: new Date().toISOString(), error: null })
}

// Roughly how a club's visits split between its golf and clubhouse pages
const AREA_SHARE: Record<Area, number> = { all: 1, golf: 0.5, clubhouse: 0.38 }

function rng(seed: number) {
  let s = seed
  return () => { s = (s * 16807) % 2147483647; return (s - 1) / 2147483646 }
}

const nf = (n: number) => new Intl.NumberFormat('en-GB').format(Math.round(n))
const gbp = (n: number) => new Intl.NumberFormat('en-GB', { style: 'currency', currency: 'GBP', maximumFractionDigits: 2 }).format(n)
const metric = (value: string, change: number, days: number) => ({ value, change, changePeriod: `vs prior ${days} days` })

function daily(days: number, base: number, seed: number) {
  const r = rng(seed)
  return Array.from({ length: days }, (_, i) => {
    const d = new Date()
    d.setDate(d.getDate() - (days - i)) // up to yesterday
    const weekend = d.getDay() === 0 || d.getDay() === 6 ? 1.4 : 1
    const trend = 0.8 + (i / days) * 0.5
    return { date: d.toISOString().slice(0, 10).replace(/-/g, ''), bookings: Math.round(base * weekend * trend * (0.6 + r() * 0.8)) }
  })
}

export function demoData(kind: Kind, days: number, area: Area = 'all'): unknown {
  const share = AREA_SHARE[area]
  const scale = (days / 30) * share
  const words = area === 'all' ? null : DEFAULT_WORDS[area]
  switch (kind) {
    case 'overview': {
      const dailyBookings = daily(days, area === 'golf' ? 1.4 : area === 'clubhouse' ? 2.2 : 3.6, 7)
      const bookings = dailyBookings.reduce((s, d) => s + d.bookings, 0)
      const spend = 420 * scale
      return {
        metrics: {
          sessions: metric(nf(4180 * scale), 18, days),
          bookingStarts: metric(nf(bookings), 24, days),
          costPerBooking: metric(gbp(spend / Math.max(bookings, 1)), -12, days),
          ctr: metric('2.4%', 9, days),
          adSpend: metric(gbp(spend), 5, days),
          roas: metric('6.8x', 21, days),
        },
        dailyBookings,
        trafficSources: [
          { source: 'Organic Search', sessions: Math.round(1650 * scale) },
          { source: 'Direct', sessions: Math.round(1120 * scale) },
          { source: 'Paid Social', sessions: Math.round(640 * scale) },
          { source: 'Organic Social', sessions: Math.round(380 * scale) },
          { source: 'Email', sessions: Math.round(250 * scale) },
          { source: 'Referral', sessions: Math.round(140 * scale) },
        ],
        landingPages: demoPages(days / 30).filter((p) => matchesArea(p.page, words)),
        warnings: [],
        labels: { booking: area === 'clubhouse' ? 'Christmas enquiries' : 'Clicks' },
      }
    }
    case 'visitors': {
      const r = rng(23)
      const dailySessions = Array.from({ length: days }, (_, i) => {
        const d = new Date()
        d.setDate(d.getDate() - (days - i)) // up to yesterday
        const weekend = d.getDay() === 0 || d.getDay() === 6 ? 1.3 : 1
        const base = 139 * share * weekend * (0.85 + (i / days) * 0.3)
        return {
          date: d.toISOString().slice(0, 10).replace(/-/g, ''),
          sessions: Math.round(base * (0.8 + r() * 0.4)),
          previous: Math.round(base * 0.82 * (0.8 + r() * 0.4)),
          // Same weekday 4 weeks earlier, so it carries the same weekend lift
          weeksAgo: Math.round(base * 0.88 * (0.85 + r() * 0.3)),
        }
      })
      const shift = (n: number) => { const d = new Date(); d.setDate(d.getDate() - n); return d.toISOString().slice(0, 10) }
      return {
        totalUsers: Math.round(3050 * scale), newUsers: Math.round(2210 * scale), sessions: Math.round(4180 * scale),
        bounceRate: 0.38, avgSessionDuration: 112, pagesPerSession: 2.8, engagementRate: 0.62,
        previous: {
          totalUsers: Math.round(2640 * scale), newUsers: Math.round(1930 * scale), sessions: Math.round(3540 * scale),
          avgSessionDuration: 101, pagesPerSession: 2.6, engagementRate: 0.58,
        },
        deviceBreakdown: [
          { device: 'mobile', sessions: Math.round(2840 * scale) },
          { device: 'desktop', sessions: Math.round(1180 * scale) },
          { device: 'tablet', sessions: Math.round(160 * scale) },
        ],
        channelBreakdown: [
          { channel: 'Organic Search', sessions: Math.round(1650 * scale), users: Math.round(1290 * scale), enquiries: Math.round(34 * scale) },
          { channel: 'Direct', sessions: Math.round(1120 * scale), users: Math.round(860 * scale), enquiries: Math.round(21 * scale) },
          { channel: 'Paid Social', sessions: Math.round(640 * scale), users: Math.round(520 * scale), enquiries: Math.round(38 * scale) },
          { channel: 'Organic Social', sessions: Math.round(380 * scale), users: Math.round(250 * scale), enquiries: Math.round(4 * scale) },
          { channel: 'Email', sessions: Math.round(250 * scale), users: Math.round(130 * scale), enquiries: Math.round(13 * scale) },
          { channel: 'Referral', sessions: Math.round(140 * scale), users: Math.round(110 * scale), enquiries: Math.round(2 * scale) },
        ],
        dailySessions,
        members: { sessions: Math.round(1310 * scale), people: Math.round(420 * scale), previous: { sessions: Math.round(1240 * scale), people: Math.round(405 * scale) } },
        fourWeeksEarlier: {
          start: shift(days + 28), end: shift(29),
          sessions: dailySessions.reduce((t, d) => t + d.weeksAgo, 0), totalUsers: Math.round(2780 * scale), newUsers: Math.round(2010 * scale), partial: false,
        },
      }
    }
    case 'membership': {
      const trend = daily(days, 0.6, 11)
      const total = trend.reduce((sum, d) => sum + d.bookings, 0)
      // Monthly membership value, building from £348k towards a £500k target
      const months = [[-4, 341000, 405], [-3, 343500, 407], [-2, 345000, 409], [-1, 348000, 412], [0, 361500, 426]]
      const history = months.map(([offset, value, members]) => {
        const d = new Date(); d.setDate(1); d.setMonth(d.getMonth() + offset)
        return { date: d.toISOString(), value, members }
      })
      const target = new Date(); target.setMonth(target.getMonth() + 10, 1)
      return {
        goal: { baseline: 348000, target: 500000, targetDate: target.toISOString() },
        history,
        enquiries: {
          label: 'Membership enquiries', total, change: 15, daily: trend,
          channels: [
            { channel: 'Organic Search', count: Math.round(total * 0.42) },
            { channel: 'Paid Social', count: Math.round(total * 0.28) },
            { channel: 'Direct', count: Math.round(total * 0.18) },
            { channel: 'Email', count: Math.round(total * 0.12) },
          ].filter((c) => c.count > 0),
        },
      }
    }
    case 'email': {
      const campaigns = [
        { id: 'd1', name: 'Book your Christmas party at the club', daysAgo: 4, sent: 1840, open: 0.24, click: 0.031 },
        { id: 'd2', name: 'Sunday lunch is back — book a table', daysAgo: 18, sent: 1826, open: 0.21, click: 0.022 },
        { id: 'd3', name: 'Winter membership offer', daysAgo: 27, sent: 1810, open: 0.19, click: 0.017 },
        { id: 'd4', name: 'Green fee deals for December', daysAgo: 11, sent: 1832, open: 0.2, click: 0.026 },
      ].filter((c) => c.daysAgo <= days && matchesArea(c.name, words)).map((c) => {
        const d = new Date(); d.setDate(d.getDate() - c.daysAgo)
        return {
          id: c.id, name: c.name, sentAt: d.toISOString(), sent: c.sent,
          opened: Math.round(c.sent * c.open), clicked: Math.round(c.sent * c.click),
          bounced: 14, unsubscribed: 4, openRate: c.open * 100, clickRate: Math.round(c.click * 1000) / 10,
          ...(c.id === 'd1' && {
            abTest: {
              tested: 'Subject line', winnerCriteria: 'opens', testSize: 30, waitHours: 4,
              variants: [
                { label: 'A', description: 'Book your Christmas party at the club', recipients: 276, openRate: 26.4, clickRate: 3.6, winner: true },
                { label: 'B', description: 'Your festive night out, sorted 🎄', recipients: 276, openRate: 19.9, clickRate: 2.5, winner: false },
              ],
            },
          }),
        }
      })
      const avg = (f: (c: any) => number) => campaigns.length ? Math.round(campaigns.reduce((s, c) => s + f(c), 0) / campaigns.length * 10) / 10 : 0
      return {
        totalSent: campaigns.reduce((s, c) => s + c.sent, 0),
        avgOpenRate: avg((c) => c.openRate), avgClickRate: avg((c) => c.clickRate),
        avgBounceRate: avg((c) => (c.bounced / c.sent) * 100), avgUnsubscribeRate: avg((c) => (c.unsubscribed / c.sent) * 100),
        campaigns,
      }
    }
    case 'paid-social': {
      const spend = 420 * scale
      return {
        metrics: {
          spend: { value: gbp(spend), change: 5 },
          impressions: { value: nf(61200 * scale), change: 12 },
          clicks: { value: nf(1470 * scale), change: 16 },
          ctr: { value: '2.40%', change: 9 },
          cpm: { value: gbp(spend / (61.2 * scale)), change: -6 },
          cpc: { value: gbp(spend / (1470 * scale)), change: -9 },
          roas: { value: '6.8x', change: 21 },
        },
        campaigns: [
          { name: 'Christmas parties — local video views', spend: 180 * scale, impressions: Math.round(32100 * scale), clicks: Math.round(610 * scale), ctr: 1.9, roas: null },
          { name: 'Christmas parties — retargeting', spend: 140 * scale, impressions: Math.round(14800 * scale), clicks: Math.round(560 * scale), ctr: 3.78, roas: 11.2 },
          { name: 'Sunday lunch — 10 miles', spend: 100 * scale, impressions: Math.round(14300 * scale), clicks: Math.round(300 * scale), ctr: 2.1, roas: 4.1 },
        ],
      }
    }
    case 'pages':
      return demoPages(scale)
    case 'utms':
      return [
        { source: 'facebook', medium: 'paid_social', campaign: 'christmas_parties_2026', sessions: Math.round(540 * scale), bookingStarts: Math.round(38 * scale), conversionRate: 7 },
        { source: 'mailchimp', medium: 'email', campaign: 'christmas_party_launch', sessions: Math.round(210 * scale), bookingStarts: Math.round(19 * scale), conversionRate: 9 },
        { source: 'instagram', medium: 'paid_social', campaign: 'sunday_lunch', sessions: Math.round(160 * scale), bookingStarts: Math.round(6 * scale), conversionRate: 3.8 },
        { source: 'google', medium: 'organic', campaign: '(organic)', sessions: Math.round(1650 * scale), bookingStarts: Math.round(22 * scale), conversionRate: 1.3 },
      ]
    case 'seo': {
      const end = new Date(); end.setDate(end.getDate() - 2)
      const start = new Date(end); start.setDate(end.getDate() - (days - 1))
      const row = (key: string, clicks: number, impressions: number, position: number) =>
        ({ key, clicks: Math.round(clicks * scale), impressions: Math.round(impressions * scale), ctr: Math.round((clicks / impressions) * 1000) / 10, position })
      return {
        current: { clicks: Math.round(1320 * scale), impressions: Math.round(38400 * scale), ctr: 3.4, position: 14.2 },
        previous: { clicks: Math.round(1140 * scale), impressions: Math.round(35100 * scale), ctr: 3.2, position: 16.8 },
        topQueries: [
          row('demo golf club', 410, 1900, 1.2), row('christmas party venue near me', 96, 5200, 7.4),
          row('golf club christmas lunch', 71, 2300, 5.1), row('wedding venue golf club', 44, 3100, 9.8),
          row('sunday lunch near me', 38, 6400, 12.6), row('golf membership prices', 35, 1700, 8.3),
          row('green fees near me', 31, 2900, 9.1), row('golf society days', 22, 1300, 6.4),
        ].filter((q) => matchesArea(q.key, words)),
        topPages: [
          row('https://example.com/', 620, 9800, 3.1), row('https://example.com/christmas-parties/', 180, 7600, 6.2),
          row('https://example.com/weddings/', 95, 4900, 8.9), row('https://example.com/membership/', 88, 3600, 7.7),
        ],
        topMovers: ([
          { key: 'golf membership prices', previousPosition: 13.6, position: 8.3, change: 5.3, impressions: Math.round(1700 * scale), newOnPage1: true },
          { key: 'christmas party venue near me', previousPosition: 11.2, position: 7.4, change: 3.8, impressions: Math.round(5200 * scale), newOnPage1: true },
          { key: 'sunday lunch near me', previousPosition: 17.9, position: 12.6, change: 5.3, impressions: Math.round(6400 * scale), newOnPage1: false },
          { key: 'golf club christmas lunch', previousPosition: 7.8, position: 5.1, change: 2.7, impressions: Math.round(2300 * scale), newOnPage1: false },
        ] as any[]).filter((q) => matchesArea(q.key, words)),
        startDate: start.toISOString().slice(0, 10),
        endDate: end.toISOString().slice(0, 10),
      }
    }
  }
}

function demoPages(scale: number) {
  return [
    { page: '/', sessions: 1620, bookingStarts: 28 },
    { page: '/christmas-parties/', sessions: 690, bookingStarts: 61 },
    { page: '/clubhouse/sunday-lunch/', sessions: 410, bookingStarts: 17 },
    { page: '/weddings/', sessions: 330, bookingStarts: 9 },
    { page: '/membership/', sessions: 290, bookingStarts: 6 },
    { page: '/visitors/green-fees/', sessions: 240, bookingStarts: 3 },
    { page: '/clubhouse/', sessions: 205, bookingStarts: 7 },
    { page: '/contact-us/', sessions: 180, bookingStarts: 12 },
    { page: '/christmas-parties/menus/', sessions: 150, bookingStarts: 14 },
    { page: '/societies/', sessions: 120, bookingStarts: 2 },
    { page: '/the-course/', sessions: 110, bookingStarts: 0 },
    { page: '/news/new-years-eve-party/', sessions: 95, bookingStarts: 5 },
    { page: '/weddings/gallery/', sessions: 70, bookingStarts: 1 },
    { page: '/clubhouse/function-rooms/', sessions: 60, bookingStarts: 3 },
    { page: '/junior-golf/', sessions: 45, bookingStarts: 0 },
    { page: '/membership/categories/', sessions: 40, bookingStarts: 1 },
  ].map((p) => {
    const sessions = Math.round(p.sessions * scale)
    const bookingStarts = Math.round(p.bookingStarts * scale)
    return { page: p.page, sessions, bookingStarts, conversionRate: sessions ? Math.round((bookingStarts / sessions) * 1000) / 10 : 0 }
  })
}
