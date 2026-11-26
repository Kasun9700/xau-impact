import { scaleBars, toH4, type OhlcBar } from './msnr'
import type { ChartTf, MtfBook, TfRange, XauSignal } from './types'

export const CHART_TFS: ChartTf[] = ['1M', '1W', '1D', '4H', '1H', '15m', '5m']

const LOOK: Record<ChartTf, number> = {
  '1M': 8,
  '1W': 16,
  '1D': 20,
  '4H': 30,
  '1H': 48,
  '15m': 32,
  '5m': 36
}

const MAX_SPAN: Record<ChartTf, number> = {
  '1M': 0.18,
  '1W': 0.14,
  '1D': 0.08,
  '4H': 0.05,
  '1H': 0.03,
  '15m': 0.018,
  '5m': 0.012
}

function round2(n: number) {
  return Math.round(n * 100) / 100
}

function whereOf(pct: number): TfRange['where'] {
  if (pct >= 0.85) return 'high'
  if (pct >= 0.62) return 'upper'
  if (pct >= 0.38) return 'mid'
  if (pct >= 0.15) return 'lower'
  return 'low'
}

export function readTf(tf: ChartTf, bars: OhlcBar[], spot: number): TfRange | null {
  const scaled = scaleBars(bars, spot)
  if (scaled.length < 3) return null
  let look = scaled.slice(-LOOK[tf])
  const maxSpan = MAX_SPAN[tf] * spot
  while (look.length > 4) {
    let high0 = -Infinity
    let low0 = Infinity
    for (const b of look) {
      high0 = Math.max(high0, b.h)
      low0 = Math.min(low0, b.l)
    }
    if (high0 - low0 <= maxSpan) break
    look = look.slice(1)
  }
  let high = -Infinity
  let low = Infinity
  for (const b of look) {
    high = Math.max(high, b.h)
    low = Math.min(low, b.l)
  }
  if (!Number.isFinite(high) || !Number.isFinite(low) || high <= low) return null
  const last = look[look.length - 1]
  const close = last.c
  const mid = (high + low) / 2
  const prior = look[0].c
  const pct = (close - low) / (high - low)
  const trend = close - prior
  const side: XauSignal = trend > 0 ? 'buy' : trend < 0 ? 'sell' : close >= mid ? 'buy' : 'sell'
  return {
    tf,
    side,
    high: round2(high),
    low: round2(low),
    mid: round2(mid),
    close: round2(close),
    where: whereOf(pct),
    pct: Math.round(pct * 100),
    bars: look.length
  }
}

export function resampleH4(hourly: OhlcBar[]): OhlcBar[] {
  return toH4(hourly)
}

export function buildMtf(
  spot: number,
  series: Partial<Record<ChartTf, OhlcBar[] | undefined>>
): MtfBook | null {
  if (!spot) return null
  const frames: TfRange[] = []
  for (const tf of CHART_TFS) {
    const row = readTf(tf, series[tf] || [], spot)
    if (row) frames.push(row)
  }
  if (!frames.length) return null
  const buy = frames.filter((f) => f.side === 'buy').length
  const sell = frames.filter((f) => f.side === 'sell').length
  const n = frames.length
  const aligned: MtfBook['aligned'] = buy >= Math.ceil(n * 0.7) ? 'buy' : sell >= Math.ceil(n * 0.7) ? 'sell' : 'mixed'
  const htf = frames.filter((f) => f.tf === '1H' || f.tf === '4H' || f.tf === '1D' || f.tf === '1W' || f.tf === '1M')
  let resistance: MtfBook['resistance'] = null
  let support: MtfBook['support'] = null
  let resDist = Infinity
  let supDist = Infinity
  for (const f of htf.length ? htf : frames) {
    if (f.high > spot) {
      const d = f.high - spot
      if (d < resDist) {
        resDist = d
        resistance = { tf: f.tf, price: f.high }
      }
    }
    if (f.low < spot) {
      const d = spot - f.low
      if (d < supDist) {
        supDist = d
        support = { tf: f.tf, price: f.low }
      }
    }
  }
  const bits = frames.map((f) => `${f.tf} ${f.side === 'sell' ? 'Sell' : 'Buy'}`)
  const note =
    aligned === 'mixed'
      ? `${sell}/${n} Sell · ${buy}/${n} Buy · ${bits.join(' · ')}`
      : `${aligned === 'sell' ? sell : buy}/${n} ${aligned === 'sell' ? 'Sell' : 'Buy'} · ${bits.join(' · ')}`
  return { aligned, buy, sell, frames, resistance, support, note }
}

export function frameOf(mtf: MtfBook | null | undefined, tf: ChartTf): TfRange | null {
  return mtf?.frames.find((f) => f.tf === tf) || null
}

export function px2(n: number) {
  return n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
}
