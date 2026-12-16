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
}

export const LANDING_PAGES: LandingPageSite[] = [
  {
    match: 'hennerton',
    name: 'The Fairway',
    url: 'https://enquiries.hennertongolfclub.co.uk',
    statsUrl: 'https://enquiries.hennertongolfclub.co.uk/api/stats',
  },
]

export function landingPageFor(client: { name: string; slug: string }) {
  const text = `${client.name} ${client.slug}`.toLowerCase()
  return LANDING_PAGES.find((s) => text.includes(s.match)) ?? null
}
