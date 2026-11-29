'use client'

import WidgetCard from './WidgetCard'

const nf = (n: number) => new Intl.NumberFormat('en-GB').format(Math.round(n))

/** What people clicked on the website, by kind, as a ranked bar list. */
export default function ClickTypesCard({ data, className, isAdmin }: { data: { label: string; count: number }[]; className?: string; isAdmin: boolean }) {
  const max = Math.max(1, ...data.map((d) => d.count))
  const hasPhone = data.some((d) => d.label.startsWith('Phone'))
  return (
    <WidgetCard className={className} title="What people clicked"
      intro="The actions people took on the website, from booking a tee time to tapping the phone number.">
      {data.length === 0 ? (
        <p className="text-sm text-gray-400">No clicks recorded for these dates yet.</p>
      ) : (
        <ul className="space-y-3">
          {data.slice(0, 8).map((d, i) => (
            <li key={d.label}>
              <div className="flex justify-between gap-3 text-[13px]">
                <span className="text-pgm-ink">{d.label}</span>
                <span className="font-semibold text-pgm-ink tabular-nums">{nf(d.count)}</span>
              </div>
              <div className="h-1.5 bg-pgm-cream rounded-full mt-1.5 overflow-hidden" aria-hidden>
                <div className="h-full rounded-full" style={{ width: `${(d.count / max) * 100}%`, background: i === 0 ? '#084724' : '#7FA58C' }} />
              </div>
            </li>
          ))}
        </ul>
      )}
      {isAdmin && !hasPhone && (
        <p className="text-[11px] text-gray-400 mt-auto pt-4">Admin only: phone, email and directions taps show once the PGM click-tracking tag is live in Google Tag Manager.</p>
      )}
    </WidgetCard>
  )
}
