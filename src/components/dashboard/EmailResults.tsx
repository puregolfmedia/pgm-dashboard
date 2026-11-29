'use client'

import MetricCard from '@/components/dashboard/MetricCard'
import { fromEmail } from '@/lib/attribution'

/**
 * What the emails led to: how many reached inboxes, and how many enquiries came
 * from email links (those tagged utm_medium=email or utm_source=mailchimp).
 */
export default function EmailResults({ data, enquiries, loading }: { data: any; enquiries: any[] | null; loading: boolean }) {
  const campaigns: any[] = data?.campaigns ?? []
  if (!campaigns.length) return null
  const sent = campaigns.reduce((s, c) => s + (c.sent ?? 0), 0)
  const bounced = campaigns.reduce((s, c) => s + (c.bounced ?? 0), 0)
  const clickers = campaigns.reduce((s, c) => s + (c.clicked ?? 0), 0)
  const fromEmails = (enquiries ?? []).filter(fromEmail)
  const won = fromEmails.filter((e) => e.status === 'BOOKED').length

  return (
    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 sm:gap-4">
      <MetricCard label="Delivered" loading={loading} change={0}
        help="Of all the emails sent, the % that reached an inbox rather than bouncing. Below 98% suggests old or mistyped addresses on the list."
        value={sent ? `${Math.round(((sent - bounced) / sent) * 1000) / 10}%` : '—'}
        changePeriod={`${new Intl.NumberFormat('en-GB').format(bounced)} bounced`} />
      <MetricCard label="Enquiries from emails" loading={loading} change={0}
        help="Enquiries on the club’s Enquiries board from people who arrived by an email link. Email links need the tag utm_medium=email to be counted."
        value={enquiries ? String(fromEmails.length) : '—'}
        changePeriod={won ? `${won} joined or booked` : undefined} />
      <MetricCard label="Email conversion rate" loading={loading} change={0}
        help="Of the people who clicked a link in an email, the % who then sent an enquiry."
        value={enquiries && clickers ? `${Math.round((fromEmails.length / clickers) * 1000) / 10}%` : '—'}
        changePeriod={clickers ? `of ${new Intl.NumberFormat('en-GB').format(clickers)} people who clicked` : undefined} />
    </div>
  )
}
