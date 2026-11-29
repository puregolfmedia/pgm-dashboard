import axios from 'axios'
import { decrypt } from './crypto'
import { toRange, type DateRange } from './dateRange'

// Graph API versions last about two years; calls to a retired version are
// moved up automatically by Meta, but metrics can change, so keep this current.
export const META_API_VERSION = 'v23.0'
// META_GRAPH_URL is only for local testing against a stand-in server
export const META_BASE_URL = process.env.META_GRAPH_URL || `https://graph.facebook.com/${META_API_VERSION}`
const BASE_URL = META_BASE_URL

export interface MetaInsights {
  spend: number
  impressions: number
  /** Different people who saw an ad */
  reach: number
  /** Average times each person saw an ad */
  frequency: number
  clicks: number
  /** Clicks through to the website (or form), not likes or profile taps */
  linkClicks: number
  ctr: number
  cpm: number
  cpc: number
  roas: number | null
  /** Leads Meta recorded: lead forms, plus website leads if the pixel reports them */
  leads: number
  video: { plays: number; thruPlays: number; completed: number; avgWatchSeconds: number | null }
}

interface MetaInsightsPair {
  current: MetaInsights
  previous: MetaInsights
}

export interface MetaCampaign {
  name: string
  spend: number
  impressions: number
  reach: number
  frequency: number
  clicks: number
  ctr: number
  leads: number
  roas: number | null
}

const INSIGHT_FIELDS = [
  'spend', 'impressions', 'reach', 'frequency', 'clicks', 'inline_link_clicks', 'ctr', 'cpm', 'cost_per_unique_click',
  'purchase_roas', 'actions', 'video_play_actions', 'video_thruplay_watched_actions', 'video_p100_watched_actions',
  'video_avg_time_watched_actions',
].join(',')

// Each lead is usually reported under more than one name (e.g. "lead" and
// "onsite_conversion.lead_grouped"), so take the largest rather than adding them up
const LEAD_ACTIONS = ['lead', 'onsite_conversion.lead_grouped', 'offsite_conversion.fb_pixel_lead', 'leadgen_grouped']

/** The total from one of Meta's "actions" lists (e.g. video_play_actions). */
function actionTotal(list: any, types?: string[]): number {
  if (!Array.isArray(list)) return 0
  const rows = types ? list.filter((a) => types.includes(a.action_type)) : list
  return rows.reduce((max, a) => Math.max(max, parseFloat(a.value ?? '0') || 0), 0)
}

export const leadsFrom = (actions: any) => actionTotal(actions, LEAD_ACTIONS)

export function parseInsights(data: any): MetaInsights {
  const row = Array.isArray(data) ? data[0] : null
  if (!row) {
    return {
      spend: 0, impressions: 0, reach: 0, frequency: 0, clicks: 0, linkClicks: 0, ctr: 0, cpm: 0, cpc: 0, roas: null, leads: 0,
      video: { plays: 0, thruPlays: 0, completed: 0, avgWatchSeconds: null },
    }
  }
  const roas = row.purchase_roas?.[0]?.value
  const avgWatch = actionTotal(row.video_avg_time_watched_actions)
  return {
    spend: parseFloat(row.spend ?? '0'),
    impressions: parseInt(row.impressions ?? '0'),
    reach: parseInt(row.reach ?? '0'),
    frequency: parseFloat(row.frequency ?? '0'),
    clicks: parseInt(row.clicks ?? '0'),
    linkClicks: parseInt(row.inline_link_clicks ?? '0'),
    ctr: parseFloat(row.ctr ?? '0'),
    cpm: parseFloat(row.cpm ?? '0'),
    cpc: parseFloat(row.cost_per_unique_click ?? '0'),
    roas: roas ? parseFloat(roas) : null,
    leads: leadsFrom(row.actions),
    video: {
      plays: actionTotal(row.video_play_actions),
      thruPlays: actionTotal(row.video_thruplay_watched_actions),
      completed: actionTotal(row.video_p100_watched_actions),
      avgWatchSeconds: avgWatch || null,
    },
  }
}

export async function fetchMetaOverview(
  adAccountId: string,
  encryptedToken: string,
  days: number | DateRange = 30
): Promise<MetaInsightsPair> {
  const token = decrypt(encryptedToken)
  const r = toRange(days)
  const get = (since: string, until: string) => axios.get(`${BASE_URL}/act_${adAccountId}/insights`, {
    params: { access_token: token, fields: INSIGHT_FIELDS, time_range: JSON.stringify({ since, until }), level: 'account' },
  })
  const [currentRes, previousRes] = await Promise.all([get(r.start, r.end), get(r.prevStart, r.prevEnd)])
  return {
    current: parseInsights(currentRes.data.data),
    previous: parseInsights(previousRes.data.data),
  }
}

export async function fetchMetaCampaigns(
  adAccountId: string,
  encryptedToken: string,
  days: number | DateRange = 30
): Promise<MetaCampaign[]> {
  const token = decrypt(encryptedToken)
  const fields = 'campaign_name,spend,impressions,reach,frequency,clicks,ctr,purchase_roas,actions'
  const { start: since, end: until } = toRange(days)

  const res = await axios.get(`${BASE_URL}/act_${adAccountId}/insights`, {
    params: {
      access_token: token,
      fields,
      time_range: JSON.stringify({ since, until }),
      level: 'campaign',
      sort: 'spend_descending',
      limit: 10,
    },
  })

  return (res.data.data ?? []).map((row: any) => ({
    name: row.campaign_name,
    spend: parseFloat(row.spend ?? '0'),
    impressions: parseInt(row.impressions ?? '0'),
    reach: parseInt(row.reach ?? '0'),
    frequency: parseFloat(row.frequency ?? '0'),
    clicks: parseInt(row.clicks ?? '0'),
    ctr: parseFloat(row.ctr ?? '0'),
    leads: leadsFrom(row.actions),
    roas: row.purchase_roas?.[0]?.value ? parseFloat(row.purchase_roas[0].value) : null,
  }))
}

/** Campaigns that started within the dates, for marking on charts. */
export async function fetchMetaCampaignStarts(adAccountId: string, encryptedToken: string, days: number | DateRange): Promise<{ name: string; date: string }[]> {
  const token = decrypt(encryptedToken)
  const { start, end } = toRange(days)
  const res = await axios.get(`${BASE_URL}/act_${adAccountId}/campaigns`, {
    params: { access_token: token, fields: 'name,start_time', limit: 100 },
  })
  return (res.data?.data ?? [])
    .map((c: any) => ({ name: c.name as string, date: String(c.start_time ?? '').slice(0, 10) }))
    .filter((c: { date: string }) => c.date >= start && c.date <= end)
}
