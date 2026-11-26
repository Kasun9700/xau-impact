import type { CalendarEvent } from '~/utils/types'

function ev(
  partial: Omit<CalendarEvent, 'tracked' | 'displayOnly' | 'revisedPrevious' | 'unit' | 'source' | 'importance'> &
    Partial<CalendarEvent>
): CalendarEvent {
  return {
    tracked: true,
    displayOnly: false,
    revisedPrevious: null,
    unit: '',
    source: 'demo',
    importance: 'high',
    ...partial
  }
}

/** Used only if the live calendar is unreachable. */
export const DEMO_EVENTS: CalendarEvent[] = [
  ev({
    id: 'd-nfp-jul',
    time: '2026-07-02T12:30:00Z',
    country: 'US',
    currency: 'USD',
    name: 'Nonfarm Payrolls',
    bucket: 'labor',
    actual: 57,
    forecast: 43,
    previous: 172,
    revisedPrevious: 129
  }),
  ev({
    id: 'd-un-jul',
    time: '2026-07-02T12:31:00Z',
    country: 'US',
    currency: 'USD',
    name: 'Unemployment Rate',
    bucket: 'labor',
    actual: 4.2,
    forecast: 4.2,
    previous: 4.3
  }),
  ev({
    id: 'd-cpi-jul',
    time: '2026-07-14T12:30:00Z',
    country: 'US',
    currency: 'USD',
    name: 'CPI y/y',
    bucket: 'inflation',
    actual: 3.5,
    forecast: 3.8,
    previous: 4.2
  }),
  ev({
    id: 'd-core-jul',
    time: '2026-07-14T12:30:10Z',
    country: 'US',
    currency: 'USD',
    name: 'Core CPI m/m',
    bucket: 'inflation',
    actual: 0,
    forecast: 0.2,
    previous: 0.2
  }),
  ev({
    id: 'd-ppi-jul',
    time: '2026-07-15T12:30:00Z',
    country: 'US',
    currency: 'USD',
    name: 'PPI m/m',
    bucket: 'inflation',
    actual: -0.3,
    forecast: 1.6,
    previous: 1.1
  }),
  ev({
    id: 'd-ret-jul',
    time: '2026-07-16T12:30:00Z',
    country: 'US',
    currency: 'USD',
    name: 'Retail Sales m/m',
    bucket: 'growth',
    actual: 0.2,
    forecast: -0.2,
    previous: 0.9
  }),
  ev({
    id: 'd-ecb-jul',
    time: '2026-07-23T12:15:00Z',
    country: 'EU',
    currency: 'EUR',
    name: 'ECB Interest Rate Decision',
    bucket: 'rates',
    actual: 2.4,
    forecast: 2.4,
    previous: 2.4
  }),
  ev({
    id: 'd-fomc-jul',
    time: '2026-07-29T18:00:00Z',
    country: 'US',
    currency: 'USD',
    name: 'Fed Interest Rate Decision',
    bucket: 'rates',
    actual: 3.75,
    forecast: 3.75,
    previous: 3.75
  }),
  ev({
    id: 'd-pce-jul',
    time: '2026-07-30T12:30:00Z',
    country: 'US',
    currency: 'USD',
    name: 'Core PCE Price Index y/y',
    bucket: 'inflation',
    actual: 3.3,
    forecast: 3.5,
    previous: 3.4
  }),
  ev({
    id: 'd-gdp-jul',
    time: '2026-07-30T12:30:10Z',
    country: 'US',
    currency: 'USD',
    name: 'GDP q/q',
    bucket: 'growth',
    actual: 1.5,
    forecast: 1.7,
    previous: 2.1
  }),
  ev({
    id: 'd-boe-jul',
    time: '2026-07-30T11:00:00Z',
    country: 'GB',
    currency: 'GBP',
    name: 'BoE Interest Rate Decision',
    bucket: 'rates',
    actual: 3.75,
    forecast: 3.75,
    previous: 3.75
  }),
  ev({
    id: 'd-boj-jul',
    time: '2026-07-31T03:11:00Z',
    country: 'JP',
    currency: 'JPY',
    name: 'BoJ Interest Rate Decision',
    bucket: 'rates',
    actual: 1,
    forecast: 1,
    previous: 1
  }),
  ev({
    id: 'd-nfp-aug',
    time: '2026-08-07T12:30:00Z',
    country: 'US',
    currency: 'USD',
    name: 'Nonfarm Payrolls',
    bucket: 'labor',
    actual: -23,
    forecast: 41,
    previous: 57,
    revisedPrevious: 20
  }),
  ev({
    id: 'd-un-aug',
    time: '2026-08-07T12:31:00Z',
    country: 'US',
    currency: 'USD',
    name: 'Unemployment Rate',
    bucket: 'labor',
    actual: 4.1,
    forecast: 4.2,
    previous: 4.2
  }),
  ev({
    id: 'd-ahe-aug',
    time: '2026-08-07T12:32:00Z',
    country: 'US',
    currency: 'USD',
    name: 'Average Hourly Earnings m/m',
    bucket: 'labor',
    actual: 0.1,
    forecast: 0.3,
    previous: 0.3
  }),
  ev({
    id: 'd-adp-aug',
    time: '2026-08-05T12:15:00Z',
    country: 'US',
    currency: 'USD',
    name: 'ADP Nonfarm Employment Change',
    bucket: 'labor',
    actual: 44,
    forecast: -12,
    previous: 98
  }),
  ev({
    id: 'd-cpi-aug',
    time: '2026-08-12T12:30:00Z',
    country: 'US',
    currency: 'USD',
    name: 'CPI y/y',
    bucket: 'inflation',
    actual: 3.4,
    forecast: 2.7,
    previous: 3.5
  }),
  ev({
    id: 'd-core-aug',
    time: '2026-08-12T12:30:10Z',
    country: 'US',
    currency: 'USD',
    name: 'Core CPI m/m',
    bucket: 'inflation',
    actual: 0.2,
    forecast: 0.2,
    previous: 0
  }),
  ev({
    id: 'd-ret-aug',
    time: '2026-08-14T12:30:00Z',
    country: 'US',
    currency: 'USD',
    name: 'Retail Sales m/m',
    bucket: 'growth',
    actual: -0.6,
    forecast: 0,
    previous: 0.2
  }),
  ev({
    id: 'd-pce-aug',
    time: '2026-08-26T12:30:00Z',
    country: 'US',
    currency: 'USD',
    name: 'Core PCE Price Index y/y',
    bucket: 'inflation',
    actual: 3.3,
    forecast: 3.3,
    previous: 3.3
  }),
  ev({
    id: 'd-ppi-sep',
    time: '2026-09-10T12:30:00Z',
    country: 'US',
    currency: 'USD',
    name: 'PPI m/m',
    bucket: 'inflation',
    actual: null,
    forecast: -0.3,
    previous: 0
  }),
  ev({
    id: 'd-ecb-sep',
    time: '2026-09-10T12:15:00Z',
    country: 'EU',
    currency: 'EUR',
    name: 'ECB Interest Rate Decision',
    bucket: 'rates',
    actual: null,
    forecast: 2.4,
    previous: 2.4
  }),
  ev({
    id: 'd-cpi-sep-mm',
    time: '2026-09-11T12:30:00Z',
    country: 'US',
    currency: 'USD',
    name: 'CPI m/m',
    bucket: 'inflation',
    actual: null,
    forecast: 0,
    previous: 0.1
  }),
  ev({
    id: 'd-cpi-sep-yy',
    time: '2026-09-11T12:30:10Z',
    country: 'US',
    currency: 'USD',
    name: 'CPI y/y',
    bucket: 'inflation',
    actual: null,
    forecast: 2.7,
    previous: 3.4
  }),
  ev({
    id: 'd-core-sep',
    time: '2026-09-11T12:30:20Z',
    country: 'US',
    currency: 'USD',
    name: 'Core CPI m/m',
    bucket: 'inflation',
    actual: null,
    forecast: 0.2,
    previous: 0.2
  }),
  ev({
    id: 'd-fomc-sep',
    time: '2026-09-16T18:00:00Z',
    country: 'US',
    currency: 'USD',
    name: 'Fed Interest Rate Decision',
    bucket: 'rates',
    actual: null,
    forecast: 3.75,
    previous: 3.75
  }),
  ev({
    id: 'd-dots-sep',
    time: '2026-09-16T18:00:10Z',
    country: 'US',
    currency: 'USD',
    name: 'FOMC Economic Projections',
    bucket: 'rates',
    actual: null,
    forecast: null,
    previous: null,
    displayOnly: true
  })
]
