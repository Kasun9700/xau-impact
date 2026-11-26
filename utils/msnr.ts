import type { GoldMsnr, MsnrLevel, MsnrTf, OhlcBar, XauSignal } from './types'

export type { OhlcBar }

function round2(n: number) {
  return Math.round(n * 100) / 100
}

function clamp(n: number, min: number, max: number) {
  return Math.min(max, Math.max(min, n))
}

export function scaleBars(bars: OhlcBar[], spot: number): OhlcBar[] {
  if (!bars.length || !spot) return bars
  const last = bars[bars.length - 1]
  const nearSpot = Math.abs(last.c - spot) / spot < 0.004
  const ref = nearSpot && bars.length >= 2 ? bars[bars.length - 2].c : last.c
  if (!ref) return bars
  const k = spot / ref
  if (Math.abs(k - 1) < 0.0002) return bars
  return bars.map((b, i) => {
    if (nearSpot && i === bars.length - 1) {
      return {
        t: b.t,
        o: b.o * k,
        h: Math.max(b.h * k, spot),
        l: Math.min(b.l * k, spot),
        c: spot,
        v: b.v
      }
    }
    return { t: b.t, o: b.o * k, h: b.h * k, l: b.l * k, c: b.c * k, v: b.v }
  })
}

export function toH4(bars: OhlcBar[]): OhlcBar[] {
  const groups = new Map<number, OhlcBar[]>()
  for (const b of bars) {
    const d = new Date(b.t)
    const bucket = Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate(), Math.floor(d.getUTCHours() / 4) * 4)
    const list = groups.get(bucket) || []
    list.push(b)
    groups.set(bucket, list)
  }
  const out: OhlcBar[] = []
  for (const [t, list] of [...groups.entries()].sort((a, b) => a[0] - b[0])) {
    if (!list.length) continue
    out.push({
      t,
      o: list[0].o,
      h: Math.max(...list.map((x) => x.h)),
      l: Math.min(...list.map((x) => x.l)),
      c: list[list.length - 1].c
    })
  }
  return out
}

function body(b: OhlcBar) {
  return { top: Math.max(b.o, b.c), bot: Math.min(b.o, b.c), bull: b.c > b.o, bear: b.c < b.o }
}

export function pivotHigh(bars: OhlcBar[], i: number, left = 2, right = 1) {
  if (i < left || i + right >= bars.length) return false
  const mid = bars[i].h
  for (let j = i - left; j <= i + right; j++) {
    if (j === i) continue
    if (bars[j].h > mid) return false
  }
  return true
}

export function pivotLow(bars: OhlcBar[], i: number, left = 2, right = 1) {
  if (i < left || i + right >= bars.length) return false
  const mid = bars[i].l
  for (let j = i - left; j <= i + right; j++) {
    if (j === i) continue
    if (bars[j].l < mid) return false
  }
  return true
}

function lastBull(bars: OhlcBar[], i: number) {
  for (let j = i; j >= 0; j--) if (body(bars[j]).bull) return bars[j]
  return bars[i]
}

function firstBear(bars: OhlcBar[], i: number) {
  for (let j = i + 1; j < bars.length; j++) if (body(bars[j]).bear) return bars[j]
  return bars[Math.min(i + 1, bars.length - 1)]
}

function lastBear(bars: OhlcBar[], i: number) {
  for (let j = i; j >= 0; j--) if (body(bars[j]).bear) return bars[j]
  return bars[i]
}

function firstBull(bars: OhlcBar[], i: number) {
  for (let j = i + 1; j < bars.length; j++) if (body(bars[j]).bull) return bars[j]
  return bars[Math.min(i + 1, bars.length - 1)]
}

function touchedAfter(bars: OhlcBar[], from: number, low: number, high: number, role: 'support' | 'resistance') {
  for (let j = from; j < bars.length; j++) {
    if (role === 'resistance' && bars[j].h >= low) return true
    if (role === 'support' && bars[j].l <= high) return true
  }
  return false
}

function makeLevel(
  tf: MsnrTf,
  role: MsnrLevel['role'],
  a: number,
  b: number,
  fresh: boolean,
  price: number
): MsnrLevel {
  let low = round2(Math.min(a, b))
  let high = round2(Math.max(a, b))
  if (high - low < 1.2) {
    const pad = tf === '1D' ? 2.2 : 1.4
    low = round2(low - pad / 2)
    high = round2(high + pad / 2)
  }
  const maxW = tf === '1D' ? 32 : 16
  if (high - low > maxW) {
    const m = (low + high) / 2
    low = round2(m - maxW / 2)
    high = round2(m + maxW / 2)
  }
  const mid = round2((low + high) / 2)
  let flip: MsnrLevel['flip'] = ''
  let shown: MsnrLevel['role'] = role
  if (role !== 'mm') {
    if (price > high && role === 'resistance') {
      shown = 'support'
      flip = 'RBS'
    } else if (price < low && role === 'support') {
      shown = 'resistance'
      flip = 'SBR'
    } else if (price > high) shown = 'support'
    else if (price < low) shown = 'resistance'
    else shown = mid >= price ? 'resistance' : 'support'
  }
  const tag = flip || (shown === 'mm' ? 'MM' : shown === 'support' ? 'S' : 'R')
  return {
    tf,
    role: shown,
    low,
    high,
    mid,
    fresh: flip ? false : fresh,
    flip,
    label: `${tf} ${tag}`
  }
}

function swingLevels(bars: OhlcBar[], tf: MsnrTf, price: number): MsnrLevel[] {
  const out: MsnrLevel[] = []
  const highs: number[] = []
  const lows: number[] = []
  for (let i = 2; i < bars.length - 1; i++) {
    if (pivotHigh(bars, i)) {
      const bull = lastBull(bars, i)
      const bear = firstBear(bars, i)
      const fresh = !touchedAfter(bars, i + 2, Math.min(bull.c, bear.o), Math.max(bull.c, bear.o), 'resistance')
      out.push(makeLevel(tf, 'resistance', bull.c, bear.o, fresh, price))
      highs.push(bars[i].h)
    }
    if (pivotLow(bars, i)) {
      const bear = lastBear(bars, i)
      const bull = firstBull(bars, i)
      const fresh = !touchedAfter(bars, i + 2, Math.min(bear.c, bull.o), Math.max(bear.c, bull.o), 'support')
      out.push(makeLevel(tf, 'support', bear.c, bull.o, fresh, price))
      lows.push(bars[i].l)
    }
  }
  for (let i = 1; i < bars.length; i++) {
    const a = body(bars[i - 1])
    const b = body(bars[i])
    if (a.bull === b.bull && a.bull) {
      const low = Math.max(a.bot, b.bot)
      const high = Math.min(a.top, b.top)
      if (high - low >= 1) out.push(makeLevel(tf, 'mm', low, high, true, price))
    }
  }
  return out
}

function nearest(levels: MsnrLevel[], price: number, role: 'support' | 'resistance') {
  const pool = levels.filter((l) => l.role === role)
  if (role === 'support') {
    return pool
      .filter((l) => l.high <= price + 2)
      .sort((a, b) => b.mid - a.mid)[0]
  }
  return pool
    .filter((l) => l.low >= price - 2)
    .sort((a, b) => a.mid - b.mid)[0]
}

export function buildMsnr(daily: OhlcBar[], hourly: OhlcBar[], spot: number): GoldMsnr | null {
  if (daily.length < 12 || !spot) return null
  const d = scaleBars(daily, spot)
  const h4 = toH4(scaleBars(hourly.length ? hourly : daily, spot))
  const price = d[d.length - 1].c
  const dLevels = swingLevels(d, '1D', price)
  const hLevels = h4.length >= 16 ? swingLevels(h4, '4H', price) : []

  const dHighs = dLevels.filter((l) => l.label.includes('1D') && (l.flip === '' ? l.role === 'resistance' : l.flip === 'SBR'))
  const dLows = dLevels.filter((l) => l.label.includes('1D') && (l.flip === '' ? l.role === 'support' : l.flip === 'RBS'))

  const swingHighs = d
    .map((b, i) => ({ i, p: b.h, hit: pivotHigh(d, i) }))
    .filter((x) => x.hit)
    .map((x) => x.p)
  const swingLows = d
    .map((b, i) => ({ i, p: b.l, hit: pivotLow(d, i) }))
    .filter((x) => x.hit)
    .map((x) => x.p)

  const lastH = swingHighs[swingHighs.length - 1] ?? null
  const prevH = swingHighs[swingHighs.length - 2] ?? null
  const lastL = swingLows[swingLows.length - 1] ?? null
  const prevL = swingLows[swingLows.length - 2] ?? null

  const bullish = lastH != null && prevH != null && lastL != null && prevL != null && lastH >= prevH && lastL >= prevL
  const bearish = lastH != null && prevH != null && lastL != null && prevL != null && lastH <= prevH && lastL <= prevL
  const bosUp = lastH != null && price > lastH
  const bosDown = lastL != null && price < lastL
  const bos = bosUp || bosDown
  const structure: GoldMsnr['structure'] = bosDown || (!bosUp && bearish) ? 'bearish' : 'bullish'
  const side: XauSignal = structure === 'bullish' ? 'buy' : 'sell'

  const picked: MsnrLevel[] = []
  const pushUnique = (l?: MsnrLevel) => {
    if (!l) return
    if (picked.some((x) => Math.abs(x.mid - l.mid) < 3 && x.tf === l.tf)) return
    picked.push(l)
  }
  for (const l of [...dLevels.filter((x) => x.tf === '1D' && x.role !== 'mm').slice(-6), ...hLevels.filter((x) => x.role !== 'mm').slice(-8)]) {
    pushUnique(l)
  }
  for (const l of dLevels.filter((x) => x.role === 'mm').slice(-2)) pushUnique(l)

  picked.sort((a, b) => b.mid - a.mid)

  const nearR = nearest(picked, price, 'resistance')
  const nearS = nearest(picked, price, 'support')
  const hSwingsH = h4.map((b, i) => ({ i, p: b.h, hit: pivotHigh(h4, i) })).filter((x) => x.hit).map((x) => x.p)
  const hSwingsL = h4.map((b, i) => ({ i, p: b.l, hit: pivotLow(h4, i) })).filter((x) => x.hit).map((x) => x.p)
  const hLastH = hSwingsH[hSwingsH.length - 1] ?? lastH
  const hPrevH = hSwingsH[hSwingsH.length - 2] ?? prevH
  const hLastL = hSwingsL[hSwingsL.length - 1] ?? lastL
  const hPrevL = hSwingsL[hSwingsL.length - 2] ?? prevL
  const h4Bull = hLastH != null && hPrevH != null && hLastL != null && hPrevL != null && hLastH >= hPrevH && hLastL >= hPrevL
  const h4Bear = hLastH != null && hPrevH != null && hLastL != null && hPrevL != null && hLastH <= hPrevH && hLastL <= hPrevL
  const h4BosUp = hLastH != null && price > hLastH
  const h4BosDown = hLastL != null && price < hLastL
  const h4Structure: GoldMsnr['structure'] = h4BosDown || (!h4BosUp && h4Bear) ? 'bearish' : 'bullish'

  const rangeHigh = hLastH ?? lastH
  const rangeLow = hLastL ?? lastL
  const eq = rangeHigh != null && rangeLow != null ? (rangeHigh + rangeLow) / 2 : price
  const premium = price >= eq

  const bits = [
    `1D ${structure}${bos ? ' BOS' : ''}`,
    `4H ${h4Structure}${h4BosUp || h4BosDown ? ' BOS' : ''}`,
    nearR ? `R ${round2(nearR.mid)}` : '',
    nearS ? `S ${round2(nearS.mid)}` : '',
    premium ? 'premium' : 'discount'
  ].filter(Boolean)

  void dHighs
  void dLows
  void h4Bull
  void h4Bear

  const prevDay = d.length >= 2 ? d[d.length - 2] : null

  return {
    side,
    structure,
    bos,
    lastSwingHigh: lastH != null ? round2(lastH) : null,
    lastSwingLow: lastL != null ? round2(lastL) : null,
    levels: picked.slice(0, 10),
    note: bits.join(' · '),
    h4Structure,
    h4Bos: h4BosUp || h4BosDown,
    h4SwingHigh: hLastH != null ? round2(hLastH) : null,
    h4SwingLow: hLastL != null ? round2(hLastL) : null,
    premium,
    equilibrium: round2(eq),
    pdh: prevDay ? round2(prevDay.h) : null,
    pdl: prevDay ? round2(prevDay.l) : null
  }
}

export function msnrScore(msnr: GoldMsnr, price: number): { score: number; detail: string } {
  let score = msnr.side === 'buy' ? 26 : -26
  if (msnr.bos) score *= 1.2
  const band = Math.max(8, price * 0.0022)
  const r = msnr.levels.find((l) => l.role === 'resistance' && l.low - band <= price && price <= l.high + band)
  const s = msnr.levels.find((l) => l.role === 'support' && l.low - band <= price && price <= l.high + band)
  if (r) score -= r.tf === '1D' ? 16 : 9
  if (s) score += s.tf === '1D' ? 16 : 9
  return {
    score: clamp(score, -80, 80),
    detail: msnr.note
  }
}

export function snapToMsnr(
  price: number,
  side: XauSignal,
  stretch: number,
  levels: MsnrLevel[]
): { likely: number; target: number; invalidation: number } | null {
  if (!levels.length) return null
  const dirDown = side === 'sell'
  const ahead = levels
    .filter((l) => (dirDown ? l.mid < price - 3 : l.mid > price + 3))
    .sort((a, b) => Math.abs(a.mid - price) - Math.abs(b.mid - price))
  const back = levels
    .filter((l) => (dirDown ? l.mid > price + 3 : l.mid < price - 3))
    .sort((a, b) => Math.abs(a.mid - price) - Math.abs(b.mid - price))

  const h4 = ahead.find((l) => l.tf === '4H')
  const d1 = ahead.find((l) => l.tf === '1D')
  const opp = back.find((l) => l.tf === '1D') || back[0]
  const atrTarget = dirDown ? price - stretch : price + stretch
  const atrLikely = dirDown ? price - stretch * 0.55 : price + stretch * 0.55

  const pick = (lvl: MsnrLevel | undefined, fallback: number) => {
    if (!lvl) return fallback
    const dist = Math.abs(lvl.mid - price)
    const cap = Math.abs(fallback - price) * 1.35
    if (dist > cap) return fallback
    return lvl.mid
  }

  const likely = round2(pick(h4, atrLikely))
  const target = round2(pick(d1 || ahead[0], atrTarget))
  const invalidation = round2(opp ? (dirDown ? opp.high : opp.low) : dirDown ? price + stretch * 0.28 : price - stretch * 0.28)
  return { likely, target, invalidation }
}
