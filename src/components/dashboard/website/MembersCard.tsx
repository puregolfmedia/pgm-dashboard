'use client'

import { Change } from '@/components/dashboard/MetricCard'
import { pctChange } from '@/lib/utils'
import WidgetCard from './WidgetCard'

const nf = (n: number) => new Intl.NumberFormat('en-GB').format(Math.round(n))

interface Props {
  totals: { sessions: number; totalUsers: number }
  previous?: { sessions: number; totalUsers: number }
  members: { sessions: number; people: number; previous: { sessions: number; people: number } | null }
  className?: string
}

/**
 * Members using the website (to sign in, check the diary, book) are counted
 * apart from everyone else, who are the people marketing is trying to reach.
 */
export default function MembersCard({ totals, previous, members, className }: Props) {
  const others = { visits: Math.max(totals.sessions - members.sessions, 0), people: Math.max(totals.totalUsers - members.people, 0) }
  const before = previous && members.previous
    ? { visits: Math.max(previous.sessions - members.previous.sessions, 0), members: members.previous.sessions } : null
  const share = totals.sessions ? members.sessions / totals.sessions : 0

  const rows = [
    { label: 'Everyone else', sub: 'Prospects, visitors and the public', visits: others.visits, people: others.people, prev: before?.visits, colour: '#084724' },
    { label: 'Members', sub: 'Visits that used the Members Area', visits: members.sessions, people: members.people, prev: before?.members, colour: '#B08A4A' },
  ]

  return (
    <WidgetCard className={className} title="Members and everyone else"
      intro="Visits that included signing in or the members’ diary count as members. Everyone else is who the marketing is aimed at.">
      <div className="h-2.5 rounded-full overflow-hidden flex bg-pgm-cream" role="img"
        aria-label={`${Math.round((1 - share) * 100)}% of visits were not members, ${Math.round(share * 100)}% were members`}>
        <div style={{ width: `${(1 - share) * 100}%`, background: '#084724' }} />
        <div style={{ width: `${share * 100}%`, background: '#B08A4A' }} />
      </div>
      <ul className="mt-5 space-y-4">
        {rows.map((r) => (
          <li key={r.label} className="flex items-start justify-between gap-3">
            <div className="flex items-start gap-2.5">
              <span className="mt-1.5 w-2.5 h-2.5 rounded-sm shrink-0" style={{ background: r.colour }} aria-hidden />
              <div>
                <p className="text-sm font-medium text-pgm-ink">{r.label}</p>
                <p className="text-xs text-gray-500">{r.sub}</p>
              </div>
            </div>
            <div className="text-right">
              <p className="text-xl font-semibold text-pgm-ink tabular-nums leading-tight">{nf(r.visits)}</p>
              <p className="text-xs text-gray-500 tabular-nums">visits · {nf(r.people)} people</p>
              {r.prev ? <Change change={pctChange(r.visits, r.prev)} /> : null}
            </div>
          </li>
        ))}
      </ul>
      <p className="text-[11px] text-gray-400 mt-auto pt-5 leading-relaxed">
        Members who only look at public pages without signing in are counted as everyone else.
      </p>
    </WidgetCard>
  )
}
