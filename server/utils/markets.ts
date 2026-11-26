import { PAIR_SPECS, type PairSpec } from '~/utils/instruments'
import { buildMtf, resampleH4 } from '~/utils/mtf'
import { buildMsnr, type OhlcBar } from '~/utils/msnr'
import type { EventMove, GoldMsnr, MarketQuote, MarketTape } from '~/utils/types'

interface YahooChart {
  chart?: {
    result?: Array<{
      meta?: { regularMarketPrice?: number; regularMarketTime?: number; currency?: string }
      timestamp?: number[]
      indicators?: {
        quote?: Array<{
          open?: Array<number | null>
          high?: Array<number | null>
          low?: Array<number | null>
          close?: Array<number | null>
          volume?: Array<number | null>
        }>
      }
    }>
  }
}

const UA = {
  'User-Agent':
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/128.0.0.0 Safari/537.36',
  Accept: 'application/json'
}

type TvFields = {
  close?: number | null
  change?: number | null
  bid?: number | null
  ask?: number | null
  open?: number | null
  high?: number | null
  low?: number | null
}

function tvToQuote(q: TvFields, source = 'tradingview'): MarketQuote | null {
  const close = q.close
  if (typeof close !== 'number' || !Number.isFinite(close)) return null
  const changePct = typeof q.change === 'number' ? q.change : null
  const dayPct =
    typeof q.open === 'number' && q.open
      ? ((close - q.open) / q.open) * 100
      : changePct
  return {
    price: close,
    changePct: changePct ?? dayPct ?? 0,
    dayPct: changePct ?? dayPct,
    asOf: new Date().toISOString(),
    source,
    open: typeof q.open === 'number' ? q.open : null,
    high: typeof q.high === 'number' ? q.high : null,
    low: typeof q.low === 'number' ? q.low : null,
    bid: typeof q.bid === 'number' ? q.bid : null,
    ask: typeof q.ask === 'number' ? q.ask : null
  }
}

async function tvSymbol(symbol: string): Promise<MarketQuote | null> {
  try {
    const url = `https://scanner.tradingview.com/symbol?symbol=${encodeURIComponent(
      symbol
    )}&fields=close,change,bid,ask,open,high,low,update_mode`
    const data = await $fetch<TvFields>(url, { timeout: 4000, headers: UA })
    return tvToQuote(data || {}, `tradingview:${symbol}`)
  } catch {
    return null
  }
}

async function tvScan(tickers: string[]): Promise<Record<string, MarketQuote>> {
  const out: Record<string, MarketQuote> = {}
  try {
    const json = await $fetch<{ data?: Array<{ s: string; d: number[] }> }>(
      'https://scanner.tradingview.com/cfd/scan',
      {
        method: 'POST',
        timeout: 8000,
        headers: { ...UA, 'Content-Type': 'application/json' },
        body: {
          symbols: { tickers, query: { types: [] } },
          columns: ['close', 'change', 'open', 'bid', 'ask', 'high', 'low'],
          range: [0, tickers.length]
        }
      }
    )
    for (const row of json?.data || []) {
      const [close, change, open, bid, ask, high, low] = row.d || []
      const q = tvToQuote({ close, change, open, bid, ask, high, low }, `tradingview:${row.s}`)
      if (q) out[row.s] = q
    }
  } catch {
    /* fall through to per-symbol */
  }
  return out
}

function stitchLive(bars: OhlcBar[], quote: MarketQuote): OhlcBar[] {
  if (!bars.length) {
    return [
      {
        t: Date.now(),
        o: quote.open ?? quote.price,
        h: quote.high ?? quote.price,
        l: quote.low ?? quote.price,
        c: quote.price,
        v: undefined
      }
    ]
  }
  const next = bars.slice()
  const last = next[next.length - 1]
  next[next.length - 1] = {
    t: last.t,
    o: last.o,
    h: Math.max(last.h, quote.high ?? quote.price),
    l: Math.min(last.l, quote.low ?? quote.price),
    c: quote.price,
    v: last.v
  }
  return next
}

function quoteAt(
  price: number,
  source: string,
  extra: Partial<MarketQuote> = {}
): MarketQuote | null {
  if (!Number.isFinite(price) || price <= 0) return null
  return {
    price,
    changePct: extra.changePct ?? 0,
    dayPct: extra.dayPct ?? extra.changePct ?? null,
    asOf: extra.asOf || new Date().toISOString(),
    source,
    open: extra.open ?? null,
    high: extra.high ?? null,
    low: extra.low ?? null,
    bid: extra.bid ?? null,
    ask: extra.ask ?? null
  }
}

async function yahooLast(symbol: string): Promise<MarketQuote | null> {
  try {
    const chart = await yahooChart(symbol, '1m', '1d')
    const r = chart.chart?.result?.[0]
    const meta = r?.meta as { regularMarketPrice?: number } | undefined
    const bars = ohlcFrom(chart)
    const last = bars[bars.length - 1]
    const price = last?.c ?? meta?.regularMarketPrice
    if (price == null) return null
    const open = bars[0]
    const changePct = open?.c ? ((price - open.c) / open.c) * 100 : 0
    return quoteAt(price, `yahoo:${symbol}`, {
      changePct,
      dayPct: changePct,
      asOf: last ? new Date(last.t).toISOString() : new Date().toISOString(),
      open: last?.o,
      high: last?.h,
      low: last?.l
    })
  } catch {
    return null
  }
}

async function jsonGet<T = any>(url: string, timeout = 4000): Promise<T | null> {
  try {
    return await $fetch<T>(url, { timeout, headers: UA })
  } catch {
    return null
  }
}

function binanceMid(row: { bidPrice?: string; askPrice?: string; price?: string } | null) {
  if (!row) return null
  const bid = Number(row.bidPrice)
  const ask = Number(row.askPrice)
  if (Number.isFinite(bid) && Number.isFinite(ask) && bid > 0) return (bid + ask) / 2
  const p = Number(row.price)
  return Number.isFinite(p) && p > 0 ? p : null
}

async function fetchSpotQuotes() {
  const [sq, goldApi, yhDxy, yhTnx] = await Promise.all([
    jsonGet<any[]>('https://forex-data-feed.swissquote.com/public-quotes/bboquotes/instrument/XAU/USD'),
    jsonGet<{ price?: number }>('https://api.gold-api.com/price/XAU'),
    yahooLast('DX-Y.NYB'),
    yahooLast('^TNX')
  ])

  let xau: MarketQuote | null = null
  const sqPx = sq?.[0]?.spreadProfilePrices?.[0]
  if (sqPx && Number(sqPx.bid) > 0 && Number(sqPx.ask) > 0) {
    const bid = Number(sqPx.bid)
    const ask = Number(sqPx.ask)
    const mid = (bid + ask) / 2
    xau = quoteAt(mid, 'swissquote:XAUUSD', { bid, ask })
  }
  if (!xau && goldApi?.price) xau = quoteAt(goldApi.price, 'gold-api:XAU')

  return {
    xauusd: xau,
    dxy: yhDxy,
    us10y: yhTnx
  }
}

async function fetchLiveTape(): Promise<MarketTape> {
  const spot = await fetchSpotQuotes()
  const quotes: Record<string, MarketQuote | null> = {
    xauusd: spot.xauusd
  }
  const books: NonNullable<MarketTape['books']> = {}
  await Promise.all(
    PAIR_SPECS.map(async (spec) => {
      const q = quotes[spec.id]
      if (!q?.price) return
      books[spec.id] = await fetchPairBook(spec, q.price, q)
    })
  )
  const gold = quotes.xauusd
  const goldBook = books.xauusd
  return {
    gold,
    dxy: spot.dxy,
    us10y: spot.us10y,
    msnr: goldBook?.msnr || msnrHold,
    m15: goldBook?.m15,
    m5: goldBook?.m5,
    mtf: goldBook?.mtf || null,
    quotes,
    books
  }
}

async function yahooChart(symbol: string, interval: string, range: string) {
  const path = symbol.replace('^', '%5E')
  const url = `https://query1.finance.yahoo.com/v8/finance/chart/${path}?interval=${interval}&range=${range}`
  return await $fetch<YahooChart>(url, { timeout: 10_000, headers: UA })
}

function ohlcFrom(chart: YahooChart): OhlcBar[] {
  const r = chart.chart?.result?.[0]
  const ts = r?.timestamp || []
  const q = r?.indicators?.quote?.[0]
  const out: OhlcBar[] = []
  for (let i = 0; i < ts.length; i++) {
    const o = q?.open?.[i]
    const h = q?.high?.[i]
    const l = q?.low?.[i]
    const c = q?.close?.[i]
    const v = q?.volume?.[i]
    if ([o, h, l, c].every((n) => typeof n === 'number' && Number.isFinite(n))) {
      out.push({
        t: ts[i] * 1000,
        o: o as number,
        h: h as number,
        l: l as number,
        c: c as number,
        v: typeof v === 'number' && v > 0 ? v : undefined
      })
    }
  }
  return out
}

let msnrHold: GoldMsnr | null = null
type BarPack = {
  at: number
  ltfAt?: number
  htfAt?: number
  monthly: OhlcBar[]
  weekly: OhlcBar[]
  daily: OhlcBar[]
  hourly: OhlcBar[]
  m15: OhlcBar[]
  m5: OhlcBar[]
}
const barCache: Record<string, BarPack> = {}
const EMPTY_BARS: BarPack = {
  at: 0,
  ltfAt: 0,
  htfAt: 0,
  monthly: [],
  weekly: [],
  daily: [],
  hourly: [],
  m15: [],
  m5: []
}

async function fetchPairBars(spec: PairSpec) {
  const hit = barCache[spec.id]
  const now = Date.now()
  const needLtf = !hit || now - (hit.ltfAt || hit.at) > 15_000
  const needHtf = !hit || now - (hit.htfAt || 0) > 8 * 60_000
  if (!needLtf && !needHtf && hit) return hit
  const [mo, w, d, h, m15, m5] = await Promise.all([
    needHtf ? yahooChart(spec.yahoo, '1mo', '10y').catch(() => null) : null,
    needHtf ? yahooChart(spec.yahoo, '1wk', '5y').catch(() => null) : null,
    needHtf ? yahooChart(spec.yahoo, '1d', '1y').catch(() => null) : null,
    needHtf ? yahooChart(spec.yahoo, '60m', '60d').catch(() => null) : null,
    needLtf ? yahooChart(spec.yahoo, '15m', '5d').catch(() => null) : null,
    needLtf ? yahooChart(spec.yahoo, '5m', '5d').catch(() => null) : null
  ])
  const next: BarPack = {
    at: now,
    ltfAt: needLtf ? now : hit?.ltfAt || now,
    htfAt: needHtf ? now : hit?.htfAt || 0,
    monthly: mo ? ohlcFrom(mo) : hit?.monthly || [],
    weekly: w ? ohlcFrom(w) : hit?.weekly || [],
    daily: d ? ohlcFrom(d) : hit?.daily || [],
    hourly: h ? ohlcFrom(h) : hit?.hourly || [],
    m15: m15 ? ohlcFrom(m15) : hit?.m15 || [],
    m5: m5 ? ohlcFrom(m5) : hit?.m5 || []
  }
  if (next.daily.length || next.m5.length || next.m15.length || next.weekly.length) barCache[spec.id] = next
  return barCache[spec.id] || next
}

async function fetchPairBook(spec: PairSpec, spot: number, quote: MarketQuote) {
  const bars = await fetchPairBars(spec).catch(() => barCache[spec.id] || EMPTY_BARS)
  const m5 = stitchLive(bars.m5, quote)
  const m15 = stitchLive(bars.m15, quote)
  const h1 = stitchLive(bars.hourly, quote)
  const d1 = stitchLive(bars.daily, quote)
  const w1 = stitchLive(bars.weekly, quote)
  const mo = stitchLive(bars.monthly, quote)
  const h4 = resampleH4(h1)
  const msnr = bars.daily.length ? buildMsnr(bars.daily, bars.hourly, spot) : null
  if (spec.id === 'xauusd' && msnr) msnrHold = msnr
  const mtf = buildMtf(spot, {
    '1M': mo,
    '1W': w1,
    '1D': d1,
    '4H': h4,
    '1H': h1,
    '15m': m15,
    '5m': m5
  })
  return { quote, msnr, m15, m5, h1, mtf }
}

function seriesFrom(chart: YahooChart): { t: number; c: number }[] {
  const r = chart.chart?.result?.[0]
  const ts = r?.timestamp || []
  const cl = r?.indicators?.quote?.[0]?.close || []
  const out: { t: number; c: number }[] = []
  for (let i = 0; i < ts.length; i++) {
    const c = cl[i]
    if (typeof c === 'number' && Number.isFinite(c)) out.push({ t: ts[i] * 1000, c })
  }
  return out
}

function lastChange(rows: { t: number; c: number }[]): { price: number; changePct: number; asOf: string } | null {
  if (rows.length < 2) return null
  const last = rows[rows.length - 1]
  const prev = rows[Math.max(0, rows.length - 25)]
  const changePct = ((last.c - prev.c) / prev.c) * 100
  return { price: last.c, changePct, asOf: new Date(last.t).toISOString() }
}

function dayChange(rows: { t: number; c: number }[]): number | null {
  if (rows.length < 2) return null
  const last = rows[rows.length - 1].c
  const prev = rows[rows.length - 2].c
  if (!prev) return null
  return ((last - prev) / prev) * 100
}

function quoteOf(
  intra: { t: number; c: number }[],
  daily: { t: number; c: number }[]
): { price: number; changePct: number; dayPct: number | null; asOf: string } | null {
  const short = lastChange(intra)
  const dayPct = dayChange(daily)
  if (short) return { ...short, dayPct }
  if (!daily.length || dayPct == null) return null
  const last = daily[daily.length - 1]
  return { price: last.c, changePct: dayPct, dayPct, asOf: new Date(last.t).toISOString() }
}

function moveAt(rows: { t: number; c: number }[], eventMs: number, horizonMs: number): number | null {
  if (!rows.length) return null
  const end = eventMs + horizonMs
  let at: { t: number; c: number } | null = null
  let after: { t: number; c: number } | null = null
  for (const row of rows) {
    if (row.t < eventMs) at = row
    if (row.t > eventMs && row.t <= end) after = row
  }
  if (!after) {
    for (const row of rows) {
      if (row.t >= eventMs && row.t <= end) after = row
    }
  }
  if (!at || !after || at.c === 0 || after.t === at.t) return null
  return ((after.c - at.c) / at.c) * 100
}

export async function fetchMarketTape(): Promise<MarketTape> {
  const empty: MarketTape = { gold: null, dxy: null, us10y: null, quotes: {} }
  try {
    return await fetchLiveTape()
  } catch {
    return empty
  }
}

export async function fetchEventMoves(times: string[]): Promise<Map<string, EventMove>> {
  const map = new Map<string, EventMove>()
  if (!times.length) return map
  try {
    const [g15, d15, g1h, d1h] = await Promise.all([
      yahooChart('GC=F', '15m', '1mo'),
      yahooChart('DX-Y.NYB', '15m', '1mo'),
      yahooChart('GC=F', '1h', '3mo'),
      yahooChart('DX-Y.NYB', '1h', '3mo')
    ])
    const gold15 = seriesFrom(g15)
    const dxy15 = seriesFrom(d15)
    const gold1h = seriesFrom(g1h)
    const dxy1h = seriesFrom(d1h)
    const month = 32 * 86_400_000
    for (const iso of times) {
      const ms = new Date(iso).getTime()
      const recent = Date.now() - ms < month
      const gold = recent ? moveAt(gold15, ms, 45 * 60_000) : moveAt(gold1h, ms, 90 * 60_000)
      const dxy = recent ? moveAt(dxy15, ms, 45 * 60_000) : moveAt(dxy1h, ms, 90 * 60_000)
      map.set(iso, { goldPct: gold, dxyPct: dxy })
    }
  } catch {
    /* quotes optional */
  }
  return map
}
