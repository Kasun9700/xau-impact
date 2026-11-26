import { nyEpoch, nyWall, tradeSessionOf } from './format'
import { pivotHigh, pivotLow, scaleBars, type OhlcBar } from './msnr'
import { readFlow } from './orderflow'
import type { MtfBook, TradePlan, TradeState, XauSignal } from './types'

function round1(n: number) {
  return Math.round(n * 10) / 10
}

function median(xs: number[]) {
  if (!xs.length) return 0
  const s = [...xs].sort((a, b) => a - b)
  return s[Math.floor(s.length / 2)]
}

function bodySize(b: OhlcBar) {
  return Math.abs(b.c - b.o)
}

function gradeOf(score: number): TradePlan['grade'] {
  if (score >= 12) return 'A+'
  if (score >= 9) return 'A'
  if (score >= 6) return 'B'
  return 'Skip'
}

function factor(id: string, label: string, on: boolean, max: number, detail: string): TradePlan['factors'][number] {
  return { id, label, on, pts: on ? max : 0, max, detail }
}

function swings(bars: OhlcBar[], left = 2, right = 1) {
  const highs: Array<{ i: number; p: number }> = []
  const lows: Array<{ i: number; p: number }> = []
  for (let i = left; i < bars.length - right; i++) {
    if (pivotHigh(bars, i, left, right)) highs.push({ i, p: bars[i].h })
    if (pivotLow(bars, i, left, right)) lows.push({ i, p: bars[i].l })
  }
  return { highs, lows }
}

function extrema(bars: OhlcBar[], start: number, end: number) {
  let high = -Infinity
  let low = Infinity
  let n = 0
  for (const b of bars) {
    if (b.t >= start && b.t < end) {
      high = Math.max(high, b.h)
      low = Math.min(low, b.l)
      n++
    }
  }
  if (n >= 3 && high > low) return { high, low, mid: (high + low) / 2, n }
  return null
}

function nyMidnight(now: Date) {
  const w = nyWall(now.getTime())
  return nyEpoch(w.y, w.mo, w.d, 0, 0)
}

function prevDayRange(bars: OhlcBar[], now: Date) {
  const today = nyMidnight(now)
  for (let i = 1; i <= 5; i++) {
    const end = today - (i - 1) * 86_400_000
    const start = end - 86_400_000
    const r = extrema(bars, start, end)
    if (r) return r
  }
  return null
}

export type ExecSpec = {
  pip: number
  digits: number
  now?: Date
  pair?: string
  dxyDayPct?: number | null
  hikeBp?: number | null
  newsSoon?: boolean
  h1?: OhlcBar[]
  geoAdj?: number
  geoLabel?: string
  bid?: number | null
  ask?: number | null
  mtf?: MtfBook | null
}

export function buildTradePlan(
  spot: number,
  bias: XauSignal,
  m15raw: OhlcBar[],
  m5raw: OhlcBar[],
  spec: ExecSpec = { pip: 0.5, digits: 2 }
): TradePlan | null {
  if (!spot) return null
  const u = spec.pip
  const now = spec.now || new Date()
  const m15 = scaleBars(m15raw, spot)
  const m5 = scaleBars(m5raw, spot)
  const price = m5.length ? m5[m5.length - 1].c : spot
  const short = bias === 'sell'
  const session = tradeSessionOf(now)
  const px = (n: number) => {
    const p = 10 ** spec.digits
    return Math.round(n * p) / p
  }

  const day = prevDayRange(m5.length ? m5 : m15, now) || prevDayRange(m15, now)
  const pdh = day?.high ?? null
  const pdl = day?.low ?? null
  const s15 = swings(m15, 2, 1)
  const s5 = swings(m5, 2, 1)
  const swingHigh = s15.highs[s15.highs.length - 1]?.p ?? s5.highs[s5.highs.length - 1]?.p ?? null
  const swingLow = s15.lows[s15.lows.length - 1]?.p ?? s5.lows[s5.lows.length - 1]?.p ?? null
  const rangeHigh = Math.max(pdh ?? 0, swingHigh ?? 0, price)
  const rangeLow = Math.min(pdl ?? price, swingLow ?? price, price)
  const eq = (rangeHigh + rangeLow) / 2

  const above = [
    pdh != null ? { p: pdh, label: 'PDH' } : null,
    swingHigh != null ? { p: swingHigh, label: 'swing high' } : null
  ].filter((x): x is { p: number; label: string } => !!x && x.p >= price - 8 * u)
  const below = [
    pdl != null ? { p: pdl, label: 'PDL' } : null,
    swingLow != null ? { p: swingLow, label: 'swing low' } : null
  ].filter((x): x is { p: number; label: string } => !!x && x.p <= price + 8 * u)
  const reach = price * 0.012
  for (const f of spec.mtf?.frames || []) {
    if (f.tf === '5m' || f.tf === '15m') continue
    if (f.tf === '1H' || f.tf === '4H' || f.tf === '1D') {
      if (f.high >= price - 2 * u && f.high - price <= reach) {
        above.push({ p: f.high, label: `${f.tf} high` })
      }
      if (f.low <= price + 2 * u && price - f.low <= reach) {
        below.push({ p: f.low, label: `${f.tf} low` })
      }
    }
  }

  const liqUp = above.sort((a, b) => a.p - b.p)[0] || (pdh != null ? { p: pdh, label: 'PDH' } : swingHigh != null ? { p: swingHigh, label: 'swing high' } : null)
  const liqDn = below.sort((a, b) => b.p - a.p)[0] || (pdl != null ? { p: pdl, label: 'PDL' } : swingLow != null ? { p: swingLow, label: 'swing low' } : null)
  const pool = short ? liqUp : liqDn
  const liq = pool?.p ?? null
  const liqLabel = pool?.label || (short ? 'highs' : 'lows')
  const liqHigh = liqUp?.p ?? pdh
  const liqLow = liqDn?.p ?? pdl

  const look = m5.slice(-18)
  let sweepWick = 0
  let swept = false
  let failed = false
  if (liq != null && look.length) {
    for (const b of look) {
      if (short && b.h > liq + 0.2 * u && b.c < liq) {
        swept = true
        failed = true
        sweepWick = Math.max(sweepWick, b.h)
      }
      if (!short && b.l < liq - 0.2 * u && b.c > liq) {
        swept = true
        failed = true
        sweepWick = sweepWick ? Math.min(sweepWick, b.l) : b.l
      }
    }
    if (!swept) {
      const last = look[look.length - 1]
      if (short && last.h >= liq - 0.4 * u) swept = last.h >= liq
      if (!short && last.l <= liq + 0.4 * u) swept = last.l <= liq
    }
  }
  const spike = liq != null && (short ? price >= liq - 6 * u : price <= liq + 6 * u)

  const bodies = m5.slice(-24).map(bodySize)
  const med = median(bodies) || u * 2
  const last5 = m5[m5.length - 1]
  const disp =
    !!last5 &&
    bodySize(last5) >= 1.4 * med &&
    (short ? last5.c < last5.o && last5.c < (liq ?? last5.o) : last5.c > last5.o && last5.c > (liq ?? last5.o))

  const flow = readFlow({
    bars: m5,
    liq,
    short,
    pip: u,
    last: price,
    bid: spec.bid,
    ask: spec.ask
  })

  const minTp = Math.max(12 * u, price * 0.002)
  let entry: number | null = null
  let entryLabel = ''
  let sl: number | null = null
  if (liq != null) {
    const retest = short ? liq - 4 * u : liq + 4 * u
    entry = px(retest)
    entryLabel = `retest ${liqLabel}`
    const wick = sweepWick || (short ? Math.max(liq, price) : Math.min(liq, price))
    sl = px(short ? wick + 5 * u : wick - 5 * u)
    if (short && sl <= entry) sl = px(entry + 8 * u)
    if (!short && sl >= entry) sl = px(entry - 8 * u)
  }

  const profitFrom = (tp: number, origin: number) => (short ? tp < origin - minTp : tp > origin + minTp)
  let tp1: number | null = null
  let tp2: number | null = null
  let tp1Label = 'EQ'
  let tp2Label = short ? 'PDL' : 'PDH'
  if (entry != null) {
    if (profitFrom(eq, entry)) {
      tp1 = px(eq)
      tp1Label = 'EQ'
    }
    const ext = short ? liqLow ?? pdl : liqHigh ?? pdh
    if (ext != null && profitFrom(ext, entry)) {
      tp2 = px(ext)
      tp2Label = short ? liqDn?.label || 'PDL' : liqUp?.label || 'PDH'
    }
    const maxTp = price * 0.015
    for (const tf of ['4H', '1D', '1W'] as const) {
      const f = spec.mtf?.frames.find((row) => row.tf === tf)
      const lvl = short ? f?.low : f?.high
      if (lvl == null || Math.abs(lvl - entry) > maxTp) continue
      if (!profitFrom(lvl, entry)) continue
      if (tp2 == null || (short ? lvl < tp2 : lvl > tp2)) {
        tp2 = px(lvl)
        tp2Label = `${tf} ${short ? 'low' : 'high'}`
      }
    }
    if (tp1 == null && tp2 != null) {
      const mid = (entry + tp2) / 2
      if (profitFrom(mid, entry)) {
        tp1 = px(mid)
        tp1Label = 'half'
      }
    }
    if (tp1 != null && tp2 != null && Math.abs(tp1 - tp2) < 6 * u) tp1 = null
  }

  const risk = entry != null && sl != null ? Math.abs(entry - sl) : 0
  const rr = (tp: number | null) => (tp == null || risk <= 0 || entry == null ? null : round1(Math.abs(entry - tp) / risk))
  const rr1 = rr(tp1)
  const rr2 = rr(tp2)

  const dxy = spec.dxyDayPct ?? 0
  const hike = spec.hikeBp ?? 0
  const corr = short ? dxy >= 0.05 || hike >= 8 : dxy <= -0.05 || hike <= -8
  const ordersOk = entry != null && sl != null && (tp1 != null || tp2 != null)

  const slWhere = short ? 'above spike wick' : 'below spike wick'
  const storyline = `${short ? 'Sell' : 'Buy'} · ${liqLabel}${liq != null ? ` ${px(liq)}` : ''} · ${flow.flowNote}`

  const mtfAgree = spec.mtf ? (short ? spec.mtf.sell : spec.mtf.buy) : 0
  const mtfOn = spec.mtf ? mtfAgree >= Math.ceil((spec.mtf.frames.length || 7) * 0.55) : false
  const factors = [
    factor(
      'mtf',
      '1M–5m charts',
      mtfOn,
      2,
      spec.mtf ? spec.mtf.note : 'waiting on 1M 1W 1D 4H 1H 15m 5m'
    ),
    factor('liq', 'Liquidity', liq != null, 2, liq != null ? `${liqLabel} ${px(liq)}` : 'no PDH/PDL/swing pool'),
    factor('foot', 'Footprint delta', flow.deltaAgrees, 2, flow.deltaNote),
    factor('abs', 'Heavy absorption', flow.absorption, 2, flow.absorbNote),
    factor('size', 'Big orders', flow.bigOrders, 2, flow.bigNote),
    factor('dom', 'DOM / orderbook', flow.bookHold, 2, flow.bookNote),
    factor(
      'pa',
      'Price action',
      failed,
      2,
      failed
        ? disp
          ? 'failed auction + displacement away'
          : 'failed auction in · wait displacement'
        : spike
          ? 'into the pool — wait wick through, close back'
          : 'wait the spike into the pool'
    ),
    factor(
      'orders',
      'Limit rest, not market',
      ordersOk,
      1,
      ordersOk ? `ATAS ${short ? 'Sell' : 'Buy'} limit ${px(entry!)} · SL ${slWhere} ${px(sl!)}` : 'no order'
    ),
    factor(
      'news',
      'News / tape',
      corr || !spec.newsSoon,
      1,
      spec.newsSoon ? 'high-impact print is the trigger — wait actual, then the limit' : corr ? 'DXY/yields agree' : 'path only'
    )
  ]
  const score = factors.reduce((s, f) => s + f.pts, 0)
  const scoreMax = factors.reduce((s, f) => s + f.max, 0)
  const g = gradeOf(score)

  const tap = Math.max(6 * u, price * 0.0008)
  const tagged = entry != null && (short ? price >= entry - tap : price <= entry + tap)
  const missed = entry != null && (short ? price < entry - 14 * u : price > entry + 14 * u)
  const flowOk = flow.absorption || flow.bigOrders
  const deltaOk = flow.deltaAgrees || disp
  const limitLine =
    entry != null
      ? `ATAS/Rithmic ${short ? 'Sell' : 'Buy'} limit at ${entryLabel} ${px(entry)} — rest on the book, do not market ${px(price)}`
      : `Wait for ${liqLabel} — do not chase`

  let state: TradeState = 'wait-level'
  let note = limitLine
  if (!liq) {
    state = 'no-setup'
    note = 'No PDH/PDL or swing pool yet'
  } else if (!spike && !failed) {
    state = 'wait-level'
    note = `${limitLine} · let price trade into ${liqLabel} ${px(liq)} · watch footprint/DOM there`
  } else if (spike && !failed) {
    state = 'wait-sweep'
    note = `At ${liqLabel} ${px(liq)} — wait failed auction + absorption on the footprint. Do not lift/hit the spike.`
  } else if (failed && !flowOk) {
    state = 'wait-entry'
    note = `${limitLine} · fail in · wait heavy absorption / big prints at ${liqLabel} on ATAS footprint`
  } else if (failed && flowOk && !deltaOk) {
    state = 'wait-entry'
    note = `${limitLine} · absorption in · wait footprint delta and DOM wall to hold`
  } else if (missed) {
    state = 'wait-entry'
    note = `Do not chase market ${px(price)} — next ATAS limit is ${entryLabel} ${px(entry!)}`
  } else if (spec.newsSoon && !failed) {
    state = 'wait-entry'
    note = `${limitLine} · high-impact USD print is the trigger — wait actual vs previous, then rest the limit`
  } else if (failed && flowOk && deltaOk && ordersOk && tagged && (g === 'A+' || g === 'A')) {
    state = 'entry'
    note = `${g} · limit ${entryLabel} ${px(entry!)} tagged · SL ${slWhere} ${px(sl!)} · ${flow.flowNote}`
  } else if (failed && flowOk && ordersOk) {
    state = 'wait-entry'
    note = `${g} · ${limitLine} · ${flow.flowNote}`
  } else {
    state = 'wait-entry'
    note = `${limitLine} · ${flow.flowNote}`
  }

  return {
    state,
    side: bias,
    storyline,
    premium: false,
    dol: (short ? pdl : pdh) != null ? px(short ? pdl! : pdh!) : null,
    dolLabel: short ? 'PDL' : 'PDH',
    msnrLabel: '',
    swept,
    mss: failed,
    displacement: disp,
    failed,
    spike,
    absorption: flow.absorption,
    bigOrders: flow.bigOrders,
    delta: Math.round(flow.delta),
    deltaNote: flow.deltaNote,
    bid: flow.bid,
    ask: flow.ask,
    spread: flow.spread != null ? Math.round(flow.spread * 100) / 100 : null,
    bookNote: flow.bookNote,
    volAtPool: flow.volAtPool || null,
    volMedian: flow.volMedian || null,
    flowNote: flow.flowNote,
    scoreMax,
    fvgMid: null,
    entry,
    entryLabel,
    sl,
    tp1,
    tp2,
    tp1Label,
    tp2Label,
    rr1,
    rr2,
    note,
    score,
    grade: g,
    session,
    factors,
    irl: tp1,
    irlLabel: tp1Label,
    erl: tp2,
    erlLabel: tp2Label,
    liqPath: '',
    liqHigh: liqHigh != null ? px(liqHigh) : null,
    liqLow: liqLow != null ? px(liqLow) : null,
    liqLabel,
    pdh: pdh != null ? px(pdh) : null,
    pdl: pdl != null ? px(pdl) : null,
    swingHigh: swingHigh != null ? px(swingHigh) : null,
    swingLow: swingLow != null ? px(swingLow) : null,
    eq: px(eq),
    staticLevels: false,
    asiaHigh: null,
    asiaLow: null,
    asiaMid: null,
    asiaWhere: '',
    asiaRaid: 'none',
    asiaIdea: ''
  }
}
