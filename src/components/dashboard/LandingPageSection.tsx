'use client'

import MetricCard from './MetricCard'
import WidgetCard from './website/WidgetCard'
import { LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer } from 'recharts'

// The club's own landing page (e.g. The Fairway): visits, clicks on each
// button and how well each contact form converts. Counted by the page itself,
// with no cookies, so every visit is included.

const nf = (n: number) => new Intl.NumberFormat('en-GB').format(Math.round(n))
const pc = (n: number) => `${n.toLocaleString('en-GB', { maximumFractionDigits: 1 })}%`

const PAGE_NAMES: Record<string, string> = {
  '/': 'Landing page (home)',
  '/enquire/societies': 'Societies form',
  '/enquire/membership': 'Membership form',
  '/enquire/tee-time': 'Tee time form',
  '/enquire/lessons': 'Lessons form',
  '/enquire/events': 'Event hire form',
}
const pageName = (p: string) => PAGE_NAMES[p] ?? p

const dayLabel = (iso: string) => new Date(`${iso}T12:00:00Z`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' })
const longDay = (iso: string) => new Date(`${iso}T12:00:00Z`).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' })

/** Visits to the landing page each day across the chosen dates */
function VisitsByDay({ daily }: { daily: { date: string; views: number; visitors: number }[] }) {
  const busiest = daily.reduce<typeof daily[number] | null>((b, d) => (!b || d.views > b.views ? d : b), null)
  const avg = daily.length ? daily.reduce((n, d) => n + d.views, 0) / daily.length : 0
  const data = daily.map((d) => ({ ...d, label: dayLabel(d.date) }))
  return (
    <WidgetCard title="Visits by day"
      intro={busiest?.views
        ? `Every page opened on the landing page, day by day. Busiest day: ${longDay(busiest.date)}, with ${nf(busiest.views)} ${busiest.views === 1 ? 'visit' : 'visits'}. Average ${nf(avg)} a day.`
        : 'Every page opened on the landing page, day by day.'}>
      {!busiest?.views ? (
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
              labelFormatter={(_: any, p: any) => (p?.[0]?.payload?.date ? longDay(p[0].payload.date) : '')}
              formatter={(v: any, name: any) => [nf(Number(v)), String(name)]}
            />
            <Line type="monotone" dataKey="views" name="Visits" stroke="#084724" strokeWidth={2.25} dot={false}
              activeDot={{ r: 4, fill: '#084724', stroke: '#fff', strokeWidth: 2 }} />
          </LineChart>
        </ResponsiveContainer>
      )}
    </WidgetCard>
  )
}

function BarList({ rows, empty }: { rows: { label: string; count: number }[]; empty: string }) {
  const max = Math.max(1, ...rows.map((r) => r.count))
  if (rows.length === 0) return <p className="text-sm text-gray-400">{empty}</p>
  return (
    <ul className="space-y-3">
      {rows.slice(0, 8).map((r, i) => (
        <li key={r.label}>
          <div className="flex justify-between gap-3 text-[13px]">
            <span className="text-pgm-ink">{r.label}</span>
            <span className="font-semibold text-pgm-ink tabular-nums">{nf(r.count)}</span>
          </div>
          <div className="h-1.5 bg-pgm-cream rounded-full mt-1.5 overflow-hidden" aria-hidden>
            <div className="h-full rounded-full" style={{ width: `${(r.count / max) * 100}%`, background: i === 0 ? '#084724' : '#7FA58C' }} />
          </div>
        </li>
      ))}
    </ul>
  )
}

export default function LandingPageSection({ data, loading, cmp }: { data: any; loading: boolean; cmp: string }) {
  if (loading || !data) {
    return (
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        {[0, 1, 2, 3].map((i) => <MetricCard key={i} label="" value="" change={0} loading />)}
      </div>
    )
  }
  const ctas: { name: string; count: number; people?: number }[] = data.ctas ?? []
  const ctaTotal = ctas.reduce((n, c) => n + c.count, 0)
  const forms: any[] = data.forms ?? []
  const formVisitors = forms.reduce((n, f) => n + f.visitors, 0)
  const formEnquiries = forms.reduce((n, f) => n + f.enquiries, 0)
  const top = ctas[0]?.count ? ctas[0] : null
  const t = data.today

  return (
    <>
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <MetricCard label="Visits" value={nf(data.views)} change={data.changes.views} changePeriod={cmp}
          help="Every time a page was opened, including the contact forms." />
        <MetricCard label="Visitors" value={nf(data.visitors)} change={data.changes.visitors} changePeriod={cmp}
          help="Different people who visited, each counted once a day." />
        <MetricCard label="Button clicks" value={nf(ctaTotal)} change={0}
          help="Clicks on the page’s main buttons, added together. Someone clicking the same button again on the same day isn’t counted twice." />
        <MetricCard label="Enquiries sent" value={nf(data.enquiries)} change={data.changes.enquiries} changePeriod={cmp}
          help={formVisitors ? `Contact forms filled in and sent. Overall, ${pc(Math.min(100, (formEnquiries / formVisitors) * 100))} of people who opened a form sent it.` : 'Contact forms filled in and sent.'} />
      </div>

      <VisitsByDay daily={data.daily ?? []} />

      {/* Clicks on each button */}
      <WidgetCard title="Clicks on each button"
        intro={top ? `“${top.name}” was clicked most: ${nf(top.count)} ${top.count === 1 ? 'time' : 'times'}. Each person counts once a day per button. Click rate is the share of visitors who clicked it.` : 'How many people clicked each button (once a day each). Click rate is the share of visitors who clicked it.'}>
        <div className="overflow-x-auto -mx-4 sm:mx-0">
          <table className="w-full text-sm">
            <thead>
              <tr className="text-left text-xs text-gray-500 border-b border-pgm-line">
                <th className="font-medium px-4 sm:px-0 py-2">Button</th>
                <th className="font-medium px-3 py-2 text-right">Clicks</th>
                <th className="font-medium px-4 sm:px-0 py-2 text-right">Click rate</th>
              </tr>
            </thead>
            <tbody>
              {ctas.map((c, i) => (
                <tr key={c.name} className="border-b border-pgm-line/60 last:border-0">
                  <td className="px-4 sm:px-0 py-2.5 text-pgm-ink">
                    {c.name}
                    <div className="h-1.5 bg-pgm-cream rounded-full mt-1.5 overflow-hidden max-w-xs" aria-hidden>
                      <div className="h-full rounded-full" style={{ width: `${(c.count / Math.max(1, ctas[0]?.count ?? 1)) * 100}%`, background: i === 0 && c.count ? '#084724' : '#7FA58C' }} />
                    </div>
                  </td>
                  <td className="px-3 py-2.5 text-right font-semibold tabular-nums">{nf(c.count)}</td>
                  <td className="px-4 sm:px-0 py-2.5 text-right tabular-nums text-gray-600">{data.visitors ? pc(Math.min(100, ((c.people ?? c.count) / data.visitors) * 100)) : '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </WidgetCard>

      {/* Conversion rate of each contact form */}
      {forms.length > 0 && (
        <WidgetCard title="Contact form conversion"
          intro="For each form: how many people opened it, how many sent an enquiry, and the conversion rate (the share who sent it).">
          <div className="overflow-x-auto -mx-4 sm:mx-0">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-left text-xs text-gray-500 border-b border-pgm-line">
                  <th className="font-medium px-4 sm:px-0 py-2">Form</th>
                  <th className="font-medium px-3 py-2 text-right">Opened by</th>
                  <th className="font-medium px-3 py-2 text-right">Enquiries sent</th>
                  <th className="font-medium px-4 sm:px-0 py-2 text-right">Conversion rate</th>
                </tr>
              </thead>
              <tbody>
                {forms.map((f) => (
                  <tr key={f.page} className="border-b border-pgm-line/60 last:border-0">
                    <td className="px-4 sm:px-0 py-2.5 text-pgm-ink">{f.form}</td>
                    <td className="px-3 py-2.5 text-right tabular-nums">{nf(f.visitors)}</td>
                    <td className="px-3 py-2.5 text-right tabular-nums">{nf(f.enquiries)}</td>
                    <td className="px-4 sm:px-0 py-2.5 text-right font-semibold tabular-nums">{f.conversionRate == null ? '—' : pc(f.conversionRate)}</td>
                  </tr>
                ))}
                <tr className="text-pgm-ink">
                  <td className="px-4 sm:px-0 pt-3 font-semibold">All forms</td>
                  <td className="px-3 pt-3 text-right tabular-nums font-semibold">{nf(formVisitors)}</td>
                  <td className="px-3 pt-3 text-right tabular-nums font-semibold">{nf(formEnquiries)}</td>
                  <td className="px-4 sm:px-0 pt-3 text-right font-semibold tabular-nums">{formVisitors ? pc(Math.min(100, (formEnquiries / formVisitors) * 100)) : '—'}</td>
                </tr>
              </tbody>
            </table>
          </div>
          <p className="text-[11px] text-gray-400 mt-4">“—” means nobody opened that form in these dates. Test enquiries are left out.</p>
        </WidgetCard>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-3 sm:gap-4">
        <WidgetCard title="Where visitors came from" intro="The ad, app or website that sent each visit.">
          <BarList rows={(data.sources ?? []).map((s: any) => ({ label: s.source, count: s.count }))} empty="No visits recorded for these dates yet." />
        </WidgetCard>
        <WidgetCard title="Pages visited" intro="How often each page was opened.">
          <BarList rows={(data.pages ?? []).map((p: any) => ({ label: pageName(p.page), count: p.views }))} empty="No visits recorded for these dates yet." />
        </WidgetCard>
        {t && (
          <WidgetCard title="Today so far" intro="Live figures for today. They join the totals above tomorrow.">
            <dl className="grid grid-cols-2 gap-4">
              {[['Visits', t.views], ['Visitors', t.visitors], ['Clicks', t.clicks], ['Enquiries sent', t.enquiries]].map(([k, v]) => (
                <div key={k as string}>
                  <dt className="text-xs text-gray-500">{k}</dt>
                  <dd className="text-[22px] font-semibold text-pgm-ink tabular-nums mt-1">{nf(v as number)}</dd>
                </div>
              ))}
            </dl>
          </WidgetCard>
        )}
      </div>
    </>
  )
}
