import type { Bucket, CalendarEvent, Importance } from './types'

const IGNORE = [
  /eia /i,
  /crude oil/i,
  /auction/i,
  /existing home/i,
  /new home/i,
  /home sales/i,
  /money stock/i,
  /chicago/i,
  /barometer/i,
  /philadelphia/i,
  /philly/i,
  /durable goods/i,
  /consumer confidence/i,
  /consumer price expectations/i,
  /building approval/i,
  /trade balance/i,
  /exports/i,
  /imports/i,
  /tic /i,
  /n.s.a/i,
  /^cpi$/i,
  /^core cpi$/i,
  /excl\./i,
  /cpih/i,
  /common cpi/i,
  /median cpi/i,
  /trimmed cpi/i,
  /tokyo cpi/i,
  /ppi input/i,
  /ppi output/i
]

const SPEECH = /speech|speaks|press conference/i

export function classifyName(name: string): Bucket | null {
  const n = name.toLowerCase()

  if (
    /fomc|fed interest|federal reserve|interest rate decision|deposit facility|monetary policy|boe interest|boj interest|rba interest|rbnz interest|snb |bank of canada|boc interest|cash rate|bank rate/.test(
      n
    )
  ) {
    return 'rates'
  }
  if (/speech|speaks|press conference/.test(n) && /fed|fomc|ecb|lagarde|bailey|boe|boj|ueda|rba|rbnz|snb|boc|macklem|powell|bullock/.test(n)) {
    return 'rates'
  }
  if (/cpi|hicp|harmonised|core pce|pce price|\bppi\b|producer price|inflation|prices paid|import price/.test(n)) {
    return 'inflation'
  }
  if (
    /nonfarm|non-farm|payroll|unemployment|hourly earnings|adp |jobless|employment change|jolts/.test(n)
  ) {
    return 'labor'
  }
  if (/gdp|retail sales|pmi|ism manufacturing|ism non-manufacturing|ism services/.test(n) && !/prices paid/.test(n)) {
    return 'growth'
  }
  if (/intervention|emergency|geopolit|war |missile|ceasefire|surprise cut/.test(n)) {
    return 'unscheduled'
  }
  return null
}

export function isIgnored(name: string): boolean {
  return IGNORE.some((re) => re.test(name))
}

export function isDisplayOnly(name: string): boolean {
  return SPEECH.test(name)
}

export function eventWeight(name: string, bucket: Bucket | null): number {
  const n = name.toLowerCase()
  if (/economic projection|dot plot|sep /.test(n)) return 0.98
  if (/fed interest rate/.test(n)) return 0.98
  if (/fomc press/.test(n)) return 0.9
  if (/core cpi y\/y/.test(n)) return 0.95
  if (/core cpi/.test(n)) return 0.94
  if (/cpi y\/y|hicp y\/y/.test(n)) return 0.95
  if (/cpi m\/m/.test(n)) return 0.86
  if (/core pce/.test(n)) return 0.9
  if (/pce/.test(n)) return 0.86
  if (/nonfarm payroll/.test(n)) return 0.92
  if (/jobless|initial claims|unemployment claims/.test(n) && !/continuing|4-week/.test(n)) return 0.8
  if (/unemployment/.test(n)) return 0.8
  if (/hourly earnings y\/y/.test(n)) return 0.4
  if (/hourly earnings/.test(n)) return 0.72
  if (/employment change/.test(n) && !/\badp\b/.test(n)) return 0.72
  if (/\badp\b/.test(n)) return 0.38
  if (/ppi/.test(n)) return 0.72
  if (/ecb interest|ecb deposit/.test(n)) return 0.78
  if (/boe interest/.test(n)) return 0.74
  if (/boj interest/.test(n)) return 0.74
  if (/rba interest/.test(n)) return 0.7
  if (/rbnz interest/.test(n)) return 0.68
  if (/snb/.test(n)) return 0.66
  if (/boc interest|bank of canada/.test(n)) return 0.7
  if (/gdp/.test(n)) return 0.7
  if (/retail sales/.test(n)) return 0.66
  if (/ism |pmi/.test(n)) return 0.64
  if (/press conference/.test(n)) return 0.72
  if (/speech|speaks/.test(n)) return 0.35
  if (bucket === 'unscheduled') return 0.75
  return 0.4
}

export function importanceOf(name: string, raw?: string, country = '', currency = ''): Importance {
  if (isHighImpactUsd(name, country, currency)) return 'high'
  const w = eventWeight(name, classifyName(name))
  if (w >= 0.78) return 'high'
  if (w >= 0.55) return 'medium'
  if (raw === 'high' || raw === 'medium' || raw === 'low') return raw
  return 'low'
}

/** USD prints that are valid XAUUSD news entries. */
export function isHighImpactUsd(name: string, country = '', currency = ''): boolean {
  if (country && !isUsdPrint(country, currency)) return false
  const n = name.toLowerCase()
  if (/speech|speaks|auction|holiday|money stock/.test(n)) return false
  if (/continuing jobless|4-week/.test(n)) return false
  if (/fed interest|fomc press|fomc statement|federal reserve rate/.test(n)) return true
  if ((/core cpi/.test(n) || /cpi y\/y/.test(n) || /cpi m\/m/.test(n)) && !/trimmed|median|common|tokyo|cpih/.test(n)) return true
  if (/core pce|pce price/.test(n)) return true
  if (/nonfarm|non-farm payroll/.test(n) && !/private|government|manufacturing/.test(n)) return true
  if (/unemployment rate/.test(n)) return true
  if (/jobless|initial claims|unemployment claims/.test(n)) return true
  if (/hourly earnings m\/m/.test(n)) return true
  if (/\bppi\b/.test(n) && /m\/m/.test(n)) return true
  if (/\bgdp\b/.test(n) && !/now|price index/.test(n)) return true
  if (/retail sales m\/m/.test(n) && !/core/.test(n)) return true
  if (/ism manufacturing/.test(n) && !/prices|employment|new orders/.test(n)) return true
  if (/ism (services|non-manufacturing)/.test(n) && !/prices|employment/.test(n)) return true
  if (/\badp\b/.test(n) && /employment|nonfarm/.test(n) && !/weekly/.test(n)) return true
  return false
}

export function countryScale(country: string): number {
  if (country === 'US') return 1
  if (country === 'EU' || country === 'GB' || country === 'JP') return 0.5
  if (country === 'AU' || country === 'CA' || country === 'NZ' || country === 'CH') return 0.38
  if (country === 'CN') return 0.28
  return 0.3
}

export function isUsdPrint(country: string, currency = ''): boolean {
  return country === 'US' || currency === 'USD'
}

/** Conventional pair for that calendar currency. quoteIsEvent = event FX is the quote (USDJPY). */
export function fxPairOf(currency: string, country = ''): { pair: string; quoteIsEvent: boolean } {
  const c = (currency || '').toUpperCase()
  if (c === 'USD' || country === 'US') return { pair: 'XAUUSD', quoteIsEvent: false }
  if (c === 'EUR' || country === 'EU' || country === 'DE' || country === 'FR' || country === 'IT') {
    return { pair: 'EURUSD', quoteIsEvent: false }
  }
  if (c === 'GBP' || country === 'GB') return { pair: 'GBPUSD', quoteIsEvent: false }
  if (c === 'AUD' || country === 'AU') return { pair: 'AUDUSD', quoteIsEvent: false }
  if (c === 'NZD' || country === 'NZ') return { pair: 'NZDUSD', quoteIsEvent: false }
  if (c === 'JPY' || country === 'JP') return { pair: 'USDJPY', quoteIsEvent: true }
  if (c === 'CAD' || country === 'CA') return { pair: 'USDCAD', quoteIsEvent: true }
  if (c === 'CHF' || country === 'CH') return { pair: 'USDCHF', quoteIsEvent: true }
  if (c === 'CNY' || c === 'CNH' || country === 'CN') return { pair: 'USDCNH', quoteIsEvent: true }
  return { pair: `${c || 'USD'}USD`, quoteIsEvent: false }
}

export function isMajorCalendarCountry(country: string): boolean {
  return /^(US|EU|GB|JP|AU|NZ|CA|CH|CN|DE|FR|IT)$/.test(country)
}

export function typicalAbs(name: string): number {
  const n = name.toLowerCase()
  if (/nonfarm|adp /.test(n)) return 50
  if (/jobless/.test(n)) return 15
  if (/unemployment/.test(n)) return 0.1
  if (/hourly/.test(n)) return 0.1
  if (/cpi y\/y|pce.*y\/y/.test(n)) return 0.15
  if (/cpi m\/m|core cpi|pce m\/m/.test(n)) return 0.1
  if (/ppi/.test(n)) return 0.2
  if (/gdp/.test(n)) return 0.3
  if (/pmi|ism /.test(n)) return 1.2
  if (/retail/.test(n)) return 0.3
  if (/interest rate|rate decision|deposit facility/.test(n)) return 0.25
  if (/employment change/.test(n) && !/nonfarm|\badp\b/.test(n)) return 25
  if (/employment change/.test(n)) return 0.3
  return 0.5
}

export function isInverted(name: string): boolean {
  const n = name.toLowerCase()
  return /unemployment|jobless/.test(n)
}

export function isRateEvent(name: string): boolean {
  return /interest rate|rate decision|deposit facility/.test(name.toLowerCase())
}

/** Major calendar prints that vote on cards / G. Tape can still show the rest. */
export function isScoreHero(name: string, country: string): boolean {
  const n = name.toLowerCase()
  if (/hourly earnings y\/y/.test(n)) return false
  if (/speech|speaks|auction|money stock/.test(n)) return false
  if (!isMajorCalendarCountry(country) && country !== '') return false
  if (country === 'US' || country === '') {
    if (isHighImpactUsd(name, country, 'USD')) return true
    return /fed interest|fomc|cpi y\/y|core cpi|pce|ppi m\/m|nonfarm|unemployment|hourly earnings m\/m|\badp\b|gdp q|retail sales m\/m|ism manufacturing|ism non-manufacturing|s&p global/.test(
      n
    )
  }
  return /interest rate decision|deposit facility|cash rate|cpi y\/y|core cpi|hicp|gdp q|unemployment|employment change|retail sales|pmi/.test(
    n
  )
}

export function toImportance(value: unknown): Importance {
  if (value === 'high' || value === 'medium' || value === 'low') return value
  return 'high'
}

export function trackedFromRaw(raw: {
  id?: string
  eventId?: string
  time: string
  countryCode?: string
  country?: string
  currency?: string
  name: string
  importance?: string
  actual: number | null
  forecast: number | null
  previous: number | null
  revisedPrevious?: number | null
  unit?: string
  source?: string
  period?: string | null
}): CalendarEvent | null {
  if (isIgnored(raw.name)) return null
  const bucket = classifyName(raw.name)
  if (!bucket) return null
  const country = raw.countryCode || raw.country || ''
  return {
    id: String(raw.id || raw.eventId || `${country}-${raw.name}-${raw.time}`),
    time: raw.time,
    country,
    currency: raw.currency || '',
    name: raw.name,
    bucket,
    importance: importanceOf(raw.name, raw.importance, country, raw.currency || ''),
    actual: raw.actual,
    forecast: raw.forecast,
    previous: raw.previous,
    revisedPrevious: raw.revisedPrevious ?? null,
    unit: raw.unit || '',
    tracked: true,
    displayOnly: isDisplayOnly(raw.name),
    source: raw.source || 'live',
    period: raw.period || null
  }
}
