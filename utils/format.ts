export function fmtNum(value: number | null | undefined, digits = 2): string {
  if (value == null || Number.isNaN(value)) return '—'
  const abs = Math.abs(value)
  const d = abs >= 100 ? 0 : abs >= 10 ? 1 : digits
  return Number(value).toLocaleString('en-US', {
    maximumFractionDigits: d,
    minimumFractionDigits: abs < 10 && abs !== 0 ? Math.min(d, 1) : 0
  })
}

export function signed(value: number, digits = 1): string {
  const n = value.toFixed(digits)
  return value > 0 ? `+${n}` : n
}

/** Sri Jayawardenepura Kotte — UTC+5:30, no DST · calendar events */
export const DISPLAY_TZ = 'Asia/Colombo'
/** New York for trade sessions — UTC−4 as specified */
export const TRADE_TZ = 'America/New_York'
export const TRADE_UTC_OFFSET_H = -4

export function nyWall(ms: number) {
  const t = new Date(ms + TRADE_UTC_OFFSET_H * 3600_000)
  return {
    y: t.getUTCFullYear(),
    mo: t.getUTCMonth(),
    d: t.getUTCDate(),
    h: t.getUTCHours(),
    mi: t.getUTCMinutes()
  }
}

/** NY wall minutes since midnight, UTC−4 */
export function nyMinutes(now = new Date()) {
  const w = nyWall(now.getTime())
  return w.h * 60 + w.mi
}

/** Epoch ms for a NY wall clock time (UTC−4) */
export function nyEpoch(y: number, mo: number, d: number, h: number, mi = 0) {
  return Date.UTC(y, mo, d, h - TRADE_UTC_OFFSET_H, mi)
}

export function tradeSessionOf(now = new Date()) {
  const m = nyMinutes(now)
  if (m >= 20 * 60) return 'Asia'
  if (m >= 2 * 60 && m < 5 * 60) return 'London'
  if (m >= 7 * 60 && m < 10 * 60) return 'New York'
  return 'Off-session'
}

/** Asia killzone 20:00–00:00 NY (UTC−4) */
export function asiaWindowNy(now = new Date()) {
  const w = nyWall(now.getTime())
  let y = w.y
  let mo = w.mo
  let d = w.d
  if (w.h < 20) {
    const prev = new Date(Date.UTC(y, mo, d) - 86_400_000)
    y = prev.getUTCFullYear()
    mo = prev.getUTCMonth()
    d = prev.getUTCDate()
  }
  const start = nyEpoch(y, mo, d, 20, 0)
  return { start, end: start + 4 * 3600_000 }
}

/** Gold/FX are shut Sat–Sun Colombo; BTC still trades. */
export function isFxWeekend(iso = new Date().toISOString(), timeZone = DISPLAY_TZ) {
  const wd = new Date(iso).toLocaleString('en-US', { timeZone, weekday: 'short' })
  return wd === 'Sat' || wd === 'Sun'
}

export function fmtWhen(iso: string, timeZone = DISPLAY_TZ): string {
  const d = new Date(iso)
  return d.toLocaleString('en-GB', {
    timeZone,
    weekday: 'short',
    day: '2-digit',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false
  })
}

export function fmtDay(iso: string, timeZone = DISPLAY_TZ): string {
  return new Date(iso).toLocaleString('en-GB', { timeZone, day: '2-digit' })
}

export function fmtMonth(iso: string, timeZone = DISPLAY_TZ): string {
  return new Date(iso).toLocaleString('en-GB', { timeZone, month: 'short' }).toUpperCase()
}

export function fmtClock(iso: string, timeZone = DISPLAY_TZ): string {
  return new Date(iso).toLocaleString('en-GB', {
    timeZone,
    hour: '2-digit',
    minute: '2-digit',
    hour12: false
  })
}

export function goldClass(score: number | null | undefined): string {
  if (score == null) return ''
  if (score >= 8) return 'pos'
  if (score <= -8) return 'neg'
  return 'flat'
}

export function fmtPrint(value: number | null | undefined, unit = ''): string {
  if (value == null || Number.isNaN(value)) return '—'
  const n = fmtNum(value)
  const u = unit.toLowerCase()
  if (u === 'percent' || u === '%') return `${n}%`
  return n
}

export function vsDir(current: number | null | undefined, baseline: number | null | undefined): 'up' | 'down' | 'flat' {
  if (current == null || baseline == null) return 'flat'
  if (current > baseline) return 'up'
  if (current < baseline) return 'down'
  return 'flat'
}

export function predictStrength(score: number): 'Strong' | 'Medium' | 'Mild' {
  const a = Math.abs(score)
  if (a < 20) return 'Mild'
  if (a < 45) return 'Medium'
  return 'Strong'
}

function tzParts(iso: string, timeZone = DISPLAY_TZ) {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit'
  }).formatToParts(new Date(iso))
  const get = (type: string) => parts.find((p) => p.type === type)?.value || ''
  return { year: Number(get('year')), month: Number(get('month')), day: Number(get('day')) }
}

export function monthKey(iso: string, timeZone = DISPLAY_TZ): string {
  const p = tzParts(iso, timeZone)
  return `${p.year}-${String(p.month).padStart(2, '0')}`
}

export function dayKey(iso: string, timeZone = DISPLAY_TZ): string {
  const p = tzParts(iso, timeZone)
  return `${p.year}-${String(p.month).padStart(2, '0')}-${String(p.day).padStart(2, '0')}`
}

export function currentMonthKey(timeZone = DISPLAY_TZ): string {
  return monthKey(new Date().toISOString(), timeZone)
}

export function shiftMonthKey(key: string, delta: number): string {
  const [year, month] = key.split('-').map(Number)
  const d = new Date(Date.UTC(year, month - 1 + delta, 1))
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`
}

export function monthLabel(key: string): string {
  const [year, month] = key.split('-').map(Number)
  return new Date(Date.UTC(year, month - 1, 1)).toLocaleString('en-GB', {
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC'
  })
}

export function dayHeading(iso: string, timeZone = DISPLAY_TZ): string {
  return new Date(iso).toLocaleString('en-GB', {
    timeZone,
    weekday: 'long',
    day: 'numeric',
    month: 'long'
  })
}
