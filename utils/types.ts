export type Bucket = 'rates' | 'inflation' | 'labor' | 'growth' | 'unscheduled'
export type Importance = 'high' | 'medium' | 'low'
export type UsdBias = 'bullish' | 'bearish'
export type XauSignal = 'buy' | 'sell'
export type PredictStatus = 'pending' | 'printed' | 'success' | 'failed'

export interface CalendarEvent {
  id: string
  time: string
  country: string
  currency: string
  name: string
  bucket: Bucket | null
  importance: Importance
  actual: number | null
  forecast: number | null
  previous: number | null
  revisedPrevious: number | null
  unit: string
  tracked: boolean
  displayOnly: boolean
  source: string
  policyTone?: number
  policyNote?: string
  period?: string | null
}

export interface ScoredEvent extends CalendarEvent {
  surprise: number | null
  goldScore: number | null
  eventWeight: number
  recency: number
  goldMovePct: number | null
  dxyMovePct: number | null
  nowcast: number | null
  nowcastNote: string
  pair: string
  ccyBias: UsdBias
  pairSide: XauSignal
  newsMove?: NewsPipMove
}

export interface MarketQuote {
  price: number
  changePct: number
  dayPct: number | null
  asOf: string
  source?: string
  open?: number | null
  high?: number | null
  low?: number | null
  bid?: number | null
  ask?: number | null
}

export interface OhlcBar {
  t: number
  o: number
  h: number
  l: number
  c: number
  v?: number
}

export type ChartTf = '1M' | '1W' | '1D' | '4H' | '1H' | '15m' | '5m'

export interface TfRange {
  tf: ChartTf
  side: XauSignal
  high: number
  low: number
  mid: number
  close: number
  where: 'high' | 'upper' | 'mid' | 'lower' | 'low'
  pct: number
  bars: number
}

export interface MtfBook {
  aligned: XauSignal | 'mixed'
  buy: number
  sell: number
  frames: TfRange[]
  resistance: { tf: ChartTf; price: number } | null
  support: { tf: ChartTf; price: number } | null
  note: string
}

export interface MarketTape {
  gold: MarketQuote | null
  dxy: MarketQuote | null
  us10y: MarketQuote | null
  msnr?: GoldMsnr | null
  m15?: OhlcBar[]
  m5?: OhlcBar[]
  mtf?: MtfBook | null
  quotes?: Record<string, MarketQuote | null>
  books?: Record<
    string,
    {
      quote: MarketQuote | null
      msnr: GoldMsnr | null
      m15: OhlcBar[]
      m5: OhlcBar[]
      h1?: OhlcBar[]
      mtf?: MtfBook | null
    }
  >
}

export type MsnrTf = '1D' | '4H'
export type MsnrRole = 'support' | 'resistance' | 'mm'
export type MsnrFlip = '' | 'RBS' | 'SBR'

export interface MsnrLevel {
  tf: MsnrTf
  role: MsnrRole
  low: number
  high: number
  mid: number
  fresh: boolean
  flip: MsnrFlip
  label: string
}

export interface GoldMsnr {
  side: XauSignal
  structure: 'bullish' | 'bearish'
  bos: boolean
  lastSwingHigh: number | null
  lastSwingLow: number | null
  levels: MsnrLevel[]
  note: string
  h4Structure?: 'bullish' | 'bearish'
  h4Bos?: boolean
  h4SwingHigh?: number | null
  h4SwingLow?: number | null
  premium?: boolean
  equilibrium?: number | null
  pdh?: number | null
  pdl?: number | null
}

export type TradeState =
  | 'no-setup'
  | 'wait-level'
  | 'wait-sweep'
  | 'wait-mss'
  | 'wait-fvg'
  | 'wait-entry'
  | 'entry'
  | 'skip'

export type SetupGrade = 'A+' | 'A' | 'B' | 'Skip'

export interface SetupFactor {
  id: string
  label: string
  on: boolean
  pts: number
  max: number
  detail: string
}

export interface TradePlan {
  state: TradeState
  side: XauSignal
  storyline: string
  premium: boolean
  dol: number | null
  dolLabel: string
  msnrLabel: string
  swept: boolean
  mss: boolean
  displacement: boolean
  failed: boolean
  spike: boolean
  absorption?: boolean
  bigOrders?: boolean
  delta?: number | null
  deltaNote?: string
  bid?: number | null
  ask?: number | null
  spread?: number | null
  bookNote?: string
  volAtPool?: number | null
  volMedian?: number | null
  flowNote?: string
  scoreMax?: number
  fvgMid: number | null
  entry: number | null
  entryLabel: string
  sl: number | null
  tp1: number | null
  tp2: number | null
  tp1Label: string
  tp2Label: string
  rr1: number | null
  rr2: number | null
  note: string
  score: number
  grade: SetupGrade
  session: string
  factors: SetupFactor[]
  irl: number | null
  irlLabel: string
  erl: number | null
  erlLabel: string
  liqPath: 'irl-erl' | 'erl-irl' | ''
  liqHigh: number | null
  liqLow: number | null
  liqLabel: string
  pdh: number | null
  pdl: number | null
  swingHigh: number | null
  swingLow: number | null
  eq: number | null
  locked?: boolean
  filled?: boolean
  lockStatus?: 'working' | 'open' | 'tp1' | 'tp2' | 'sl'
  outcome?: 'open' | 'profit' | 'loss'
  /** Posted limit levels — frozen until profit or loss */
  staticLevels?: boolean
  lockSession?: string
  asiaHigh?: number | null
  asiaLow?: number | null
  asiaMid?: number | null
  asiaWhere?: 'above' | 'inside' | 'below' | ''
  asiaRaid?: 'high' | 'low' | 'none'
  asiaIdea?: string
}

export interface ClosedSetup {
  id: string
  fingerprint: string
  pair: string
  side: XauSignal
  entry: number
  sl: number
  tp1: number | null
  tp2: number | null
  rr1: number | null
  rr2: number | null
  entryLabel: string
  tp1Label: string
  tp2Label: string
  grade: SetupGrade
  score: number
  outcome: 'profit' | 'loss'
  status: 'tp1' | 'tp2' | 'sl'
  openedAt: string
  hitAt: string
}

export interface GovNewsItem {
  id: string
  time: string
  source: string
  title: string
  link: string
  tone: number
  relevant: boolean
}

export interface GeoItem {
  id: string
  time: string
  source: string
  title: string
  link: string
  direction: 'escalation' | 'de-escalation'
  severity: number
  gold: 'buy' | 'sell'
  btc: 'buy' | 'sell'
  fx: 'usd-bid' | 'usd-offer'
}

export interface CotRow {
  market: string
  date: string
  openInterest: number
  specNet: number
  specNetChg: number
  commNet: number
  commNetChg: number
  cotIndex: number
  bias: 'buy' | 'sell' | 'neutral'
}

export interface CotBook {
  gold: CotRow | null
  oil: CotRow | null
  oilPrice: number | null
  oilChangePct: number | null
  insiderWeek: { bias: string; chance: number; note: string } | null
  tradingsterUrl: string
  insiderWeekUrl: string
  cftcUrl: string
  asOf: string
  note: string
}

export interface GeoRisk {
  score: number
  label: string
  goldBias: 'buy' | 'sell' | 'neutral'
  btcBias: 'buy' | 'sell' | 'neutral'
  fxBias: 'usd-bid' | 'usd-offer' | 'neutral'
  headline: string
  goldAdj: number
}

export interface MacroOverlay {
  realYield: number | null
  realYieldChange: number | null
  dollar: number | null
  dollarChange: number | null
  gdpNow: number | null
  lastGdp: number | null
  fedFunds: number | null
  ffImplied: number | null
  hikeBp: number | null
  fedTone: number
  fedNote: string
  ecbTone: number
  ecbNote: string
  goldAdj: number
  bits: string[]
}

export interface EventMove {
  goldPct: number | null
  dxyPct: number | null
}

export interface BucketState {
  id: Bucket
  label: string
  weight: number
  score: number
  sample: number
  lastEvent: string | null
}

export interface NextCard {
  event: ScoredEvent
  predictedImpact: number
  pathBias: number
  why: string
  hoursTo: number
  newsMove?: NewsPipMove
}

export interface PathSignal {
  usd: UsdBias
  xau: XauSignal
  label: string
}

export interface NewsPipMove {
  pip: number
  window: string
  typicalLow: number
  typicalHigh: number
  expectedLow: number
  expectedHigh: number
  dollarsLow: number
  dollarsHigh: number
  realized: number | null
  realizedDollars: number | null
  side: XauSignal | ''
  note: string
  techHigh?: number | null
  techLow?: number | null
  stretchHigh?: number | null
  stretchLow?: number | null
  techNote?: string
}

export interface EventSignalCard {
  id: string
  time: string
  country: string
  currency: string
  pair: string
  ccyBias: UsdBias
  pairSide: XauSignal
  calledSide: XauSignal
  short: string
  long: string
  usd: UsdBias
  xau: XauSignal
  previous: number | null
  forecast: number | null
  actual: number | null
  unit: string
  impact: number
  predictScore: number
  status: PredictStatus
  dataStatus: PredictStatus
  goldMovePct: number | null
  dxyMovePct: number | null
  policyNote?: string
  nowcast: number | null
  nowcastNote: string
  why: string
  newsMove?: NewsPipMove
}

export interface BoardState {
  asOf: string
  feed: 'live' | 'demo'
  feedNote: string
  composite: number
  stance: 'gold-positive' | 'gold-negative'
  signal: PathSignal
  buckets: BucketState[]
  next: NextCard | null
  nextMajor: EventSignalCard | null
  upcomingCards: EventSignalCard[]
  events: ScoredEvent[]
  markets: MarketTape
  macro: MacroOverlay | null
  govNews: GovNewsItem[]
  geoNews: GeoItem[]
  geoRisk: GeoRisk | null
  cot: CotBook | null
  printed: number
  upcoming: number
  dailyBias: DailyBias
  pairBias: Record<string, DailyBias>
  closedSetups: ClosedSetup[]
  mtf?: MtfBook | null
}

export interface DailyDriver {
  id: string
  label: string
  side: XauSignal
  score: number
  detail: string
}

export interface DailyPrint {
  id: string
  time: string
  short: string
  name: string
  previous: number | null
  forecast: number | null
  actual: number | null
  pairSide: XauSignal
  pending: boolean
}

export interface DailyBias {
  asOf: string
  dayKey: string
  dayLabel: string
  pair: string
  digits: number
  side: XauSignal
  usd: UsdBias
  strength: 'Mild' | 'Medium' | 'Strong'
  score: number
  direction: 'Up' | 'Down'
  goldPrice: number | null
  goldDayPct: number | null
  dxyDayPct: number | null
  drivers: DailyDriver[]
  todayPrints: DailyPrint[]
  nextUsd: DailyPrint | null
  zone: DailyZone | null
  msnr: GoldMsnr | null
  trade: TradePlan | null
  closedSetups?: ClosedSetup[]
  mtf?: MtfBook | null
  candles: Array<{ t: number; o: number; h: number; l: number; c: number }>
}

export interface DailyZone {
  side: XauSignal
  current: number
  likely: number
  target: number
  zoneLow: number
  zoneHigh: number
  invalidation: number
  pct: number
  open: number | null
  high: number | null
  low: number | null
  levels?: MsnrLevel[]
}

