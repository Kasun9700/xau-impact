import type { CotBook, CotRow } from '~/utils/types'

const UA = {
  'User-Agent':
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/128.0.0.0 Safari/537.36',
  Accept: 'application/json,text/html'
}

const GOLD_CODE = '088691'
const OIL_CODE = '067651'
const CFTC = 'https://publicreporting.cftc.gov/resource/6dca-aqww.json'

function n(v: unknown) {
  const x = Number(String(v ?? '').replace(/,/g, ''))
  return Number.isFinite(x) ? x : 0
}

function rowOf(raw: Record<string, string>, hist: Record<string, string>[]): CotRow {
  const specNet = n(raw.noncomm_positions_long_all) - n(raw.noncomm_positions_short_all)
  const commNet = n(raw.comm_positions_long_all) - n(raw.comm_positions_short_all)
  const specNetChg = n(raw.change_in_noncomm_long_all) - n(raw.change_in_noncomm_short_all)
  const commNetChg = n(raw.change_in_comm_long_all) - n(raw.change_in_comm_short_all)
  const series = [commNet, ...hist.map((h) => n(h.comm_positions_long_all) - n(h.comm_positions_short_all))]
  const min = Math.min(...series)
  const max = Math.max(...series)
  const cotIndex = max === min ? 50 : Math.round(((commNet - min) / (max - min)) * 100)
  let bias: CotRow['bias'] = 'neutral'
  if (cotIndex >= 70) bias = 'buy'
  else if (cotIndex <= 30) bias = 'sell'
  const date = String(raw.report_date_as_yyyy_mm_dd || '').slice(0, 10)
  return {
    market: String(raw.contract_market_name || raw.commodity_name || ''),
    date,
    openInterest: n(raw.open_interest_all),
    specNet,
    specNetChg,
    commNet,
    commNetChg,
    cotIndex,
    bias
  }
}

async function cftc(code: string): Promise<Record<string, string>[]> {
  const url = `${CFTC}?$where=cftc_contract_market_code='${code}'&$order=report_date_as_yyyy_mm_dd DESC&$limit=26`
  const data = await $fetch<Record<string, string>[]>(url, { timeout: 12_000, headers: UA })
  return Array.isArray(data) ? data : []
}

async function insiderWeek(): Promise<CotBook['insiderWeek']> {
  try {
    const html = await $fetch<string>('https://insider-week.com/en/cot/gold/', {
      timeout: 9000,
      headers: UA,
      responseType: 'text'
    })
    const chance = Number(
      html.match(/aiForecastValue">\s*(\d+)/i)?.[1] ||
        html.match(/positive trend is[^0-9]{0,80}(\d+)/i)?.[1] ||
        0
    )
    const bull = /Bullish\s*,\s*\d+\s*%/i.test(html)
    const bear = /Bearish\s*,\s*\d+\s*%/i.test(html)
    const bias = bull ? 'Bullish' : bear ? 'Bearish' : chance >= 55 ? 'Bullish' : chance <= 45 ? 'Bearish' : 'Neutral'
    const note =
      html
        .match(/In KW[\s\S]{20,280}?(?:move|trend|action)\./i)?.[0]
        ?.replace(/<[^>]+>/g, ' ')
        .replace(/\s+/g, ' ')
        .trim() || 'Weekly COT index from InsiderWeek'
    if (!chance && bias === 'Neutral') return null
    return { bias, chance, note: note.slice(0, 220) }
  } catch {
    return null
  }
}

async function tradingsterNote(): Promise<string> {
  try {
    const html = await $fetch<string>('https://www.tradingster.com/cot/legacy-futures/088691', {
      timeout: 9000,
      headers: UA,
      responseType: 'text'
    })
    const asOf = html.match(/as of (\d{4}-\d{2}-\d{2})/i)?.[1]
    const oi = html.match(/Open Interest:\s*([\d,]+)/i)?.[1]
    return [asOf ? `Tradingster as of ${asOf}` : 'Tradingster COT', oi ? `OI ${oi}` : ''].filter(Boolean).join(' · ')
  } catch {
    return 'Tradingster COT gold 088691'
  }
}

export async function fetchCotBook(): Promise<CotBook> {
  const empty: CotBook = {
    gold: null,
    oil: null,
    oilPrice: null,
    oilChangePct: null,
    insiderWeek: null,
    tradingsterUrl: 'https://www.tradingster.com/cot/legacy-futures/088691',
    insiderWeekUrl: 'https://insider-week.com/en/cot/gold/',
    cftcUrl: 'https://www.cftc.gov/MarketReports/CommitmentsofTraders/index.htm',
    asOf: new Date().toISOString(),
    note: 'COT unavailable'
  }
  try {
    const [goldRows, oilRows, iw, tsNote, oilPx] = await Promise.all([
      cftc(GOLD_CODE).catch(() => [] as Record<string, string>[]),
      cftc(OIL_CODE).catch(() => [] as Record<string, string>[]),
      insiderWeek(),
      tradingsterNote(),
      $fetch<{
        chart?: { result?: Array<{ meta?: { regularMarketPrice?: number; regularMarketChangePercent?: number } }> }
      }>('https://query1.finance.yahoo.com/v8/finance/chart/CL=F?interval=1d&range=5d', {
        timeout: 8000,
        headers: UA
      }).catch(() => null)
    ])
    const gold = goldRows[0] ? rowOf(goldRows[0], goldRows.slice(1)) : null
    const oil = oilRows[0] ? rowOf(oilRows[0], oilRows.slice(1)) : null
    const meta = oilPx?.chart?.result?.[0]?.meta
    const bits = [
      gold ? `CFTC gold spec net ${gold.specNet >= 0 ? '+' : ''}${gold.specNet} · COT ${gold.cotIndex}` : '',
      iw ? `InsiderWeek ${iw.bias} ${iw.chance}%` : '',
      tsNote,
      oil ? `WTI spec net ${oil.specNet >= 0 ? '+' : ''}${oil.specNet}` : ''
    ].filter(Boolean)
    return {
      gold,
      oil,
      oilPrice: meta?.regularMarketPrice ?? null,
      oilChangePct: meta?.regularMarketChangePercent ?? null,
      insiderWeek: iw,
      tradingsterUrl: empty.tradingsterUrl,
      insiderWeekUrl: empty.insiderWeekUrl,
      cftcUrl: empty.cftcUrl,
      asOf: gold?.date || new Date().toISOString(),
      note: bits.join(' · ') || empty.note
    }
  } catch {
    return empty
  }
}
