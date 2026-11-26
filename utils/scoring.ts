import {
  countryScale,
  eventWeight,
  fxPairOf,
  isInverted,
  isMajorCalendarCountry,
  isRateEvent,
  isHighImpactUsd,
  isScoreHero,
  isUsdPrint,
  typicalAbs
} from './classify'
import { computeAllPairBias } from './daily'
import { applyTradeLocks } from './trade-lock'
import { newsPipMove } from './news-pips'
import { nowcastEvent, type ClevelandNowcast } from './nowcast'
import type {
  BoardState,
  Bucket,
  BucketState,
  CalendarEvent,
  EventMove,
  EventSignalCard,
  MacroOverlay,
  MarketTape,
  NextCard,
  PathSignal,
  PredictStatus,
  ScoredEvent,
  UsdBias,
  XauSignal
} from './types'

const EMPTY_TAPE: MarketTape = { gold: null, dxy: null, us10y: null }

export const BUCKET_WEIGHTS: Record<Bucket, number> = {
  rates: 0.3,
  inflation: 0.28,
  labor: 0.22,
  growth: 0.1,
  unscheduled: 0.1
}

export const BUCKET_LABELS: Record<Bucket, string> = {
  rates: 'Rates',
  inflation: 'Inflation',
  labor: 'Labor',
  growth: 'Growth',
  unscheduled: 'Unscheduled'
}

const HALF_LIFE_DAYS = 21
const MS_DAY = 86_400_000

function clamp(n: number, min: number, max: number) {
  return Math.min(max, Math.max(min, n))
}

function recencyWeight(time: string, now: Date): number {
  const age = (now.getTime() - new Date(time).getTime()) / MS_DAY
  if (age < 0) return 0
  return Math.pow(0.5, age / HALF_LIFE_DAYS)
}

function consensus(ev: CalendarEvent): number | null {
  if (ev.forecast != null) return ev.forecast
  if (isRateEvent(ev.name) && ev.previous != null) return ev.previous
  return null
}

function surpriseOf(ev: CalendarEvent): number | null {
  if (ev.displayOnly) return null
  if (ev.actual == null) return null
  const c = consensus(ev)
  if (c == null) return null
  const scale = typicalAbs(ev.name) || 0.5
  return clamp((ev.actual - c) / scale, -3, 3)
}

function usdSign(ev: { country: string; currency: string }): number {
  return isUsdPrint(ev.country, ev.currency) ? 1 : -1
}

function goldFromSurprise(ev: CalendarEvent, surprise: number): number {
  const weight = eventWeight(ev.name, ev.bucket) * countryScale(ev.country)
  if (ev.bucket === 'unscheduled') {
    return Math.abs(surprise) * weight
  }
  const invert = isInverted(ev.name) ? -1 : 1
  // Hot US data → gold down. Hot other G10 data → that FX up, USD down, gold up.
  return -1 * usdSign(ev) * invert * surprise * weight
}

function revisionGold(ev: CalendarEvent): number | null {
  if (ev.revisedPrevious == null || ev.previous == null) return null
  if (ev.revisedPrevious === ev.previous) return null
  const scale = typicalAbs(ev.name) || 0.5
  const s = clamp((ev.previous - ev.revisedPrevious) / scale, -3, 3)
  const invert = isInverted(ev.name) ? -1 : 1
  return -1 * usdSign(ev) * invert * s * eventWeight(ev.name, ev.bucket) * countryScale(ev.country) * 0.6
}

export function scoreEvent(ev: CalendarEvent, now: Date, moves?: Map<string, EventMove>): ScoredEvent {
  const surprise = surpriseOf(ev)
  const printed = new Date(ev.time).getTime() <= now.getTime() && ev.actual != null
  const recency = printed ? recencyWeight(ev.time, now) : 0
  let gold: number | null = null
  if (ev.source === 'gov' && ev.policyTone != null) {
    gold = ev.policyTone * eventWeight(ev.name, ev.bucket)
  } else if (surprise != null) gold = goldFromSurprise(ev, surprise)
  const rev = revisionGold(ev)
  if (rev != null) gold = (gold ?? 0) + rev * 1.4
  if (ev.source !== 'gov' && ev.policyTone != null && Math.abs(surprise ?? 0) < 0.35) {
    gold = (gold ?? 0) + ev.policyTone * eventWeight(ev.name, ev.bucket)
  }
  const move = moves?.get(ev.time)
  const spec = fxPairOf(ev.currency, ev.country)
  return {
    ...ev,
    surprise,
    goldScore: gold,
    eventWeight: eventWeight(ev.name, ev.bucket),
    recency,
    goldMovePct: move?.goldPct ?? null,
    dxyMovePct: move?.dxyPct ?? null,
    nowcast: null,
    nowcastNote: '',
    pair: spec.pair,
    ccyBias: 'bullish' as const,
    pairSide: 'buy' as const
  }
}

function scoresXau(e: ScoredEvent): boolean {
  if (e.goldScore == null || e.recency <= 0 || e.displayOnly) return false
  if (e.bucket === 'unscheduled') return true
  return isScoreHero(e.name, e.country)
}

function bucketScore(events: ScoredEvent[], id: Bucket): BucketState {
  const rows = events.filter((e) => e.bucket === id && scoresXau(e))
  let num = 0
  let den = 0
  for (const e of rows) {
    const w = e.recency * e.eventWeight
    num += e.goldScore! * 40 * w
    den += w
  }
  const score = den === 0 ? 0 : clamp(num / den, -100, 100)
  const last = [...rows].sort((a, b) => +new Date(b.time) - +new Date(a.time))[0]
  return {
    id,
    label: BUCKET_LABELS[id],
    weight: BUCKET_WEIGHTS[id],
    score: round1(score),
    sample: rows.length,
    lastEvent: last ? `${last.name} ${fmtDelta(last)}` : null
  }
}

function fmtDelta(e: ScoredEvent): string {
  if (e.actual == null) return ''
  const c = e.forecast
  if (c == null) return `act ${e.actual}`
  return `${e.actual} vs ${c}`
}

function round1(n: number) {
  return Math.round(n * 10) / 10
}

function stanceOf(g: number): BoardState['stance'] {
  return g >= 0 ? 'gold-positive' : 'gold-negative'
}

function hoursTo(time: string, now: Date) {
  return (new Date(time).getTime() - now.getTime()) / 3_600_000
}

function headlineRank(name: string): number {
  const n = name.toLowerCase()
  if (/fed interest/.test(n)) return 100
  if (/cpi y\/y/.test(n) && !/core/.test(n)) return 96
  if (/nonfarm payroll/.test(n)) return 95
  if (/core cpi y\/y/.test(n)) return 94
  if (/interest rate decision/.test(n)) return 92
  if (/core pce/.test(n)) return 90
  if (/jobless|unemployment claims|initial claims/.test(n) && !/continuing|4-week/.test(n)) return 84
  return eventWeight(name, null) * 100
}

function nextCard(events: ScoredEvent[], buckets: BucketState[], composite: number, now: Date): NextCard | null {
  const upcoming = events
    .filter(
      (e) =>
        new Date(e.time).getTime() > now.getTime() &&
        !e.displayOnly &&
        isUsdPrint(e.country, e.currency) &&
        isHighImpactUsd(e.name, e.country, e.currency)
    )
    .sort(
      (a, b) =>
        +new Date(a.time) - +new Date(b.time) || headlineRank(b.name) - headlineRank(a.name)
    )

  const event = upcoming[0]
  if (!event) return null

  const bucket = buckets.find((b) => b.id === event.bucket)
  const stretched = Math.abs(bucket?.score ?? 0) / 100
  const maxAbs = Math.max(...buckets.map((b) => Math.abs(b.score)), 0)
  const relevance = bucket && Math.abs(bucket.score) === maxAbs && maxAbs > 0 ? 1 : 0.7
  const hrs = hoursTo(event.time, now)
  const timeBoost = hrs < 24 ? 1.15 : hrs < 72 ? 1.08 : 1
  const fomcSoon = events.some(
    (e) =>
      /fed interest rate|fomc/.test(e.name.toLowerCase()) &&
      hoursTo(e.time, now) > 0 &&
      hoursTo(e.time, now) < 24 * 8
  )
  const preFomc = /cpi|pce|ppi|nonfarm/.test(event.name.toLowerCase()) && fomcSoon ? 1.12 : 1
  const predictedImpact = clamp(
    event.eventWeight * 100 * (1 + 0.28 * stretched * relevance) * timeBoost * preFomc,
    0,
    100
  )

  return {
    event,
    predictedImpact: round1(predictedImpact),
    pathBias: round1(composite),
    why: explain(event, buckets, composite, fomcSoon),
    hoursTo: round1(hrs),
    newsMove: event.newsMove
  }
}

function explain(event: ScoredEvent, buckets: BucketState[], g: number, fomcSoon: boolean): string {
  const loaded = [...buckets].sort((a, b) => Math.abs(b.score) - Math.abs(a.score))[0]
  const dir = g >= 0 ? 'gold-positive' : 'gold-negative'
  const bits = [
    `Path bias is ${dir} at ${g >= 0 ? '+' : ''}${round1(g)} from released actual vs forecast.`
  ]
  if (loaded && Math.abs(loaded.score) >= 6) {
    bits.push(
      `${loaded.label} is the stretched bucket (${loaded.score >= 0 ? '+' : ''}${loaded.score}).`
    )
    if (loaded.lastEvent) bits.push(`Last print: ${loaded.lastEvent}.`)
  }
  bits.push(
    `Next ${event.name} is not scored until it prints. Predicted impact ${round1(
      event.eventWeight * 100
    )}+ reflects event weight and current path, not the unknown number.`
  )
  if (fomcSoon && /cpi|pce|ppi|nonfarm/.test(event.name.toLowerCase())) {
    bits.push('This is a last input before FOMC / dots, so impact is raised.')
  }
  if (/fed interest|fomc|dot|projection/.test(event.name.toLowerCase())) {
    bits.push('For gold, the statement and dots usually matter more than the rate itself.')
  }
  return bits.join(' ')
}

function dedupe(events: CalendarEvent[]): CalendarEvent[] {
  const map = new Map<string, CalendarEvent>()
  for (const e of events) {
    const key = `${e.country}|${e.name}|${e.time}`
    const prev = map.get(key)
    if (!prev) {
      map.set(key, e)
      continue
    }
    const better =
      (e.actual != null && prev.actual == null) ||
      (e.forecast != null && prev.forecast == null) ||
      (e.previous != null && prev.previous == null)
    if (better) map.set(key, { ...prev, ...e, id: prev.id })
  }
  return [...map.values()]
}

export function computeBoard(
  raw: CalendarEvent[],
  now = new Date(),
  feed: BoardState['feed'] = 'live',
  feedNote = '',
  markets: MarketTape = EMPTY_TAPE,
  moves?: Map<string, EventMove>,
  cleveland: ClevelandNowcast[] = [],
  macro: MacroOverlay | null = null,
  geoRisk: import('./types').GeoRisk | null = null,
  cot: import('./types').CotBook | null = null,
  previousPairBias?: import('./types').BoardState['pairBias'] | null
): BoardState {
  const events = dedupe(raw)
    .map((e) => scoreEvent(e, now, moves))
    .sort((a, b) => +new Date(a.time) - +new Date(b.time))
    .map((e, _, all) => {
      const nc = nowcastEvent(e, all, cleveland)
      let nowcast = nc.value
      let nowcastNote = nc.note
      if (
        macro?.gdpNow != null &&
        e.actual == null &&
        (e.country === 'US' || e.currency === 'USD') &&
        /gdp/i.test(e.name) &&
        !/now/i.test(e.name)
      ) {
        nowcast = Math.round(macro.gdpNow * 10) / 10
        nowcastNote = [nowcastNote, 'Atlanta Fed GDPNow'].filter(Boolean).join(' · ')
      }
      let policyTone = e.policyTone
      let policyNote = e.policyNote
      if (macro && e.actual == null && /fed interest|fomc/i.test(e.name) && macro.fedNote) {
        policyTone = macro.fedTone
        policyNote = policyNote || macro.fedNote
      }
      if (macro && /ecb/i.test(e.name) && macro.ecbNote) {
        policyNote = policyNote || macro.ecbNote
        if (e.actual == null) policyTone = macro.ecbTone
      }
      return { ...e, nowcast, nowcastNote, policyTone, policyNote }
    })

  const ids: Bucket[] = ['rates', 'inflation', 'labor', 'growth', 'unscheduled']
  const buckets = ids.map((id) => bucketScore(events, id))
  let composite = buckets.reduce((sum, b) => sum + b.score * b.weight, 0)
  if (macro) composite += macro.goldAdj
  composite = round1(composite)

  const goldPx = markets.gold?.price || markets.quotes?.xauusd?.price || 0
  const mtf = markets.mtf || markets.books?.xauusd?.mtf || null
  const scored = events.map((e) => {
    const lean = eventLean(e, buckets, composite, events, now, macro)
    const row = { ...e, pair: lean.pair, ccyBias: lean.ccyBias, pairSide: lean.pairSide }
    const hi = isHighImpactUsd(row.name, row.country, row.currency)
    return { ...row, newsMove: hi ? newsPipMove(row, goldPx, mtf) : undefined }
  })
  const printed = scored.filter((e) => e.actual != null && !e.displayOnly).length
  const upcoming = scored.filter((e) => new Date(e.time).getTime() > now.getTime()).length
  const upcomingCards = upcomingSignalCards(scored, buckets, composite, now, macro)
  const nextMajor = upcomingCards.find((c) => c.status === 'pending') || null
  const m5 = markets.m5 || markets.books?.xauusd?.m5 || []
  const lastBar = m5[m5.length - 1]
  const pairBoards = applyTradeLocks(
    computeAllPairBias(scored, composite, buckets, markets, macro, now, geoRisk, cot),
    markets.quotes,
    markets.gold,
    previousPairBias,
    { high: lastBar?.h ?? markets.gold?.high, low: lastBar?.l ?? markets.gold?.low }
  )
  const publicTape = {
    gold: markets.gold,
    dxy: markets.dxy,
    us10y: markets.us10y,
    quotes: markets.quotes || { xauusd: markets.gold }
  }

  return {
    asOf: now.toISOString(),
    feed,
    feedNote: (() => {
      const extra = macro?.bits.length ? [...new Set(macro.bits)].slice(0, 2).join(' · ') : ''
      if (!extra || feedNote.includes(extra)) return feedNote
      return `${feedNote} · ${extra}`
    })(),
    composite,
    stance: stanceOf(composite),
    signal: signalFromScore(composite),
    buckets,
    next: nextCard(scored, buckets, composite, now),
    nextMajor,
    upcomingCards,
    events: scored,
    markets: publicTape,
    macro,
    govNews: [],
    geoNews: [],
    geoRisk,
    cot,
    printed,
    upcoming,
    dailyBias: pairBoards.xauusd,
    pairBias: pairBoards,
    closedSetups: pairBoards.xauusd?.closedSetups || [],
    mtf: pairBoards.xauusd?.mtf || mtf
  }
}

function signalFromScore(score: number): PathSignal {
  if (score >= 0) return { usd: 'bearish', xau: 'buy', label: 'Gold-positive path' }
  return { usd: 'bullish', xau: 'sell', label: 'Gold-negative path' }
}

function signedZ(
  value: number | null | undefined,
  baseline: number | null | undefined,
  name: string
): number | null {
  if (value == null || baseline == null) return null
  const invert = isInverted(name) ? -1 : 1
  const scale = typicalAbs(name) || 0.5
  return clamp(invert * ((value - baseline) / scale), -3, 3)
}

function dataZ(
  ev: { name: string; previous: number | null; forecast: number | null; actual?: number | null; nowcast?: number | null },
  vs: 'expected' | 'actual'
): number | null {
  const baseline = ev.previous
  const value = vs === 'actual' ? ev.actual ?? null : ev.nowcast ?? ev.forecast ?? ev.previous
  return signedZ(value, baseline, ev.name)
}

function surpriseZ(ev: ScoredEvent): number | null {
  return signedZ(ev.actual, ev.forecast, ev.name)
}

function predictedValue(ev: ScoredEvent): number | null {
  return ev.actual ?? ev.nowcast ?? ev.forecast ?? ev.previous
}

function forceZ(z: number): number {
  if (z > 0) return z
  if (z < 0) return z
  return 0.05
}

function ccyBiasFromZ(z: number): UsdBias {
  return z >= 0 ? 'bullish' : 'bearish'
}

function pairSideFromBias(bias: UsdBias, pair: string, quoteIsEvent: boolean): XauSignal {
  const eventCcyUp = bias === 'bullish'
  if (pair === 'XAUUSD' || quoteIsEvent) return eventCcyUp ? 'sell' : 'buy'
  return eventCcyUp ? 'buy' : 'sell'
}

/** Pending card: this print vs street first (news impulse), then vs previous, then path. Never 0. */
function tradeZ(
  ev: ScoredEvent,
  ctxZ: number,
  composite: number,
  macro: MacroOverlay | null
): number {
  const predicted = predictedValue(ev)
  const impulse = signedZ(predicted, ev.forecast, ev.name)
  const level = signedZ(predicted, ev.previous, ev.name)
  let policy = 0
  if (ev.policyTone != null) policy += -usdSign(ev) * ev.policyTone
  if (macro && isUsdPrint(ev.country, ev.currency) && isRateEvent(ev.name) && macro.hikeBp != null) {
    policy += clamp(macro.hikeBp / 25, -2, 2)
  }

  let z = 0
  if (impulse != null && Math.abs(impulse) >= 0.12) {
    z = 0.6 * impulse + 0.22 * (level ?? 0) + 0.18 * ctxZ
  } else if (level != null && Math.abs(level) >= 0.08) {
    z = 0.52 * level + 0.28 * ctxZ + 0.2 * policy
  } else {
    z = 0.7 * ctxZ + 0.3 * policy
  }
  if (Math.abs(z) < 0.04) {
    z =
      impulse ??
      level ??
      (composite !== 0 ? goldToCcyZ(composite / 40, ev) : 0) ??
      policy
  }
  return forceZ(z)
}

function expectedPrint(ev: ScoredEvent): number | null {
  if (ev.nowcast != null) return ev.nowcast
  if (ev.forecast != null) return ev.forecast
  return ev.previous
}

function sameCcy(a: ScoredEvent, b: ScoredEvent) {
  if (a.currency && b.currency) return a.currency === b.currency
  return a.country === b.country
}

function goldToCcyZ(goldScore: number, ev: { country: string; currency: string }) {
  return -usdSign(ev) * goldScore
}

function packLean(
  z: number,
  ev: ScoredEvent,
  spec: { pair: string; quoteIsEvent: boolean },
  usdEvent: boolean,
  why: string,
  composite = 0
) {
  z = forceZ(z)
  const ccyBias = ccyBiasFromZ(z)
  const pairSide = pairSideFromBias(ccyBias, spec.pair, spec.quoteIsEvent)
  const score = clamp(
    (usdEvent ? -z : z) * 50 * (0.72 + 0.28 * ev.eventWeight) * countryScale(ev.country),
    -100,
    100
  )
  const goldSide: XauSignal = usdEvent ? pairSide : composite >= 0 ? 'buy' : 'sell'
  return {
    usd: usdEvent ? ccyBias : ccyBias === 'bullish' ? 'bearish' : 'bullish',
    xau: goldSide,
    ccyBias,
    pair: spec.pair,
    pairSide,
    predictScore: round1(score),
    why
  }
}

function recentPrinted(all: ScoredEvent[], ev: ScoredEvent, now: Date) {
  const t = new Date(ev.time).getTime()
  return all.filter(
    (e) =>
      e.id !== ev.id &&
      e.actual != null &&
      e.goldScore != null &&
      !e.displayOnly &&
      e.source !== 'wire' &&
      isScoreHero(e.name, e.country) &&
      new Date(e.time).getTime() < t &&
      recencyWeight(e.time, now) >= 0.18
  )
}

function bucketCcyZ(buckets: BucketState[], id: Bucket, ev: ScoredEvent) {
  const b = buckets.find((x) => x.id === id)
  if (!b) return 0
  return goldToCcyZ(b.score / 40, ev)
}

function fomcHours(all: ScoredEvent[], ev: ScoredEvent) {
  const t = new Date(ev.time).getTime()
  const fomc = all
    .filter((e) => /fed interest|fomc/i.test(e.name) && !e.displayOnly)
    .map((e) => (new Date(e.time).getTime() - t) / 3_600_000)
    .filter((h) => h > -24 && h < 24 * 10)
    .sort((a, b) => Math.abs(a) - Math.abs(b))[0]
  return fomc ?? null
}

function contextZ(
  ev: ScoredEvent,
  all: ScoredEvent[],
  buckets: BucketState[],
  composite: number,
  now: Date,
  macro: MacroOverlay | null = null
): { z: number; why: string } {
  const usdEvent = isUsdPrint(ev.country, ev.currency)
  const own = dataZ(ev, 'expected') ?? 0
  const recent = recentPrinted(all, ev, now)
  const same = recent.filter((e) => sameCcy(e, ev))
  let ccyPulse = 0
  if (same.length) {
    let num = 0
    let den = 0
    for (const e of same) {
      const w = recencyWeight(e.time, now) * e.eventWeight
      num += goldToCcyZ(e.goldScore!, e) * w
      den += w
    }
    ccyPulse = den ? num / den : 0
  }

  const zRates = bucketCcyZ(buckets, 'rates', ev)
  const zInfl = bucketCcyZ(buckets, 'inflation', ev)
  const zLabor = bucketCcyZ(buckets, 'labor', ev)
  const zGrowth = bucketCcyZ(buckets, 'growth', ev)
  const zUnsch = bucketCcyZ(buckets, 'unscheduled', ev)
  const zUsd = goldToCcyZ(composite / 40, { country: 'US', currency: 'USD' })
  const fomcH = fomcHours(all, ev)
  const preFomc = usdEvent && fomcH != null && fomcH > 0 && fomcH < 24 * 8

  // Path still votes, but this print is the trade. Impulse vs street is applied in tradeZ.
  let wOwn = 0.28
  let wCcy = 0.14
  let wRates = 0.14
  let wInfl = 0.16
  let wLabor = 0.12
  let wGrowth = 0.08
  let wUnsch = 0.08
  let wUsd = 0
  if (ev.bucket === 'rates' || isRateEvent(ev.name)) {
    wOwn = 0.16
    wCcy = 0.12
    wRates = 0.24
    wInfl = 0.2
    wLabor = 0.16
    wGrowth = 0.06
    wUnsch = 0.06
  } else if (ev.bucket === 'inflation') {
    wOwn = 0.32
    wCcy = 0.12
    wInfl = 0.2
    wRates = preFomc ? 0.16 : 0.12
    wLabor = 0.12
    wGrowth = 0.06
    wUnsch = 0.06
  } else if (ev.bucket === 'labor') {
    wOwn = 0.32
    wCcy = 0.12
    wLabor = 0.2
    wInfl = 0.14
    wRates = preFomc ? 0.14 : 0.1
    wGrowth = 0.06
    wUnsch = 0.06
  } else if (ev.bucket === 'growth') {
    wOwn = 0.28
    wCcy = 0.12
    wGrowth = 0.2
    wInfl = 0.14
    wLabor = 0.12
    wRates = 0.08
    wUnsch = 0.06
  }
  if (!usdEvent) {
    wOwn = 0.34
    wCcy = 0.32
    wUsd = 0.2
    wUnsch = 0.08
    wRates = 0.02
    wInfl = 0.02
    wLabor = 0.01
    wGrowth = 0.01
  }

  let z =
    wOwn * own +
    wCcy * ccyPulse +
    wRates * zRates +
    wInfl * zInfl +
    wLabor * zLabor +
    wGrowth * zGrowth +
    wUnsch * zUnsch
  if (wUsd) z += wUsd * -zUsd
  if (ev.policyTone != null) z += -usdSign(ev) * ev.policyTone * 0.85

  const bits: string[] = []
  const exp = expectedPrint(ev)
  if (exp != null && ev.forecast != null && exp !== ev.forecast) {
    bits.push(
      `Nowcast ${exp} vs forecast ${ev.forecast} (${exp > ev.forecast ? 'hotter than street' : 'softer than street'})`
    )
  }
  if (exp != null && ev.previous != null) {
    bits.push(
      `This print ${exp} vs previous ${ev.previous} (${own >= 0.45 ? 'hotter' : own <= -0.45 ? 'softer' : 'near last print'})`
    )
  }
  const last = [...same].sort((a, b) => +new Date(b.time) - +new Date(a.time)).slice(0, 3)
  if (last.length) {
    bits.push(
      `Prior ${ev.currency || ev.country}: ${last.map((e) => `${eventCopy(e.name).short} ${e.actual} vs ${e.forecast ?? e.previous}`).join(', ')}`
    )
  }
  const pathBits = (
    [
      ['Rates', zRates, 'rates'],
      ['Inflation', zInfl, 'inflation'],
      ['Labor', zLabor, 'labor'],
      ['Growth', zGrowth, 'growth'],
      ['Unscheduled', zUnsch, 'unscheduled']
    ] as const
  )
    .map(([label, v, id]) => {
      const row = buckets.find((b) => b.id === id)
      if (!row || row.sample === 0) return null
      return `${label} ${v > 0.2 ? 'hawk' : v < -0.2 ? 'dove' : 'flat'}${row.lastEvent ? ` (${row.lastEvent})` : ''}`
    })
    .filter(Boolean)
  if (usdEvent && pathBits.length) bits.push(`Actual path: ${pathBits.join('; ')}`)
  if (!usdEvent && Math.abs(zUsd) >= 0.25) {
    bits.push(`USD path ${zUsd > 0 ? 'firm' : 'soft'} vs ${ev.currency}`)
  }
  if (preFomc && fomcH != null) {
    bits.push(`FOMC in ${Math.max(1, Math.round(fomcH / 24))}d — dots/statement > the rate`)
  }
  if (ev.policyNote) bits.push(ev.policyNote)
  if (Math.abs(zUnsch) >= 0.4) bits.push('Unscheduled/fear overlay')
  if (macro?.bits.length) bits.push(macro.bits.slice(0, 3).join('; '))
  if (macro) z += goldToCcyZ(macro.goldAdj / 40, ev)

  return { z, why: bits.join('. ') || `Context blend for ${ev.name}.` }
}

function eventLean(
  ev: ScoredEvent,
  buckets: BucketState[],
  composite: number,
  all: ScoredEvent[] = [],
  now = new Date(),
  macro: MacroOverlay | null = null
): {
  usd: UsdBias
  xau: XauSignal
  ccyBias: UsdBias
  pair: string
  pairSide: XauSignal
  calledSide: XauSignal
  why: string
  predictScore: number
} {
  const spec = fxPairOf(ev.currency, ev.country)
  const usdEvent = isUsdPrint(ev.country, ev.currency)
  const ctx = contextZ(ev, all, buckets, composite, now, macro)
  const zCall = tradeZ(ev, ctx.z, composite, macro)
  const call = packLean(zCall, ev, spec, usdEvent, ctx.why, composite)

  if (ev.actual != null && ev.previous != null) {
    const zPrint = forceZ(signedZ(ev.actual, ev.previous, ev.name) ?? 0.05)
    const shown = packLean(
      zPrint,
      ev,
      spec,
      usdEvent,
      `Actual ${ev.actual} vs previous ${ev.previous}. Call used this print vs forecast, then previous, then the path. ${ctx.why}`,
      composite
    )
    return { ...shown, calledSide: call.pairSide, predictScore: call.predictScore }
  }

  return { ...call, calledSide: call.pairSide }
}

export function realizedPairSide(ev: ScoredEvent): XauSignal | null {
  if (ev.actual == null) return null
  const spec = fxPairOf(ev.currency, ev.country)
  const z =
    surpriseZ(ev) ??
    (ev.previous != null
      ? (isInverted(ev.name) ? -1 : 1) * ((ev.actual - ev.previous) / (typicalAbs(ev.name) || 0.5))
      : null)
  if (z == null) return pairSideFromBias('bullish', spec.pair, spec.quoteIsEvent)
  return pairSideFromBias(ccyBiasFromZ(z), spec.pair, spec.quoteIsEvent)
}

/** Gold tape after the stamp. Positive goldMovePct = gold up = Buy. */
export function tapePairSide(goldMovePct: number | null | undefined): XauSignal | null {
  if (goldMovePct == null || !Number.isFinite(goldMovePct)) return null
  if (Math.abs(goldMovePct) < 0.04) return null
  return goldMovePct > 0 ? 'buy' : 'sell'
}

/** Pending until actual. Printed until gold tape scores. Success/Failed = call vs gold. */
function printConfirmStatus(predicted: XauSignal, ev: ScoredEvent): PredictStatus {
  if (ev.actual == null) return 'pending'
  const tape = tapePairSide(ev.goldMovePct)
  if (!tape) return 'printed'
  return predicted === tape ? 'success' : 'failed'
}

export function eventCopy(name: string): { short: string; long: string; family: string } {
  const n = name.toLowerCase()
  if (/jobless|unemployment claims|initial claims/.test(n) && !/continuing|4-week/.test(n)) {
    return { short: 'Claims', long: 'Initial Jobless Claims', family: 'claims' }
  }
  if (/nonfarm/.test(n)) return { short: 'NFP', long: 'Non-Farm Payrolls', family: 'nfp' }
  if (/cpi y\/y/.test(n) && !/core/.test(n)) return { short: 'CPI', long: 'Consumer Price Index', family: 'cpi' }
  if (/core cpi y\/y/.test(n)) return { short: 'Core CPI', long: 'Core Consumer Price Index', family: 'core-cpi' }
  if (/core cpi m\/m/.test(n)) return { short: 'Core CPI', long: 'Core CPI m/m', family: 'core-cpi' }
  if (/cpi m\/m/.test(n) && !/core/.test(n)) return { short: 'CPI', long: 'CPI m/m', family: 'cpi' }
  if (/fed interest|fomc/.test(n)) return { short: 'FOMC', long: 'Federal Reserve Rate Decision', family: 'fomc' }
  if (/ecb/.test(n) && /interest|deposit|facility/.test(n)) {
    return { short: 'ECB', long: 'ECB Rate Decision', family: 'ecb' }
  }
  if (/boe interest/.test(n)) return { short: 'BOE', long: 'Bank of England Rate Decision', family: 'boe' }
  if (/boj interest/.test(n)) return { short: 'BOJ', long: 'Bank of Japan Rate Decision', family: 'boj' }
  if (/rba interest/.test(n)) return { short: 'RBA', long: 'RBA Rate Decision', family: 'rba' }
  if (/rbnz interest/.test(n)) return { short: 'RBNZ', long: 'RBNZ Rate Decision', family: 'rbnz' }
  if (/boc interest|bank of canada/.test(n)) return { short: 'BoC', long: 'Bank of Canada Rate Decision', family: 'boc' }
  if (/pce/.test(n)) return { short: 'PCE', long: 'Core PCE Price Index', family: 'pce' }
  if (/\bppi\b/.test(n)) return { short: 'PPI', long: 'Producer Price Index', family: 'ppi' }
  if (/retail sales m\/m/.test(n) && !/core/.test(n)) return { short: 'Retail', long: 'Retail Sales', family: 'retail' }
  if (/gdp/.test(n)) return { short: 'GDP', long: 'Gross Domestic Product', family: 'gdp' }
  if (/\badp\b/.test(n)) return { short: 'ADP', long: 'ADP Employment Change', family: 'adp' }
  if (/unemployment/.test(n)) return { short: 'Jobs', long: 'Unemployment Rate', family: 'unemp' }
  if (/employment change/.test(n)) return { short: 'Employment', long: name, family: 'emp' }
  if (/hicp/.test(n)) return { short: 'HICP', long: name, family: 'cpi' }
  return { short: name, long: name, family: name.toLowerCase() }
}

function toSignalCard(
  ev: ScoredEvent,
  buckets: BucketState[],
  composite: number,
  now: Date,
  all: ScoredEvent[],
  macro: MacroOverlay | null = null
): EventSignalCard {
  const copy = eventCopy(ev.name)
  const lean = eventLean(ev, buckets, composite, all, now, macro)
  const bucket = buckets.find((b) => b.id === ev.bucket)
  const stretched = Math.abs(bucket?.score ?? 0) / 100
  const hrs = hoursTo(ev.time, now)
  const timeBoost = hrs < 24 ? 1.15 : hrs < 72 ? 1.08 : hrs > 0 ? 1 : 1
  const impact = clamp(ev.eventWeight * 100 * (1 + 0.2 * stretched) * timeBoost, 0, 100)
  return {
    id: ev.id,
    time: ev.time,
    country: ev.country,
    currency: ev.currency || ev.country,
    pair: lean.pair,
    ccyBias: lean.ccyBias,
    pairSide: lean.pairSide,
    calledSide: lean.calledSide,
    short: copy.short,
    long: copy.long,
    usd: lean.usd,
    xau: lean.xau,
    previous: ev.previous,
    forecast: ev.forecast,
    actual: ev.actual,
    unit: ev.unit || '',
    impact: round1(impact),
    predictScore: lean.predictScore,
    status: printConfirmStatus(lean.calledSide, ev),
    dataStatus: printConfirmStatus(lean.calledSide, ev),
    goldMovePct: ev.goldMovePct,
    dxyMovePct: ev.dxyMovePct,
    policyNote: ev.policyNote,
    nowcast: ev.nowcast,
    nowcastNote: ev.nowcastNote,
    why: lean.why,
    newsMove:
      ev.newsMove ||
      (isHighImpactUsd(ev.name, ev.country, ev.currency) ? newsPipMove(ev, 0, null) : undefined)
  }
}

function upcomingSignalCards(
  events: ScoredEvent[],
  buckets: BucketState[],
  composite: number,
  now: Date,
  macro: MacroOverlay | null = null
): EventSignalCard[] {
  const from = now.getTime() - 50 * 86_400_000
  const usable = events.filter(
    (e) =>
      !e.displayOnly &&
      e.source !== 'wire' &&
      e.bucket !== 'unscheduled' &&
      isHighImpactUsd(e.name, e.country, e.currency) &&
      new Date(e.time).getTime() > from
  )

  function pick(list: ScoredEvent[], max: number) {
    const seen = new Set<string>()
    const out: ScoredEvent[] = []
    for (const ev of list) {
      const fam = `${ev.currency || ev.country}|${eventCopy(ev.name).family}`
      if (seen.has(fam)) continue
      seen.add(fam)
      out.push(ev)
      if (out.length >= max) break
    }
    return out
  }

  const future = pick(
    [...usable]
      .filter((e) => new Date(e.time).getTime() > now.getTime())
      .sort((a, b) => +new Date(a.time) - +new Date(b.time) || headlineRank(b.name) - headlineRank(a.name)),
    8
  )
  const past = pick(
    [...usable]
      .filter((e) => e.actual != null && new Date(e.time).getTime() <= now.getTime())
      .sort((a, b) => +new Date(b.time) - +new Date(a.time)),
    6
  )

  return [...past, ...future]
    .map((ev) => toSignalCard(ev, buckets, composite, now, events, macro))
    .sort((a, b) => +new Date(a.time) - +new Date(b.time))
}
