'use client'

import { useState } from 'react'
import { LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer } from 'recharts'
import { Change } from '@/components/dashboard/MetricCard'
import { pctChange } from '@/lib/utils'
import WidgetCard from './WidgetCard'

const nf = (n: number) => new Intl.NumberFormat('en-GB').format(Math.round(n))
const dayLabel = (ymd: string) =>
  new Date(`${ymd.slice(0, 4)}-${ymd.slice(4, 6)}-${ymd.slice(6, 8)}T12:00:00Z`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })

interface Props {
  daily: { date: string; sessions: number; previous: number; weeksAgo?: number | null }[]
  totals: { sessions: number; totalUsers: number; newUsers: number }
  /** The same dates 4 weeks earlier (same weekdays), shown when the comparison button is on */
  weeksEarlier?: { start: string; end: string; sessions: number; totalUsers: number | null; newUsers: number | null; partial?: boolean } | null
  previous?: { sessions: number; totalUsers: number; newUsers: number }
  /** e.g. "the previous 30 days" */
  compareName: string
  className?: string
  /** Date tracking began (YYYY-MM-DD), to explain why most visitors count as first-time */
  trackingFrom?: string | null
}

const span = (a: string, b: string) => {
  const f = (iso: string, month: boolean) => new Date(`${iso}T12:00:00Z`).toLocaleDateString('en-GB', { day: 'numeric', ...(month && { month: 'short' }), timeZone: 'UTC' })
  return a.slice(0, 7) === b.slice(0, 7) ? `${f(a, false)}–${f(b, true)}` : `${f(a, true)} – ${f(b, true)}`
}

/**
 * Website visits each day. A button adds the same weekdays 4 weeks earlier as a
 * dashed line (so weekends line up), and switches the totals' changes to match.
 */
export default function VisitsByDayChart({ daily, totals, previous, weeksEarlier, className, trackingFrom }: Props) {
  const [comparing, setComparing] = useState(false)
  const data = daily.map((d) => ({ ...d, label: dayLabel(d.date) }))
  // Days that have a figure from 4 weeks earlier (none before tracking began)
  const matched = daily.filter((d) => d.weeksAgo != null)
  const canCompare = !!weeksEarlier && matched.length > 0
  const on = comparing && canCompare
  const partial = on && matched.length < daily.length
  // When only some days can be compared, compare visits on just those days
  const visitsNow = partial ? matched.reduce((t, d) => t + d.sessions, 0) : totals.sessions
  const visitsBefore = partial ? matched.reduce((t, d) => t + (d.weeksAgo ?? 0), 0) : weeksEarlier?.sessions
  const stats = on ? [
    { label: 'Visits', value: totals.sessions, prev: visitsBefore, compareValue: visitsNow },
    { label: 'People', value: totals.totalUsers, prev: partial ? null : weeksEarlier?.totalUsers },
    { label: 'First-time visitors', value: totals.newUsers, prev: partial ? null : weeksEarlier?.newUsers },
  ] : [
    { label: 'Visits', value: totals.sessions, prev: previous?.sessions },
    { label: 'People', value: totals.totalUsers, prev: previous?.totalUsers },
    { label: 'First-time visitors', value: totals.newUsers, prev: previous?.newUsers },
  ]
  const weeksText = weeksEarlier ? `${span(weeksEarlier.start, weeksEarlier.end)} (same weekdays)` : ''
  const firstMatched = matched[0]?.date

  return (
    <WidgetCard className={className} title="Website visits by day"
      intro="Each visit to the website, day by day. One person can make several visits.">
      {canCompare && (
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 -mt-1 mb-4">
          <button type="button" onClick={() => setComparing((c) => !c)} aria-pressed={on}
            className={`text-xs font-medium rounded-full px-3 py-1.5 border transition-colors ${on
              ? 'bg-pgm-green text-white border-pgm-green' : 'bg-white text-pgm-green border-pgm-line hover:border-pgm-green'}`}>
            {on ? '✓ ' : ''}Compare with 4 weeks earlier
          </button>
          {on && (
            <span className="text-xs text-gray-500">
              Dashed line: {weeksText}. Weekends line up.
              {partial && firstMatched && <> Figures only go back to {trackingFrom ? dayLabel(trackingFrom.replace(/-/g, '')) : 'when tracking began'}, so visits are compared from {dayLabel(firstMatched)} on.</>}
            </span>
          )}
        </div>
      )}
      <dl className="grid grid-cols-3 gap-4 mb-5">
        {stats.map((s) => (
          <div key={s.label}>
            <dt className="text-xs text-gray-500">{s.label}</dt>
            <dd className="text-2xl font-semibold text-pgm-ink tabular-nums tracking-tight mt-1">{nf(s.value)}</dd>
            {s.prev ? <dd><Change change={pctChange((s as any).compareValue ?? s.value, s.prev)} /></dd> : null}
            {s.prev && on ? <dd className="text-[11px] text-gray-400">{partial ? `${nf((s as any).compareValue)} vs ${nf(s.prev)}` : `vs ${nf(s.prev)}`}</dd> : null}
          </div>
        ))}
      </dl>
      {trackingFrom && totals.totalUsers > 0 && totals.newUsers / totals.totalUsers > 0.85 && (
        <p className="text-xs text-gray-500 bg-pgm-page rounded-lg px-3 py-2 -mt-1 mb-5 leading-relaxed">
          Almost everyone counts as a first-time visitor for now. Google Analytics only started recording on{' '}
          {new Date(`${trackingFrom}T12:00:00Z`).toLocaleDateString('en-GB', { day: 'numeric', month: 'long' })}, so it hasn’t
          seen most people before. People who clear their cookies or use a different device are also counted as new. Returning visitors will
          show up more as the months go on.
        </p>
      )}
      {data.length === 0 ? (
        <div className="h-[220px] flex items-center justify-center text-sm text-gray-400">No visits recorded for these dates yet</div>
      ) : (
        <ResponsiveContainer width="100%" height={220}>
          <LineChart data={data} margin={{ top: 4, right: 8, left: -18, bottom: 0 }}>
            <CartesianGrid stroke="#E3E8E4" vertical={false} />
            <XAxis dataKey="label" tick={{ fontSize: 11, fill: '#8A948D' }} tickLine={false} axisLine={false} interval="preserveStartEnd" minTickGap={24} />
            <YAxis tick={{ fontSize: 11, fill: '#8A948D' }} tickLine={false} axisLine={false} allowDecimals={false} />
            <Tooltip
              contentStyle={{ borderRadius: 8, border: '1px solid #D9DFDA', fontSize: 12 }}
              labelStyle={{ color: '#142019', fontWeight: 600 }}
              formatter={(v: any, name: any) => [nf(Number(v)), String(name)]}
            />
            {on && (
              <Line type="monotone" dataKey="weeksAgo" name="Same weekday, 4 weeks earlier" stroke="#B08A4A" strokeWidth={1.75}
                strokeDasharray="5 4" dot={false} activeDot={{ r: 3, fill: '#B08A4A' }} isAnimationActive={false} />
            )}
            <Line type="monotone" dataKey="sessions" name="Visits" stroke="#084724" strokeWidth={2.25} dot={false}
              activeDot={{ r: 4, fill: '#084724', stroke: '#fff', strokeWidth: 2 }} />
          </LineChart>
        </ResponsiveContainer>
      )}
    </WidgetCard>
  )
}
