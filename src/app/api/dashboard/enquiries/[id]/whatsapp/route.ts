import { NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { auth } from '@/lib/auth'
import { actorFromSession, logEvent } from '@/lib/crm'

// Notes on the enquiry's history that someone opened WhatsApp to reply to it.
export async function POST(_request: Request, { params }: { params: { id: string } }) {
  const session = await auth()
  const user = session?.user as any
  if (!user) return NextResponse.json({ data: null, error: 'Unauthorized' }, { status: 401 })
  const e = await prisma.enquiry.findUnique({ where: { id: params.id }, select: { id: true, clientId: true } })
  if (!e || (user.role !== 'ADMIN' && e.clientId !== user.clientId)) return NextResponse.json({ data: null, error: 'Not found' }, { status: 404 })
  const actor = await actorFromSession(user)
  await logEvent(prisma, { enquiryId: e.id, clientId: e.clientId }, actor, 'whatsapp', null, null, `WhatsApp opened by ${actor.name ?? 'staff'}`)
  return NextResponse.json({ data: { ok: true }, error: null })
}
