import type { ClevelandNowcast } from '~/utils/nowcast'

const MONTHS = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December'
]

function monthKey(label: string): string | null {
  const m = label.match(/([A-Za-z]+)\s+(20\d{2})/)
  if (!m) return null
  const i = MONTHS.findIndex((x) => x.toLowerCase() === m[1].toLowerCase())
  if (i < 0) return null
  return `${m[2]}-${String(i + 1).padStart(2, '0')}`
}

function nums(row: string): number[] {
  return [...row.matchAll(/\b(\d+\.\d+)\b/g)].map((x) => Number(x[1]))
}

export async function fetchClevelandNowcast(): Promise<ClevelandNowcast[]> {
  try {
    const html = await $fetch<string>('https://www.clevelandfed.org/indicators-and-data/inflation-nowcasting', {
      timeout: 12_000,
      headers: { 'User-Agent': 'Mozilla/5.0 XAUImpact/1.0' }
    })
    const blocks = html.split(/year-over-year|Inflation, year-over-year/i)
    const momHtml = blocks[0] || html
    const yoyHtml = blocks[1] || ''
    const rowRe =
      /(January|February|March|April|May|June|July|August|September|October|November|December)\s+20\d{2}[\s\S]{0,400}?(\d+\.\d+)[\s\S]{0,80}?(\d+\.\d+)[\s\S]{0,80}?(\d+\.\d+)[\s\S]{0,80}?(\d+\.\d+)/gi

    const mom = new Map<string, number[]>()
    const yoy = new Map<string, number[]>()
    for (const m of momHtml.matchAll(rowRe)) {
      const key = monthKey(m[0])
      const n = nums(m[0]).slice(0, 4)
      if (key && n.length >= 4) mom.set(key, n)
    }
    for (const m of yoyHtml.matchAll(rowRe)) {
      const key = monthKey(m[0])
      const n = nums(m[0]).slice(0, 4)
      if (key && n.length >= 4) yoy.set(key, n)
    }

    const keys = new Set([...mom.keys(), ...yoy.keys()])
    const out: ClevelandNowcast[] = []
    for (const month of keys) {
      const a = mom.get(month) || [NaN, NaN, NaN, NaN]
      const b = yoy.get(month) || [NaN, NaN, NaN, NaN]
      if (a.some((x) => Number.isNaN(x)) && b.some((x) => Number.isNaN(x))) continue
      out.push({
        month,
        cpiMom: a[0],
        coreCpiMom: a[1],
        pceMom: a[2],
        corePceMom: a[3],
        cpiYoy: b[0],
        coreCpiYoy: b[1],
        pceYoy: b[2],
        corePceYoy: b[3]
      })
    }
    return out
  } catch {
    return []
  }
}
