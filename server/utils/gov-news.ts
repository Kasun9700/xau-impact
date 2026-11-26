import type { CalendarEvent, GovNewsItem } from '~/utils/types'

const UA = {
  'User-Agent':
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/128.0.0.0 Safari/537.36',
  Accept: 'application/rss+xml, application/xml, text/xml, */*'
}

const FEEDS: { source: string; url: string }[] = [
  { source: 'Fed', url: 'https://www.federalreserve.gov/feeds/press_monetary.xml' },
  { source: 'Fed', url: 'https://www.federalreserve.gov/feeds/press_all.xml' },
  { source: 'Fed', url: 'https://www.federalreserve.gov/feeds/press_bcreg.xml' },
  { source: 'White House', url: 'https://www.whitehouse.gov/news/feed/' },
  { source: 'BEA', url: 'https://apps.bea.gov/rss/rss.xml' },
  { source: 'BLS', url: 'https://www.bls.gov/feed/bls_latest.rss' },
  { source: 'Treasury', url: 'https://home.treasury.gov/news/press-releases/rss' }
]

const FX =
  /fomc|federal reserve|interest rate|inflation|cpi|pce|ppi|payroll|unemployment|employment|gdp|tariff|sanction|intervention|treasury|dollar|debt ceiling|emergency|war |missile|attack|terror|spr |strategic petroleum|export control|china|iran|russia|ukraine|israel|gaza|oil|gold|safe haven|stimulus|recession|cut rates|rate cut|rate hike|dot plot|sep /i

function decode(s: string) {
  return s
    .replace(/<!\[CDATA\[|\]\]>/g, '')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&#8211;/g, '–')
    .replace(/&nbsp;/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

function strip(html: string) {
  return decode(html.replace(/<[^>]+>/g, ' '))
}

function parseItems(xml: string): { title: string; link: string; time: string; desc: string }[] {
  const out: { title: string; link: string; time: string; desc: string }[] = []
  for (const m of String(xml).matchAll(/<item>([\s\S]*?)<\/item>/gi)) {
    const b = m[1]
    const title = decode(b.match(/<title>([\s\S]*?)<\/title>/i)?.[1] || '')
    const link = decode(b.match(/<link>([\s\S]*?)<\/link>/i)?.[1] || '')
    const date = decode(b.match(/<pubDate>([\s\S]*?)<\/pubDate>/i)?.[1] || '')
    const desc = strip(b.match(/<description>([\s\S]*?)<\/description>/i)?.[1] || '')
    if (!title) continue
    const t = date ? new Date(date) : new Date()
    out.push({
      title,
      link,
      time: Number.isNaN(+t) ? new Date().toISOString() : t.toISOString(),
      desc
    })
  }
  return out
}

function blsExtras(desc: string, time: string): { title: string; link: string; time: string; desc: string }[] {
  const extra: { title: string; link: string; time: string; desc: string }[] = []
  const blocks = [
    ['CPI', /Consumer Price Index \(CPI\):\s*([+\-]?[\d.]+%)[^]*?in ([A-Za-z]+ 20\d{2})/i],
    ['Unemployment', /Unemployment Rate:\s*([\d.]+%)[^]*?in ([A-Za-z]+ 20\d{2})/i],
    ['NFP', /Payroll Employment:\s*([+\-]?[\d,]+)/i],
    ['PPI', /Producer Price Index[^:]*:\s*([+\-]?[\d.]+%)/i]
  ] as const
  for (const [name, re] of blocks) {
    const m = desc.match(re)
    if (m) extra.push({ title: `BLS ${name}: ${m[1]}${m[2] ? ` (${m[2]})` : ''}`, link: 'https://www.bls.gov', time, desc: m[0] })
  }
  return extra
}

function isSep11Noise(title: string, time: string) {
  if (/patriot day|september 11|9\/11|sept\.?\s*11/i.test(title)) return true
  const d = new Date(time)
  if (Number.isNaN(+d)) return false
  const sep11 = d.getUTCMonth() === 8 && d.getUTCDate() === 11
  return sep11 && /nonfarm|payroll|\bnfp\b|unemployment|cpi|ppi/i.test(title)
}

function toneOf(title: string, desc: string): number {
  const t = `${title} ${desc}`.toLowerCase()
  let hawk = 0
  let dove = 0
  let fear = 0
  if (/rate hike|tighten|tariff|inflation (?:is |remains )?high|restrictive|hawkish/.test(t)) hawk += 0.6
  if (/enforcement action|raise rates|further firming/.test(t)) hawk += 0.3
  if (/rate cut|stimulus|ease|dovish|recession/.test(t)) dove += 0.6
  if (/war |attack|terror|missile|invasion|sanction|emergency|intervention|safe haven|gold/.test(t)) fear += 0.8
  return Math.max(-1, Math.min(1, dove + fear - hawk))
}

export async function fetchGovNews(): Promise<{ items: GovNewsItem[]; events: CalendarEvent[] }> {
  const chunks = await Promise.all(
    FEEDS.map(async (f) => {
      try {
        const xml = await $fetch<string>(f.url, { timeout: 9000, headers: UA, responseType: 'text' })
        let rows = parseItems(xml)
        if (f.source === 'BLS' && rows[0]?.desc) rows = [...blsExtras(rows[0].desc, rows[0].time), ...rows]
        return rows
          .filter(
            (r) =>
              r.title &&
              !/^FRB: Press|^News –|^U\.S\. Bureau|^Major Economic/i.test(r.title) &&
              !isSep11Noise(r.title, r.time)
          )
          .map((r) => ({ ...r, source: f.source }))
      } catch {
        return []
      }
    })
  )

  const seen = new Set<string>()
  const items: GovNewsItem[] = []
  for (const row of chunks.flat()) {
    const key = `${row.source}|${row.title.slice(0, 80)}`
    if (seen.has(key)) continue
    seen.add(key)
    const blob = `${row.title} ${row.desc}`
    const relevant = FX.test(blob)
    items.push({
      id: `gov-${key}`.slice(0, 80),
      time: row.time,
      source: row.source,
      title: row.title.slice(0, 160),
      link: row.link,
      tone: toneOf(row.title, row.desc),
      relevant
    })
  }

  items.sort((a, b) => +new Date(b.time) - +new Date(a.time))
  const top = items.slice(0, 24)
  const cutoff = Date.now() - 10 * 86_400_000
  const events: CalendarEvent[] = top
    .filter((i) => i.relevant && +new Date(i.time) >= cutoff && !isSep11Noise(i.title, i.time))
    .slice(0, 8)
    .map((i) => ({
      id: i.id,
      time: i.time,
      country: 'US',
      currency: 'USD',
      name: i.title,
      bucket: /fomc|federal reserve|interest rate|dot plot/i.test(i.title) ? 'rates' : 'unscheduled',
      importance: 'high' as const,
      actual: 0,
      forecast: 0,
      previous: 0,
      revisedPrevious: null,
      unit: '',
      tracked: true,
      displayOnly: false,
      source: 'gov',
      policyTone: i.tone,
      policyNote: `${i.source}: ${i.title.slice(0, 80)}`,
      period: null
    }))

  return { items: top, events }
}
