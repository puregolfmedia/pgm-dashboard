import { NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { buildMonthlyReport, renderReport, sendEmail, parseRecipients, lastMonthRange } from '@/lib/report'

// Runs on the 1st of each month (vercel.json → crons). Vercel calls it with
// "Authorization: Bearer <CRON_SECRET>". Sends each club with the report turned
// on its results for last month, once: a club already sent this month is skipped.

export const maxDuration = 60

export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET
  if (!secret || request.headers.get('authorization') !== `Bearer ${secret}`) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }
  const range = lastMonthRange()
  const monthKey = range.start.slice(0, 7)
  const configs = await prisma.dataSourceConfig.findMany({
    where: { reportEnabled: true, OR: [{ reportLastSentFor: null }, { reportLastSentFor: { not: monthKey } }] },
    select: { clientId: true, reportRecipients: true },
  })

  const results: { clientId: string; sent: boolean; error?: string }[] = []
  for (const c of configs) {
    const to = parseRecipients(c.reportRecipients)
    if (!to.length) { results.push({ clientId: c.clientId, sent: false, error: 'No recipients' }); continue }
    try {
      const report = await buildMonthlyReport(c.clientId, range)
      await sendEmail(to, renderReport(report))
      await prisma.dataSourceConfig.update({ where: { clientId: c.clientId }, data: { reportLastSentFor: monthKey } })
      results.push({ clientId: c.clientId, sent: true })
    } catch (err: any) {
      console.error('[monthly-report]', c.clientId, err?.message ?? err)
      results.push({ clientId: c.clientId, sent: false, error: err?.message ?? 'Failed' })
    }
  }
  return NextResponse.json({ month: monthKey, results })
}
