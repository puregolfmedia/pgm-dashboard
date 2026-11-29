// One definition of "which dates" for every tab: a preset (last N days) or a
// custom from–to, compared with either the period just before or the same
// dates a year earlier. Dates are YYYY-MM-DD strings.

export interface DateRange {
  start: string
  end: string
  prevStart: string
  prevEnd: string
  days: number
  custom: boolean
  compare: 'previous' | 'year' | 'month' | 'weekday'
  /** Stable text for cache keys */
  key: string
  /** e.g. "vs prior 30 days" or "vs same dates last year" */
  compareLabel: string
}

const ISO = /^\d{4}-\d{2}-\d{2}$/
const fmt = (d: Date) => d.toISOString().slice(0, 10)
const parse = (s: string) => new Date(`${s}T12:00:00Z`)
const addDays = (s: string, n: number) => { const d = parse(s); d.setUTCDate(d.getUTCDate() + n); return fmt(d) }
const addYears = (s: string, n: number) => { const d = parse(s); d.setUTCFullYear(d.getUTCFullYear() + n); return fmt(d) }
/** The same day a month earlier, or that month's last day if it's shorter (31 Oct → 30 Sep). */
const addMonthsClamped = (s: string, n: number) => {
  const d = parse(s)
  const day = d.getUTCDate()
  d.setUTCDate(1); d.setUTCMonth(d.getUTCMonth() + n)
  const last = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0, 12)).getUTCDate()
  d.setUTCDate(Math.min(day, last))
  return fmt(d)
}
const isLastOfMonth = (s: string) => addDays(s, 1).slice(8) === '01'
const monthName = (s: string) => parse(s).toLocaleDateString('en-GB', { month: 'long', timeZone: 'UTC' })

/** The calendar month before (or this month so far) as from–to dates, ending no later than yesterday. */
export function monthPreset(which: 'this' | 'last'): { from: string; to: string } {
  const yesterday = addDays(fmt(new Date()), -1)
  if (which === 'this') return { from: `${yesterday.slice(0, 8)}01`, to: yesterday }
  const lastOfPrev = addDays(`${fmt(new Date()).slice(0, 8)}01`, -1)
  return { from: `${lastOfPrev.slice(0, 8)}01`, to: lastOfPrev }
}

/** "4–31 October", or "27 September – 24 October" across two months */
const shortSpan = (a: string, b: string) => {
  const d = (s: string) => parse(s).getUTCDate()
  if (a === b) return `${d(a)} ${monthName(a)}`
  return a.slice(0, 7) === b.slice(0, 7) ? `${d(a)}–${d(b)} ${monthName(b)}` : `${d(a)} ${monthName(a)} – ${d(b)} ${monthName(b)}`
}

const daysBetween = (a: string, b: string) => Math.round((parse(b).getTime() - parse(a).getTime()) / 86_400_000)

export function buildRange(opts: { days?: number; from?: string | null; to?: string | null; compare?: string | null }): DateRange {
  // Ranges stop at yesterday: today is only part-way through, and its
  // half-finished figures would make every chart dip at the end.
  const lastDay = addDays(fmt(new Date()), -1)
  const compare: DateRange['compare'] = opts.compare === 'year' ? 'year' : opts.compare === 'month' ? 'month' : opts.compare === 'weekday' ? 'weekday' : 'previous'

  let start: string, end: string, custom = false
  if (opts.from && opts.to && ISO.test(opts.from) && ISO.test(opts.to) && opts.from <= opts.to) {
    end = opts.to > lastDay ? lastDay : opts.to
    start = opts.from > end ? end : opts.from
    if (daysBetween(start, end) > 400) start = addDays(end, -400)
    custom = true
  } else {
    const days = Math.min(Math.max(Math.round(opts.days ?? 30) || 30, 1), 366)
    end = lastDay
    start = addDays(lastDay, -(days - 1)) // the N full days up to yesterday
  }

  const days = daysBetween(start, end) + 1
  // Month on month: the same dates a month earlier; a whole month compares with the whole month before
  const wholeMonth = start.slice(8) === '01' && isLastOfMonth(end) && start.slice(0, 7) === end.slice(0, 7)
  // Same weekdays: exactly 4 weeks earlier, so Saturdays line up with Saturdays
  const prevStart = compare === 'weekday' ? addDays(start, -28) : compare === 'year' ? addYears(start, -1) : compare === 'month' ? addMonthsClamped(start, -1) : addDays(start, -(days))
  const prevEnd = compare === 'weekday' ? addDays(end, -28) : compare === 'year' ? addYears(end, -1)
    : compare === 'month' ? (wholeMonth ? addDays(start, -1) : addMonthsClamped(end, -1))
    : addDays(start, -1)

  return {
    start, end, prevStart, prevEnd, days, custom, compare,
    key: `${start}_${end}_${compare}`,
    compareLabel: compareLabel(compare, start, end, custom, days),
  }
}

export function compareLabel(compare: DateRange['compare'], start: string, end: string, custom: boolean, days: number) {
  if (compare === 'year') return 'vs same dates last year'
  if (compare === 'weekday') return `vs ${shortSpan(addDays(start, -28), addDays(end, -28))} (same weekdays)`
  if (compare === 'month') {
    const prev = addMonthsClamped(start, -1)
    const whole = start.slice(8) === '01' && isLastOfMonth(end) && start.slice(0, 7) === end.slice(0, 7)
    return whole ? `vs ${monthName(prev)}` : start.slice(8) === '01' && start.slice(0, 7) === end.slice(0, 7)
      ? `vs the same days of ${monthName(prev)}` : 'vs a month earlier'
  }
  return custom ? 'vs the period before' : `vs prior ${days} days`
}

/** Read ?days= or ?from=&to=, plus ?compare=year, from a request. */
export function rangeFromParams(params: URLSearchParams, defaultDays = 30): DateRange {
  return buildRange({
    days: params.has('days') ? parseInt(params.get('days')!) : defaultDays,
    from: params.get('from'),
    to: params.get('to'),
    compare: params.get('compare'),
  })
}

/** Accept either a number of days (older callers) or a DateRange. */
export function toRange(daysOrRange: number | DateRange): DateRange {
  return typeof daysOrRange === 'number' ? buildRange({ days: daysOrRange }) : daysOrRange
}

/** Query-string fragment for the browser to send, e.g. "days=30" or "from=…&to=…&compare=year". */
export function rangeQuery(r: { days: number; from?: string; to?: string; compare?: 'previous' | 'year' | 'month' | 'weekday' }) {
  const parts = r.from && r.to ? [`from=${r.from}`, `to=${r.to}`] : [`days=${r.days}`]
  if (r.compare && r.compare !== 'previous') parts.push(`compare=${r.compare}`)
  return parts.join('&')
}
