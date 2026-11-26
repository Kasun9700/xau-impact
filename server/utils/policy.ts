import type { CalendarEvent } from '~/utils/types'

/** Known FOMC / G10 meetings: tone is gold-signed (hawkish US = negative). */
const NOTES: Record<string, { tone: number; note: string }> = {
  '2026-07-29': {
    tone: -0.7,
    note: '9–3 hold; three wanted a hike. Statement and dots > the rate.'
  },
  '2026-06-17': {
    tone: -0.5,
    note: 'Hold. SEP dots shifted up (year-end path higher).'
  },
  '2026-09-16': {
    tone: 0,
    note: 'SEP + dot plot meeting. Path and presser matter more than a hold/hike.'
  }
}

export function attachPolicy(ev: CalendarEvent): CalendarEvent {
  if (!/fed interest|fomc/i.test(ev.name)) return ev
  const day = ev.time.slice(0, 10)
  const hit = NOTES[day]
  if (!hit) return ev
  return { ...ev, policyTone: hit.tone, policyNote: hit.note }
}
