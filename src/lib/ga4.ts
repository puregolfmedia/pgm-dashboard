import { BetaAnalyticsDataClient } from '@google-analytics/data'
import { decrypt } from './crypto'
import { memberPageFilter } from './members'
import { toRange, type DateRange } from './dateRange'
import type { DailyBooking, LandingPage, TrafficSource } from '@/types/dashboard'

/** Dates a club's figures are trusted from (YYYY-MM-DD). */
export interface TrackingDates {
  /** When the website's analytics started recording */
  websiteFrom?: string | null
  /** When the booking/enquiry event started being counted (e.g. after set-up tests) */
  bookingsFrom?: string | null
  /** Golf or clubhouse view: only count visits that started on a page whose address contains one of these */
  pages?: string[] | null
}

/** Visits that began on a page whose address contains any of the words. */
function pagesFilter(words: string[]) {
  return {
    orGroup: {
      expressions: words.map((w) => ({
        filter: { fieldName: 'landingPagePlusQueryString', stringFilter: { value: w, matchType: 'CONTAINS' as const, caseSensitive: false } },
      })),
    },
  }
}

/** One event, or several separated by commas (e.g. "membership_enquiry, tee_time_click"). */
export function eventFilter(names: string) {
  const list = names.split(',').map((n) => n.trim()).filter(Boolean)
  return list.length > 1
    ? { filter: { fieldName: 'eventName', inListFilter: { values: list } } }
    : { filter: { fieldName: 'eventName', stringFilter: { value: list[0] ?? names, matchType: 'EXACT' as const } } }
}

/** A client whose every report is limited to the chosen pages (golf or clubhouse). */
function scoped(encryptedServiceAccountJson: string, pages?: string[] | null) {
  const client = getClient(encryptedServiceAccountJson)
  if (!pages?.length) return client
  const extra = pagesFilter(pages)
  const runReport = ((req: any, ...rest: any[]) => client.runReport({
    ...req,
    dimensionFilter: req.dimensionFilter ? { andGroup: { expressions: [req.dimensionFilter, extra] } } : extra,
  }, ...rest)) as typeof client.runReport
  return { runReport } as unknown as typeof client
}

const later = (a: string, b?: string | null) => (b && b > a ? b : a)

/** A date window with its start moved up to `from`, or null if the whole window is before it. */
function clip(start: string, end: string, from?: string | null) {
  const s = later(start, from)
  return s <= end ? { startDate: s, endDate: end } : null
}

/** Which day the booking/enquiry event is counted from: the later of the two dates. */
export function bookingsFromDate(t?: TrackingDates) {
  if (!t) return null
  const a = t.websiteFrom ?? null, b = t.bookingsFrom ?? null
  return a && b ? later(a, b) : a ?? b
}

function getClient(encryptedServiceAccountJson: string): BetaAnalyticsDataClient {
  const json = JSON.parse(decrypt(encryptedServiceAccountJson))
  return new BetaAnalyticsDataClient({ credentials: json })
}

interface GA4OverviewResult {
  current: {
    sessions: number
    bookingStarts: number
    bounceRate: number
    avgSessionDuration: number
  }
  previous: {
    sessions: number
    bookingStarts: number
  }
}

export async function fetchGA4Overview(
  propertyId: string,
  encryptedServiceAccountJson: string,
  bookingEventName: string,
  days: number | DateRange = 30,
  tracking?: TrackingDates
): Promise<GA4OverviewResult> {
  const client = scoped(encryptedServiceAccountJson, tracking?.pages)

  const r = toRange(days)

  const from = bookingsFromDate(tracking)
  const countBookings = async (w: { startDate: string; endDate: string } | null) => {
    if (!w) return 0
    const [res] = await client.runReport({
      property: `properties/${propertyId}`,
      dateRanges: [w],
      metrics: [{ name: 'eventCount' }],
      dimensionFilter: eventFilter(bookingEventName),
    })
    return parseFloat(res.rows?.[0]?.metricValues?.[0]?.value ?? '0')
  }
  const [bookingsNow, bookingsPrev] = await Promise.all([
    countBookings(clip(r.start, r.end, from)),
    countBookings(clip(r.prevStart, r.prevEnd, from)),
  ])

  const [sessionsResponse] = await client.runReport({
    property: `properties/${propertyId}`,
    dateRanges: [
      { startDate: r.start, endDate: r.end, name: 'current' },
      { startDate: r.prevStart, endDate: r.prevEnd, name: 'previous' },
    ],
    metrics: [{ name: 'sessions' }, { name: 'bounceRate' }, { name: 'averageSessionDuration' }],
  })

  const getMetric = (rows: any[], dateRangeName: string, metricIndex: number) => {
    const row = rows?.find((r: any) => r.dimensionValues?.[0]?.value === dateRangeName)
    return parseFloat(row?.metricValues?.[metricIndex]?.value ?? '0')
  }

  const sRows = sessionsResponse.rows ?? []

  return {
    current: {
      sessions: getMetric(sRows, 'current', 0),
      bounceRate: getMetric(sRows, 'current', 1),
      avgSessionDuration: getMetric(sRows, 'current', 2),
      bookingStarts: bookingsNow,
    },
    previous: {
      sessions: getMetric(sRows, 'previous', 0),
      bookingStarts: bookingsPrev,
    },
  }
}

export async function fetchGA4DailyBookings(
  propertyId: string,
  encryptedServiceAccountJson: string,
  bookingEventName: string,
  days: number | DateRange = 30,
  tracking?: TrackingDates
): Promise<DailyBooking[]> {
  const client = scoped(encryptedServiceAccountJson, tracking?.pages)
  const r = toRange(days)
  const window = clip(r.start, r.end, bookingsFromDate(tracking))
  if (!window) return []
  const { startDate: start, endDate: end } = window
  const fmt = (d: string) => d

  const [response] = await client.runReport({
    property: `properties/${propertyId}`,
    dateRanges: [{ startDate: fmt(start), endDate: fmt(end) }],
    dimensions: [{ name: 'date' }],
    metrics: [{ name: 'eventCount' }],
    dimensionFilter: eventFilter(bookingEventName),
    orderBys: [{ dimension: { dimensionName: 'date' } }],
  })

  const counts = new Map<string, number>()
  for (const row of response.rows ?? []) {
    counts.set(row.dimensionValues?.[0]?.value ?? '', parseInt(row.metricValues?.[0]?.value ?? '0'))
  }
  if (counts.size === 0) return []

  // GA4 leaves out days with no bookings, which made the chart skip over them.
  // Fill every day from the first recorded booking to today, using 0 where empty.
  const ymd = (d: Date) => d.toISOString().slice(0, 10).replace(/-/g, '')
  const first = Array.from(counts.keys()).sort()[0]
  const day = new Date(`${first.slice(0, 4)}-${first.slice(4, 6)}-${first.slice(6, 8)}T12:00:00Z`)
  const last = end.replace(/-/g, '')
  const result: DailyBooking[] = []
  while (ymd(day) <= last) {
    result.push({ date: ymd(day), bookings: counts.get(ymd(day)) ?? 0 })
    day.setUTCDate(day.getUTCDate() + 1)
  }
  return result
}

export async function fetchGA4TrafficSources(
  propertyId: string,
  encryptedServiceAccountJson: string,
  days: number | DateRange = 30,
  tracking?: TrackingDates
): Promise<TrafficSource[]> {
  const client = scoped(encryptedServiceAccountJson, tracking?.pages)
  const { start, end } = toRange(days)
  const fmt = (d: string) => d

  const [response] = await client.runReport({
    property: `properties/${propertyId}`,
    dateRanges: [{ startDate: fmt(start), endDate: fmt(end) }],
    dimensions: [{ name: 'sessionDefaultChannelGroup' }],
    metrics: [{ name: 'sessions' }],
    orderBys: [{ metric: { metricName: 'sessions' }, desc: true }],
    limit: 8,
  })

  return (response.rows ?? []).map((row) => ({
    source: row.dimensionValues?.[0]?.value ?? 'Unknown',
    sessions: parseInt(row.metricValues?.[0]?.value ?? '0'),
  }))
}

export async function fetchGA4LandingPages(
  propertyId: string,
  encryptedServiceAccountJson: string,
  bookingEventName: string,
  days: number | DateRange = 30,
  tracking?: TrackingDates
): Promise<LandingPage[]> {
  const client = scoped(encryptedServiceAccountJson, tracking?.pages)
  const { start, end } = toRange(days)
  const bookingWindow = clip(start, end, bookingsFromDate(tracking))
  const fmt = (d: string) => d

  const notSetFilter = {
    notExpression: {
      filter: {
        fieldName: 'landingPagePlusQueryString',
        stringFilter: { value: '(not set)', matchType: 'EXACT' as const },
      },
    },
  }

  // Sessions per landing page, and booking events per landing page, fetched
  // separately: an unfiltered eventCount counts every event (page views,
  // scrolls…), not just bookings.
  const [[response], [bookingResponse]] = await Promise.all([
    client.runReport({
      property: `properties/${propertyId}`,
      dateRanges: [{ startDate: fmt(start), endDate: fmt(end) }],
      dimensions: [{ name: 'landingPagePlusQueryString' }],
      metrics: [{ name: 'sessions' }],
      dimensionFilter: notSetFilter,
      orderBys: [{ metric: { metricName: 'sessions' }, desc: true }],
      limit: 50,
    }),
    !bookingWindow ? Promise.resolve([{ rows: [] as any[] }] as const) : client.runReport({
      property: `properties/${propertyId}`,
      dateRanges: [bookingWindow],
      dimensions: [{ name: 'landingPagePlusQueryString' }],
      metrics: [{ name: 'eventCount' }],
      dimensionFilter: {
        andGroup: {
          expressions: [
            notSetFilter,
            eventFilter(bookingEventName),
          ],
        },
      },
      limit: 1000,
    }),
  ])

  const bookingMap = new Map<string, number>()
  for (const row of bookingResponse.rows ?? []) {
    bookingMap.set(row.dimensionValues?.[0]?.value ?? '', parseInt(row.metricValues?.[0]?.value ?? '0'))
  }

  return (response.rows ?? []).map((row) => {
    const sessions = parseInt(row.metricValues?.[0]?.value ?? '0')
    const bookingStarts = bookingMap.get(row.dimensionValues?.[0]?.value ?? '') ?? 0
    return {
      page: row.dimensionValues?.[0]?.value ?? '',
      sessions,
      bookingStarts,
      conversionRate: sessions > 0 ? Math.round((bookingStarts / sessions) * 1000) / 10 : 0,
    }
  })
}

export interface GA4UTMRow {
  source: string
  medium: string
  campaign: string
  sessions: number
  bookingStarts: number
  conversionRate: number
}

export async function fetchGA4UTMs(
  propertyId: string,
  encryptedServiceAccountJson: string,
  bookingEventName: string,
  days: number | DateRange = 30
): Promise<GA4UTMRow[]> {
  const client = getClient(encryptedServiceAccountJson)
  const { start, end } = toRange(days)
  const fmt = (d: string) => d

  const [sessions, bookings] = await Promise.all([
    client.runReport({
      property: `properties/${propertyId}`,
      dateRanges: [{ startDate: fmt(start), endDate: fmt(end) }],
      dimensions: [
        { name: 'sessionSource' },
        { name: 'sessionMedium' },
        { name: 'sessionCampaignName' },
      ],
      metrics: [{ name: 'sessions' }],
      orderBys: [{ metric: { metricName: 'sessions' }, desc: true }],
      limit: 50,
    }),
    client.runReport({
      property: `properties/${propertyId}`,
      dateRanges: [{ startDate: fmt(start), endDate: fmt(end) }],
      dimensions: [
        { name: 'sessionSource' },
        { name: 'sessionMedium' },
        { name: 'sessionCampaignName' },
      ],
      metrics: [{ name: 'eventCount' }],
      dimensionFilter: eventFilter(bookingEventName),
      limit: 50,
    }),
  ])

  // Merge sessions + bookings by source/medium/campaign key
  const bookingMap = new Map<string, number>()
  for (const row of bookings[0].rows ?? []) {
    const key = [
      row.dimensionValues?.[0]?.value,
      row.dimensionValues?.[1]?.value,
      row.dimensionValues?.[2]?.value,
    ].join('|')
    bookingMap.set(key, parseInt(row.metricValues?.[0]?.value ?? '0'))
  }

  return (sessions[0].rows ?? []).map((row) => {
    const source = row.dimensionValues?.[0]?.value ?? ''
    const medium = row.dimensionValues?.[1]?.value ?? ''
    const campaign = row.dimensionValues?.[2]?.value ?? ''
    const s = parseInt(row.metricValues?.[0]?.value ?? '0')
    const b = bookingMap.get(`${source}|${medium}|${campaign}`) ?? 0
    return {
      source,
      medium,
      campaign,
      sessions: s,
      bookingStarts: b,
      conversionRate: s > 0 ? Math.round((b / s) * 1000) / 10 : 0,
    }
  })
}

export interface VisitorTotals {
  totalUsers: number
  newUsers: number
  sessions: number
  avgSessionDuration: number
  pagesPerSession: number
  engagementRate: number
}

export interface GA4VisitorMetrics extends VisitorTotals {
  bounceRate: number
  previous: VisitorTotals
  deviceBreakdown: { device: string; sessions: number }[]
  channelBreakdown: { channel: string; sessions: number; users: number; enquiries: number }[]
  /** One row per day of the chosen dates; `previous` is the matching day of the comparison period,
   *  `weeksAgo` the same weekday 4 weeks earlier (null before tracking began) */
  dailySessions: { date: string; sessions: number; previous: number; weeksAgo?: number | null }[]
  /**
   * The same dates 4 weeks earlier, so weekends line up. When tracking started
   * part-way through, only the days with figures are covered (`partial`), and
   * people counts are left out because they can't be split by day.
   */
  /** Visits and people that included a members-only page (signing in, the diary…) */
  members?: { sessions: number; people: number; previous: { sessions: number; people: number } | null } | null
  fourWeeksEarlier?: { start: string; end: string; sessions: number; totalUsers: number | null; newUsers: number | null; partial: boolean } | null
  /** The pages people spend longest on (average engagement time per view), members' pages left out */
  longestReads?: { path: string; title: string; seconds: number; views: number }[]
}

export async function fetchGA4Visitors(
  propertyId: string,
  encryptedServiceAccountJson: string,
  bookingEventName: string,
  days: number | DateRange = 30,
  tracking?: TrackingDates,
  /** Address parts of members-only pages; see src/lib/members.ts */
  memberPages?: string[]
): Promise<GA4VisitorMetrics> {
  const client = scoped(encryptedServiceAccountJson, tracking?.pages)
  const r = toRange(days)
  const property = `properties/${propertyId}`
  const current = [{ startDate: r.start, endDate: r.end }]
  const both = [
    { startDate: r.start, endDate: r.end, name: 'current' },
    { startDate: r.prevStart, endDate: r.prevEnd, name: 'previous' },
  ]

  const bookingWindow = clip(r.start, r.end, bookingsFromDate(tracking))
  // The same dates 4 weeks earlier (same weekdays), for the chart's comparison button
  const shift = (iso: string) => { const d = new Date(`${iso}T12:00:00Z`); d.setUTCDate(d.getUTCDate() - 28); return d.toISOString().slice(0, 10) }
  const from = tracking?.websiteFrom
  const weeks = { startDate: from && shift(r.start) < from ? from : shift(r.start), endDate: shift(r.end) }
  const weeksFull = !from || shift(r.start) >= from
  const weeksOk = weeks.startDate <= weeks.endDate
  const none = Promise.resolve([{ rows: [] as any[] }] as const)

  const [[summary], [devices], [channels], [channelBookings], [dailyNow], [dailyPrev], [newVsReturning], [weeksSummary], [weeksDaily], [members], [pages]] = await Promise.all([
    client.runReport({
      property,
      dateRanges: both,
      metrics: [
        // activeUsers is what GA4's own reports call "Users", so the figures match what the club sees there
        { name: 'activeUsers' }, { name: 'newUsers' }, { name: 'sessions' }, { name: 'bounceRate' },
        { name: 'averageSessionDuration' }, { name: 'screenPageViewsPerSession' }, { name: 'engagementRate' },
      ],
    }),
    client.runReport({
      property,
      dateRanges: current,
      dimensions: [{ name: 'deviceCategory' }],
      metrics: [{ name: 'sessions' }],
      orderBys: [{ metric: { metricName: 'sessions' }, desc: true }],
    }),
    client.runReport({
      property,
      dateRanges: current,
      dimensions: [{ name: 'sessionDefaultChannelGroup' }],
      metrics: [{ name: 'sessions' }, { name: 'activeUsers' }],
      orderBys: [{ metric: { metricName: 'sessions' }, desc: true }],
      limit: 10,
    }),
    !bookingWindow ? Promise.resolve([{ rows: [] as any[] }] as const) : client.runReport({
      property,
      dateRanges: [bookingWindow],
      dimensions: [{ name: 'sessionDefaultChannelGroup' }],
      metrics: [{ name: 'eventCount' }],
      dimensionFilter: eventFilter(bookingEventName),
      limit: 50,
    }),
    client.runReport({ property, dateRanges: current, dimensions: [{ name: 'date' }], metrics: [{ name: 'sessions' }] }),
    client.runReport({
      property,
      dateRanges: [{ startDate: r.prevStart, endDate: r.prevEnd }],
      dimensions: [{ name: 'date' }],
      metrics: [{ name: 'sessions' }],
    }),
    // People split into first-time and returning, from the same count as "People"
    client.runReport({
      property,
      dateRanges: both,
      dimensions: [{ name: 'newVsReturning' }],
      metrics: [{ name: 'activeUsers' }],
    }),
    !weeksOk ? none : client.runReport({
      property, dateRanges: [weeks], metrics: [{ name: 'activeUsers' }, { name: 'sessions' }, { name: 'newUsers' }],
    }),
    !weeksOk ? none : client.runReport({ property, dateRanges: [weeks], dimensions: [{ name: 'date' }], metrics: [{ name: 'sessions' }] }),
    // Visits that included a members-only page, and the people who made them
    !memberPages?.length ? none : client.runReport({
      property, dateRanges: both, metrics: [{ name: 'sessions' }, { name: 'activeUsers' }], dimensionFilter: memberPageFilter(memberPages),
    }),
    // Time actively spent on each page (the tab in front), for "longest reads"
    client.runReport({
      property, dateRanges: current,
      dimensions: [{ name: 'pagePath' }, { name: 'pageTitle' }],
      metrics: [{ name: 'userEngagementDuration' }, { name: 'screenPageViews' }],
      ...(memberPages?.length ? { dimensionFilter: { notExpression: memberPageFilter(memberPages) } } : {}),
      orderBys: [{ metric: { metricName: 'screenPageViews' }, desc: true }],
      limit: 200,
    // An extra; if Google refuses it, the rest of the website figures still show
    }).catch((err: any) => { console.error('[ga4] longest reads', err?.message ?? err); return [{ rows: [] as any[] }] as const }),
  ])

  // With two date ranges and no other dimension, GA4 labels each row with the range name
  const totals = (name: string) => {
    const row = summary.rows?.find((x: any) => x.dimensionValues?.[0]?.value === name)
    const v = (i: number) => parseFloat(row?.metricValues?.[i]?.value ?? '0')
    // First-time people come from the same people count, split by new vs returning,
    // so they can never exceed it (GA4's separate "new users" event count can)
    const split = newVsReturning.rows?.find((x: any) =>
      x.dimensionValues?.[0]?.value === 'new' && x.dimensionValues?.[1]?.value === name)
    const firstTime = split ? parseFloat(split.metricValues?.[0]?.value ?? '0') : v(1)
    return {
      totalUsers: v(0), newUsers: Math.min(firstTime, v(0)), sessions: v(2), bounceRate: v(3),
      avgSessionDuration: v(4), pagesPerSession: v(5), engagementRate: v(6),
    }
  }
  const memberRow = (name: string) => {
    const row = (members.rows ?? []).find((x: any) => x.dimensionValues?.[0]?.value === name) ?? (name === 'current' && members.rows?.length === 1 ? members.rows[0] : null)
    return row ? { sessions: parseFloat(row.metricValues?.[0]?.value ?? '0'), people: parseFloat(row.metricValues?.[1]?.value ?? '0') } : { sessions: 0, people: 0 }
  }
  const now = totals('current')
  const { bounceRate: _ignored, ...prevTotals } = totals('previous')

  const toMap = (rows: any[] | null | undefined) => {
    const m = new Map<string, number>()
    for (const x of rows ?? []) m.set(x.dimensionValues?.[0]?.value ?? '', parseInt(x.metricValues?.[0]?.value ?? '0'))
    return m
  }
  const bookingsByChannel = toMap(channelBookings.rows)
  const nowByDay = toMap(dailyNow.rows)
  const prevByDay = toMap(dailyPrev.rows)
  const weeksByDay = toMap(weeksDaily.rows)
  const weeksVal = (i: number) => parseFloat(weeksSummary.rows?.[0]?.metricValues?.[i]?.value ?? '0')

  // Every day of the period, lined up with the same position in the comparison period
  const ymd = (d: Date) => d.toISOString().slice(0, 10).replace(/-/g, '')
  // Skip days before the website's tracking started (nothing was recorded then)
  const skip = tracking?.websiteFrom && tracking.websiteFrom > r.start
    ? Math.round((Date.parse(tracking.websiteFrom) - Date.parse(r.start)) / 86_400_000) : 0
  const day = new Date(`${r.start}T12:00:00Z`)
  const prevDay = new Date(`${r.prevStart}T12:00:00Z`)
  day.setUTCDate(day.getUTCDate() + skip)
  prevDay.setUTCDate(prevDay.getUTCDate() + skip)
  const last = r.end.replace(/-/g, '')
  const dailySessions: GA4VisitorMetrics['dailySessions'] = []
  while (ymd(day) <= last) {
    const weeksDay = new Date(day); weeksDay.setUTCDate(weeksDay.getUTCDate() - 28)
    dailySessions.push({
      date: ymd(day), sessions: nowByDay.get(ymd(day)) ?? 0, previous: prevByDay.get(ymd(prevDay)) ?? 0,
      // No figure for days before tracking began
      weeksAgo: weeksOk && (!from || weeksDay.toISOString().slice(0, 10) >= from) ? weeksByDay.get(ymd(weeksDay)) ?? 0 : null,
    })
    day.setUTCDate(day.getUTCDate() + 1)
    prevDay.setUTCDate(prevDay.getUTCDate() + 1)
  }

  // Longest reads: average time on a page per view, among pages seen often enough to trust
  // (at least 20 views, or 10 for a short period). One page can show under a few titles, so group by address.
  const byPage = new Map<string, { title: string; secs: number; views: number; topViews: number }>()
  for (const x of pages.rows ?? []) {
    const path = x.dimensionValues?.[0]?.value ?? ''
    const rawTitle = x.dimensionValues?.[1]?.value ?? ''
    const secs = parseFloat(x.metricValues?.[0]?.value ?? '0'), views = parseFloat(x.metricValues?.[1]?.value ?? '0')
    if (!path || path === '(not set)') continue
    const p = byPage.get(path) ?? { title: '', secs: 0, views: 0, topViews: 0 }
    p.secs += secs; p.views += views
    if (views > p.topViews && rawTitle && rawTitle !== '(not set)') { p.title = rawTitle; p.topViews = views }
    byPage.set(path, p)
  }
  const spanDays = Math.round((Date.parse(r.end) - Date.parse(r.start)) / 86_400_000) + 1
  const minViews = spanDays <= 14 ? 10 : 20
  const niceTitle = (title: string, path: string) => {
    const t = title.split(/\s+[:|–—-]\s+/)[0].trim()
    if (t && t.length <= 60) return path === '/' ? 'Home page' : t
    const last = path.split('/').filter(Boolean).pop()
    return last ? last.replace(/[-_]+/g, ' ').replace(/^./, (c) => c.toUpperCase()) : 'Home page'
  }
  const longestReads = Array.from(byPage.entries())
    .filter(([, p]) => p.views >= minViews && p.secs > 0)
    .map(([path, p]) => ({ path, title: niceTitle(p.title, path), seconds: p.secs / p.views, views: p.views }))
    .sort((a, b) => b.seconds - a.seconds)
    .slice(0, 3)

  return {
    ...now,
    longestReads,
    previous: prevTotals,
    deviceBreakdown: (devices.rows ?? []).map((x) => ({
      device: x.dimensionValues?.[0]?.value ?? '',
      sessions: parseInt(x.metricValues?.[0]?.value ?? '0'),
    })),
    channelBreakdown: (channels.rows ?? []).map((x) => {
      const channel = x.dimensionValues?.[0]?.value ?? ''
      return {
        channel,
        sessions: parseInt(x.metricValues?.[0]?.value ?? '0'),
        users: parseInt(x.metricValues?.[1]?.value ?? '0'),
        enquiries: bookingsByChannel.get(channel) ?? 0,
      }
    }),
    dailySessions,
    members: memberPages?.length ? { ...memberRow('current'), previous: memberRow('previous') } : null,
    fourWeeksEarlier: weeksOk ? {
      start: weeks.startDate, end: weeks.endDate,
      sessions: weeksVal(1),
      totalUsers: weeksFull ? weeksVal(0) : null,
      newUsers: weeksFull ? Math.min(weeksVal(2), weeksVal(0)) : null,
      partial: !weeksFull,
    } : null,
  }
}

export interface DailyHealthRow {
  date: string // YYYYMMDD
  sessions: number
  keyActions: number
}

/** Daily sessions and key-action counts for the last `days` days (today excluded), with empty days as 0. */
export async function fetchGA4DailyHealth(
  propertyId: string,
  encryptedServiceAccountJson: string,
  keyEventName: string,
  days = 21
): Promise<DailyHealthRow[]> {
  const client = getClient(encryptedServiceAccountJson)
  const end = new Date()
  end.setDate(end.getDate() - 1)
  const start = new Date(end)
  start.setDate(end.getDate() - (days - 1))
  const fmt = (d: Date) => d.toISOString().split('T')[0]
  const range = [{ startDate: fmt(start), endDate: fmt(end) }]

  const [[sessions], [events]] = await Promise.all([
    client.runReport({
      property: `properties/${propertyId}`,
      dateRanges: range,
      dimensions: [{ name: 'date' }],
      metrics: [{ name: 'sessions' }],
    }),
    client.runReport({
      property: `properties/${propertyId}`,
      dateRanges: range,
      dimensions: [{ name: 'date' }],
      metrics: [{ name: 'eventCount' }],
      dimensionFilter: eventFilter(keyEventName),
    }),
  ])

  const toMap = (rows: any[] | null | undefined) => {
    const m = new Map<string, number>()
    for (const r of rows ?? []) m.set(r.dimensionValues?.[0]?.value ?? '', parseInt(r.metricValues?.[0]?.value ?? '0'))
    return m
  }
  const s = toMap(sessions.rows)
  const e = toMap(events.rows)
  const out: DailyHealthRow[] = []
  const day = new Date(start)
  while (fmt(day) <= fmt(end)) {
    const key = fmt(day).replace(/-/g, '')
    out.push({ date: key, sessions: s.get(key) ?? 0, keyActions: e.get(key) ?? 0 })
    day.setDate(day.getDate() + 1)
  }
  return out
}

/** How many times an event happened, split by where the visit came from (Google, ads, email…). */
export async function fetchGA4EventsByChannel(
  propertyId: string,
  encryptedServiceAccountJson: string,
  eventNames: string,
  days: number | DateRange = 30,
  tracking?: TrackingDates
): Promise<{ channel: string; count: number }[]> {
  const client = getClient(encryptedServiceAccountJson)
  const r = toRange(days)
  const window = clip(r.start, r.end, bookingsFromDate(tracking))
  if (!window) return []
  const [res] = await client.runReport({
    property: `properties/${propertyId}`,
    dateRanges: [window],
    dimensions: [{ name: 'sessionDefaultChannelGroup' }],
    metrics: [{ name: 'eventCount' }],
    dimensionFilter: eventFilter(eventNames),
    orderBys: [{ metric: { metricName: 'eventCount' }, desc: true }],
    limit: 10,
  })
  return (res.rows ?? []).map((x) => ({
    channel: x.dimensionValues?.[0]?.value ?? 'Unknown',
    count: parseInt(x.metricValues?.[0]?.value ?? '0'),
  })).filter((x) => x.count > 0)
}

// ─── What people clicked ─────────────────────────────────────────────────────

/** Events sent by the PGM click-tracking and enquiry tags in Google Tag Manager. */
export const CLICK_EVENTS: Record<string, string> = {
  click_phone: 'Phone calls (tapped the number)',
  click_email: 'Emails (tapped the address)',
  click_directions: 'Directions',
  enquiry_submit: 'Enquiry forms sent',
}

/** What each outside website is, when people click through to it. */
const LINK_KINDS: [RegExp, string][] = [
  [/brsgolf\.com/i, 'Book a tee time (BRS)'],
  [/howdidido|clubv1|intelligentgolf/i, 'Members’ booking'],
  [/toptracer/i, 'Toptracer app'],
  [/facebook|instagram|tiktok|youtube|x\.com|twitter|linkedin/i, 'Social media pages'],
  [/google\.[a-z.]+\/maps|maps\.app\.goo|maps\.google|goo\.gl\/maps|waze/i, 'Directions'],
  [/opentable|resdiary|designmynight|tablein/i, 'Table booking'],
]

export interface ClickType { label: string; count: number }

/**
 * Clicks broken down into what they were: tee-time bookings, phone calls,
 * emails, directions, enquiry forms, the club's own counted events, and
 * other websites people clicked through to.
 */
export async function fetchGA4ClickTypes(
  propertyId: string,
  encryptedServiceAccountJson: string,
  clubEvents: string,
  days: number | DateRange,
  tracking?: TrackingDates
): Promise<ClickType[]> {
  const client = getClient(encryptedServiceAccountJson)
  const r = toRange(days)
  const window = clip(r.start, r.end, tracking?.websiteFrom)
  if (!window) return []
  const property = `properties/${propertyId}`
  const own = clubEvents.split(',').map((n) => n.trim()).filter((n) => n && n !== 'click')
  const names = Array.from(new Set([...Object.keys(CLICK_EVENTS), ...own]))

  const [[named], [outbound]] = await Promise.all([
    client.runReport({
      property, dateRanges: [window], dimensions: [{ name: 'eventName' }], metrics: [{ name: 'eventCount' }],
      dimensionFilter: { filter: { fieldName: 'eventName', inListFilter: { values: names } } },
    }),
    // Google Analytics records clicks through to other websites by itself ("click", with the site's address)
    client.runReport({
      property, dateRanges: [window], dimensions: [{ name: 'linkDomain' }], metrics: [{ name: 'eventCount' }],
      dimensionFilter: { filter: { fieldName: 'eventName', stringFilter: { value: 'click', matchType: 'EXACT' as const } } },
      orderBys: [{ metric: { metricName: 'eventCount' }, desc: true }], limit: 50,
    }),
  ])

  const totals = new Map<string, number>()
  const add = (label: string, n: number) => { if (n > 0) totals.set(label, (totals.get(label) ?? 0) + n) }
  const humanise = (e: string) => e.replace(/[_-]+/g, ' ').replace(/^\w/, (c) => c.toUpperCase())

  for (const row of named.rows ?? []) {
    const name = row.dimensionValues?.[0]?.value ?? ''
    add(CLICK_EVENTS[name] ?? humanise(name), parseInt(row.metricValues?.[0]?.value ?? '0'))
  }
  for (const row of outbound.rows ?? []) {
    const domain = row.dimensionValues?.[0]?.value ?? ''
    if (!domain || domain === '(not set)') continue
    const kind = LINK_KINDS.find(([re]) => re.test(domain))?.[1] ?? 'Other websites'
    add(kind, parseInt(row.metricValues?.[0]?.value ?? '0'))
  }
  return Array.from(totals, ([label, count]) => ({ label, count })).sort((a, b) => b.count - a.count)
}
