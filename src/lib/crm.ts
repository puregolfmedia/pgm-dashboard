import { prisma } from '@/lib/prisma'
import { encryptPII, decryptPII, lookupHash } from '@/lib/pii'
import type { EnquiryType, EnquiryStatus } from '@/generated/prisma/client'

// The CRM's one way in for new enquiries, plus helpers shared by its routes.

export const ENQUIRY_TYPES: { value: EnquiryType; label: string }[] = [
  { value: 'MEMBERSHIP', label: 'Membership' },
  { value: 'WEDDING', label: 'Wedding' },
  { value: 'SOCIETY', label: 'Society' },
  { value: 'DRIVING_RANGE', label: 'Driving range' },
  { value: 'FUNCTION', label: 'Function / party' },
  { value: 'LESSONS', label: 'Tuition & driving range' },
  { value: 'WELLNESS', label: 'Health & wellness' },
  { value: 'CLUBHOUSE', label: 'Clubhouse' },
  { value: 'GENERAL', label: 'General' },
]

export const STATUSES: EnquiryStatus[] = ['NEW', 'CONTACTED', 'TOUR_BOOKED', 'BOOKED', 'LOST']

/** "Joined" for membership, "Booked" for everything else. */
export function statusLabel(status: EnquiryStatus, type: EnquiryType): string {
  if (status === 'BOOKED') return type === 'MEMBERSHIP' ? 'Joined' : 'Booked'
  return { NEW: 'New', CONTACTED: 'Contacted', TOUR_BOOKED: type === 'MEMBERSHIP' ? 'Tour booked' : 'Viewing booked', LOST: 'Lost' }[status]
}

export const SOURCES = ['website_form', 'landing_page', 'facebook_lead', 'instagram_lead', 'phone', 'walk_in', 'email', 'manual'] as const
export type Source = (typeof SOURCES)[number]

/** Best guess at the enquiry type from whatever the form or person said. */
export function inferType(...texts: (string | null | undefined)[]): EnquiryType {
  const t = texts.filter(Boolean).join(' ').toLowerCase()
  if (!t) return 'GENERAL'
  if (/\bmember|membership|join(ing)? the club/.test(t)) return 'MEMBERSHIP'
  if (/wedding|civil ceremony|reception/.test(t)) return 'WEDDING'
  if (/societ/.test(t)) return 'SOCIETY'
  if (/\blessons?\b|coaching|tuition|golf pro|\bpga\b|swing|performance studio|junior academy/.test(t)) return 'LESSONS'
  if (/wellness|\bgym\b|\bspa\b|massage|fitness|pilates|yoga|treatment/.test(t)) return 'WELLNESS'
  if (/driving range|\brange\b|range balls|toptracer/.test(t)) return 'LESSONS'
  if (/afternoon tea|\bmenu\b|book a table|table for|breakfast|sunday roast|\bcarvery\b|\brestaurant\b/.test(t)) return 'CLUBHOUSE'
  if (/christmas|festive|party|parties|function|private hire|celebration|birthday|wake|lunch|dinner|afternoon tea|event|venue|meeting/.test(t)) return 'FUNCTION'
  return 'GENERAL'
}

/**
 * The kind of enquiry from the website page its form was on, when the page says
 * plainly (e.g. /about-us/golf-tuition/ is always golf lessons). Null if it doesn't.
 */
export function typeFromPage(url?: string | null): EnquiryType | null {
  let path = ''
  try { path = new URL(url ?? '').pathname.toLowerCase() } catch { return null }
  // The golf course & range page's form is mostly people asking about joining
  if (/join-club|membership|golf-course-range/.test(path)) return 'MEMBERSHIP'
  if (/wedding/.test(path)) return 'WEDDING'
  if (/societ/.test(path)) return 'SOCIETY'
  if (/tuition|driving-range|lesson|coaching|performance-studio|academy/.test(path)) return 'LESSONS'
  if (/health-wellness|wellness|\bgym\b|\bspa\b/.test(path)) return 'WELLNESS'
  if (/club-events|christmas|festive|function|part(y|ies)|private-hire|private-events|venue-hire/.test(path)) return 'FUNCTION'
  // The clubhouse's own pages (afternoon tea, the menu…): food, drink and tables
  if (/\/clubhouse(\/|$)|afternoon-tea/.test(path)) return 'CLUBHOUSE'
  return null
}

export function parseType(value: unknown): EnquiryType | null {
  return ENQUIRY_TYPES.some((t) => t.value === value) ? (value as EnquiryType) : null
}

export interface Actor { id: string | null; name: string | null }
export const SYSTEM: Actor = { id: null, name: null }

export interface NewEnquiry {
  clientId: string
  name?: string | null
  email?: string | null
  phone?: string | null
  message?: string | null
  type?: EnquiryType | null
  category?: string | null
  eventDate?: string | null
  source: Source
  sourceDetail?: string | null
  utmSource?: string | null
  utmMedium?: string | null
  utmCampaign?: string | null
  receivedAt?: Date
  /** Opt-in to marketing emails, with the wording they agreed to */
  marketingConsent?: boolean
  consentWording?: string | null
  /** Ignore a repeat from the same person, of the same type, on the same form, within this many minutes (e.g. a form sent twice) */
  dedupeMinutes?: number
  /** Ignore a repeat of an enquiry from the same person, of the same type, received at exactly this time (a relayed enquiry sent again) */
  dedupeExact?: boolean
}

const clip = (v: string | null | undefined, n: number) => (v && v.trim() ? v.trim().slice(0, n) : null)

/** Find this person at this club (by email, then phone) or add them, keeping their details current. */
async function upsertContact(tx: any, input: NewEnquiry, fillOnly = false) {
  const name = clip(input.name, 200), email = clip(input.email, 320), phone = clip(input.phone, 50)
  const emailHash = lookupHash('email', email)
  const phoneHash = lookupHash('phone', phone)
  if (!emailHash && !phoneHash && !name) return null

  const now = new Date()
  const consent = input.marketingConsent
    ? { marketingConsent: true, consentAt: now, consentWording: clip(input.consentWording, 500) ?? 'Ticked the marketing opt-in on the enquiry form' }
    : {}

  const existing = emailHash
    ? await tx.contact.findUnique({ where: { clientId_emailHash: { clientId: input.clientId, emailHash } } })
    : phoneHash ? await tx.contact.findFirst({ where: { clientId: input.clientId, phoneHash, anonymisedAt: null } }) : null

  if (existing) {
    // fillOnly (older enquiries being moved across): only fill gaps, never replace newer details
    const fill = (have: string | null | undefined, v: string | null) => !!v && (!fillOnly || !have)
    return tx.contact.update({
      where: { id: existing.id },
      data: {
        // Newer details win; nothing already known is blanked
        ...(fill(existing.nameEnc, name) && { nameEnc: encryptPII(name) }),
        ...(fill(existing.emailEnc, email) && { emailEnc: encryptPII(email), emailHash }),
        ...(fill(existing.phoneEnc, phone) && { phoneEnc: encryptPII(phone), phoneHash }),
        ...consent,
        lastActivityAt: now,
        anonymisedAt: null,
      },
    })
  }
  return tx.contact.create({
    data: {
      clientId: input.clientId,
      nameEnc: encryptPII(name), emailEnc: encryptPII(email), phoneEnc: encryptPII(phone),
      emailHash, phoneHash, ...consent, lastActivityAt: now,
    },
  })
}

/** Record a new enquiry: the person, the enquiry and its first history entry, all together. */
export async function createEnquiry(input: NewEnquiry, actor: Actor = SYSTEM) {
  const type = input.type ?? inferType(input.category, input.message, input.sourceDetail)
  return prisma.$transaction(async (tx) => {
    const contact = await upsertContact(tx, input)
    if (contact && input.dedupeMinutes) {
      const recent = await tx.enquiry.findFirst({
        // only the same form counts: the same person using two different forms is two enquiries
        where: {
          contactId: contact.id, type, source: input.source,
          sourceDetail: clip(input.sourceDetail, 200),
          receivedAt: { gte: new Date(Date.now() - input.dedupeMinutes * 60_000) },
        },
      })
      if (recent) return Object.assign(recent, { isNew: false })
    }
    if (contact && input.dedupeExact && input.receivedAt) {
      const same = await tx.enquiry.findFirst({ where: { contactId: contact.id, type, receivedAt: input.receivedAt } })
      if (same) return Object.assign(same, { isNew: false })
    }
    const enquiry = await tx.enquiry.create({
      data: {
        clientId: input.clientId,
        contactId: contact?.id ?? null,
        receivedAt: input.receivedAt,
        type,
        source: input.source,
        sourceDetail: clip(input.sourceDetail, 200),
        utmSource: clip(input.utmSource, 100),
        utmMedium: clip(input.utmMedium, 100),
        utmCampaign: clip(input.utmCampaign, 200),
        category: clip(input.category, 100),
        eventDate: clip(input.eventDate, 100),
        messageEnc: encryptPII(clip(input.message, 5000)),
        stageChangedAt: input.receivedAt ?? new Date(),
      },
    })
    await tx.enquiryEvent.create({
      data: {
        enquiryId: enquiry.id, clientId: input.clientId, kind: 'created',
        actorUserId: actor.id, actorName: actor.name, toValue: 'NEW', detail: input.source,
      },
    })
    return Object.assign(enquiry, { isNew: true })
  })
}

/**
 * Move enquiries saved before the CRM (plain-text name, email, phone, message,
 * notes) into the encrypted fields, then clear the plain text. Safe to run any
 * number of times; it only touches rows that still have plain text.
 */
export async function secureLegacyEnquiries(clientId?: string): Promise<number> {
  const legacy = await prisma.enquiry.findMany({
    where: {
      ...(clientId && { clientId }),
      OR: [{ name: { not: null } }, { email: { not: null } }, { phone: { not: null } }, { message: { not: null } }, { staffNotes: { not: null } }],
    },
    take: 500,
  })
  let moved = 0
  for (const e of legacy) {
    try {
      await prisma.$transaction(async (tx) => {
        const contact = e.contactId
          ? await tx.contact.findUnique({ where: { id: e.contactId } })
          : await upsertContact(tx, { clientId: e.clientId, name: e.name, email: e.email, phone: e.phone, source: 'manual' }, true)

        // Anything from the original enquiry that the contact record doesn't hold
        // (e.g. a different phone number given back then) is kept in its notes
        const kept: string[] = []
        const differs = (enc: string | null | undefined, plain: string | null) => !!plain?.trim() && decryptPII(enc) !== plain.trim().slice(0, 320)
        if (differs(contact?.nameEnc, e.name)) kept.push(`name: ${e.name}`)
        if (differs(contact?.emailEnc, e.email)) kept.push(`email: ${e.email}`)
        if (differs(contact?.phoneEnc, e.phone)) kept.push(`phone: ${e.phone}`)
        const notes = [e.staffNotes ?? decryptPII(e.staffNotesEnc), kept.length ? `Details given on this enquiry — ${kept.join(', ')}` : null]
          .filter(Boolean).join('\n')

        const messageEnc = e.message ? encryptPII(e.message) : e.messageEnc
        const staffNotesEnc = notes ? encryptPII(notes) : e.staffNotesEnc
        // Check the encrypted copies read back exactly before the plain text goes
        if ((e.message && decryptPII(messageEnc) !== e.message) || (notes && decryptPII(staffNotesEnc) !== notes)) {
          throw new Error('encrypted copy did not read back identically')
        }

        await tx.enquiry.update({
          where: { id: e.id },
          data: {
            ...(contact && !e.contactId && { contactId: contact.id }),
            ...(e.type === 'GENERAL' && { type: inferType(e.category, e.message) }),
            messageEnc, staffNotesEnc,
            name: null, email: null, phone: null, message: null, staffNotes: null,
          },
        })
      })
      moved++
    } catch (err) {
      // Leave this one exactly as it was; it's tried again next time
      console.error('[crm] left enquiry unchanged', e.id, err)
    }
  }
  return moved
}

/** Log a change in an enquiry's history. */
export function logEvent(tx: any, e: { enquiryId: string; clientId: string }, actor: Actor, kind: string, fromValue?: string | null, toValue?: string | null, detail?: string | null) {
  return tx.enquiryEvent.create({
    data: { enquiryId: e.enquiryId, clientId: e.clientId, actorUserId: actor.id, actorName: actor.name, kind, fromValue: fromValue ?? null, toValue: toValue ?? null, detail: detail ?? null },
  })
}

/** An enquiry as the dashboard shows it, with personal details decrypted. */
export function toView(e: any) {
  const c = e.contact
  return {
    id: e.id,
    receivedAt: e.receivedAt,
    type: e.type as EnquiryType,
    source: e.source as string,
    sourceDetail: e.sourceDetail,
    utmSource: e.utmSource, utmMedium: e.utmMedium, utmCampaign: e.utmCampaign,
    category: e.category,
    eventDate: e.eventDate,
    status: e.status as EnquiryStatus,
    statusLabel: statusLabel(e.status, e.type),
    stageChangedAt: e.stageChangedAt,
    bookedValue: e.bookedValue,
    bookedAt: e.bookedAt,
    lostReason: e.lostReason,
    name: c ? decryptPII(c.nameEnc) : null,
    email: c ? decryptPII(c.emailEnc) : null,
    phone: c ? decryptPII(c.phoneEnc) : null,
    marketingConsent: c?.marketingConsent ?? false,
    contactId: e.contactId,
    message: decryptPII(e.messageEnc),
    staffNotes: decryptPII(e.staffNotesEnc),
    anonymised: !!e.anonymisedAt,
  }
}

/** Who is making a change, for the enquiry history. */
export async function actorFromSession(user: { id?: string; username?: string } | null | undefined): Promise<Actor> {
  if (!user?.id) return SYSTEM
  const u = await prisma.user.findUnique({ where: { id: user.id }, select: { displayName: true, username: true } })
  return { id: user.id, name: u?.displayName || u?.username || user.username || null }
}

// ─── Retention and erasure ───────────────────────────────────────────────────
// Personal details are removed, but the enquiry itself (type, source, stage,
// dates, value) stays, so the club's figures don't change.

/** Remove a person's details and the free text on all their enquiries at this club. */
export async function anonymiseContact(tx: any, contactId: string, actor: Actor, reason: string) {
  const now = new Date()
  const contact = await tx.contact.update({
    where: { id: contactId },
    data: {
      nameEnc: null, emailEnc: null, phoneEnc: null, emailHash: null, phoneHash: null,
      marketingConsent: false, consentAt: null, consentWording: null, anonymisedAt: now,
    },
  })
  const enquiries = await tx.enquiry.findMany({ where: { contactId }, select: { id: true } })
  for (const e of enquiries) {
    await anonymiseEnquiry(tx, { id: e.id, clientId: contact.clientId }, actor, reason, now)
  }
  return enquiries.length
}

/** Remove the free text (message, notes) from one enquiry. */
export async function anonymiseEnquiry(tx: any, e: { id: string; clientId: string }, actor: Actor, reason: string, now = new Date()) {
  await tx.enquiry.update({
    where: { id: e.id },
    data: { messageEnc: null, staffNotesEnc: null, name: null, email: null, phone: null, message: null, staffNotes: null, anonymisedAt: now },
  })
  await logEvent(tx, { enquiryId: e.id, clientId: e.clientId }, actor, 'anonymised', null, null, reason)
}

const lastRetentionRun = new Map<string, number>()

/**
 * Remove the details of anyone with no activity for the club's retention period
 * (24 months unless set otherwise). Runs when the enquiries list is opened, at
 * most every few hours per club. Each person is handled on their own, so one
 * failure doesn't stop the rest.
 */
export async function applyRetention(clientId: string): Promise<number> {
  const last = lastRetentionRun.get(clientId)
  if (last && Date.now() - last < 6 * 60 * 60 * 1000) return 0
  lastRetentionRun.set(clientId, Date.now())

  const settings = await prisma.crmSettings.findUnique({ where: { clientId }, select: { retentionMonths: true } })
  const months = settings?.retentionMonths ?? 24
  const cutoff = new Date()
  cutoff.setMonth(cutoff.getMonth() - months)
  const reason = `Details removed automatically after ${months} months with no activity`

  let done = 0
  const contacts = await prisma.contact.findMany({
    where: { clientId, anonymisedAt: null, lastActivityAt: { lt: cutoff } }, select: { id: true }, take: 200,
  })
  for (const c of contacts) {
    try {
      await prisma.$transaction((tx) => anonymiseContact(tx, c.id, SYSTEM, reason))
      done++
    } catch (err) { console.error('[crm] retention skipped contact', c.id, err) }
  }
  // Enquiries with no person attached, by the date they came in
  const loose = await prisma.enquiry.findMany({
    where: { clientId, contactId: null, anonymisedAt: null, receivedAt: { lt: cutoff } }, select: { id: true }, take: 200,
  })
  for (const e of loose) {
    try {
      await prisma.$transaction((tx) => anonymiseEnquiry(tx, { id: e.id, clientId }, SYSTEM, reason))
      done++
    } catch (err) { console.error('[crm] retention skipped enquiry', e.id, err) }
  }
  return done
}
