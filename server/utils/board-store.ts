import { computeBoard } from '~/utils/scoring'
import type { ClevelandNowcast } from '~/utils/nowcast'
import type { BoardState, CalendarEvent, CotBook, EventMove, GovNewsItem, MacroOverlay, MarketTape } from '~/utils/types'
import { fetchLiveCalendar, fetchUnscheduled } from './calendar'
import { fetchClevelandNowcast } from './cleveland'
import { DEMO_EVENTS } from './demo-events'
import { fetchCotBook } from './cot'
import { fetchGovNews } from './gov-news'
import { fetchMacroOverlay } from './macro'
import { fetchEventMoves, fetchMarketTape } from './markets'
import { attachPolicy } from './policy'

const EMPTY_TAPE: MarketTape = { gold: null, dxy: null, us10y: null }

let cache: BoardState | null = null
let events: CalendarEvent[] = []
let markets: MarketTape = EMPTY_TAPE
let moves = new Map<string, EventMove>()
let cleveland: ClevelandNowcast[] = []
let clevelandAt = 0
let macro: MacroOverlay | null = null
let macroAt = 0
let timer: ReturnType<typeof setInterval> | null = null
let refreshing = false
let lastRefresh = 0
let govHold: GovNewsItem[] = []
let govAt = 0
let govTimer: ReturnType<typeof setInterval> | null = null
let cotHold: CotBook | null = null
let cotAt = 0

async function refreshCot(force = false): Promise<CotBook | null> {
  if (!force && cotHold && Date.now() - cotAt < 6 * 3600_000) return cotHold
  try {
    const book = await fetchCotBook()
    if (book.gold || book.oil || book.oilPrice != null) {
      cotHold = book
      cotAt = Date.now()
    }
  } catch {
    /* keep last */
  }
  return cotHold
}

async function refreshGov(force = false): Promise<GovNewsItem[]> {
  if (!force && govHold.length && Date.now() - govAt < 45_000) return govHold
  try {
    const g = await fetchGovNews()
    if (g.items.length) {
      govHold = g.items
      govAt = Date.now()
    }
  } catch {
    /* keep last */
  }
  return govHold
}

async function getCleveland(): Promise<ClevelandNowcast[]> {
  if (cleveland.length && Date.now() - clevelandAt < 30 * 60_000) return cleveland
  try {
    cleveland = await fetchClevelandNowcast()
    clevelandAt = Date.now()
  } catch {
    /* keep last */
  }
  return cleveland
}

function finish(board: BoardState): BoardState {
  return {
    ...board,
    govNews: govHold.length ? govHold : board.govNews || [],
    cot: cotHold
  }
}

function computeNow(feed: BoardState['feed'], note: string) {
  return finish(
    computeBoard(events, new Date(), feed, note, markets, moves, cleveland, macro, null, cotHold, cache?.pairBias)
  )
}

export function getBoard(): BoardState {
  if (!cache) {
    cache = computeNow('demo', 'waiting for first poll')
  }
  return cache
}

export async function getFreshBoard(): Promise<BoardState> {
  const stale =
    !cache ||
    !events.length ||
    cache.feedNote === 'waiting for first poll' ||
    Date.now() - lastRefresh > pollDelayMs()
  if (stale) {
    await refreshBoard()
    lastRefresh = Date.now()
  } else if (events.length) {
    cache = computeNow(cache?.feed || 'live', cache?.feedNote || '')
  }
  return getBoard()
}

export async function refreshBoard(): Promise<BoardState> {
  if (refreshing && cache) return cache
  refreshing = true
  try {
    const live = await fetchLiveCalendar()
    let unscheduled: CalendarEvent[] = []
    try {
      unscheduled = await fetchUnscheduled()
    } catch {
      unscheduled = []
    }
    const gov = await fetchGovNews().catch(() => ({ items: govHold, events: [] as CalendarEvent[] }))
    if (gov.items.length) {
      govHold = gov.items
      govAt = Date.now()
    }
    events = [...DEMO_EVENTS, ...live.events, ...unscheduled, ...gov.events].map(attachPolicy)
    const times = events.filter((e) => e.actual != null).map((e) => e.time)
    const [tape, eventMoves, fed, overlay, cot] = await Promise.all([
      fetchMarketTape().catch(() => EMPTY_TAPE),
      fetchEventMoves(times).catch(() => new Map<string, EventMove>()),
      getCleveland(),
      Date.now() - macroAt < 15 * 60_000 && macro
        ? Promise.resolve(macro)
        : fetchMacroOverlay().catch(() => macro),
      refreshCot()
    ])
    markets = tape
    moves = eventMoves
    cleveland = fed
    if (overlay) {
      macro = overlay
      macroAt = Date.now()
    }
    cache = computeNow('live', live.note)
    return cache
  } catch (err) {
    const message = err instanceof Error ? err.message : 'calendar fetch failed'
    if (!events.length) events = DEMO_EVENTS.map(attachPolicy)
    cache = computeNow(events === DEMO_EVENTS ? 'demo' : 'live', `fallback · ${message}`)
    return cache
  } finally {
    refreshing = false
  }
}

let tapeTimer: ReturnType<typeof setInterval> | null = null
let tapeRefreshing = false

export async function refreshTape(): Promise<void> {
  if (tapeRefreshing) return
  tapeRefreshing = true
  try {
    const tape = await fetchMarketTape().catch(() => null)
    const live =
      tape &&
      (tape.gold ||
        tape.dxy ||
        tape.quotes?.xauusd ||
        tape.quotes?.eurusd ||
        tape.quotes?.gbpusd ||
        tape.quotes?.btcusd)
    if (!tape || !live) return
    markets = tape
    if (cache && events.length) {
      cache = computeNow(cache.feed, cache.feedNote)
    }
  } finally {
    tapeRefreshing = false
  }
}

export function startPoller() {
  if (timer) return
  void refreshBoard()
  timer = setInterval(() => {
    void refreshBoard()
  }, 20_000)
  if (!tapeTimer) {
    tapeTimer = setInterval(() => {
      void refreshTape()
    }, 3000)
  }
  if (!govTimer) {
    void refreshGov(true)
    void refreshCot(true)
    govTimer = setInterval(() => {
      void refreshGov(true).then((items) => {
        if (cache && items.length) cache = { ...cache, govNews: items }
      })
      void refreshCot().then((book) => {
        if (cache && book) cache = { ...cache, cot: book }
      })
    }, 45_000)
  }
}

export function pollDelayMs(): number {
  const hrs = getBoard().nextMajor?.status === 'pending' ? getBoard().next?.hoursTo ?? 99 : getBoard().next?.hoursTo ?? 99
  if (hrs >= 0 && hrs < 0.25) return 5000
  if (hrs >= 0 && hrs < 2) return 10000
  return 20000
}
