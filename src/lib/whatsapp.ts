import type { EnquiryType } from '@/generated/prisma/client'

// One-tap WhatsApp replies: a wa.me link that opens WhatsApp on whoever taps it,
// with a chat to the enquirer and a friendly first message already typed in.
// Nothing is sent automatically; the member of staff reads it and taps send.

/**
 * The number in the international form WhatsApp links need (digits only, no +),
 * or null if it doesn't look like a mobile WhatsApp could reach.
 * UK numbers: 07… and +44 7… are mobiles; landlines (01, 02, 03…) get no button.
 */
export function whatsappNumber(phone?: string | null): string | null {
  if (!phone) return null
  let d = phone.replace(/[^\d+]/g, '')
  if (d.startsWith('+')) d = d.slice(1)
  else if (d.startsWith('00')) d = d.slice(2)
  else if (d.startsWith('0')) d = '44' + d.slice(1)
  else if (/^7\d{9}$/.test(d)) d = '44' + d
  d = d.replace(/\D/g, '')
  if (d.startsWith('44')) return /^447\d{9}$/.test(d) ? d : null // UK: mobiles only
  return /^[1-9]\d{7,14}$/.test(d) ? d : null // elsewhere: trust a full international number
}

const firstName = (name?: string | null) => {
  const f = (name ?? '').trim().split(/\s+/)[0] ?? ''
  return f ? f.charAt(0).toUpperCase() + f.slice(1).toLowerCase() : ''
}

const ABOUT: Partial<Record<EnquiryType, [string, string]>> = {
  MEMBERSHIP: ['membership', 'When would suit you to come and have a look around?'],
  GOLF: ['golf', 'When would suit you to come and have a look around?'],
  LESSONS: ['golf tuition and driving range', 'When would suit you to come down?'],
  SOCIETY: ['society', 'What dates are you thinking of for your society day?'],
  DRIVING_RANGE: ['driving range', 'When are you thinking of coming down?'],
  FUNCTION: ['event', 'When would be a good time to chat through what you have in mind?'],
  WEDDING: ['wedding', 'When would be a good time to chat through what you have in mind?'],
  WELLNESS: ['health and wellness', 'When would be a good time to chat?'],
  CLUBHOUSE: ['clubhouse', 'When are you hoping to come in, and for how many?'],
}

/** "Hi Sarah, it's Glenn at Hennerton Golf Club. Thanks for your membership enquiry. When would suit you…?" */
export function whatsappMessage(o: { name?: string | null; staff?: string | null; club: string; type: EnquiryType }) {
  const hi = firstName(o.name)
  const me = firstName(o.staff)
  const [what, ask] = ABOUT[o.type] ?? ['', 'How can I help?']
  return `Hi${hi ? ` ${hi}` : ''}, it’s ${me || 'the team'} at ${o.club}. Thanks for your ${what ? `${what} ` : ''}enquiry. ${ask}`
}

/** The link that opens WhatsApp with the message typed in, or null if there's no usable mobile number. */
export function whatsappLink(o: { phone?: string | null; name?: string | null; staff?: string | null; club: string; type: EnquiryType }) {
  const n = whatsappNumber(o.phone)
  return n ? `https://wa.me/${n}?text=${encodeURIComponent(whatsappMessage(o))}` : null
}
