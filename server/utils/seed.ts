import type { CalendarEvent } from '~/utils/types'

/** Known XAUUSD catalysts if the live calendar omits them. */
export const SEED_EVENTS: CalendarEvent[] = [
  {
    id: 'seed-fomc-sep16',
    time: '2026-09-16T18:00:00Z',
    country: 'US',
    currency: 'USD',
    name: 'Fed Interest Rate Decision',
    bucket: 'rates',
    importance: 'high',
    actual: null,
    forecast: 3.75,
    previous: 3.75,
    revisedPrevious: null,
    unit: 'percent',
    tracked: true,
    displayOnly: false,
    source: 'seed'
  },
  {
    id: 'seed-fomc-sep16-sep',
    time: '2026-09-16T18:00:00Z',
    country: 'US',
    currency: 'USD',
    name: 'FOMC Economic Projections',
    bucket: 'rates',
    importance: 'high',
    actual: null,
    forecast: null,
    previous: null,
    revisedPrevious: null,
    unit: '',
    tracked: true,
    displayOnly: true,
    source: 'seed'
  },
  {
    id: 'seed-fomc-sep16-press',
    time: '2026-09-16T18:30:00Z',
    country: 'US',
    currency: 'USD',
    name: 'FOMC Press Conference',
    bucket: 'rates',
    importance: 'high',
    actual: null,
    forecast: null,
    previous: null,
    revisedPrevious: null,
    unit: '',
    tracked: true,
    displayOnly: true,
    source: 'seed'
  }
]
