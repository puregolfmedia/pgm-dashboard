'use client'

import { useEffect, useState } from 'react'
import Button from '@/components/ui/Button'
import Input from '@/components/ui/Input'

/**
 * Emails sent when a website enquiry arrives: a confirmation to the person who
 * enquired, and an alert to the staff who handle it.
 */
export default function EnquiryEmails({ clientId }: { clientId: string }) {
  const [s, setS] = useState<any>(null)
  const [f, setF] = useState({ ackFromEmail: '', ackReplyTo: '', ackMessage: '', alertEmails: '', alertEventEmails: '' })
  const [testTo, setTestTo] = useState('hello@puregolfmedia.com')
  const [msg, setMsg] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const url = `/api/admin/clients/${clientId}/enquiry-emails`

  const load = (d: any) => {
    setS(d)
    setF({ ackFromEmail: d.ackFromEmail ?? '', ackReplyTo: d.ackReplyTo ?? '', ackMessage: d.ackMessage ?? '', alertEmails: d.alertEmails ?? '', alertEventEmails: d.alertEventEmails ?? '' })
  }
  useEffect(() => { fetch(url).then((r) => r.json()).then((r) => r.data && load(r.data)) }, [url])

  async function post(body: Record<string, unknown>, ok: string) {
    setMsg(''); setError(''); setBusy(true)
    const r = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
      .then((x) => x.json()).finally(() => setBusy(false))
    if (r.error) { setError(r.error); return }
    if (!body.test) load({ ...s, ...r.data })
    setMsg(ok)
  }

  if (!s) return null
  const set = (k: keyof typeof f) => (e: { target: { value: string } }) => setF((x) => ({ ...x, [k]: e.target.value }))

  return (
    <div className="bg-white border border-pgm-line rounded-xl p-6 space-y-6">
      <div>
        <h2 className="text-sm font-semibold text-pgm-ink mb-0.5">Enquiry emails</h2>
        <p className="text-xs text-gray-400">Sent automatically when someone enquires through the club’s website.</p>
      </div>

      {!s.canSend && (
        <p className="text-xs text-amber-700 bg-amber-50 rounded-lg px-3 py-2 leading-relaxed">
          Email sending isn’t set up yet, so nothing will go out. Add RESEND_API_KEY and REPORT_FROM_EMAIL in Vercel. You can still save the settings and preview the emails.
        </p>
      )}

      {/* Confirmation to the enquirer */}
      <section className="space-y-3">
        <div className="flex items-start justify-between gap-4">
          <div>
            <h3 className="text-sm font-medium text-pgm-ink">Confirmation to the person who enquired</h3>
            <p className="text-xs text-gray-400 mt-0.5">“Thank you for your enquiry. We’ve received it, and a member of our team will be in touch with you soon.” Sent in the club’s name.</p>
          </div>
          <Button type="button" className="whitespace-nowrap shrink-0" variant={s.ackEnabled ? 'secondary' : 'primary'} disabled={busy}
            onClick={() => post({ ackEnabled: !s.ackEnabled }, s.ackEnabled ? '✓ Confirmation emails turned off' : '✓ Confirmation emails turned on')}>
            {s.ackEnabled ? 'Turn off' : 'Turn on'}
          </Button>
        </div>
        <p className={`text-sm font-medium ${s.ackEnabled ? 'text-pgm-green' : 'text-gray-500'}`}>{s.ackEnabled ? '● On' : '○ Off'}</p>
        <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); post({ ackFromEmail: f.ackFromEmail, ackReplyTo: f.ackReplyTo, ackMessage: f.ackMessage }, '✓ Confirmation email saved') }}>
          <Input id="ackFromEmail" label="Send from" placeholder="enquiries@club.co.uk"
            hint="The club’s own address. Its domain must be verified in Resend first; leave empty to send from Pure Golf Media’s address." value={f.ackFromEmail} onChange={set('ackFromEmail')} />
          <Input id="ackReplyTo" label="Replies go to" placeholder="info@club.co.uk"
            hint="The club’s inbox, so if they reply, the club gets it." value={f.ackReplyTo} onChange={set('ackReplyTo')} />
          <div>
            <label htmlFor="ackMessage" className="block text-sm font-medium text-pgm-ink mb-1.5">Extra paragraph (optional)</label>
            <textarea id="ackMessage" rows={3} maxLength={1000} value={f.ackMessage} onChange={set('ackMessage')}
              placeholder="If it’s urgent, call us on 0118 940 1000."
              className="w-full px-3.5 py-2.5 rounded-lg border border-gray-200 text-sm text-pgm-ink placeholder-gray-400 focus:outline-none focus:ring-2 focus:ring-pgm-green/40 focus:border-pgm-green transition" />
          </div>
          <div className="flex flex-wrap gap-3 items-center">
            <Button type="submit" variant="secondary" disabled={busy}>Save</Button>
            <a href={`${url}?preview=ack`} target="_blank" rel="noopener noreferrer" className="text-sm font-medium text-pgm-green underline underline-offset-2">Preview</a>
          </div>
        </form>
      </section>

      {/* Alerts to staff */}
      <section className="space-y-3 border-t border-pgm-line pt-5">
        <div>
          <h3 className="text-sm font-medium text-pgm-ink">Alert the club’s staff</h3>
          <p className="text-xs text-gray-400 mt-0.5">An email with the person’s details, what they asked and a link to the board, as soon as an enquiry arrives. Leave both empty to send no alerts.</p>
        </div>
        <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); post({ alertEmails: f.alertEmails, alertEventEmails: f.alertEventEmails }, '✓ Alert addresses saved') }}>
          <Input id="alertEmails" label="Golf, membership and other enquiries go to" placeholder="glenn@club.co.uk, michael@club.co.uk"
            hint="Email addresses, separated by commas." value={f.alertEmails} onChange={set('alertEmails')} />
          <Input id="alertEventEmails" label="Weddings, functions and clubhouse go to (optional)" placeholder="abbie@club.co.uk"
            hint="Leave empty to send these to the addresses above too." value={f.alertEventEmails} onChange={set('alertEventEmails')} />
          <div className="flex flex-wrap gap-3 items-center">
            <Button type="submit" variant="secondary" disabled={busy}>Save</Button>
            <a href={`${url}?preview=alert`} target="_blank" rel="noopener noreferrer" className="text-sm font-medium text-pgm-green underline underline-offset-2">Preview</a>
          </div>
        </form>
      </section>

      <div className="flex flex-col sm:flex-row gap-2 sm:items-end border-t border-pgm-line pt-5">
        <div className="flex-1"><Input id="enquiryTestTo" label="Send a test to" value={testTo} onChange={(e) => setTestTo(e.target.value)} /></div>
        <Button type="button" variant="secondary" disabled={busy || !s.canSend} onClick={() => post({ test: 'ack', to: testTo }, `✓ Test confirmation sent to ${testTo}`)}>Test confirmation</Button>
        <Button type="button" variant="secondary" disabled={busy || !s.canSend} onClick={() => post({ test: 'alert', to: testTo }, `✓ Test alert sent to ${testTo}`)}>Test alert</Button>
      </div>

      {error && <p className="text-sm text-red-600 bg-red-50 rounded-lg px-3 py-2">{error}</p>}
      {msg && <p className="text-sm text-pgm-green bg-green-50 rounded-lg px-3 py-2">{msg}</p>}
    </div>
  )
}
