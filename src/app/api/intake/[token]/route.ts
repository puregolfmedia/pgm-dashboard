import { NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { flatten, parseEnquiry } from '@/lib/intake'
import { createEnquiry, parseType, typeFromPage } from '@/lib/crm'
import { piiReady } from '@/lib/pii'
import { allowRequest, requesterKey } from '@/lib/rateLimit'
import { sendEnquiryEmails } from '@/lib/enquiryEmails'
import { sendEnquiryPush } from '@/lib/push'
import { timingSafeEqual } from 'crypto'

// Public endpoint that website forms post enquiries to:
//   POST /api/intake/<club's secret token>?category=Christmas%20party&type=FUNCTION
// Accepts JSON (e.g. a FormSubmit `_webhook`) or a normal HTML form post.
// Optional fields: enquiry_type, utm_source / utm_medium / utm_campaign,
// marketing_consent (a ticked box) and form_name.
// The token is the only credential, so it is long and random, and can be
// regenerated from the admin panel if it leaks.
//
// Our own sites (e.g. The Fairway) can relay enquiries server-to-server with
// the header `x-pgm-relay-secret: <INTAKE_RELAY_SECRET>`. A relay isn't held
// to the per-connection limit (every relay comes from the same server), may
// say when the enquiry was really made (`received_at`, so a late resend keeps
// its time), and sending the same one twice never creates a second enquiry.

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type',
}
const MAX_BODY = 20_000
// Room to send the confirmation and staff alert emails before replying
export const maxDuration = 30

export function OPTIONS() {
  return new NextResponse(null, { status: 204, headers: CORS })
}

export async function POST(request: Request, { params }: { params: { token: string } }) {
  const client = params.token.length >= 20
    ? await prisma.client.findUnique({ where: { intakeToken: params.token }, select: { id: true } })
    : null
  if (!client) return NextResponse.json({ ok: false, error: 'Unknown form address' }, { status: 404, headers: CORS })

  const relay = isRelay(request)
  // At most 30 enquiries an hour from one connection to one club's address
  if (!relay && !(await allowRequest(requesterKey(request, `intake:${client.id}`), 30, 60 * 60 * 1000))) {
    return NextResponse.json({ ok: false, error: 'Too many enquiries. Try again later.' }, { status: 429, headers: CORS })
  }

  const raw = await request.text()
  if (raw.length > MAX_BODY) return NextResponse.json({ ok: false, error: 'Too large' }, { status: 413, headers: CORS })

  const type = request.headers.get('content-type') ?? ''
  let fields: Record<string, string>
  try {
    fields = type.includes('application/json')
      ? flatten(JSON.parse(raw))
      : Object.fromEntries(new URLSearchParams(raw))
  } catch {
    return NextResponse.json({ ok: false, error: 'Could not read the form data' }, { status: 400, headers: CORS })
  }

  const redirectTo = fields._next || fields._redirect
  const done = () => redirectTo && /^https?:\/\//.test(redirectTo)
    ? NextResponse.redirect(redirectTo, 303)
    : NextResponse.json({ ok: true }, { headers: CORS })

  // Spam trap: a hidden field real people leave empty
  if (fields._honey || fields._gotcha) return done()

  const parsed = parseEnquiry(fields)
  if (!parsed.name && !parsed.email && !parsed.phone && !parsed.message) {
    return NextResponse.json({ ok: false, error: 'Empty enquiry' }, { status: 400, headers: CORS })
  }

  // Personal details are only ever stored encrypted; without the keys, refuse rather than store plain text
  if (!piiReady()) {
    console.error('[intake] PII keys missing: enquiry not stored')
    return NextResponse.json({ ok: false, error: 'Enquiries are temporarily unavailable' }, { status: 503, headers: CORS })
  }

  const query = new URL(request.url).searchParams
  // The page the form sits on; the browser's referrer stands in if the form doesn't send it
  const pageUrl = fields.page_url || request.headers.get('referer') || undefined
  // A bare type code from our own form tag (e.g. "GENERAL") isn't a category worth showing
  const rawCategory = query.get('category')?.slice(0, 100) || parsed.category
  const category = rawCategory && parseType(rawCategory.toUpperCase()) ? null : rawCategory
  const ticked = (v?: string) => !!v && /^(1|true|yes|on|y)$/i.test(v.trim())
  const sourceDetail = fields.form_name || query.get('form') || category || pagePath(pageUrl)
  const utmSource = fields.utm_source || query.get('utm_source')
  const utmMedium = fields.utm_medium || query.get('utm_medium')
  const utmCampaign = fields.utm_campaign || query.get('utm_campaign')
  const enquiry = await createEnquiry({
    clientId: client.id,
    name: parsed.name, email: parsed.email, phone: parsed.phone, message: parsed.message, eventDate: parsed.eventDate,
    category,
    // The page the form is on says most about what it's for (the golf tuition page is always
    // golf lessons); otherwise the form's own label, unless that's just "general"; otherwise
    // it's worked out from what the person wrote.
    // A form that only calls itself "general" says nothing, so the page decides instead.
    type: specificType(query.get('type')) ?? typeFromPage(pageUrl)
      ?? specificType(fields.enquiry_type),
    source: isLandingPage(pageUrl) ? 'landing_page' : 'website_form',
    sourceDetail, utmSource, utmMedium, utmCampaign,
    marketingConsent: ticked(fields.marketing_consent ?? fields.consent),
    consentWording: fields.consent_wording,
    // A website form can fire twice (double click, or the page re-sent after a failed check)
    dedupeMinutes: 10,
    ...(relay && relayedTime(fields.received_at) && { receivedAt: relayedTime(fields.received_at)!, dedupeExact: true }),
  })
  // A repeat of the same enquiry gets no second confirmation or alert
  if (enquiry.isNew) {
    await Promise.all([sendEnquiryPush({ id: enquiry.id, clientId: client.id, type: enquiry.type, name: parsed.name, message: parsed.message }), sendEnquiryEmails({
      id: enquiry.id, clientId: client.id, type: enquiry.type, receivedAt: enquiry.receivedAt,
      name: parsed.name, email: parsed.email, phone: parsed.phone, message: parsed.message, eventDate: parsed.eventDate,
      sourceDetail: enquiry.sourceDetail, page: pagePath(pageUrl), utmSource, utmMedium, utmCampaign,
    })])
  }
  return done()
}

// The club's campaign landing page lives on its own enquiries. subdomain
// (e.g. enquiries.hennertongolfclub.co.uk), apart from the main website.
function isLandingPage(url?: string | null) {
  try { return new URL(url ?? '').hostname.toLowerCase().startsWith('enquiries.') } catch { return false }
}

function specificType(v?: string | null) {
  const t = parseType(v?.trim().toUpperCase())
  return t === 'GENERAL' ? null : t
}

function isRelay(request: Request) {
  const secret = process.env.INTAKE_RELAY_SECRET
  const given = request.headers.get('x-pgm-relay-secret')
  if (!secret || secret.length < 24 || !given) return false
  const a = Buffer.from(given), b = Buffer.from(secret)
  return a.length === b.length && timingSafeEqual(a, b)
}

/** A relayed enquiry's real time, if it's believable: not in the future, not over 60 days old */
function relayedTime(value?: string) {
  const t = value ? new Date(value) : null
  if (!t || isNaN(t.getTime())) return null
  const age = Date.now() - t.getTime()
  return age > -5 * 60_000 && age < 60 * 86_400_000 ? t : null
}

/** "https://www.club.co.uk/about-us/weddings/" → "/about-us/weddings/" */
function pagePath(url?: string) {
  try { return url ? new URL(url).pathname.slice(0, 200) : null } catch { return null }
}
