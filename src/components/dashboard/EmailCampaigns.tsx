'use client'

import MetricCard from '@/components/dashboard/MetricCard'

const nf = (n: number) => new Intl.NumberFormat('en-GB').format(n)
/** Every email campaign since the club's start date: how many reached inboxes, and open and click rates. */
export default function EmailCampaigns({ data, loading, error }: { data: any; loading: boolean; error: string | null }) {
  if (error) {
    return <p className="text-sm text-gray-400 bg-white border border-pgm-line rounded-xl p-5">{error}</p>
  }
  const campaigns: any[] = data?.campaigns ?? []
  const sent = campaigns.reduce((n, c) => n + (c.sent ?? 0), 0)
  const bounced = campaigns.reduce((n, c) => n + (c.bounced ?? 0), 0)

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <MetricCard label="Emails sent" help="How many email campaigns went out." loading={loading}
          value={data ? String(campaigns.length) : '—'} change={0} />
        <MetricCard label="Delivered" loading={loading} change={0}
          help="Of all the emails sent, the % that reached an inbox rather than bouncing. Below 98% suggests old or mistyped addresses on the list."
          value={sent ? `${Math.round(((sent - bounced) / sent) * 1000) / 10}%` : '—'}
          changePeriod={sent ? `${nf(bounced)} bounced` : undefined} />
        <MetricCard label="Average open rate" loading={loading} change={0}
          help="Of the people each email reached, the % who opened it, matching Mailchimp’s reports with “Bot filtered data” on. Automatic opens by Apple Mail and email security scanners are left out, so this is people who actually opened it."
          value={data ? `${data.avgOpenRate}%` : '—'} />
        <MetricCard label="Average click rate" loading={loading} change={0}
          help="Of the people each email reached, the % who clicked a link in it — the best sign an email got people to act. Around 2–3% is typical."
          value={data ? `${data.avgClickRate}%` : '—'} />
      </div>

      <div className="bg-white border border-pgm-line rounded-xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="bg-pgm-cream">
                <th className="text-left px-5 py-3 font-medium text-pgm-ink">Email</th>
                <th className="text-left px-5 py-3 font-medium text-pgm-ink">Sent</th>
                <th className="text-right px-5 py-3 font-medium text-pgm-ink">Sent to</th>
                <th className="text-right px-5 py-3 font-medium text-pgm-ink">Opened</th>
                <th className="text-right px-5 py-3 font-medium text-pgm-ink">Clicked a link</th>
              </tr>
            </thead>
            <tbody>
              {loading && <tr><td colSpan={5} className="px-5 py-8 text-center text-gray-400">Loading…</td></tr>}
              {!loading && campaigns.length === 0 && (
                <tr><td colSpan={5} className="px-5 py-8 text-center text-gray-400">No emails sent in this time yet</td></tr>
              )}
              {!loading && campaigns.map((c) => {
                return (
                    <tr key={c.id} className="border-t border-pgm-line/60 hover:bg-pgm-page/50">
                      <td className="px-5 py-3 text-pgm-ink max-w-sm">
                        {c.name}
                      </td>
                      <td className="px-5 py-3 text-gray-500 whitespace-nowrap align-top">
                        {c.sentAt ? new Date(c.sentAt).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }) : '—'}
                      </td>
                      <td className="px-5 py-3 text-right tabular-nums text-gray-600 align-top">{nf(c.sent)}</td>
                      <td className="px-5 py-3 text-right tabular-nums align-top">
                        {c.reportMissing ? <span className="text-gray-400" title="Mailchimp’s report for this email didn’t load. It’ll be tried again shortly.">—</span> : <>
                          <span className="font-semibold text-pgm-ink">{c.openRate.toFixed(1)}%</span>
                          <span className="block text-xs text-gray-400">{nf(c.opened)} people</span>
                        </>}
                      </td>
                      <td className="px-5 py-3 text-right tabular-nums align-top">
                        {c.reportMissing ? <span className="text-gray-400">—</span> : <>
                          <span className="font-semibold text-pgm-ink">{c.clickRate.toFixed(1)}%</span>
                          <span className="block text-xs text-gray-400">{nf(c.clicked)} people</span>
                        </>}
                      </td>
                    </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  )
}
