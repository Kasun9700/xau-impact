import type { MacroOverlay } from '~/utils/types'

const UA = { 'User-Agent': 'Mozilla/5.0 XAUImpact/1.0' }

function lastNumbers(csv: string, n = 8): { date: string; value: number }[] {
  const out: { date: string; value: number }[] = []
  for (const line of csv.trim().split(/\n/).slice(1)) {
    const [date, raw] = line.split(',')
    const value = Number(raw)
    if (date && Number.isFinite(value)) out.push({ date, value })
  }
  return out.slice(-n)
}

async function fred(id: string) {
  const urls = [
    `https://fred.stlouisfed.org/graph/fredgraph.csv?id=${id}&cosd=2025-01-01`,
    `https://fred.stlouisfed.org/data/${id}.txt`
  ]
  for (const url of urls) {
    try {
      const csv = await $fetch<string>(url, { timeout: 8000, headers: UA })
      const rows = lastNumbers(String(csv))
      if (rows.length) return rows
    } catch {
      /* try next */
    }
  }
  return []
}

async function gdpNowFromAtlanta(): Promise<number | null> {
  try {
    const html = await $fetch<string>('https://www.atlantafed.org/research-and-data/data/gdpnow', {
      timeout: 10_000,
      headers: UA
    })
    const m =
      String(html).match(/Latest estimate[:\s]+([\d.]+)\s*percent/i) ||
      String(html).match(/nowcast[^\d]{0,40}([\d.]+)\s*percent/i)
    const n = m ? Number(m[1]) : NaN
    return Number.isFinite(n) ? n : null
  } catch {
    return null
  }
}

function change(rows: { value: number }[], lookback = 4) {
  if (rows.length < 2) return null
  const last = rows[rows.length - 1].value
  const prev = rows[Math.max(0, rows.length - 1 - lookback)].value
  return last - prev
}

function pctChange(rows: { value: number }[], lookback = 4) {
  if (rows.length < 2) return null
  const last = rows[rows.length - 1].value
  const prev = rows[Math.max(0, rows.length - 1 - lookback)].value
  if (!prev) return null
  return ((last - prev) / prev) * 100
}

function stripHtml(html: string) {
  return html
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&#8211;/g, '–')
    .replace(/\s+/g, ' ')
    .trim()
}

function toneOf(text: string): { tone: number; note: string } {
  const t = text.toLowerCase()
  let hawk = 0
  let dove = 0
  if (/further firming|remain(?:s|ed) elevated|restrictive stance|higher for longer|vigilant|upside risks to inflation|inflation is (?:still )?high|additional firming/.test(t))
    hawk += 1
  if (/9.3 vote|three.*hike|some participants.*increase/.test(t)) hawk += 0.8
  if (/maintain the target|decided to (?:keep|maintain|hold)/.test(t)) hawk += 0.15
  if (/raise(?:d)? (?:the )?(?:key |main |deposit |interest )?rate|increase(?:d)? (?:the )?key/.test(t)) hawk += 0.9
  if (/progress toward|balanced risks|appropriate to (?:ease|cut)|downside risks to employment|labor market (?:has )?cool|recalibrat|cut(?:s)? (?:the )?(?:key |deposit )?rate/.test(t))
    dove += 1
  if (/lower(?:ed|ing) (?:the )?(?:key |deposit |interest )?rate/.test(t)) dove += 0.9
  const tone = Math.max(-1, Math.min(1, dove - hawk))
  const note = tone < -0.25 ? 'hawkish statement' : tone > 0.25 ? 'dovish statement' : 'balanced statement'
  return { tone, note }
}

async function yahooLast(symbol: string): Promise<number | null> {
  const path = symbol.replace('=', '%3D').replace('^', '%5E')
  const json = await $fetch<{
    chart?: { result?: Array<{ meta?: { regularMarketPrice?: number } }> }
  }>(`https://query1.finance.yahoo.com/v8/finance/chart/${path}?interval=1d&range=5d`, {
    timeout: 8000,
    headers: UA
  })
  const p = json.chart?.result?.[0]?.meta?.regularMarketPrice
  return typeof p === 'number' ? p : null
}

async function rssFirst(url: string, titleTest: RegExp): Promise<{ title: string; link: string } | null> {
  const xml = await $fetch<string>(url, { timeout: 8000, headers: UA })
  const items = [...String(xml).matchAll(/<item>([\s\S]*?)<\/item>/gi)]
  for (const m of items) {
    const block = m[1]
    const title = (block.match(/<title>(?:<!\[CDATA\[)?(.*?)(?:\]\]>)?<\/title>/i)?.[1] || '').trim()
    const link = (block.match(/<link>(?:<!\[CDATA\[)?(.*?)(?:\]\]>)?<\/link>/i)?.[1] || '').trim()
    if (titleTest.test(title) && link) return { title, link }
  }
  return null
}

async function statementTone(link: string) {
  const html = await $fetch<string>(link, { timeout: 10_000, headers: UA })
  const text = stripHtml(String(html)).slice(0, 4000)
  return toneOf(text)
}

export async function fetchMacroOverlay(): Promise<MacroOverlay> {
  const empty: MacroOverlay = {
    realYield: null,
    realYieldChange: null,
    dollar: null,
    dollarChange: null,
    gdpNow: null,
    lastGdp: null,
    fedFunds: null,
    ffImplied: null,
    hikeBp: null,
    fedTone: 0,
    fedNote: '',
    ecbTone: 0,
    ecbNote: '',
    goldAdj: 0,
    bits: []
  }
  try {
    const [real, dollar, gdpNow, gdp, funds, zq, fedRss, ecbRss, atl] = await Promise.all([
      fred('DFII10').catch(() => []),
      fred('DTWEXBGS').catch(() => []),
      fred('GDPNOW').catch(() => []),
      fred('A191RL1Q225SBEA').catch(() => []),
      fred('FEDFUNDS').catch(() => []),
      yahooLast('ZQ=F').catch(() => null),
      rssFirst('https://www.federalreserve.gov/feeds/press_monetary.xml', /fomc statement/i).catch(() => null),
      rssFirst('https://www.ecb.europa.eu/rss/press.html', /monetary policy decision/i).catch(() => null),
      gdpNowFromAtlanta().catch(() => null)
    ])

    const overlay: MacroOverlay = { ...empty }
    if (real.length) {
      overlay.realYield = real[real.length - 1].value
      overlay.realYieldChange = change(real, 4)
    }
    if (dollar.length) {
      overlay.dollar = dollar[dollar.length - 1].value
      overlay.dollarChange = pctChange(dollar, 4)
    }
    if (gdpNow.length) overlay.gdpNow = gdpNow[gdpNow.length - 1].value
    if (overlay.gdpNow == null && typeof atl === 'number') overlay.gdpNow = atl
    if (gdp.length) overlay.lastGdp = gdp[gdp.length - 1].value
    if (funds.length) overlay.fedFunds = funds[funds.length - 1].value
    if (typeof zq === 'number') {
      overlay.ffImplied = Math.round((100 - zq) * 100) / 100
      const base = overlay.fedFunds ?? 3.63
      overlay.hikeBp = Math.round((overlay.ffImplied - base) * 100)
    }

    if (fedRss) {
      try {
        const t = await statementTone(fedRss.link)
        overlay.fedTone = t.tone
        overlay.fedNote = `Fed: ${t.note}`
      } catch {
        overlay.fedNote = `Fed: ${fedRss.title}`
      }
    }
    if (ecbRss) {
      try {
        const t = await statementTone(ecbRss.link)
        overlay.ecbTone = t.tone
        overlay.ecbNote = `ECB: ${t.note}`
      } catch {
        overlay.ecbNote = `ECB: ${ecbRss.title}`
      }
    }

    let gold = 0
    const bits: string[] = []
    if (overlay.realYieldChange != null) {
      gold += clamp(-overlay.realYieldChange * 80, -12, 12)
      bits.push(`10Y real ${overlay.realYield?.toFixed(2)}% (${overlay.realYieldChange >= 0 ? '+' : ''}${overlay.realYieldChange.toFixed(2)}pp)`)
    }
    if (overlay.dollarChange != null) {
      gold += clamp(-overlay.dollarChange * 6, -10, 10)
      bits.push(`broad USD ${overlay.dollarChange >= 0 ? '+' : ''}${overlay.dollarChange.toFixed(2)}%`)
    }
    if (overlay.gdpNow != null) {
      const vs = overlay.lastGdp != null ? overlay.gdpNow - overlay.lastGdp : overlay.gdpNow - 2
      gold += clamp(-vs * 3, -12, 12)
      bits.push(`GDPNow ${overlay.gdpNow.toFixed(1)}%${overlay.lastGdp != null ? ` vs GDP ${overlay.lastGdp.toFixed(1)}%` : ''}`)
    }
    if (overlay.hikeBp != null) {
      gold += clamp(-overlay.hikeBp * 0.35, -12, 12)
      bits.push(`FF futures price ${overlay.hikeBp >= 0 ? '+' : ''}${overlay.hikeBp.toFixed(0)}bp vs EFFR`)
    }
    gold += overlay.fedTone * 8
    if (overlay.fedNote) bits.push(overlay.fedNote)
    if (overlay.ecbNote) bits.push(overlay.ecbNote)

    overlay.goldAdj = Math.max(-22, Math.min(22, gold))
    overlay.bits = bits
    return overlay
  } catch {
    return empty
  }
}

function clamp(n: number, min: number, max: number) {
  return Math.min(max, Math.max(min, n))
}
