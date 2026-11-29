'use client'

import { useEffect, useState } from 'react'
import { rangeQuery, monthPreset, compareLabel } from '@/lib/dateRange'

export interface RangeValue {
  days: number
  from?: string
  to?: string
  compare: 'previous' | 'year' | 'month' | 'weekday'
  /** A month button, so its dates move on as the days pass */
  preset?: 'this-month' | 'last-month'
}

const DATE_OPTIONS = [
  { label: 'Last 7 days',  value: 7 },
  { label: 'Last 14 days', value: 14 },
  { label: 'Last 30 days', value: 30 },
  { label: 'Last 90 days', value: 90 },
]

const STORAGE_KEY = 'pgm-date-range'
const DEFAULT: RangeValue = { days: 30, compare: 'previous' }

/** The chosen dates, remembered while moving between tabs (this browser only). */
export function useDateRange(initial: RangeValue = DEFAULT) {
  const [range, setRange] = useState<RangeValue>(initial)
  useEffect(() => {
    try {
      const saved = JSON.parse(sessionStorage.getItem(STORAGE_KEY) ?? 'null')
      if (saved && typeof saved.days === 'number') setRange(saved.preset ? monthRange(saved.preset) : saved)
    } catch { /* storage unavailable — use the default */ }
  }, [])
  const update = (r: RangeValue) => {
    setRange(r)
    try { sessionStorage.setItem(STORAGE_KEY, JSON.stringify(r)) } catch { /* ignore */ }
  }
  return [range, update, rangeQuery(range)] as const
}

export function compareText(r: RangeValue) {
  if (r.from && r.to) return compareLabel(r.compare, r.from, r.to, true, r.days)
  return r.compare === 'year' ? 'vs same dates last year' : r.compare === 'month' ? 'vs a month earlier'
    : r.compare === 'weekday' ? 'vs 4 weeks earlier (same weekdays)' : `vs prior ${r.days} days`
}

/**
 * This month so far against the same weekdays last month (4 weeks earlier, so
 * weekends line up), or all of last month against the whole month before.
 */
function monthRange(preset: 'this-month' | 'last-month'): RangeValue {
  const { from, to } = monthPreset(preset === 'this-month' ? 'this' : 'last')
  return { days: daysInclusive(from, to), from, to, compare: preset === 'this-month' ? 'weekday' : 'month', preset }
}

const monthLabel = (iso: string) => new Date(`${iso}T12:00:00Z`).toLocaleDateString('en-GB', { month: 'long', timeZone: 'UTC' })

const daysInclusive = (from: string, to: string) =>
  Math.round((new Date(`${to}T12:00:00Z`).getTime() - new Date(`${from}T12:00:00Z`).getTime()) / 86_400_000) + 1

interface FilterBarProps {
  value: RangeValue
  onChange: (r: RangeValue) => void
}

export default function FilterBar({ value, onChange }: FilterBarProps) {
  const isCustom = !!(value.from && value.to) && !value.preset
  // On the 1st there are no full days of this month yet
  const thisMonthReady = new Date().getUTCDate() > 1
  const last = monthPreset('last')
  const [showCustom, setShowCustom] = useState(isCustom)
  const [from, setFrom] = useState(value.from ?? '')
  const [to, setTo] = useState(value.to ?? '')
  // Keep the boxes in step when the remembered range loads after the first render
  useEffect(() => {
    setFrom(value.from ?? '')
    setTo(value.to ?? '')
    setShowCustom(!!(value.from && value.to) && !value.preset)
  }, [value.from, value.to, value.preset])
  // The last full day; today is still in progress
  const today = new Date(Date.now() - 86_400_000).toISOString().slice(0, 10)
  // One joined row of options (a segmented control), so it fits a phone screen on one line
  const btn = (active: boolean) => `px-2.5 sm:px-3 py-1.5 rounded-md text-xs font-medium whitespace-nowrap transition-colors ${
    active ? 'bg-pgm-green text-white' : 'text-gray-500 hover:text-pgm-green'}`

  const applyCustom = () => {
    if (!from || !to || from > to) return
    onChange({ days: daysInclusive(from, to), from, to, compare: value.compare })
    setShowCustom(false)
  }

  return (
    <div className="flex items-center justify-center sm:justify-start gap-2 flex-wrap">
      <div role="group" aria-label="Dates" className="inline-flex items-center bg-white border border-gray-200 rounded-lg p-0.5">
        {DATE_OPTIONS.map((opt) => (
          <button key={opt.value} className={btn(!isCustom && value.days === opt.value)}
            aria-pressed={!isCustom && value.days === opt.value}
            onClick={() => { setShowCustom(false); onChange({ days: opt.value, compare: value.compare === 'month' || value.compare === 'weekday' ? 'previous' : value.compare }) }}>
            <span className="hidden sm:inline">Last </span>{opt.label.replace('Last ', '')}
          </button>
        ))}
        <button className={btn(isCustom || showCustom)} onClick={() => setShowCustom((s) => !s)} aria-expanded={showCustom}>
          Custom<span className="hidden sm:inline"> dates</span>
        </button>
      </div>
      {/* Month on month in one tap */}
      <div role="group" aria-label="Months" className="inline-flex items-center bg-white border border-gray-200 rounded-lg p-0.5">
        {thisMonthReady && (
          <button className={btn(value.preset === 'this-month')} aria-pressed={value.preset === 'this-month'}
            title="This month so far, against the same weekdays last month (4 weeks earlier), so weekends line up"
            onClick={() => { setShowCustom(false); onChange(monthRange('this-month')) }}>
            This month
          </button>
        )}
        <button className={btn(value.preset === 'last-month')} aria-pressed={value.preset === 'last-month'}
          title={`All of ${monthLabel(last.from)}, against the month before`}
          onClick={() => { setShowCustom(false); onChange(monthRange('last-month')) }}>
          Last month
        </button>
      </div>
      {showCustom && (
        <span className="flex items-center gap-1.5 bg-white border border-gray-200 rounded-lg px-2 py-1">
          <input type="date" aria-label="From" value={from} max={to || today} onChange={(e) => setFrom(e.target.value)}
            className="text-xs text-pgm-ink bg-transparent" />
          <span className="text-xs text-gray-400">to</span>
          <input type="date" aria-label="To" value={to} min={from} max={today} onChange={(e) => setTo(e.target.value)}
            className="text-xs text-pgm-ink bg-transparent" />
          <button onClick={applyCustom} disabled={!from || !to || from > to}
            className="text-xs font-medium text-pgm-green hover:underline disabled:text-gray-300 disabled:no-underline ml-1">Apply</button>
        </span>
      )}
      <select aria-label="Compare with" value={value.compare}
        onChange={(e) => onChange({ ...value, preset: undefined, compare: e.target.value as RangeValue['compare'] })}
        className="text-xs border border-gray-200 rounded-lg px-2 py-1.5 text-gray-500 bg-white">
        <option value="previous">Compare with the period before</option>
        <option value="weekday">Compare with 4 weeks earlier (same weekdays)</option>
        <option value="month">Compare with a month earlier</option>
        <option value="year">Compare with last year</option>
      </select>
    </div>
  )
}
