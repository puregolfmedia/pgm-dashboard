import axios from 'axios'
import { decrypt } from './crypto'
import { toRange, type DateRange } from './dateRange'
import { META_BASE_URL as BASE } from './meta'

// Organic (unpaid) Facebook and Instagram figures for the club's own accounts,
// using the same Meta token as the ads. Needs the token to have the club's
// Facebook Page and Instagram account assigned, with the permissions
// pages_read_engagement, read_insights, instagram_basic and instagram_manage_insights.
//
// Meta changes which insights it offers fairly often, so every figure is fetched
// on its own and simply left out if Meta refuses it, rather than failing the lot.

export interface SocialTotals {
  reach: number | null
  views: number | null
  interactions: number | null
  likes: number | null
  comments: number | null
  saves: number | null
  shares: number | null
}

export interface SocialPost {
  id: string
  caption: string
  type: string
  postedAt: string
  link: string
  reach: number | null
  interactions: number | null
  saves: number | null
  shares: number | null
  views: number | null
  /** Reels only: average seconds watched */
  avgWatchSeconds: number | null
}

export interface SocialData {
  instagram: {
    username: string
    followers: number | null
    current: SocialTotals
    previous: SocialTotals
    /** Interactions ÷ people reached, as a % */
    engagementRate: number | null
    previousEngagementRate: number | null
    posts: SocialPost[]
    /** Across the period's reels */
    reelsAvgWatchSeconds: number | null
  } | null
  facebook: {
    name: string
    followers: number | null
    engagements: number | null
    reach: number | null
  } | null
  /** Figures Meta wouldn't give, so the dashboard can say why something is missing */
  missing: string[]
}

const IG_METRICS: (keyof SocialTotals)[] = ['reach', 'views', 'likes', 'comments', 'saves', 'shares']
const IG_METRIC_NAMES: Record<keyof SocialTotals, string> = {
  reach: 'reach', views: 'views', interactions: 'total_interactions', likes: 'likes', comments: 'comments', saves: 'saves', shares: 'shares',
}

const unix = (iso: string, endOfDay = false) => Math.floor(new Date(`${iso}T${endOfDay ? '23:59:59' : '00:00:00'}Z`).getTime() / 1000)

/** Instagram allows at most 30 days per request, so longer periods are asked for in pieces and added up. */
function chunks(start: string, end: string): [number, number][] {
  const out: [number, number][] = []
  let from = unix(start)
  const last = unix(end, true)
  while (from <= last) {
    const to = Math.min(from + 30 * 86400 - 1, last)
    out.push([from, to])
    from = to + 1
  }
  return out
}

async function igTotal(igId: string, token: string, metric: string, start: string, end: string): Promise<number | null> {
  let total = 0
  for (const [since, until] of chunks(start, end)) {
    const res = await axios.get(`${BASE}/${igId}/insights`, {
      params: { access_token: token, metric, metric_type: 'total_value', period: 'day', since, until },
    })
    total += Number(res.data?.data?.[0]?.total_value?.value ?? 0)
  }
  return total
}

async function igTotals(igId: string, token: string, start: string, end: string, missing: Set<string>): Promise<SocialTotals> {
  const keys = [...IG_METRICS, 'interactions'] as (keyof SocialTotals)[]
  const results = await Promise.allSettled(keys.map((k) => igTotal(igId, token, IG_METRIC_NAMES[k], start, end)))
  const totals = {} as SocialTotals
  keys.forEach((k, i) => {
    const r = results[i]
    if (r.status === 'fulfilled') totals[k] = r.value
    else { totals[k] = null; missing.add(`Instagram ${k}`); console.warn('[social] instagram', k, (r.reason as any)?.response?.data?.error?.message ?? r.reason) }
  })
  return totals
}

async function igPosts(igId: string, token: string, start: string, end: string): Promise<SocialPost[]> {
  const res = await axios.get(`${BASE}/${igId}/media`, {
    params: {
      access_token: token, limit: 50, since: unix(start), until: unix(end, true),
      fields: 'id,caption,media_type,media_product_type,timestamp,permalink',
    },
  })
  const media: any[] = (res.data?.data ?? []).filter((m: any) => { const d = String(m.timestamp ?? '').slice(0, 10); return d >= start && d <= end })
  const insights = await Promise.allSettled(media.map(async (m) => {
    const isReel = m.media_product_type === 'REELS'
    const metrics = ['reach', 'total_interactions', 'saved', 'shares', 'views', ...(isReel ? ['ig_reels_avg_watch_time'] : [])]
    // One request for all, falling back to one each if Meta refuses any of them
    try {
      const r = await axios.get(`${BASE}/${m.id}/insights`, { params: { access_token: token, metric: metrics.join(',') } })
      return Object.fromEntries((r.data?.data ?? []).map((d: any) => [d.name, Number(d.values?.[0]?.value ?? d.total_value?.value ?? 0)]))
    } catch {
      const each = await Promise.allSettled(metrics.map((metric) => axios.get(`${BASE}/${m.id}/insights`, { params: { access_token: token, metric } })))
      return Object.fromEntries(each.flatMap((e, i) => e.status === 'fulfilled'
        ? [[metrics[i], Number(e.value.data?.data?.[0]?.values?.[0]?.value ?? 0)]] : []))
    }
  }))
  return media.map((m, i) => {
    const v: Record<string, number> = insights[i].status === 'fulfilled' ? (insights[i] as PromiseFulfilledResult<any>).value : {}
    const n = (k: string) => (k in v ? v[k] : null)
    return {
      id: m.id,
      caption: (m.caption ?? '').split('\n')[0].slice(0, 120),
      type: m.media_product_type === 'REELS' ? 'Reel' : m.media_type === 'CAROUSEL_ALBUM' ? 'Carousel' : m.media_type === 'VIDEO' ? 'Video' : 'Photo',
      postedAt: m.timestamp,
      link: m.permalink,
      reach: n('reach'),
      interactions: n('total_interactions'),
      saves: n('saved'),
      shares: n('shares'),
      views: n('views'),
      // Meta gives the average watch time in milliseconds
      avgWatchSeconds: n('ig_reels_avg_watch_time') != null ? Math.round(n('ig_reels_avg_watch_time')! / 100) / 10 : null,
    }
  })
}

/** The club's Facebook Page (with its own token) and linked Instagram account. */
async function findPage(token: string, pageId: string | null, clubName: string) {
  const fields = 'id,name,access_token,followers_count,fan_count,instagram_business_account{id,username,followers_count}'
  if (pageId) {
    const r = await axios.get(`${BASE}/${pageId}`, { params: { access_token: token, fields } })
    return r.data
  }
  const r = await axios.get(`${BASE}/me/accounts`, { params: { access_token: token, fields, limit: 100 } })
  const pages: any[] = r.data?.data ?? []
  if (pages.length <= 1) return pages[0] ?? null
  // Several pages on one token: pick the one named like the club
  const words = clubName.toLowerCase().split(/\s+/).filter((w) => w.length > 3 && !['golf', 'club', 'country'].includes(w))
  return pages.find((p) => words.some((w) => p.name?.toLowerCase().includes(w))) ?? null
}

export async function fetchSocial(encryptedToken: string, pageId: string | null, clubName: string, days: number | DateRange): Promise<SocialData> {
  const token = decrypt(encryptedToken)
  const r = toRange(days)
  const missing = new Set<string>()
  const page = await findPage(token, pageId, clubName)
  if (!page) throw new Error('No Facebook Page found for this token. Set the Page ID in the club’s settings.')

  let instagram: SocialData['instagram'] = null
  const ig = page.instagram_business_account
  if (ig?.id) {
    const [current, previous, posts] = await Promise.all([
      igTotals(ig.id, token, r.start, r.end, missing),
      igTotals(ig.id, token, r.prevStart, r.prevEnd, new Set()),
      igPosts(ig.id, token, r.start, r.end).catch((e) => { missing.add('Instagram posts'); console.warn('[social] posts', e?.response?.data ?? e); return [] }),
    ])
    const rate = (t: SocialTotals) => (t.reach && t.interactions != null ? Math.round((t.interactions / t.reach) * 1000) / 10 : null)
    const reels = posts.filter((p) => p.avgWatchSeconds != null)
    instagram = {
      username: ig.username ?? '',
      followers: ig.followers_count ?? null,
      current, previous,
      engagementRate: rate(current),
      previousEngagementRate: rate(previous),
      posts: posts.sort((a, b) => (b.interactions ?? 0) - (a.interactions ?? 0)),
      reelsAvgWatchSeconds: reels.length ? Math.round((reels.reduce((s, p) => s + p.avgWatchSeconds!, 0) / reels.length) * 10) / 10 : null,
    }
  } else {
    missing.add('Instagram (no Instagram account is linked to the Facebook Page)')
  }

  // Facebook Page: followers always; engagement and reach where Meta still offers them
  const pageToken = page.access_token ?? token
  const pageMetric = async (metric: string) => {
    try {
      let total = 0
      for (const [since, until] of chunks(r.start, r.end)) {
        const res = await axios.get(`${BASE}/${page.id}/insights`, { params: { access_token: pageToken, metric, period: 'day', since, until } })
        total += (res.data?.data?.[0]?.values ?? []).reduce((s: number, v: any) => s + Number(v.value ?? 0), 0)
      }
      return total
    } catch (e: any) {
      missing.add(`Facebook ${metric}`); console.warn('[social] facebook', metric, e?.response?.data?.error?.message ?? e)
      return null
    }
  }
  const [engagements, reach] = await Promise.all([pageMetric('page_post_engagements'), pageMetric('page_impressions_unique')])

  return {
    instagram,
    facebook: { name: page.name ?? '', followers: page.followers_count ?? page.fan_count ?? null, engagements, reach },
    missing: Array.from(missing),
  }
}
