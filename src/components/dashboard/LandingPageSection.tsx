'use client'

import MetricCard from './MetricCard'
import WidgetCard from './website/WidgetCard'

// Visits and button clicks on the club's own enquiry site (e.g. The Fairway),
// counted by the site itself: no cookies, so every visit is included.

const nf = (n: number) => new Intl.NumberFormat('en-GB').format(Math.round(n))

const PAGE_NAMES: Record<string, string> = {
  '/': 'Homepage',
  '/enquire/societies': 'Societies form',
  '/enquire/membership': 'Membership form',
  '/enquire/tee-time': 'Tee time form',
  '/enquire/lessons': 'Lessons form',
  '/enquire/events': 'Event hire form',
}
const pageName = (p: string) => PAGE_NAMES[p] ?? p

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
  const top = data.buttons?.[0]
  const t = data.today
  return (
    <>
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <MetricCard label="Page visits" value={nf(data.views)} change={data.changes.views} changePeriod={cmp}
          help={`Every time a page of ${data.site.name} was opened, including the forms.`} />
        <MetricCard label="Visitors" value={nf(data.visitors)} change={data.changes.visitors} changePeriod={cmp}
          help="Different people who visited, each counted once a day." />
        <MetricCard label="Tee time clicks" value={nf(data.teeTimeClicks)} change={data.changes.teeTimeClicks} changePeriod={cmp}
          help="Times someone tapped “Book Now” and went to BRS to book a tee time." />
        <MetricCard label="Enquiries sent" value={nf(data.enquiries)} change={data.changes.enquiries} changePeriod={cmp}
          help={`Enquiry forms filled in and sent on ${data.site.name}. Each one is in your enquiry list.`} />
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-3 sm:gap-4">
        <WidgetCard className="lg:col-span-2" title="Most clicked buttons"
          intro={top ? `“${top.label}” was clicked most: ${nf(top.count)} ${top.count === 1 ? 'time' : 'times'}.` : 'Which buttons people pressed, most first.'}>
          <BarList rows={data.buttons ?? []} empty="No clicks recorded for these dates yet." />
        </WidgetCard>
        <WidgetCard title="Where visitors came from" intro="The ad, app or website that sent each visit.">
          <BarList rows={(data.sources ?? []).map((s: any) => ({ label: s.source, count: s.count }))} empty="No visits recorded for these dates yet." />
        </WidgetCard>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-3 sm:gap-4">
        <WidgetCard className="lg:col-span-2" title="Pages visited" intro="How often each page was opened.">
          <BarList rows={(data.pages ?? []).map((p: any) => ({ label: pageName(p.page), count: p.views }))} empty="No visits recorded for these dates yet." />
        </WidgetCard>
        {t && (
          <WidgetCard title="Today so far" intro="Live figures for today. They join the totals above tomorrow.">
            <dl className="grid grid-cols-2 gap-4">
              {[['Page visits', t.views], ['Visitors', t.visitors], ['Tee time clicks', t.teeTimeClicks], ['Enquiries sent', t.enquiries]].map(([k, v]) => (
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
