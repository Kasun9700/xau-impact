import { typicalAbs } from './classify'
import { frameOf, px2 } from './mtf'
import type { MtfBook, NewsPipMove, ScoredEvent, XauSignal } from './types'

/** XAUUSD display pip. 10 pips = $1. */
export const XAU_PIP = 0.1

function clamp(n: number, min: number, max: number) {
  return Math.min(max, Math.max(min, n))
}

/** First 15–45m |% of spot| for a US print family. */
export function typicalGoldPct(name: string): { low: number; high: number } {
  const n = name.toLowerCase()
  if (/fed interest|fomc press|fomc statement|federal reserve rate/.test(n)) return { low: 0.7, high: 1.8 }
  if (/core cpi/.test(n)) return { low: 0.5, high: 1.2 }
  if (/cpi y\/y|cpi m\/m/.test(n) && !/trimmed|median|tokyo|cpih/.test(n)) return { low: 0.4, high: 1.0 }
  if (/nonfarm|non-farm payroll/.test(n) && !/private|government|manufacturing/.test(n)) {
    return { low: 0.35, high: 1.0 }
  }
  if (/core pce|pce price/.test(n)) return { low: 0.28, high: 0.75 }
  if (/unemployment rate/.test(n)) return { low: 0.2, high: 0.55 }
  if (/jobless|initial claims|unemployment claims/.test(n) && !/continuing|4-week/.test(n)) {
    return { low: 0.12, high: 0.38 }
  }
  if (/\bppi\b/.test(n) && /m\/m/.test(n)) return { low: 0.18, high: 0.55 }
  if (/\bgdp\b/.test(n) && !/now|price index/.test(n)) return { low: 0.18, high: 0.5 }
  if (/retail sales m\/m/.test(n) && !/core/.test(n)) return { low: 0.12, high: 0.4 }
  if (/ism manufacturing/.test(n) && !/prices|employment|new orders/.test(n)) return { low: 0.18, high: 0.5 }
  if (/ism (services|non-manufacturing)/.test(n) && !/prices|employment/.test(n)) return { low: 0.15, high: 0.45 }
  if (/\badp\b/.test(n) && !/weekly/.test(n)) return { low: 0.12, high: 0.38 }
  if (/hourly earnings m\/m/.test(n)) return { low: 0.12, high: 0.38 }
  if (/interest rate|rate decision/.test(n)) return { low: 0.45, high: 1.2 }
  if (/ism |pmi/.test(n)) return { low: 0.12, high: 0.4 }
  return { low: 0.1, high: 0.32 }
}

function roundPips(n: number) {
  const a = Math.abs(n)
  if (a >= 400) return Math.round(n / 20) * 20
  if (a >= 100) return Math.round(n / 10) * 10
  return Math.round(n / 5) * 5
}

function roundUsd(n: number) {
  return Math.round(n)
}

function zOf(ev: Pick<ScoredEvent, 'name' | 'actual' | 'forecast' | 'nowcast' | 'surprise'>): number | null {
  if (ev.surprise != null && Number.isFinite(ev.surprise)) return ev.surprise
  const scale = typicalAbs(ev.name) || 0.5
  const vs = ev.actual != null ? ev.actual : ev.nowcast
  if (vs == null || ev.forecast == null || scale === 0) return null
  return clamp((vs - ev.forecast) / scale, -3, 3)
}

/** In-line still spikes; 1σ surprise ≈ typical band; 2σ stretches it. */
function sizeK(z: number | null): number {
  if (z == null || !Number.isFinite(z)) return 1
  return 0.55 + 0.55 * Math.min(2.2, Math.abs(z))
}

function attachTech(
  move: NewsPipMove,
  mtf: MtfBook | null | undefined,
  spot: number
): NewsPipMove {
  if (!mtf?.frames.length || spot <= 0) return move
  const sell = move.side === 'sell'
  const d1 = frameOf(mtf, '1D')
  const h4 = frameOf(mtf, '4H')
  const h1 = frameOf(mtf, '1H')
  const w1 = frameOf(mtf, '1W')
  const mo = frameOf(mtf, '1M')
  const techHigh = mtf.resistance?.price ?? h1?.high ?? h4?.high ?? d1?.high ?? null
  const techLow = mtf.support?.price ?? h1?.low ?? h4?.low ?? d1?.low ?? null
  const stretchHigh = mo?.high ?? w1?.high ?? d1?.high ?? null
  const stretchLow = mo?.low ?? w1?.low ?? d1?.low ?? null
  const impulseTo = sell ? spot - move.dollarsHigh : spot + move.dollarsHigh
  const first = sell
    ? [h1?.low, h4?.low, d1?.low].filter((n): n is number => n != null && n < spot)
    : [h1?.high, h4?.high, d1?.high].filter((n): n is number => n != null && n > spot)
  const near = first.sort((a, b) => (sell ? b - a : a - b))[0] ?? null
  const far = sell ? stretchLow : stretchHigh
  const bits: string[] = []
  if (h4) bits.push(`4H ${px2(h4.low)}–${px2(h4.high)} (${h4.where})`)
  if (d1) bits.push(`1D ${px2(d1.low)}–${px2(d1.high)} (${d1.where})`)
  if (w1) bits.push(`1W ${px2(w1.low)}–${px2(w1.high)} (${w1.where})`)
  if (mo) bits.push(`1M ${px2(mo.low)}–${px2(mo.high)} (${mo.where})`)
  const sideTxt = sell ? 'Sell' : 'Buy'
  let path = `${sideTxt} ${px2(spot)}`
  if (near != null) path += ` → ${px2(near)} first`
  if (far != null && far !== near) path += ` · stretch ${px2(far)}`
  if (impulseTo > 0) path += ` · impulse to ${px2(impulseTo)}`
  const techNote = [path, bits.join(' · '), mtf.note].filter(Boolean).join('. ')
  return {
    ...move,
    techHigh,
    techLow,
    stretchHigh,
    stretchLow,
    techNote
  }
}

export function newsPipMove(
  ev: Pick<
    ScoredEvent,
    'name' | 'actual' | 'forecast' | 'nowcast' | 'surprise' | 'goldMovePct' | 'pairSide'
  >,
  goldPrice: number,
  mtf?: MtfBook | null
): NewsPipMove {
  const px = goldPrice > 200 ? goldPrice : 4000
  const band = typicalGoldPct(ev.name)
  const z = zOf(ev)
  const k = sizeK(z)
  const pctLow = band.low * k
  const pctHigh = band.high * k
  const dolLow = (pctLow / 100) * px
  const dolHigh = (pctHigh / 100) * px
  const pipLow = roundPips(dolLow / XAU_PIP)
  const pipHigh = roundPips(dolHigh / XAU_PIP)
  const expectedLow = Math.min(pipLow, pipHigh)
  const expectedHigh = Math.max(pipLow, pipHigh)
  const dollarsLow = roundUsd(Math.min(dolLow, dolHigh))
  const dollarsHigh = roundUsd(Math.max(dolLow, dolHigh))

  let realized: number | null = null
  let realizedDollars: number | null = null
  if (ev.goldMovePct != null && Number.isFinite(ev.goldMovePct)) {
    realizedDollars = roundUsd(Math.abs(ev.goldMovePct / 100) * px)
    realized = Math.round(realizedDollars / XAU_PIP)
  }

  const printed = ev.actual != null
  const side: XauSignal | '' = ev.pairSide === 'sell' || ev.pairSide === 'buy' ? ev.pairSide : ''
  let note = 'Typical first 15–45m impulse. Size grows if actual vs forecast is a surprise.'
  if (printed && z != null) {
    note = `This print vs forecast (${Math.abs(z).toFixed(1)}σ). First 15–45m impulse, not the whole day.`
  } else if (!printed && ev.nowcast != null && ev.forecast != null && z != null) {
    note = 'Nowcast vs street sizes this impulse. Confirm on actual.'
  }

  const move: NewsPipMove = {
    pip: XAU_PIP,
    window: '15–45m',
    typicalLow: roundPips((band.low / 100) * px / XAU_PIP),
    typicalHigh: roundPips((band.high / 100) * px / XAU_PIP),
    expectedLow,
    expectedHigh,
    dollarsLow,
    dollarsHigh,
    realized,
    realizedDollars,
    side,
    note
  }
  return attachTech(move, mtf, px)
}

export function fmtTechRange(m: NewsPipMove | null | undefined): string {
  if (!m) return ''
  if (m.techHigh != null && m.techLow != null) return `${px2(m.techHigh)} – ${px2(m.techLow)}`
  if (m.techHigh != null) return px2(m.techHigh)
  if (m.techLow != null) return px2(m.techLow)
  return ''
}

export function fmtPipRange(m: NewsPipMove | null | undefined): string {
  if (!m) return '—'
  if (m.realized != null) return `${m.realized} pips`
  if (m.expectedLow === m.expectedHigh) return `${m.expectedLow} pips`
  return `${m.expectedLow}–${m.expectedHigh} pips`
}

export function fmtPipDollars(m: NewsPipMove | null | undefined): string {
  if (!m) return ''
  if (m.realizedDollars != null) return `$${m.realizedDollars}`
  if (m.dollarsLow === m.dollarsHigh) return `$${m.dollarsLow}`
  return `$${m.dollarsLow}–${m.dollarsHigh}`
}
