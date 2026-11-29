// Which marketing an enquiry came from, from its source and campaign tags.
// Website enquiries carry the utm_ tags of the link the person arrived by, so
// ad and email links need tags such as ?utm_source=facebook or ?utm_medium=email.

interface Tagged { source?: string | null; utmSource?: string | null; utmMedium?: string | null }

export const fromMetaAds = (e: Tagged) =>
  e.source === 'facebook_lead' || e.source === 'instagram_lead' ||
  /^(facebook|fb|instagram|ig|meta)$/i.test(e.utmSource ?? '') || /paid_?social|cpc|paid/i.test(e.utmMedium ?? '') && /facebook|fb|instagram|ig|meta/i.test(e.utmSource ?? '')

export const fromEmail = (e: Tagged) =>
  /e-?mail|newsletter/i.test(e.utmMedium ?? '') || /mailchimp|newsletter|e-?mail/i.test(e.utmSource ?? '')
