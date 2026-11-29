import { NextResponse } from 'next/server'
import { rangeFromParams } from '@/lib/dateRange'
import { auth } from '@/lib/auth'
import { prisma } from '@/lib/prisma'
import { fetchGA4ClickTypes } from '@/lib/ga4'
import { trackingDates } from '@/lib/tracking'
import { areaEvents } from '@/lib/areas'
import { cacheGet, cacheSet, makeCacheKey } from '@/lib/cache'

// What people clicked on the website, by kind (see fetchGA4ClickTypes).

const DEMO = [
  { label: 'Book a tee time (BRS)', count: 214 }, { label: 'Phone calls (tapped the number)', count: 96 },
  { label: 'Enquiry forms sent', count: 41 }, { label: 'Emails (tapped the address)', count: 33 },
  { label: 'Directions', count: 27 }, { label: 'Social media pages', count: 18 }, { label: 'Other websites', count: 12 },
]

export async function GET(request: Request) {
  const session = await auth()
  if (!session?.user) return NextResponse.json({ data: null, error: 'Unauthorized' }, { status: 401 })
  const user = session.user as any
  const url = new URL(request.url)
  const clientId = url.searchParams.get('clientId') ?? user.clientId
  if (user.role !== 'ADMIN' && clientId !== user.clientId) return NextResponse.json({ data: null, error: 'Forbidden' }, { status: 403 })
  const range = rangeFromParams(url.searchParams)

  const client = clientId ? await prisma.client.findUnique({ where: { id: clientId }, select: { isDemo: true, dataConfig: true } }) : null
  if (client?.isDemo) return NextResponse.json({ data: DEMO, error: null })
  const config = client?.dataConfig
  if (!config?.ga4PropertyId || !config.ga4ServiceAccountJson) return NextResponse.json({ data: null, error: 'GA4 not configured' }, { status: 503 })

  const cacheKey = makeCacheKey(clientId, 'clicks', range.key)
  const cached = await cacheGet<any>(cacheKey)
  if (cached) return NextResponse.json({ data: cached.data, lastUpdated: cached.fetchedAt, error: null })
  try {
    const data = await fetchGA4ClickTypes(config.ga4PropertyId, config.ga4ServiceAccountJson, areaEvents('all', config), range, trackingDates(config))
    const result = await cacheSet(cacheKey, data)
    return NextResponse.json({ data, lastUpdated: result.fetchedAt, error: null })
  } catch (err: any) {
    console.error('[clicks]', err?.details ?? err)
    return NextResponse.json({ data: null, error: user.role === 'ADMIN' ? `Couldn’t load clicks: ${err?.details ?? err?.message}` : 'Couldn’t load clicks' }, { status: 503 })
  }
}
