import { NextResponse } from 'next/server'
import { rangeFromParams } from '@/lib/dateRange'
import { auth } from '@/lib/auth'
import { prisma } from '@/lib/prisma'
import { fetchSocial } from '@/lib/social'
import { cacheGet, cacheSet, makeCacheKey } from '@/lib/cache'

// Organic Facebook and Instagram figures for a club (see src/lib/social.ts).

export async function GET(request: Request) {
  const session = await auth()
  if (!session?.user) return NextResponse.json({ data: null, lastUpdated: null, error: 'Unauthorized' }, { status: 401 })
  const user = session.user as any
  const url = new URL(request.url)
  const clientId = url.searchParams.get('clientId') ?? user.clientId
  if (user.role !== 'ADMIN' && clientId !== user.clientId) {
    return NextResponse.json({ data: null, lastUpdated: null, error: 'Forbidden' }, { status: 403 })
  }
  const range = rangeFromParams(url.searchParams)

  const client = clientId ? await prisma.client.findUnique({ where: { id: clientId }, select: { name: true, isDemo: true, dataConfig: true } }) : null
  const config = client?.dataConfig
  if (!client || client.isDemo || !config?.metaAccessToken) {
    return NextResponse.json({ data: null, lastUpdated: null, error: 'Social not configured' }, { status: 503 })
  }

  const cacheKey = makeCacheKey(clientId, 'social', range.key)
  const cached = await cacheGet<any>(cacheKey)
  if (cached) return NextResponse.json({ data: cached.data, lastUpdated: cached.fetchedAt, error: null })

  try {
    const data = await fetchSocial(config.metaAccessToken, config.metaPageId, client.name, range)
    const result = await cacheSet(cacheKey, data)
    return NextResponse.json({ data, lastUpdated: result.fetchedAt, error: null })
  } catch (err: any) {
    const reason = err?.response?.data?.error?.message ?? err?.message
    console.error('[social]', reason)
    // Admins see Meta's reason (usually a missing permission or page) to help with setup
    return NextResponse.json({ data: null, lastUpdated: null, error: user.role === 'ADMIN' && reason ? `Couldn’t load Facebook / Instagram: ${reason}` : 'Couldn’t load Facebook / Instagram' }, { status: 503 })
  }
}
