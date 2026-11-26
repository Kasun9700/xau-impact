import type { GeoItem, GeoRisk } from '~/utils/types'

const UA = {
  'User-Agent':
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/128.0.0.0 Safari/537.36',
  Accept: 'application/rss+xml, application/xml, text/xml, */*'
}

const FEEDS = [
  {
    source: 'Google',
    url: 'https://news.google.com/rss/search?q=war+OR+invasion+OR+airstrike+OR+missile+OR+NATO+OR+Iran+OR+Israel+OR+Ukraine+OR+Taiwan+OR+Hormuz+OR+%22Red+Sea%22+OR+ceasefire&hl=en-US&gl=US&ceid=US:en'
  },
  { source: 'BBC', url: 'https://feeds.bbci.co.uk/news/world/rss.xml' },
  { source: 'Al Jazeera', url: 'https://www.aljazeera.com/xml/rss/all.xml' }
]

const GEO =
  /war |warfare|invasion|invade|airstrike|air strike|missile|drone strike|bombing|ceasefire|truce|nato |iran |israel |gaza|hezbollah|houthi|ukraine|russia|taiwan|strait|hormuz|red sea|sanction|blockade|nuclear|escalat|troop|artillery|front line|peace talks/i

const SKIP = /sport|football|premier league|recipe|horoscope|celebrity/i

function decode(s: string) {
  return s
    .replace(/<!\[CDATA\[|\]\]>/g, '')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/\s+/g, ' ')
    .trim()
}

function parseItems(xml: string) {
  const out: { title: string; link: string; time: string }[] = []
  for (const m of String(xml).matchAll(/<item>([\s\S]*?)<\/item>/gi)) {
    const b = m[1]
    const title = decode(b.match(/<title>([\s\S]*?)<\/title>/i)?.[1] || '')
    const link = decode(b.match(/<link>([\s\S]*?)<\/link>/i)?.[1] || '')
    const date = decode(b.match(/<pubDate>([\s\S]*?)<\/pubDate>/i)?.[1] || '')
    if (!title) continue
    const t = date ? new Date(date) : new Date()
    out.push({
      title,
      link,
      time: Number.isNaN(+t) ? new Date().toISOString() : t.toISOString()
    })
  }
  return out
}

function classify(title: string): Omit<GeoItem, 'id' | 'time' | 'source' | 'title' | 'link'> {
  const t = title.toLowerCase()
  const de =
    /ceasefire|truce|peace talks|de-escalat|withdraw|hostage deal|aid corridor|pause in (?:fighting|strikes)/i.test(
      t
    )
  let sev = 0.35
  if (/nuclear|invasion|declare(?:d)? war|ballistic/i.test(t)) sev = 1
  else if (/airstrike|missile|drone strike|bombing|blockade|hormuz|strait of taiwan/i.test(t)) sev = 0.8
  else if (/sanction|troop|mobilize|escalat/i.test(t)) sev = 0.55
  if (de) sev = Math.min(sev, 0.5)
  const dir: GeoItem['direction'] = de ? 'de-escalation' : 'escalation'
  const gold: GeoItem['gold'] = de ? 'sell' : 'buy'
  const btc: GeoItem['btc'] = de ? 'buy' : 'sell'
  const fx: GeoItem['fx'] = de ? 'usd-offer' : 'usd-bid'
  return { direction: dir, severity: sev, gold, btc, fx }
}

export function geoRiskOf(items: GeoItem[]): GeoRisk {
  const recent = items.filter((i) => Date.now() - +new Date(i.time) < 36 * 3600_000)
  const pool = recent.length ? recent : items.slice(0, 8)
  let acc = 0
  let w = 0
  for (const i of pool.slice(0, 10)) {
    const s = i.severity * (Date.now() - +new Date(i.time) < 12 * 3600_000 ? 1 : 0.6)
    acc += (i.direction === 'escalation' ? 1 : -1) * s
    w += s
  }
  const score = w ? acc / w : 0
  const goldBias: GeoRisk['goldBias'] = score >= 0.12 ? 'buy' : score <= -0.12 ? 'sell' : 'neutral'
  const btcBias: GeoRisk['btcBias'] = score >= 0.12 ? 'sell' : score <= -0.12 ? 'buy' : 'neutral'
  const fxBias: GeoRisk['fxBias'] = score >= 0.12 ? 'usd-bid' : score <= -0.12 ? 'usd-offer' : 'neutral'
  const label =
    score >= 0.45
      ? 'Major escalation'
      : score >= 0.12
        ? 'Risk-on geopolitics'
        : score <= -0.45
          ? 'De-escalation'
          : score <= -0.12
            ? 'Tensions easing'
            : 'No major geo shock'
  const headline = pool[0]?.title || 'No major war/geopolitical headline'
  const goldAdj = Math.max(-18, Math.min(18, score * 22))
  return { score, label, goldBias, btcBias, fxBias, headline, goldAdj }
}

export async function fetchGeoNews(): Promise<{ items: GeoItem[]; risk: GeoRisk }> {
  const chunks = await Promise.all(
    FEEDS.map(async (f) => {
      try {
        const xml = await $fetch<string>(f.url, { timeout: 9000, headers: UA, responseType: 'text' })
        return parseItems(xml)
          .filter((r) => GEO.test(r.title) && !SKIP.test(r.title))
          .map((r) => ({ ...r, source: f.source }))
      } catch {
        return []
      }
    })
  )
  const seen = new Set<string>()
  const items: GeoItem[] = []
  for (const row of chunks.flat()) {
    const key = row.title.slice(0, 90)
    if (seen.has(key)) continue
    seen.add(key)
    const c = classify(row.title)
    items.push({
      id: `geo-${key}`.slice(0, 80),
      time: row.time,
      source: row.source,
      title: row.title.replace(/ - .*$/, '').slice(0, 160),
      link: row.link,
      ...c
    })
  }
  items.sort((a, b) => +new Date(b.time) - +new Date(a.time) || b.severity - a.severity)
  const top = items.slice(0, 16)
  return { items: top, risk: geoRiskOf(top) }
}
