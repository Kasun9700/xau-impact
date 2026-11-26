import { typicalAbs } from './classify'
import type { CalendarEvent } from './types'

export type ClevelandNowcast = {
  month: string
  cpiMom: number
  coreCpiMom: number
  pceMom: number
  corePceMom: number
  cpiYoy: number
  coreCpiYoy: number
  pceYoy: number
  corePceYoy: number
}

function roundTo(value: number, digits: number) {
  const p = 10 ** digits
  return Math.round(value * p) / p
}

function digitsOf(n: number | null | undefined) {
  if (n == null) return 1
  const s = String(n)
  const i = s.indexOf('.')
  return i < 0 ? 0 : Math.min(3, s.length - i - 1)
}

export function refMonth(ev: CalendarEvent): string {
  if (ev.period && /^\d{4}-\d{2}/.test(ev.period)) return ev.period.slice(0, 7)
  const d = new Date(ev.time)
  const n = ev.name.toLowerCase()
  const lag = /cpi|ppi|pce|nonfarm|unemployment|hourly|retail|adp/.test(n) ? 1 : 0
  d.setUTCDate(1)
  d.setUTCMonth(d.getUTCMonth() - lag)
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`
}

function earlierThan(peer: CalendarEvent, ev: CalendarEvent) {
  return new Date(peer.time).getTime() < new Date(ev.time).getTime() - 60_000
}

function findPeer(
  all: CalendarEvent[],
  ev: CalendarEvent,
  test: (name: string) => boolean,
  sameMonth = true
): CalendarEvent | undefined {
  const month = refMonth(ev)
  const hits = all
    .filter(
      (p) =>
        p.id !== ev.id &&
        (p.country === 'US' || p.currency === 'USD') &&
        test(p.name.toLowerCase()) &&
        (!sameMonth || refMonth(p) === month) &&
        p.actual != null &&
        earlierThan(p, ev)
    )
    .sort((a, b) => +new Date(b.time) - +new Date(a.time))
  return hits[0]
}

function surprise(ev: CalendarEvent | undefined) {
  if (!ev || ev.actual == null || ev.forecast == null) return 0
  return ev.actual - ev.forecast
}

export function nowcastEvent(
  ev: CalendarEvent,
  all: CalendarEvent[],
  cleveland: ClevelandNowcast[]
): { value: number | null; note: string } {
  const f = ev.forecast
  const p = ev.previous
  if (f == null && p == null) return { value: null, note: '' }
  const n = ev.name.toLowerCase()
  const usEvent = ev.country === 'US' || ev.currency === 'USD'
  const month = refMonth(ev)
  const clev = cleveland.find((c) => c.month === month)
  const d = digitsOf(f ?? p)
  let x = f ?? p!
  const bits: string[] = []

  // Cleveland is US-only, and only ex-ante for unreleased CPI/PCE.
  if (clev && ev.actual == null && usEvent) {
    if (/cpi y\/y/.test(n) && !/core/.test(n) && Number.isFinite(clev.cpiYoy)) {
      x = 0.72 * clev.cpiYoy + 0.28 * (f ?? clev.cpiYoy)
      bits.push('Cleveland Fed CPI nowcast')
    } else if (/core cpi y\/y/.test(n) && Number.isFinite(clev.coreCpiYoy)) {
      x = 0.72 * clev.coreCpiYoy + 0.28 * (f ?? clev.coreCpiYoy)
      bits.push('Cleveland Fed core CPI nowcast')
    } else if (/cpi m\/m/.test(n) && !/core/.test(n) && Number.isFinite(clev.cpiMom)) {
      x = 0.72 * clev.cpiMom + 0.28 * (f ?? clev.cpiMom)
      bits.push('Cleveland Fed CPI m/m nowcast')
    } else if (/core cpi m\/m/.test(n) && Number.isFinite(clev.coreCpiMom)) {
      x = 0.72 * clev.coreCpiMom + 0.28 * (f ?? clev.coreCpiMom)
      bits.push('Cleveland Fed core CPI m/m nowcast')
    } else if (/core pce/.test(n) && /y\/y/.test(n) && Number.isFinite(clev.corePceYoy)) {
      x = 0.7 * clev.corePceYoy + 0.3 * (f ?? clev.corePceYoy)
      bits.push('Cleveland Fed core PCE nowcast')
    } else if (/pce/.test(n) && /y\/y/.test(n) && Number.isFinite(clev.pceYoy)) {
      x = 0.7 * clev.pceYoy + 0.3 * (f ?? clev.pceYoy)
      bits.push('Cleveland Fed PCE nowcast')
    } else if (/core pce/.test(n) && /m\/m/.test(n) && Number.isFinite(clev.corePceMom)) {
      x = 0.7 * clev.corePceMom + 0.3 * (f ?? clev.corePceMom)
      bits.push('Cleveland Fed core PCE m/m nowcast')
    } else if (/pce/.test(n) && /m\/m/.test(n) && Number.isFinite(clev.pceMom)) {
      x = 0.7 * clev.pceMom + 0.3 * (f ?? clev.pceMom)
      bits.push('Cleveland Fed PCE m/m nowcast')
    }
  }

  const ppi = usEvent ? findPeer(all, ev, (nm) => /\bppi m\/m/.test(nm) && !/core/.test(nm)) : undefined
  const corePpi = usEvent ? findPeer(all, ev, (nm) => /core ppi m\/m/.test(nm)) : undefined
  const adp = usEvent ? findPeer(all, ev, (nm) => /\badp\b/.test(nm)) : undefined
  const cpiMm = usEvent ? findPeer(all, ev, (nm) => /cpi m\/m/.test(nm) && !/core/.test(nm)) : undefined
  const cpiYy = usEvent ? findPeer(all, ev, (nm) => /cpi y\/y/.test(nm) && !/core/.test(nm)) : undefined
  const ism = usEvent
    ? findPeer(all, ev, (nm) => /ism manufacturing/.test(nm) && !/prices|employment/.test(nm), false)
    : undefined
  const ismPrices = usEvent
    ? findPeer(all, ev, (nm) => /ism manufacturing prices paid/.test(nm), false)
    : undefined
  const importPx = usEvent ? findPeer(all, ev, (nm) => /import price/.test(nm) && /m\/m/.test(nm)) : undefined

  if (/cpi m\/m/.test(n) && !/core/.test(n) && ppi) {
    x += 0.28 * surprise(ppi)
    bits.push('PPI surprise')
  }
  if (/core cpi m\/m/.test(n) && corePpi) {
    x += 0.22 * surprise(corePpi)
    bits.push('core PPI surprise')
  }
  if (/cpi y\/y/.test(n) && !/core/.test(n) && ppi) {
    x += 0.16 * surprise(ppi)
    bits.push('PPI surprise')
  }
  if (/\bppi m\/m/.test(n) && !/core/.test(n) && f != null) {
    x = f
    if (ismPrices && ismPrices.actual != null) {
      const ismF = ismPrices.forecast ?? 50
      x += 0.05 * (ismPrices.actual - ismF)
      bits.push('ISM prices')
    }
    if (importPx) {
      x += 0.2 * surprise(importPx)
      bits.push('import prices')
    }
    if (p != null) {
      x = 0.72 * x + 0.28 * p
      bits.push('last PPI')
    }
  }
  if (/core ppi m\/m/.test(n) && f != null) {
    x = f
    if (ismPrices && ismPrices.actual != null && ismPrices.forecast != null) {
      x += 0.04 * (ismPrices.actual - ismPrices.forecast)
      bits.push('ISM prices')
    }
    if (p != null) x = 0.75 * x + 0.25 * p
  }
  if (/nonfarm payroll/.test(n) && f != null) {
    let nfp = f
    if (adp && adp.actual != null) {
      const adpF = adp.forecast ?? adp.previous ?? adp.actual
      nfp += 0.55 * (adp.actual - adpF)
      bits.push('ADP')
    }
    if (ism && ism.actual != null && ism.forecast != null) {
      nfp += 8 * (ism.actual - ism.forecast)
      bits.push('ISM')
    }
    x = nfp
  }
  if (/unemployment/.test(n) && f != null && adp && adp.actual != null && adp.forecast != null) {
    x = f - 0.03 * ((adp.actual - adp.forecast) / 50)
    bits.push('ADP labor')
  }
  if (/pce/.test(n) && /m\/m/.test(n) && cpiMm) {
    x += 0.45 * surprise(cpiMm)
    bits.push('CPI m/m pass-through')
  }
  if (/pce/.test(n) && /y\/y/.test(n) && cpiYy) {
    x += 0.4 * surprise(cpiYy)
    bits.push('CPI y/y pass-through')
  }
  if (p != null && ev.revisedPrevious != null && ev.revisedPrevious !== p) {
    x += 0.15 * (p - ev.revisedPrevious)
    bits.push('revision drift')
  }

  if (f != null && !bits.length) {
    x = 0.82 * f + 0.18 * (p ?? f)
    bits.push('consensus + last print')
  }

  const scale = typicalAbs(ev.name)
  if (f != null) x = Math.max(f - 3 * scale, Math.min(f + 3 * scale, x))

  return { value: roundTo(x, d), note: bits.join(' · ') }
}
