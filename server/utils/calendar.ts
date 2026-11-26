import { trackedFromRaw } from '~/utils/classify'
import type { CalendarEvent } from '~/utils/types'
import { SEED_EVENTS } from './seed'
import { attachPolicy } from './policy'

interface BiquoteRow {
  id?: string
  eventId?: string
  time: string
  countryCode?: string
  currency?: string
  name: string
  importance?: string
  actual: number | null
  forecast: number | null
  previous: number | null
  revisedPrevious?: number | null
  unit?: string
  source?: string
}

function isoDate(d: Date) {
  return d.toISOString().slice(0, 10)
}

function newsKey(name: string, time: string) {
  const day = new Date(time).toISOString().slice(0, 10)
  const n = name.toLowerCase()
  if (/jobless|unemployment claims|initial claims/.test(n) && !/continuing|4-week/.test(n)) return `${day}|claims`
  if (/nonfarm|non-farm payroll/.test(n) && !/private|government/.test(n)) return `${day}|nfp`
  if (/unemployment rate/.test(n)) return `${day}|unemp`
  if (/core cpi/.test(n)) return `${day}|core-cpi`
  if (/cpi y\/y/.test(n) && !/core/.test(n)) return `${day}|cpi-yy`
  if (/cpi m\/m/.test(n) && !/core/.test(n)) return `${day}|cpi-mm`
  if (/core pce/.test(n)) return `${day}|core-pce`
  if (/fed interest|fomc/.test(n) && /rate|decision/.test(n)) return `${day}|fomc`
  if (/retail sales m\/m/.test(n) && !/core/.test(n)) return `${day}|retail`
  if (/\bppi\b/.test(n) && /m\/m/.test(n)) return `${day}|ppi`
  if (/\bgdp\b/.test(n) && /q\/q|qoq/.test(n)) return `${day}|gdp`
  return `${day}|${n.replace(/[^a-z0-9]+/g, ' ').trim().slice(0, 40)}`
}

function parseFfNum(raw: string | number | null | undefined): { value: number | null; unit: string } {
  if (raw == null || raw === '') return { value: null, unit: '' }
  if (typeof raw === 'number') return { value: Number.isFinite(raw) ? raw : null, unit: '' }
  const t = String(raw).trim().replace(/,/g, '')
  if (!t || t === '-') return { value: null, unit: '' }
  const m = t.match(/^(-?\d+(?:\.\d+)?)(K|M|B|%)?$/i)
  if (!m) {
    const n = parseFloat(t)
    return { value: Number.isFinite(n) ? n : null, unit: '' }
  }
  const n = parseFloat(m[1])
  const s = (m[2] || '').toUpperCase()
  if (s === '%') return { value: n, unit: 'percent' }
  return { value: n, unit: s === 'K' ? 'none' : '' }
}

interface FfRow {
  title?: string
  country?: string
  date?: string
  impact?: string
  forecast?: string
  previous?: string
  actual?: string
}

async function fetchForexFactory(): Promise<CalendarEvent[]> {
  const rows = await $fetch<FfRow[]>('https://nfs.faireconomy.media/ff_calendar_thisweek.json', {
    timeout: 10_000,
    headers: {
      accept: 'application/json',
      'user-agent': 'xau-impact/1.0'
    }
  })
  if (!Array.isArray(rows)) return []
  const out: CalendarEvent[] = []
  for (const row of rows) {
    if (row.country !== 'USD' || !row.title || !row.date) continue
    const impact = String(row.impact || '').toLowerCase()
    if (impact === 'holiday') continue
    const fc = parseFfNum(row.forecast)
    const pv = parseFfNum(row.previous)
    const ac = parseFfNum(row.actual)
    const ev = trackedFromRaw({
      id: `ff:${row.title}:${row.date}`,
      time: new Date(row.date).toISOString(),
      countryCode: 'US',
      currency: 'USD',
      name: row.title,
      importance: impact === 'high' || impact === 'medium' || impact === 'low' ? impact : 'medium',
      actual: ac.value,
      forecast: fc.value,
      previous: pv.value,
      unit: ac.unit || fc.unit || pv.unit,
      source: 'forexfactory'
    })
    if (ev) out.push(attachPolicy(ev))
  }
  return out
}

async function fetchBiquote(): Promise<CalendarEvent[]> {
  const now = new Date()
  const config = useRuntimeConfig()
  const base = String(config.calendarUrl || 'https://biquote.io/api/calendar')
  const countries = 'US'
  const urls: string[] = [`${base}?importance=high`, `${base}?importance=high&countries=${countries}`]
  for (let i = -3; i <= 2; i++) {
    const start = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + i, 1))
    const end = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + i + 1, 1))
    urls.push(`${base}?from=${isoDate(start)}&to=${isoDate(end)}&countries=${countries}`)
  }
  const chunks = await Promise.all(urls.map((url) => $fetch<BiquoteRow[]>(url, { timeout: 12_000 }).catch(() => [] as BiquoteRow[])))
  const rows = chunks.flat()
  const events: CalendarEvent[] = []
  for (const row of rows) {
    if (!row?.name || !row.time) continue
    const ev = trackedFromRaw({ ...row, source: row.source || 'biquote' })
    if (ev) events.push(attachPolicy(ev))
  }
  return events
}

function pickNum(a: number | null, b: number | null) {
  return a != null ? a : b
}

function mergeCalendars(primary: CalendarEvent[], extra: CalendarEvent[]): CalendarEvent[] {
  const map = new Map<string, CalendarEvent>()
  for (const e of [...primary, ...extra]) {
    const k = newsKey(e.name, e.time)
    const cur = map.get(k)
    if (!cur) {
      map.set(k, e)
      continue
    }
    const fromFf = e.source === 'forexfactory'
    map.set(k, {
      ...cur,
      actual: pickNum(cur.actual, e.actual),
      forecast: fromFf && e.forecast != null ? e.forecast : pickNum(cur.forecast, e.forecast),
      previous: fromFf && e.previous != null ? e.previous : pickNum(cur.previous, e.previous),
      unit: cur.unit || e.unit,
      importance: cur.importance === 'high' || e.importance === 'high' ? 'high' : cur.importance,
      source: [cur.source, e.source].filter((s, i, a) => s && a.indexOf(s) === i).join('+')
    })
  }
  return [...map.values()]
}

export async function fetchLiveCalendar(): Promise<{ events: CalendarEvent[]; note: string }> {
  const [bq, ff] = await Promise.all([
    fetchBiquote().catch(() => [] as CalendarEvent[]),
    fetchForexFactory().catch(() => [] as CalendarEvent[])
  ])
  const events = mergeCalendars(bq, ff)
  if (!events.length) throw new Error('Calendar did not return an array')
  const bits = [
    bq.length ? `biquote ${bq.length}` : '',
    ff.length ? `FF ${ff.length}` : ''
  ].filter(Boolean)
  return {
    events: mergeSeed(events),
    note: `${bits.join(' + ') || 'calendar'} · ${events.length} tracked prints`
  }
}

function mergeSeed(live: CalendarEvent[]): CalendarEvent[] {
  const keys = new Set(live.map((e) => `${e.country}|${e.name}|${e.time}`))
  const extra = SEED_EVENTS.filter((s) => !keys.has(`${s.country}|${s.name}|${s.time}`))
  return [...live, ...extra]
}

export async function fetchUnscheduled(): Promise<CalendarEvent[]> {
  try {
    const xml = await $fetch<string>(
      'https://news.google.com/rss/search?q=gold+OR+XAUUSD+OR+%22central+bank+intervention%22+OR+geopolitics+Fed&hl=en-US&gl=US&ceid=US:en',
      { timeout: 8000, responseType: 'text' }
    )
    const titles = [...xml.matchAll(/<item>[\s\S]*?<title>(?:<!\[CDATA\[)?(.*?)(?:\]\]>)?<\/title>/gi)].map(
      (m) => decode(m[1] || '')
    )
    const hit = titles.filter((t) =>
      /intervention|emergency (rate )?cut|missile|invasion|ceasefire|strikes on|war in |war on |sanction|boj intervention|fx intervention/i.test(
        t
      ) && !/gold (surge|jumps|rises|rallies|falls|drops)|xauusd/i.test(t)
    )
    return hit.slice(0, 2).map((title, i) => ({
      id: `wire-${i}-${title.slice(0, 24)}`,
      time: new Date().toISOString(),
      country: 'US',
      currency: 'XAU',
      name: title.replace(/ - .*$/, '').slice(0, 96),
      bucket: 'unscheduled' as const,
      importance: 'high' as const,
      actual: 0.3,
      forecast: 0,
      previous: 0,
      revisedPrevious: null,
      unit: '',
      tracked: true,
      displayOnly: false,
      source: 'wire'
    }))
  } catch {
    return []
  }
}

function decode(s: string) {
  return s
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
}
