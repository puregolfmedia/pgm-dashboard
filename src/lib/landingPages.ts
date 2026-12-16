// Clubs' own enquiry sites built by Pure Golf Media (e.g. The Fairway for
// Hennerton). Each counts its visits and button clicks itself, cookie-free,
// and the dashboard reads them from its /api/stats address, sending the shared
// INTAKE_RELAY_SECRET. A club matches when its name or slug contains `match`.

export interface LandingPageSite {
  match: string
  /** What the club calls it */
  name: string
  url: string
  statsUrl: string
  /** The page's main buttons, as the site names them, in the order they appear; `name` is what the dashboard shows */
  ctas: { label: string; name?: string }[]
}

export const LANDING_PAGES: LandingPageSite[] = [
  {
    match: 'hennerton',
    name: 'The Fairway',
    url: 'https://enquiries.hennertongolfclub.co.uk',
    statsUrl: 'https://enquiries.hennertongolfclub.co.uk/api/stats',
    ctas: [
      { label: 'Societies – Enquire now', name: 'Societies – Enquire Now' },
      { label: 'Membership – Enquire now', name: 'Membership – Enquire Now' },
      { label: 'Book a tee time (BRS)', name: 'Tee Times – Book Now (to BRS)' },
      { label: 'Lessons – Enquire now', name: 'Lessons – Enquire Now' },
      { label: 'Event hire – Enquire now', name: 'Event Hire – Enquire Now' },
      { label: 'Call the club', name: 'Phone number (tapped)' },
      { label: 'Email the club', name: 'Email address (tapped)' },
      { label: 'Hennerton main website (Home)', name: 'Home (main website)' },
    ],
  },
]

export function landingPageFor(client: { name: string; slug: string }) {
  const text = `${client.name} ${client.slug}`.toLowerCase()
  return LANDING_PAGES.find((s) => text.includes(s.match)) ?? null
}
