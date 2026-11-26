import { isHighImpactUsd, isUsdPrint } from './classify'
import { PAIR_SPECS, type PairSpec } from './instruments'
import { dayHeading, dayKey, signed } from './format'
import { buildTradePlan } from './execution'
import type {
  BucketState,
  DailyBias,
  DailyDriver,
  DailyPrint,
  DailyZone,
  CotBook,
  GeoRisk,
  MacroOverlay,
  MarketQuote,
  MarketTape,
  ScoredEvent,
  XauSignal
} from './types'

const WEIGHTS: Record<string, number> = {
  path: 0.28,
  macro: 0.18,
  pending: 0.16,
  prints: 0.12,
  dollar: 0.08,
  yields: 0.04,
  risk: 0.04,
  geo: 0.08,
  cot: 0.08,
  oil: 0.04
}

function clamp(n: number, min: number, max: number) {
  return Math.min(max, Math.max(min, n))
}

function round1(n: number) {
  return Math.round(n * 10) / 10
}

function round2(n: number) {
  return Math.round(n * 100) / 100
}

function roundN(n: number, digits: number) {
  const p = 10 ** digits
  return Math.round(n * p) / p
}

function moveZone(
  gold: MarketQuote | null,
  side: XauSignal,
  strength: DailyBias['strength'],
  score: number,
  digits = 2
): DailyZone | null {
  const price = gold?.price
  if (price == null) return null
  const high = gold.high ?? null
  const low = gold.low ?? null
  const open = gold.open ?? null
  const session = high != null && low != null ? high - low : null
  const floor = price * 0.0045
  const typical = clamp(session && session > 0 ? session : floor, 16, 95)
  const k = strength === 'Strong' ? 0.88 : strength === 'Medium' ? 0.62 : 0.38
  const stretch = typical * k * (1 + Math.min(0.35, Math.abs(score) / 60))
  const likelyMove = stretch * 0.55

  let target: number
  let likely: number
  let invalidation: number
  if (side === 'sell') {
    target = roundN(price - stretch, digits)
    likely = roundN(price - likelyMove, digits)
    invalidation = roundN(Math.max(high ?? price, price + typical * 0.28), digits)
  } else {
    target = roundN(price + stretch, digits)
    likely = roundN(price + likelyMove, digits)
    invalidation = roundN(Math.min(low ?? price, price - typical * 0.28), digits)
  }

  const zoneLow = roundN(Math.min(price, target), digits)
  const zoneHigh = roundN(Math.max(price, target), digits)
  const pct = round1(((target - price) / price) * 100)

  return {
    side,
    current: roundN(price, digits),
    likely,
    target,
    zoneLow,
    zoneHigh,
    invalidation,
    pct,
    open: open != null ? roundN(open, digits) : null,
    high: high != null ? roundN(high, digits) : null,
    low: low != null ? roundN(low, digits) : null
  }
}

function shortOf(name: string) {
  const n = name.toLowerCase()
  if (/nonfarm/.test(n)) return 'NFP'
  if (/cpi y\/y/.test(n) && !/core/.test(n)) return 'CPI'
  if (/core cpi/.test(n)) return 'Core CPI'
  if (/fed interest|fomc/.test(n)) return 'FOMC'
  if (/\bppi\b/.test(n)) return 'PPI'
  if (/unemployment/.test(n)) return 'Jobs'
  if (/\badp\b/.test(n)) return 'ADP'
  if (/retail sales/.test(n) && !/core/.test(n)) return 'Retail'
  if (/core pce/.test(n)) return 'Core PCE'
  if (/pce/.test(n)) return 'PCE'
  if (/gdp/.test(n)) return 'GDP'
  if (/ism manufacturing/.test(n) && !/prices|employment/.test(n)) return 'ISM'
  return name
}

function driver(id: string, label: string, goldScore: number, detail: string): DailyDriver {
  const score = round1(clamp(goldScore, -100, 100))
  return {
    id,
    label,
    side: score >= 0 ? 'buy' : 'sell',
    score,
    detail
  }
}

function toPrint(e: ScoredEvent): DailyPrint {
  return {
    id: e.id,
    time: e.time,
    short: shortOf(e.name),
    name: e.name,
    previous: e.previous,
    forecast: e.forecast,
    actual: e.actual,
    pairSide: e.pairSide,
    pending: e.actual == null
  }
}

function hoursTo(time: string, now: Date) {
  return (new Date(time).getTime() - now.getTime()) / 3_600_000
}

function isGoldPriceHeadline(text: string) {
  return /gold (surge|surges|jumps|rises|rallies|falls|drops|plunges|soars)|xauusd|spot gold|bullion/i.test(
    text
  )
}

export function computeDailyBias(
  events: ScoredEvent[],
  composite: number,
  buckets: BucketState[],
  markets: MarketTape,
  macro: MacroOverlay | null,
  now: Date,
  spec: PairSpec = PAIR_SPECS[0],
  book?: {
    quote: MarketQuote | null
    m15: import('./types').OhlcBar[]
    m5: import('./types').OhlcBar[]
    h1?: import('./types').OhlcBar[]
    mtf?: import('./types').MtfBook | null
  },
  geoRisk: GeoRisk | null = null,
  cot: CotBook | null = null
): DailyBias {
  const asOf = now.toISOString()
  const key = dayKey(asOf)
  const drivers: DailyDriver[] = []

  const quote = book?.quote || (spec.id === 'xauusd' ? markets.gold : markets.quotes?.[spec.id] || null)
  const goldAdj = macro?.goldAdj ?? 0
  const pathOnly = round1(spec.id === 'xauusd' ? composite - goldAdj : composite * (spec.id === 'btcusd' ? 0.7 : 1))
  drivers.push(
    driver(
      'path',
      spec.id === 'xauusd' ? 'Printed path' : 'USD path',
      pathOnly,
      spec.id === 'xauusd'
        ? `Calendar G ${signed(pathOnly)} from released actual vs forecast`
        : `USD/gold path ${signed(pathOnly)} · ${spec.pair}`
    )
  )

  if (macro && Math.abs(goldAdj) >= 0.4) {
    drivers.push(
      driver(
        'macro',
        'Yields & Fed path',
        goldAdj,
        (macro.bits || []).slice(0, 2).join(' · ') || 'real yield / dollar / FF'
      )
    )
  }

  const goldDay = quote?.dayPct ?? quote?.changePct ?? null
  const dxyDay = markets.dxy?.dayPct ?? markets.dxy?.changePct ?? null
  if (dxyDay != null && Math.abs(dxyDay) >= 0.08) {
    drivers.push(driver('dollar', 'US dollar', -dxyDay * 18, `DXY ${signed(dxyDay)}%`))
  }

  const yDay = markets.us10y?.dayPct ?? markets.us10y?.changePct ?? null
  const yPp =
    yDay != null && markets.us10y?.price != null ? (markets.us10y.price * yDay) / 100 : null
  if (yPp != null && Math.abs(yPp) >= 0.03) {
    drivers.push(driver('yields', 'US 10Y', -yPp * 70, `10Y ${signed(yPp, 2)}pp`))
  }

  const seen = new Set<string>()
  const todayUsd = events
    .filter(
      (e) =>
        !e.displayOnly &&
        e.source !== 'wire' &&
        e.source !== 'demo' &&
        isHighImpactUsd(e.name, e.country, e.currency) &&
        (spec.id === 'xauusd'
          ? isUsdPrint(e.country, e.currency)
          : spec.id === 'btcusd'
            ? false
            : e.pair === spec.pair) &&
        (dayKey(e.time) === key || (e.actual == null && hoursTo(e.time, now) > -6 && hoursTo(e.time, now) < 20))
    )
    .sort((a, b) => +new Date(a.time) - +new Date(b.time))
    .filter((e) => {
      const fam = shortOf(e.name)
      if (seen.has(fam)) return false
      seen.add(fam)
      return true
    })

  const printedToday = todayUsd.filter((e) => e.actual != null && (spec.id === 'xauusd' ? e.goldScore != null : true))
  if (printedToday.length) {
    let pNum = 0
    let pDen = 0
    for (const e of printedToday) {
      const w = e.eventWeight
      const g =
        spec.id === 'xauusd'
          ? e.goldScore! * 40
          : e.pairSide === 'buy'
            ? 40
            : -40
      pNum += g * w
      pDen += w
    }
    const sc = pDen ? pNum / pDen : 0
    drivers.push(
      driver(
        'prints',
        'Today’s USD prints',
        sc,
        printedToday
          .slice(0, 3)
          .map((e) => `${shortOf(e.name)} ${e.actual}`)
          .join(', ')
      )
    )
  }

  const pendingHeroes = todayUsd
    .filter((e) => e.actual == null)
    .sort((a, b) => b.eventWeight - a.eventWeight)
  const hero = pendingHeroes[0]
  if (hero) {
    const hrs = hoursTo(hero.time, now)
    const near = hrs >= 0 && hrs < 8 ? 1 : hrs >= 0 && hrs < 20 ? 0.75 : 0.45
    const mag = clamp(hero.eventWeight * 75 * near, 18, 85)
    const sc = hero.pairSide === 'buy' ? mag : -mag
    drivers.push(
      driver(
        'pending',
        `Next ${shortOf(hero.name)}`,
        sc,
        `${hero.pairSide === 'sell' ? 'Sell' : 'Buy'} XAUUSD · ${hrs < 0 ? 'due' : `${Math.max(0, hrs).toFixed(1)}h`}`
      )
    )
  }

  if (geoRisk && Math.abs(geoRisk.goldAdj) >= 2) {
    let sc = geoRisk.goldAdj
    if (spec.id === 'btcusd') sc = -geoRisk.goldAdj
    if (spec.id === 'eurusd' || spec.id === 'gbpusd') sc = -geoRisk.goldAdj * 0.75
    const fx = geoRisk.fxBias === 'usd-bid' ? 'USD bid' : geoRisk.fxBias === 'usd-offer' ? 'USD offer' : 'neutral FX'
    drivers.push(
      driver(
        'geo',
        'War / geopolitics',
        sc,
        `${geoRisk.label} · gold ${geoRisk.goldBias} · BTC ${geoRisk.btcBias} · ${fx}`
      )
    )
  }

  if (cot?.gold && spec.id === 'xauusd') {
    const idx = cot.gold.cotIndex
    const sc = idx >= 70 ? 18 : idx <= 30 ? -18 : (idx - 50) * 0.5
    const crowded = cot.gold.specNetChg > 8000 && cot.gold.specNet > 0 ? -8 : 0
    drivers.push(
      driver(
        'cot',
        'COT / CFTC',
        sc + crowded,
        `Gold COT ${idx} · spec net ${cot.gold.specNet >= 0 ? '+' : ''}${cot.gold.specNet} · ${cot.gold.bias}`
      )
    )
  }
  if (cot?.oil && spec.id === 'xauusd' && cot.oilChangePct != null && Math.abs(cot.oilChangePct) >= 0.4) {
    drivers.push(
      driver(
        'oil',
        'Crude oil',
        cot.oilChangePct * 3,
        `WTI ${cot.oilPrice ?? '—'} ${cot.oilChangePct >= 0 ? '+' : ''}${cot.oilChangePct.toFixed(1)}%`
      )
    )
  }

  const unsch = buckets.find((b) => b.id === 'unscheduled')
  if (
    unsch &&
    Math.abs(unsch.score) >= 16 &&
    unsch.lastEvent &&
    !isGoldPriceHeadline(unsch.lastEvent)
  ) {
    drivers.push(driver('risk', 'Unscheduled', unsch.score, unsch.lastEvent))
  }

  let num = 0
  let den = 0
  for (const d of drivers) {
    const w = WEIGHTS[d.id] ?? 0.05
    num += d.score * w
    den += w
  }
  let score = round1(clamp(den ? num / den : pathOnly, -100, 100))
  let side: XauSignal = score >= 0 ? 'buy' : 'sell'
  const agree = drivers.filter((d) => d.side === side).length
  const frac = drivers.length ? agree / drivers.length : 1
  const abs = Math.abs(score)
  let strength: DailyBias['strength'] =
    frac >= 0.7 || abs >= 18 ? 'Strong' : frac >= 0.5 || abs >= 8 ? 'Medium' : 'Mild'

  const tapeAgrees =
    goldDay != null && ((goldDay >= 0.1 && side === 'buy') || (goldDay <= -0.1 && side === 'sell'))
  const tapeFights =
    goldDay != null && ((goldDay >= 0.15 && side === 'sell') || (goldDay <= -0.15 && side === 'buy'))
  if (tapeAgrees && strength === 'Mild') strength = 'Medium'
  if (tapeAgrees && strength === 'Medium') strength = 'Strong'
  if (tapeFights && strength === 'Strong') strength = 'Medium'

  const pending = todayUsd.filter((e) => e.actual == null)
  const nextEvent =
    pending[0] ||
    events
      .filter(
        (e) =>
          isUsdPrint(e.country, e.currency) &&
          e.actual == null &&
          !e.displayOnly &&
          isHighImpactUsd(e.name, e.country, e.currency) &&
          hoursTo(e.time, now) > 0
      )
      .sort((a, b) => +new Date(a.time) - +new Date(b.time))[0] ||
    null

  return {
    asOf,
    dayKey: key,
    dayLabel: dayHeading(asOf),
    pair: spec.pair,
    digits: spec.digits,
    side,
    usd: side === 'buy' ? 'bearish' : 'bullish',
    strength,
    score,
    direction: side === 'buy' ? 'Up' : 'Down',
    goldPrice: quote?.price ?? null,
    goldDayPct: goldDay,
    dxyDayPct: dxyDay,
    drivers,
    todayPrints: todayUsd.map(toPrint),
    nextUsd: nextEvent ? toPrint(nextEvent) : null,
    zone: moveZone(quote, side, strength, score, spec.digits),
    msnr: null,
    mtf: book?.mtf || markets.mtf || null,
    trade: buildTradePlan(quote?.price ?? 0, side, book?.m15 || markets.m15 || [], book?.m5 || markets.m5 || [], {
      pip: spec.pip,
      digits: spec.digits,
      now,
      pair: spec.pair,
      dxyDayPct: dxyDay,
      hikeBp: macro?.hikeBp ?? null,
      geoAdj: geoRisk?.goldAdj ?? 0,
      geoLabel: geoRisk?.label,
      bid: quote?.bid ?? null,
      ask: quote?.ask ?? null,
      newsSoon: events.some((e) => {
        if (e.displayOnly || !isHighImpactUsd(e.name, e.country, e.currency)) return false
        const hrs = hoursTo(e.time, now)
        if (hrs < -0.2 || hrs > 1.6) return false
        return spec.id === 'xauusd' ? isUsdPrint(e.country, e.currency) : e.pair === spec.pair
      }),
      h1: book?.h1 || [],
      mtf: book?.mtf || markets.mtf || null
    }),
    candles: []
  }
}

export function computeAllPairBias(
  events: ScoredEvent[],
  composite: number,
  buckets: BucketState[],
  markets: MarketTape,
  macro: MacroOverlay | null,
  now: Date,
  geoRisk: GeoRisk | null = null,
  cot: CotBook | null = null
): Record<string, DailyBias> {
  const out: Record<string, DailyBias> = {}
  for (const spec of PAIR_SPECS) {
    out[spec.id] = computeDailyBias(
      events,
      composite,
      buckets,
      markets,
      macro,
      now,
      spec,
      markets.books?.[spec.id],
      geoRisk,
      cot
    )
  }
  return out
}
