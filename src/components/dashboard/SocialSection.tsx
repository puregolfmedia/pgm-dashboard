'use client'

import MetricCard from '@/components/dashboard/MetricCard'
import { pctChange } from '@/lib/utils'
import type { SocialData } from '@/lib/social'

const nf = (n: number | null | undefined) => (n == null ? '—' : new Intl.NumberFormat('en-GB').format(Math.round(n)))
const day = (iso: string) => new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })

/** The club's own (unpaid) Instagram and Facebook: who saw the posts, how they reacted, and the best posts. */
export default function SocialSection({ data, cmp, loading, isAdmin }: { data: SocialData; cmp: string; loading: boolean; isAdmin: boolean }) {
  const ig = data.instagram
  const fb = data.facebook
  const ch = (a: number | null, b: number | null) => (a != null && b ? pctChange(a, b) : 0)

  return (
    <div className="space-y-4">
      {ig && (
        <>
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
            <MetricCard label="Instagram followers" help={`@${ig.username}, today.`} loading={loading} value={nf(ig.followers)} change={0} />
            <MetricCard label="People reached" help="Different people who saw the club’s Instagram posts, reels or stories." loading={loading}
              value={nf(ig.current.reach)} change={ch(ig.current.reach, ig.previous.reach)} changePeriod={cmp} />
            <MetricCard label="Engagement rate" help="Likes, comments, saves and shares, as a % of the people reached." loading={loading}
              value={ig.engagementRate != null ? `${ig.engagementRate}%` : '—'} change={ch(ig.engagementRate, ig.previousEngagementRate)} changePeriod={cmp} />
            <MetricCard label="Interactions" help="Likes, comments, saves and shares added together." loading={loading}
              value={nf(ig.current.interactions)} change={ch(ig.current.interactions, ig.previous.interactions)} changePeriod={cmp} />
          </div>
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
            <MetricCard label="Saves" help="Times people saved a post to come back to: a strong sign it was useful." loading={loading}
              value={nf(ig.current.saves)} change={ch(ig.current.saves, ig.previous.saves)} changePeriod={cmp} />
            <MetricCard label="Shares" help="Times people sent a post to someone or shared it to their story." loading={loading}
              value={nf(ig.current.shares)} change={ch(ig.current.shares, ig.previous.shares)} changePeriod={cmp} />
            {ig.current.views != null && (
              <MetricCard label="Views" help="Times the club’s posts, reels and stories were seen." loading={loading}
                value={nf(ig.current.views)} change={ch(ig.current.views, ig.previous.views)} changePeriod={cmp} />
            )}
            <MetricCard label="Reel average watch time" help="How long, on average, people watched the club’s reels." loading={loading}
              value={ig.reelsAvgWatchSeconds != null ? `${ig.reelsAvgWatchSeconds}s` : '—'} change={0}
              changePeriod={ig.reelsAvgWatchSeconds == null ? 'No reels in these dates' : undefined} />
          </div>

          {ig.posts.length > 0 && (
            <div className="bg-white border border-pgm-line rounded-xl overflow-x-auto">
              <table className="w-full text-sm">
                <thead><tr className="bg-pgm-cream">
                  <th className="text-left px-5 py-3 font-medium text-pgm-ink">Instagram post</th>
                  <th className="text-right px-4 py-3 font-medium text-pgm-ink">Reached</th>
                  <th className="text-right px-4 py-3 font-medium text-pgm-ink">Interactions</th>
                  <th className="text-right px-4 py-3 font-medium text-pgm-ink">Saves</th>
                  <th className="text-right px-4 py-3 font-medium text-pgm-ink">Shares</th>
                  <th className="text-right px-5 py-3 font-medium text-pgm-ink">Watch time</th>
                </tr></thead>
                <tbody className="divide-y divide-gray-50">
                  {ig.posts.slice(0, 8).map((p) => (
                    <tr key={p.id}>
                      <td className="px-5 py-3 text-pgm-ink max-w-[320px]">
                        <a href={p.link} target="_blank" rel="noopener noreferrer" className="hover:underline line-clamp-1">{p.caption || 'Untitled post'}</a>
                        <span className="block text-xs text-gray-400">{p.type} · {day(p.postedAt)}</span>
                      </td>
                      <td className="px-4 py-3 text-right tabular-nums">{nf(p.reach)}</td>
                      <td className="px-4 py-3 text-right tabular-nums">{nf(p.interactions)}</td>
                      <td className="px-4 py-3 text-right tabular-nums">{nf(p.saves)}</td>
                      <td className="px-4 py-3 text-right tabular-nums">{nf(p.shares)}</td>
                      <td className="px-5 py-3 text-right tabular-nums">{p.avgWatchSeconds != null ? `${p.avgWatchSeconds}s` : '—'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </>
      )}

      {fb && (
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
          <MetricCard label="Facebook followers" help={`${fb.name}, today.`} loading={loading} value={nf(fb.followers)} change={0} />
          {fb.reach != null && <MetricCard label="Facebook people reached" help="Different people who saw the Page’s posts." loading={loading} value={nf(fb.reach)} change={0} />}
          {fb.engagements != null && <MetricCard label="Facebook engagements" help="Reactions, comments, shares and clicks on the Page’s posts." loading={loading} value={nf(fb.engagements)} change={0} />}
        </div>
      )}

      {isAdmin && data.missing.length > 0 && (
        <p className="text-xs text-gray-400">Admin only: Meta didn’t provide {data.missing.join(', ')}. Usually a missing permission on the token.</p>
      )}
    </div>
  )
}
