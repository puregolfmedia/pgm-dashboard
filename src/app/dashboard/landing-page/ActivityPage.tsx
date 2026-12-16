'use client'

import { useCallback, useEffect, useState } from 'react'
import Link from 'next/link'
import FilterBar, { useDateRange, compareText } from '@/components/dashboard/FilterBar'
import LandingPageSection from '@/components/dashboard/LandingPageSection'

// Visits and button clicks on the club's own enquiry page (e.g. The Fairway),
// on a page of its own, next to Enquiries.

export default function ActivityPage({ clientId, isAdmin }: { clientId: string | null; isAdmin: boolean }) {
  const [range, setRange, rangeQs] = useDateRange()
  const [data, setData] = useState<any>(null)
  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)
  const [lastUpdated, setLastUpdated] = useState<Date | null>(null)

  const load = useCallback(() => {
    if (!clientId) { setLoading(false); return }
    setLoading(true)
    fetch(`/api/dashboard/landing?clientId=${clientId}&${rangeQs}`)
      .then((r) => r.json())
      .then((r) => { setData(r.data ?? null); setError(r.error ?? null) })
      .catch(() => setError('Couldn’t load these figures — please refresh.'))
      .finally(() => { setLoading(false); setLastUpdated(new Date()) })
  }, [clientId, rangeQs])

  useEffect(() => { load() }, [load])

  if (!clientId) {
    return (
      <div className="px-4 sm:px-8 py-8">
        <div className="bg-white border border-pgm-line rounded-xl p-8 text-center">
          {isAdmin ? (
            <p className="text-sm text-gray-500">Choose a club under <Link href="/admin" className="text-pgm-green underline">Clients</Link> and click “View dashboard”.</p>
          ) : (
            <p className="text-sm text-gray-500">No club is linked to this login. Please contact Pure Golf Media.</p>
          )}
        </div>
      </div>
    )
  }

  const notSetUp = !loading && !data && !!error && /not configured|Not found/i.test(error)
  const siteName: string = data?.site?.name ?? 'your landing page'

  return (
    <div className="px-3 sm:px-8 py-4 sm:py-8 max-w-7xl mx-auto space-y-5 sm:space-y-6">
      <div className="flex items-end justify-between gap-4 flex-wrap">
        <div>
          <h1 className="font-serif text-[30px] sm:text-[36px] leading-tight font-semibold text-pgm-green">Landing Page</h1>
          <p className="text-[14px] sm:text-[15px] text-gray-600 mt-1 max-w-2xl">
            Everyone who visited {siteName}, every button they pressed and how well each contact form turns visitors into enquiries. Counted by the page itself, so nobody is missed.
            {data?.site?.url && <> <a href={data.site.url} target="_blank" rel="noopener" className="text-pgm-green underline">Open the page</a></>}
          </p>
        </div>
      </div>

      {notSetUp ? (
        <div className="bg-white border border-pgm-line rounded-xl p-8 text-center">
          <p className="text-sm text-gray-500">This club doesn’t have a landing page from Pure Golf Media yet, so there’s nothing to show here.</p>
        </div>
      ) : (
        <>
          <div className="flex items-center justify-center sm:justify-between flex-wrap gap-2 sm:gap-3">
            <FilterBar value={range} onChange={setRange} />
            {lastUpdated && <p className="hidden sm:block text-xs text-gray-400">Updated {lastUpdated.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })}</p>}
          </div>
          {error && !data ? (
            <p className="text-sm text-amber-800 bg-amber-50 rounded-lg px-3 py-2">{error}</p>
          ) : (
            <LandingPageSection data={data} loading={loading && !data} cmp={compareText(range)} />
          )}
        </>
      )}
    </div>
  )
}
