import { NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { auth } from '@/lib/auth'
import { actorFromSession, logEvent } from '@/lib/crm'

// Someone tapped "WhatsApp <name>" to reply. Notes it on the enquiry's history and, if the
// enquiry was still New, moves it to Contacted (the board offers an Undo in case they didn't send).
export async function POST(_request: Request, { params }: { params: { id: string } }) {
  const session = await auth()
  const user = session?.user as any
  if (!user) return NextResponse.json({ data: null, error: 'Unauthorized' }, { status: 401 })
  const e = await prisma.enquiry.findUnique({ where: { id: params.id }, select: { id: true, clientId: true, status: true } })
  if (!e || (user.role !== 'ADMIN' && e.clientId !== user.clientId)) return NextResponse.json({ data: null, error: 'Not found' }, { status: 404 })
  const actor = await actorFromSession(user)
  const ref = { enquiryId: e.id, clientId: e.clientId }
  const moved = e.status === 'NEW'
  await prisma.$transaction(async (tx) => {
    await logEvent(tx as any, ref, actor, 'whatsapp', null, null, `WhatsApp opened by ${actor.name ?? 'staff'}`)
    if (moved) {
      await tx.enquiry.update({ where: { id: e.id }, data: { status: 'CONTACTED', stageChangedAt: new Date() } })
      await logEvent(tx as any, ref, actor, 'stage', 'NEW', 'CONTACTED', null)
    }
  })
  return NextResponse.json({ data: { moved }, error: null })
}
