// Telling members apart from prospects on the website. Members use pages
// nobody else does (signing in, the members' diary), so a visit that includes
// one of them is counted as a member's. Clubs can set their own words in admin.

// ClubV1 sites: /login (Passport sign-in), /diary, and index.lasso pages once signed in.
// Note "member" alone would also match the public membership pages, so it isn't used.
export const DEFAULT_MEMBER_WORDS = ['/login', '/diary', 'index.lasso', '/members-area', '/member-area', '/my-account']

export function memberWords(configured?: string | null): string[] {
  const set = configured?.split(',').map((w) => w.trim().toLowerCase()).filter(Boolean)
  return set?.length ? set : DEFAULT_MEMBER_WORDS
}

const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

/** A GA4 filter for visits that included a members-only page. */
export function memberPageFilter(words: string[]) {
  return {
    filter: { fieldName: 'pagePath', stringFilter: { matchType: 'PARTIAL_REGEXP' as const, value: words.map(escape).join('|'), caseSensitive: false } },
  }
}
