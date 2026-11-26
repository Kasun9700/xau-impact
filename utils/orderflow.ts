import type { OhlcBar } from './types'

function median(xs: number[]) {
  if (!xs.length) return 0
  const s = [...xs].sort((a, b) => a - b)
  return s[Math.floor(s.length / 2)]
}

function rangeOf(b: OhlcBar) {
  return Math.max(0, b.h - b.l)
}

function bodyOf(b: OhlcBar) {
  return Math.abs(b.c - b.o)
}

/** Close location in the bar: 0 = low, 1 = high. */
function closeLoc(b: OhlcBar) {
  const r = rangeOf(b)
  if (r <= 0) return 0.5
  return (b.c - b.l) / r
}

/**
 * Footprint delta proxy from a bar.
 * With volume: buy vol = volume * close-from-low, sell vol = volume * high-from-close.
 * Without volume: signed close location * body (effort).
 */
export function barDelta(b: OhlcBar): number {
  const v = b.v ?? 0
  const r = rangeOf(b)
  if (v > 0 && r > 0) return v * ((b.c - b.l) / r) - v * ((b.h - b.c) / r)
  if (r <= 0) return 0
  return (2 * closeLoc(b) - 1) * Math.max(bodyOf(b), r * 0.25)
}

export type FlowRead = {
  absorption: boolean
  bigOrders: boolean
  delta: number
  deltaAgrees: boolean
  volAtPool: number
  volMedian: number
  volMult: number
  bookHold: boolean
  spread: number | null
  bid: number | null
  ask: number | null
  deltaNote: string
  absorbNote: string
  bigNote: string
  bookNote: string
  flowNote: string
}

export function readFlow(opts: {
  bars: OhlcBar[]
  liq: number | null
  short: boolean
  pip: number
  last: number
  bid?: number | null
  ask?: number | null
}): FlowRead {
  const { bars, liq, short, pip: u } = opts
  const look = bars.slice(-24)
  const vols = look.map((b) => b.v ?? 0).filter((v) => v > 0)
  const volMedian = median(vols)
  const near =
    liq == null
      ? look.slice(-8)
      : look.filter((b) => (short ? b.h >= liq - 8 * u : b.l <= liq + 8 * u))
  const pool = near.length ? near : look.slice(-6)
  const volAtPool = pool.reduce((s, b) => s + (b.v ?? 0), 0)
  const maxVol = pool.reduce((m, b) => Math.max(m, b.v ?? 0), 0)
  const volMult = volMedian > 0 ? maxVol / volMedian : 0
  const delta = pool.reduce((s, b) => s + barDelta(b), 0)
  const lastDelta = pool.slice(-3).reduce((s, b) => s + barDelta(b), 0)
  const deltaAgrees = short ? lastDelta < 0 || delta < 0 : lastDelta > 0 || delta > 0

  let absorbHits = 0
  for (const b of pool) {
    const r = rangeOf(b)
    const v = b.v ?? 0
    const loc = closeLoc(b)
    const smallBody = r > 0 && bodyOf(b) / r <= 0.55
    const heavy = volMedian > 0 ? v >= 1.7 * volMedian : smallBody && r >= 3 * u
    const reject = short ? loc <= 0.42 : loc >= 0.58
    const atPool = liq == null ? true : short ? b.h >= liq - 0.4 * u : b.l <= liq + 0.4 * u
    if (heavy && reject && atPool && smallBody) absorbHits++
  }
  const absorption = absorbHits >= 1
  const stacked = pool.filter((b) => (b.v ?? 0) >= 1.7 * (volMedian || 1)).length >= 2
  const bigOrders = (volMedian > 0 && (volMult >= 2.2 || stacked)) || (volMedian <= 0 && absorbHits >= 1 && pool.some((b) => rangeOf(b) >= 5 * u))

  const bid = opts.bid ?? null
  const ask = opts.ask ?? null
  const spread = bid != null && ask != null && ask > bid ? ask - bid : null
  const liveBook = spread != null && spread > 0 && spread <= 1.2
  const lastBar = look[look.length - 1]
  const loc = lastBar ? closeLoc(lastBar) : 0.5
  const bookHold = liveBook && (short ? loc <= 0.48 : loc >= 0.52)

  const deltaNote = volMedian
    ? `Δ ${delta >= 0 ? '+' : ''}${Math.round(delta)} at pool · ${deltaAgrees ? (short ? 'sellers in control' : 'buyers in control') : 'delta fights the side'}`
    : `close location ${deltaAgrees ? 'agrees' : 'fights'} · GC volume not on this bar`
  const absorbNote = absorption
    ? `heavy absorption at pool · ${absorbHits} print${absorbHits > 1 ? 's' : ''} · effort vs result`
    : 'no absorption yet — do not fade a one-print spike'
  const bigNote =
    volMedian > 0
      ? bigOrders
        ? `big prints ${volMult.toFixed(1)}× median GC vol (${Math.round(maxVol)} vs ${Math.round(volMedian)})`
        : `GC vol ${Math.round(maxVol)} vs median ${Math.round(volMedian)} — wait a size print`
      : bigOrders
        ? 'large range at the pool (volume missing)'
        : 'wait a size print on the footprint'
  const bookNote =
    bid != null && ask != null
      ? `BBO ${bid.toFixed(2)} / ${ask.toFixed(2)} spr ${spread?.toFixed(2)} · ${
          bookHold
            ? short
              ? '5m closing on the bid — watch ATAS ask wall hold'
              : '5m closing on the ask — watch ATAS bid wall hold'
            : short
              ? '5m still lifting — wait DOM ask wall / pull'
              : '5m still dumping — wait DOM bid wall / pull'
        }`
      : 'confirm DOM wall on ATAS/Rithmic GC'
  const flowNote = [
    absorption ? 'absorption' : null,
    bigOrders ? 'big orders' : null,
    deltaAgrees ? (short ? 'negative delta' : 'positive delta') : 'wait delta',
    bookHold ? 'book holds' : 'watch DOM'
  ]
    .filter(Boolean)
    .join(' · ')

  return {
    absorption,
    bigOrders,
    delta,
    deltaAgrees,
    volAtPool,
    volMedian,
    volMult,
    bookHold,
    spread,
    bid,
    ask,
    deltaNote,
    absorbNote,
    bigNote,
    bookNote,
    flowNote: flowNote || 'wait footprint at the pool'
  }
}
