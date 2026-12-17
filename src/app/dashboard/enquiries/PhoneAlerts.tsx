'use client'

import { useEffect, useState } from 'react'
import Button from '@/components/ui/Button'

// "Phone alerts": turn on notifications for new enquiries on this phone (or computer),
// choose which kinds, and see how to put the dashboard on the home screen like an app.

const KINDS: { value: string; label: string }[] = [
  { value: 'MEMBERSHIP', label: 'Membership' },
  { value: 'SOCIETY', label: 'Society' },
  { value: 'LESSONS', label: 'Tuition & driving range' },
  { value: 'FUNCTION', label: 'Function / party' },
  { value: 'CLUBHOUSE', label: 'Clubhouse' },
  { value: 'WELLNESS', label: 'Health & wellness' },
]

function base64ToBytes(b64: string) {
  const s = atob((b64 + '='.repeat((4 - (b64.length % 4)) % 4)).replace(/-/g, '+').replace(/_/g, '/'))
  return Uint8Array.from(s, (c) => c.charCodeAt(0))
}

type Env = 'ok' | 'ios-browser' | 'unsupported'
function environment(): Env {
  if (typeof window === 'undefined') return 'unsupported'
  const ios = /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)
  const standalone = window.matchMedia('(display-mode: standalone)').matches || (navigator as any).standalone === true
  if (ios && !standalone) return 'ios-browser'
  if (!('serviceWorker' in navigator) || !('PushManager' in window) || !('Notification' in window)) return 'unsupported'
  return 'ok'
}

export default function PhoneAlerts({ clientId, isAdmin, onClose }: { clientId: string | null; isAdmin: boolean; onClose: () => void }) {
  const q = isAdmin && clientId ? `?clientId=${encodeURIComponent(clientId)}` : ''
  const [env, setEnv] = useState<Env>('ok')
  const [endpoint, setEndpoint] = useState<string | null>(null)
  const [state, setState] = useState<{ available: boolean; publicKey: string | null; subscribed: boolean } | null>(null)
  const [types, setTypes] = useState<string[]>(KINDS.map((k) => k.value))
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState('')
  const [error, setError] = useState('')

  useEffect(() => {
    const e = environment(); setEnv(e)
    ;(async () => {
      let ep: string | null = null
      if (e === 'ok') {
        const reg = await navigator.serviceWorker.getRegistration('/')
        ep = (await reg?.pushManager.getSubscription())?.endpoint ?? null
        setEndpoint(ep)
      }
      const r = await fetch(`/api/dashboard/push${q}${ep ? `${q ? '&' : '?'}endpoint=${encodeURIComponent(ep)}` : ''}`).then((x) => x.json()).catch(() => null)
      if (r?.data) { setState(r.data); if (r.data.types) setTypes(r.data.types) }
    })()
  }, [q])

  async function post(body: unknown, method = 'POST') {
    const r = await fetch(`/api/dashboard/push${q}`, { method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }).then((x) => x.json())
    if (r.error) throw new Error(r.error)
    return r.data
  }

  async function turnOn() {
    setMsg(''); setError(''); setBusy(true)
    try {
      if (!state?.publicKey) throw new Error('Phone notifications aren’t set up on the dashboard yet.')
      if (!types.length) throw new Error('Choose at least one kind of enquiry.')
      const permission = await Notification.requestPermission()
      if (permission !== 'granted') throw new Error('Notifications are blocked for this site. Allow them in your phone’s settings for this app, then try again.')
      const reg = await navigator.serviceWorker.register('/sw.js', { scope: '/' })
      await navigator.serviceWorker.ready
      let sub = await reg.pushManager.getSubscription()
      if (!sub) {
        try { sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: base64ToBytes(state.publicKey) }) }
        catch { throw new Error('This browser wouldn’t sign up for notifications. Check notifications are allowed for this app in your phone’s settings, then try again.') }
      }
      await post({ subscription: sub.toJSON(), types: chosen() })
      setEndpoint(sub.endpoint); setState({ ...state, subscribed: true })
      setMsg('✓ Notifications are on for this device')
    } catch (e: any) { setError(e?.message ?? 'Couldn’t turn notifications on') } finally { setBusy(false) }
  }

  async function saveTypes() {
    setMsg(''); setError(''); setBusy(true)
    try {
      const reg = await navigator.serviceWorker.getRegistration('/')
      const sub = await reg?.pushManager.getSubscription()
      if (!sub) throw new Error('Turn notifications on first')
      await post({ subscription: sub.toJSON(), types: chosen() })
      setMsg('✓ Saved')
    } catch (e: any) { setError(e?.message ?? 'Couldn’t save') } finally { setBusy(false) }
  }

  async function test() {
    setMsg(''); setError(''); setBusy(true)
    try { await post({ test: true, endpoint }); setMsg('✓ Test sent. It should appear in a few seconds.') }
    catch (e: any) { setError(e?.message ?? 'Couldn’t send the test') } finally { setBusy(false) }
  }

  async function turnOff() {
    setMsg(''); setError(''); setBusy(true)
    try {
      const reg = await navigator.serviceWorker.getRegistration('/')
      const sub = await reg?.pushManager.getSubscription()
      if (sub) { await post({ endpoint: sub.endpoint }, 'DELETE'); await sub.unsubscribe() }
      setEndpoint(null); setState((s) => (s ? { ...s, subscribed: false } : s))
      setMsg('Notifications are off for this device')
    } catch (e: any) { setError(e?.message ?? 'Couldn’t turn them off') } finally { setBusy(false) }
  }

  // Everything ticked means everything, including kinds not listed here (e.g. general)
  const chosen = () => (KINDS.every((k) => types.includes(k.value)) ? null : types)
  const toggle = (v: string) => setTypes((t) => (t.includes(v) ? t.filter((x) => x !== v) : [...t, v]))

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/30 p-0 sm:p-4" onClick={onClose}>
      <div role="dialog" aria-modal="true" aria-labelledby="phone-alerts-title" onClick={(e) => e.stopPropagation()}
        className="w-full sm:max-w-lg max-h-[92vh] overflow-y-auto bg-white rounded-t-2xl sm:rounded-2xl p-5 sm:p-6 space-y-5">
        <div className="flex items-start justify-between gap-4">
          <div>
            <h2 id="phone-alerts-title" className="text-lg font-semibold text-pgm-ink">Phone alerts</h2>
            <p className="text-sm text-gray-500 mt-0.5">Get a notification on this phone the moment a new enquiry arrives. Tap it to open the enquiry.</p>
          </div>
          <button type="button" onClick={onClose} aria-label="Close" className="text-gray-400 hover:text-pgm-ink text-xl leading-none px-1">×</button>
        </div>

        {env === 'ios-browser' ? (
          <section className="rounded-xl bg-[#F6F3EA] p-4 space-y-2 text-sm text-pgm-ink">
            <h3 className="font-semibold">On iPhone, add it to your home screen first</h3>
            <ol className="list-decimal pl-5 space-y-1 leading-relaxed">
              <li>In Safari, tap the <strong>Share</strong> button (the square with an arrow).</li>
              <li>Tap <strong>Add to Home Screen</strong>, then <strong>Add</strong>.</li>
              <li>Open <strong>PGM</strong> from your home screen, sign in, and open Phone alerts again.</li>
            </ol>
            <p className="text-xs text-gray-500">iPhones only allow notifications from apps on the home screen. Needs iOS 16.4 or later.</p>
          </section>
        ) : env === 'unsupported' ? (
          <p className="text-sm text-amber-800 bg-amber-50 rounded-lg px-3 py-2">This browser can’t show notifications. On a phone, use Chrome (Android) or Safari (iPhone).</p>
        ) : !state ? (
          <p className="text-sm text-gray-400">Checking this device…</p>
        ) : !state.available ? (
          isAdmin ? <KeySetup /> : (
            <p className="text-sm text-amber-800 bg-amber-50 rounded-lg px-3 py-2">Phone notifications aren’t switched on for the dashboard yet. Pure Golf Media will let you know when they are.</p>
          )
        ) : (
          <>
            <p className={`text-sm font-medium ${state.subscribed ? 'text-pgm-green' : 'text-gray-500'}`}>
              {state.subscribed ? '● On for this device' : '○ Off for this device'}
            </p>
            <fieldset>
              <legend className="text-sm font-medium text-pgm-ink mb-2">Notify me about</legend>
              <div className="grid grid-cols-2 gap-x-4 gap-y-2">
                {KINDS.map((k) => (
                  <label key={k.value} className="flex items-center gap-2 text-sm text-pgm-ink">
                    <input type="checkbox" checked={types.includes(k.value)} onChange={() => toggle(k.value)} className="w-4 h-4 accent-[#084724]" />
                    {k.label}
                  </label>
                ))}
              </div>
            </fieldset>
            <div className="flex flex-wrap gap-2">
              {state.subscribed ? (
                <>
                  <Button type="button" variant="secondary" disabled={busy} onClick={saveTypes}>Save choices</Button>
                  <Button type="button" variant="secondary" disabled={busy} onClick={test}>Send a test</Button>
                  <Button type="button" variant="secondary" disabled={busy} onClick={turnOff}>Turn off</Button>
                </>
              ) : (
                <Button type="button" disabled={busy} onClick={turnOn}>Turn on notifications</Button>
              )}
            </div>
          </>
        )}

        {error && <p className="text-sm text-red-600 bg-red-50 rounded-lg px-3 py-2">{error}</p>}
        {msg && <p className="text-sm text-pgm-green bg-green-50 rounded-lg px-3 py-2">{msg}</p>}

        {env !== 'ios-browser' && (
          <details className="text-sm text-gray-600 border-t border-pgm-line pt-4">
            <summary className="cursor-pointer font-medium text-pgm-ink">Put PGM on your home screen</summary>
            <ul className="mt-2 space-y-1.5 leading-relaxed">
              <li><strong>iPhone:</strong> in Safari, tap Share, then <em>Add to Home Screen</em>.</li>
              <li><strong>Android:</strong> in Chrome, tap ⋮, then <em>Install app</em> or <em>Add to Home screen</em>.</li>
            </ul>
            <p className="mt-2 text-xs text-gray-400">It opens straight to the enquiries board, like an app. Each person turns notifications on for their own phone.</p>
          </details>
        )}
      </div>
    </div>
  )
}

/**
 * Admin only, before notifications are switched on: make the pair of keys they need,
 * here in the browser (nothing is sent anywhere), to paste into Vercel.
 */
function KeySetup() {
  const [keys, setKeys] = useState<{ pub: string; priv: string } | null>(null)
  const [copied, setCopied] = useState('')
  async function generate() {
    const pair = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify'])
    const raw = new Uint8Array(await crypto.subtle.exportKey('raw', pair.publicKey))
    const pub = btoa(String.fromCharCode(...Array.from(raw))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
    const jwk = await crypto.subtle.exportKey('jwk', pair.privateKey)
    setKeys({ pub, priv: jwk.d! })
  }
  const copy = async (label: string, v: string) => { await navigator.clipboard.writeText(v); setCopied(label) }
  const Row = ({ name, value }: { name: string; value: string }) => (
    <div className="space-y-1">
      <p className="text-xs font-medium text-gray-500">{name}</p>
      <div className="flex gap-2 items-center">
        <code className="flex-1 min-w-0 truncate text-xs bg-gray-50 border border-pgm-line rounded px-2 py-1.5">{value}</code>
        <Button type="button" size="sm" variant="secondary" onClick={() => copy(name, value)}>{copied === name ? 'Copied' : 'Copy'}</Button>
      </div>
    </div>
  )
  return (
    <section className="rounded-xl bg-[#F6F3EA] p-4 space-y-3 text-sm text-pgm-ink">
      <h3 className="font-semibold">Switch on phone notifications</h3>
      <p className="text-gray-600">The dashboard needs a pair of keys in Vercel. Make them here: they’re created in this browser and not saved anywhere.</p>
      {!keys ? <Button type="button" onClick={generate}>Make the keys</Button> : (
        <>
          <Row name="VAPID_PUBLIC_KEY" value={keys.pub} />
          <Row name="VAPID_PRIVATE_KEY" value={keys.priv} />
          <ol className="list-decimal pl-5 space-y-1 text-gray-600 leading-relaxed">
            <li>In Vercel → Settings → Environment Variables, add both, with these names. Make the private one a <strong>Secret</strong>.</li>
            <li>Redeploy. Then open Phone alerts again.</li>
          </ol>
          <p className="text-xs text-gray-500">Don’t close this until both are saved in Vercel. Never send the private key to anyone.</p>
        </>
      )}
    </section>
  )
}
