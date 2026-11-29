'use client'

import { useEffect, useState } from 'react'
import Button from '@/components/ui/Button'
import Input from '@/components/ui/Input'

/** Turn the club's monthly report email on, choose who gets it, preview it and send a test. */
export default function MonthlyReport({ clientId }: { clientId: string }) {
  const [s, setS] = useState<any>(null)
  const [recipients, setRecipients] = useState('')
  const [testTo, setTestTo] = useState('hello@puregolfmedia.com')
  const [msg, setMsg] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    fetch(`/api/admin/clients/${clientId}/report`).then((r) => r.json()).then((r) => {
      setS(r.data); setRecipients(r.data?.reportRecipients ?? '')
    })
  }, [clientId])

  async function post(body: Record<string, unknown>, ok: string) {
    setMsg(''); setError(''); setBusy(true)
    const r = await fetch(`/api/admin/clients/${clientId}/report`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
    }).then((x) => x.json()).finally(() => setBusy(false))
    if (r.error) { setError(r.error); return }
    if (!body.testTo) { setS((x: any) => ({ ...x, ...r.data })); setRecipients(r.data.reportRecipients ?? '') }
    setMsg(ok)
  }

  if (!s) return null
  const ready = s.canSend && s.hasCron

  return (
    <div className="bg-white border border-pgm-line rounded-xl p-6 space-y-4">
      <div className="flex items-start justify-between gap-4">
        <div>
          <h2 className="text-sm font-semibold text-pgm-ink mb-0.5">Monthly report email</h2>
          <p className="text-xs text-gray-400">
            On the 1st of each month, last month’s key figures and highlights, compared with the month before, with a link to the dashboard.
          </p>
        </div>
        <Button type="button" className="whitespace-nowrap shrink-0" variant={s.reportEnabled ? 'secondary' : 'primary'} disabled={busy}
          onClick={() => post({ enabled: !s.reportEnabled }, s.reportEnabled ? '✓ Monthly report turned off' : '✓ Monthly report turned on')}>
          {s.reportEnabled ? 'Turn off' : 'Turn on'}
        </Button>
      </div>

      {!ready && (
        <p className="text-xs text-amber-700 bg-amber-50 rounded-lg px-3 py-2 leading-relaxed">
          Email sending isn’t set up yet, so nothing will go out.{' '}
          {!s.canSend && 'Add RESEND_API_KEY and REPORT_FROM_EMAIL in Vercel. '}
          {!s.hasCron && 'Add CRON_SECRET in Vercel. '}
          You can still preview the email.
        </p>
      )}

      <p className={`text-sm font-medium ${s.reportEnabled ? 'text-pgm-green' : 'text-gray-500'}`}>
        {s.reportEnabled ? '● On' : '○ Off'}
        {s.reportLastSentFor && <span className="text-gray-400 font-normal"> · last sent for {new Date(`${s.reportLastSentFor}-01T12:00:00Z`).toLocaleDateString('en-GB', { month: 'long', year: 'numeric' })}</span>}
      </p>

      <form className="flex flex-col sm:flex-row gap-2 sm:items-end" onSubmit={(e) => { e.preventDefault(); post({ recipients }, '✓ Recipients saved') }}>
        <div className="flex-1">
          <Input id="reportRecipients" label="Who gets it" placeholder="paul@club.co.uk, michael@club.co.uk"
            hint="Email addresses, separated by commas." value={recipients} onChange={(e) => setRecipients(e.target.value)} />
        </div>
        <Button type="submit" variant="secondary" disabled={busy}>Save</Button>
      </form>

      <div className="flex flex-col sm:flex-row gap-2 sm:items-end">
        <a href={`/api/admin/clients/${clientId}/report?preview=1`} target="_blank" rel="noopener noreferrer"
          className="text-sm font-medium text-pgm-green underline underline-offset-2 sm:mr-auto sm:self-center">
          Preview last month’s email
        </a>
        <div className="flex gap-2 items-end">
          <Input id="testTo" label="Send a test to" value={testTo} onChange={(e) => setTestTo(e.target.value)} />
          <Button type="button" variant="secondary" disabled={busy || !s.canSend} onClick={() => post({ testTo }, `✓ Test sent to ${testTo}`)}>Send test</Button>
        </div>
      </div>

      {error && <p className="text-sm text-red-600 bg-red-50 rounded-lg px-3 py-2">{error}</p>}
      {msg && <p className="text-sm text-pgm-green bg-green-50 rounded-lg px-3 py-2">{msg}</p>}
    </div>
  )
}
