'use client'

import MetricCard from '@/components/dashboard/MetricCard'
import { pctChange } from '@/lib/utils'
import { fromMetaAds } from '@/lib/attribution'

const nf = (n: number) => new Intl.NumberFormat('en-GB').format(Math.round(n))
const gbp = (n: number, dp = 0) => new Intl.NumberFormat('en-GB', { style: 'currency', currency: 'GBP', minimumFractionDigits: dp, maximumFractionDigits: dp }).format(n)
const pct = (n: number) => `${(Math.round(n * 10) / 10).toFixed(1)}%`

/**
 * The fuller ads picture: who the ads reached and how often, what they cost per
 * thousand views, the leads they brought and what each cost, and how videos were
 * watched. Shown when Meta returns these figures (older cached data won't have them).
 */
export default function AdsDetail({ now, before, enquiries, cmp, loading }: {
  now: any; before: any; enquiries: any[] | null; cmp: string; loading: boolean
}) {
  if (!now || now.reach == null) return null
  const leadsRate = now.linkClicks ? (now.leads / now.linkClicks) * 100 : null
  const prevLeadsRate = before?.linkClicks ? (before.leads / before.linkClicks) * 100 : null

  // Enquiries on the club's own board that came from the ads, and how many joined or booked
  const fromAds = (enquiries ?? []).filter(fromMetaAds)
  const won = fromAds.filter((e) => e.status === 'BOOKED')
  const v = now.video
  const showVideo = v && v.plays > 0

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <MetricCard label="People reached" help="How many different people saw at least one ad." loading={loading}
          value={nf(now.reach)} change={pctChange(now.reach, before?.reach ?? 0)} changePeriod={cmp} />
        <MetricCard label="Times each person saw an ad" help="On average. Around 2–4 a month builds familiarity; much higher and people tire of the ads." loading={loading}
          value={now.frequency ? now.frequency.toFixed(1) : '—'} change={0} changePeriod={before?.frequency ? `was ${before.frequency.toFixed(1)}` : undefined} />
        <MetricCard label="Cost per 1,000 views" help="What it cost for the ads to be shown 1,000 times (CPM). Lower means cheaper attention." loading={loading}
          value={now.impressions ? gbp(now.cpm, 2) : '—'} change={pctChange(now.cpm, before?.cpm ?? 0)} changePeriod={cmp} />
        <MetricCard label="Leads from ads" help="Leads Meta recorded from the ads, such as lead forms filled in on Facebook or Instagram." loading={loading}
          value={nf(now.leads)} change={pctChange(now.leads, before?.leads ?? 0)} changePeriod={cmp} />
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <MetricCard label="Cost per lead" help="Ad spend divided by the leads Meta recorded." loading={loading}
          value={now.leads ? gbp(now.spend / now.leads, 2) : '—'}
          change={now.leads && before?.leads ? pctChange(now.spend / now.leads, before.spend / before.leads) : 0} changePeriod={cmp} />
        <MetricCard label="Ad conversion rate" help="Of the people who clicked through from an ad, the % who became a lead." loading={loading}
          value={leadsRate != null ? pct(leadsRate) : '—'} change={leadsRate != null && prevLeadsRate ? pctChange(leadsRate, prevLeadsRate) : 0} changePeriod={cmp} />
        <MetricCard label="Cost per enquiry" loading={loading}
          help="Ad spend divided by the enquiries on the club’s Enquiries board that came from the ads (lead forms, or website enquiries from ad links tagged utm_source=facebook or instagram)."
          value={fromAds.length ? gbp(now.spend / fromAds.length) : '—'} change={0}
          changePeriod={`${fromAds.length} ${fromAds.length === 1 ? 'enquiry' : 'enquiries'} from ads`} />
        <MetricCard label="Cost per new member or booking" loading={loading}
          help="Ad spend divided by the enquiries from ads that were marked Joined or Booked: the cost of winning a customer (CAC)."
          value={won.length ? gbp(now.spend / won.length) : '—'} change={0}
          changePeriod={won.length ? `${won.length} won from ads` : 'Shows once an enquiry from ads is won'} />
      </div>

      {showVideo && (
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
          <MetricCard label="Video plays" help="Times a video ad started playing." loading={loading}
            value={nf(v.plays)} change={pctChange(v.plays, before?.video?.plays ?? 0)} changePeriod={cmp} />
          <MetricCard label="Watched 15 seconds or more" help="Plays that lasted 15 seconds, or the whole video if shorter (Meta’s “ThruPlays”)." loading={loading}
            value={nf(v.thruPlays)} change={pctChange(v.thruPlays, before?.video?.thruPlays ?? 0)} changePeriod={cmp} />
          <MetricCard label="Watched to the end" help="The % of plays that reached the end of the video (completion rate)." loading={loading}
            value={pct((v.completed / v.plays) * 100)} change={0} changePeriod={`${nf(v.completed)} full views`} />
          <MetricCard label="Average watch time" help="How long, on average, each video ad was watched." loading={loading}
            value={v.avgWatchSeconds != null ? `${v.avgWatchSeconds}s` : '—'} change={0} />
        </div>
      )}
    </div>
  )
}
