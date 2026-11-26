import type { ClosedSetup, DailyBias, MarketQuote, SetupFactor, SetupGrade, TradePlan, XauSignal } from './types'

export type LockStatus = 'working' | 'open' | 'tp1' | 'tp2' | 'sl'
export type LockOutcome = 'open' | 'profit' | 'loss'

export interface LockedTrade {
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
  factors: SetupFactor[]
  fingerprint: string
  openedAt: string
  status: LockStatus
  outcome: LockOutcome
  filled: boolean
  filledAt?: string
  hitAt?: string
}

const locks = new Map<string, LockedTrade>()
const closed: ClosedSetup[] = []
const CLOSED_CAP = 24

function archive(lock: LockedTrade) {
  if (lock.outcome !== 'profit' && lock.outcome !== 'loss') return
  const id = lock.fingerprint
  if (closed.some((x) => x.id === id || x.fingerprint === lock.fingerprint)) return
  closed.unshift({
    id,
    fingerprint: lock.fingerprint,
    pair: lock.pair,
    side: lock.side,
    entry: lock.entry,
    sl: lock.sl,
    tp1: lock.tp1,
    tp2: lock.tp2,
    rr1: lock.rr1,
    rr2: lock.rr2,
    entryLabel: lock.entryLabel,
    tp1Label: lock.tp1Label,
    tp2Label: lock.tp2Label,
    grade: lock.grade,
    score: lock.score,
    outcome: lock.outcome,
    status: lock.status === 'sl' ? 'sl' : lock.status === 'tp2' ? 'tp2' : 'tp1',
    openedAt: lock.openedAt,
    hitAt: lock.hitAt || lock.openedAt
  })
  if (closed.length > CLOSED_CAP) closed.length = CLOSED_CAP
}

function fingerprint(t: Pick<LockedTrade, 'side' | 'entry' | 'sl' | 'tp1' | 'tp2'>) {
  return `${t.side}|${t.entry}|${t.sl}|${t.tp1 ?? ''}|${t.tp2 ?? ''}`
}

function isCompleteLimit(t: TradePlan | null | undefined): t is TradePlan {
  if (!t?.entry || !t.sl) return false
  if (t.tp1 == null && t.tp2 == null) return false
  if (t.state === 'no-setup') return false
  if (t.side === 'sell' && t.sl <= t.entry) return false
  if (t.side === 'buy' && t.sl >= t.entry) return false
  const tp = t.tp2 ?? t.tp1
  if (tp == null) return false
  if (t.side === 'sell' && tp >= t.entry) return false
  if (t.side === 'buy' && tp <= t.entry) return false
  return true
}

function snapshot(bias: DailyBias, t: TradePlan, at: string): LockedTrade {
  const row: LockedTrade = {
    pair: bias.pair,
    side: t.side,
    entry: t.entry as number,
    sl: t.sl as number,
    tp1: t.tp1,
    tp2: t.tp2,
    rr1: t.rr1,
    rr2: t.rr2,
    entryLabel: t.entryLabel,
    tp1Label: t.tp1Label,
    tp2Label: t.tp2Label,
    grade: t.grade,
    score: t.score,
    factors: t.factors || [],
    fingerprint: '',
    openedAt: at,
    status: 'working',
    outcome: 'open',
    filled: false
  }
  row.fingerprint = fingerprint(row)
  return row
}

function limitFilled(lock: LockedTrade, high: number, low: number) {
  if (lock.filled) return true
  return lock.side === 'sell' ? high >= lock.entry : low <= lock.entry
}

function progress(lock: LockedTrade, high: number, low: number, at: string): LockedTrade {
  if (lock.outcome === 'profit' || lock.outcome === 'loss') return lock
  let next = lock
  const filled = limitFilled(lock, high, low)
  if (filled && !lock.filled) {
    next = { ...next, filled: true, filledAt: at, status: 'open' }
  }
  if (!next.filled) return next

  let status: LockStatus = next.status === 'working' ? 'open' : next.status
  if (next.side === 'sell') {
    if (high >= next.sl) status = 'sl'
    else if (next.tp2 != null && low <= next.tp2) status = 'tp2'
    else if (next.tp1 != null && low <= next.tp1) status = 'tp1'
  } else {
    if (low <= next.sl) status = 'sl'
    else if (next.tp2 != null && high >= next.tp2) status = 'tp2'
    else if (next.tp1 != null && high >= next.tp1) status = 'tp1'
  }
  if (status === next.status && next.filled === lock.filled) return next
  const outcome: LockOutcome = status === 'sl' ? 'loss' : status === 'tp1' || status === 'tp2' ? 'profit' : 'open'
  return { ...next, status, outcome, hitAt: outcome === 'open' ? next.hitAt : at }
}

function hydrateClosed(prev: Record<string, DailyBias> | null | undefined) {
  if (closed.length || !prev) return
  const rows = prev.xauusd?.closedSetups || Object.values(prev)[0]?.closedSetups || []
  for (const row of rows) {
    if (!row?.id || closed.some((x) => x.id === row.id)) continue
    closed.push({
      ...row,
      fingerprint: row.fingerprint || `${row.side}|${row.entry}|${row.sl}|${row.tp1 ?? ''}|${row.tp2 ?? ''}`
    })
  }
}

function hydrateFrom(prev: Record<string, DailyBias> | null | undefined, at: string) {
  if (!prev) return
  hydrateClosed(prev)
  for (const id of Object.keys(prev)) {
    if (locks.has(id)) continue
    const bias = prev[id]
    const t = bias?.trade
    if (!t?.entry || !t.sl || (t.tp1 == null && t.tp2 == null)) continue
    if (!t.locked && !t.staticLevels) continue
    const status = (t.lockStatus || 'working') as LockStatus
    const outcome = (t.outcome || (status === 'sl' ? 'loss' : status === 'tp1' || status === 'tp2' ? 'profit' : 'open')) as LockOutcome
    const row: LockedTrade = {
      pair: bias.pair,
      side: t.side,
      entry: t.entry,
      sl: t.sl,
      tp1: t.tp1,
      tp2: t.tp2,
      rr1: t.rr1,
      rr2: t.rr2,
      entryLabel: t.entryLabel,
      tp1Label: t.tp1Label || t.irlLabel,
      tp2Label: t.tp2Label || t.erlLabel,
      grade: t.grade,
      score: t.score,
      factors: t.factors || [],
      fingerprint: fingerprint({ side: t.side, entry: t.entry, sl: t.sl, tp1: t.tp1, tp2: t.tp2 }),
      openedAt: at,
      status,
      outcome,
      filled: !!t.filled || status === 'open' || status === 'tp1' || status === 'tp2' || status === 'sl'
    }
    locks.set(id, row)
    if (row.outcome === 'profit' || row.outcome === 'loss') archive(row)
  }
}

function noteFor(lock: LockedTrade, live: number | null) {
  const side = lock.side === 'sell' ? 'Sell' : 'Buy'
  const levels = `limit ${lock.entry} · SL ${lock.sl} · TP1 ${lock.tp1 ?? '—'} · TP2 ${lock.tp2 ?? '—'}`
  if (lock.outcome === 'loss') return `LOSS SETUP · ${side} stopped at SL ${lock.sl} · ${levels}`
  if (lock.status === 'tp2') return `PROFIT SETUP · ${side} TP2 hit ${lock.tp2} · ${levels}`
  if (lock.status === 'tp1') return `PROFIT SETUP · ${side} TP1 hit ${lock.tp1} · hold frozen TP2 ${lock.tp2 ?? '—'} · ${levels}`
  if (lock.filled) return `FILLED ${side} limit ${lock.entry} · hold ${levels} · frozen until profit or loss`
  const now = live != null ? ` · live ${live} is not the entry` : ''
  return `LIMIT LOCKED · rest ${side} ${levels} · not market${now} · frozen until profit or loss`
}

export function applyTradeLocks(
  pairBias: Record<string, DailyBias>,
  quotes?: Record<string, MarketQuote | null> | null,
  gold?: MarketQuote | null,
  previous?: Record<string, DailyBias> | null,
  wick?: { high?: number | null; low?: number | null } | null
): Record<string, DailyBias> {
  const at = new Date().toISOString()
  hydrateFrom(previous, at)
  const out: Record<string, DailyBias> = { ...pairBias }

  for (const id of Object.keys(pairBias)) {
    const bias = pairBias[id]
    const q = quotes?.[id] || (id === 'xauusd' ? gold : null)
    const price = q?.price ?? null
    const high = wick?.high ?? q?.high ?? price
    const low = wick?.low ?? q?.low ?? price
    let lock = locks.get(id) || null

    if (lock && price != null && high != null && low != null) {
      const next = progress(lock, high, low, at)
      if (next !== lock) {
        lock = next
        locks.set(id, lock)
        if (lock.outcome === 'profit' || lock.outcome === 'loss') archive(lock)
      }
    }
    if (lock && (lock.outcome === 'profit' || lock.outcome === 'loss')) archive(lock)

    const lockClosed = !!(lock && (lock.outcome === 'profit' || lock.outcome === 'loss'))
    if (!lock && isCompleteLimit(bias.trade)) {
      lock = snapshot(bias, bias.trade, at)
      if (price != null && high != null && low != null) lock = progress(lock, high, low, at)
      locks.set(id, lock)
      if (lock.outcome === 'profit' || lock.outcome === 'loss') archive(lock)
    } else if (
      lock &&
      lockClosed &&
      isCompleteLimit(bias.trade) &&
      fingerprint({
        side: bias.trade.side,
        entry: bias.trade.entry as number,
        sl: bias.trade.sl as number,
        tp1: bias.trade.tp1,
        tp2: bias.trade.tp2
      }) !== lock.fingerprint
    ) {
      let next = snapshot(bias, bias.trade, at)
      if (price != null && high != null && low != null) next = progress(next, high, low, at)
      if (next.outcome !== 'profit' && next.outcome !== 'loss') {
        lock = next
        locks.set(id, lock)
      }
    }

    if (!lock || !bias.trade) {
      out[id] = { ...bias, closedSetups: closed.slice() }
      continue
    }

    const state: TradePlan['state'] =
      lock.outcome === 'profit' || lock.outcome === 'loss'
        ? 'entry'
        : lock.filled
          ? 'entry'
          : 'wait-entry'

    out[id] = {
      ...bias,
      side: lock.side,
      trade: {
        ...bias.trade,
        side: lock.side,
        entry: lock.entry,
        sl: lock.sl,
        tp1: lock.tp1,
        tp2: lock.tp2,
        rr1: lock.rr1,
        rr2: lock.rr2,
        entryLabel: lock.entryLabel,
        tp1Label: lock.tp1Label,
        tp2Label: lock.tp2Label,
        irlLabel: lock.tp1Label,
        erlLabel: lock.tp2Label,
        grade: lock.grade,
        score: lock.score,
        factors: lock.factors.length ? lock.factors : bias.trade.factors,
        locked: true,
        filled: lock.filled,
        lockStatus: lock.status,
        outcome: lock.outcome,
        staticLevels: true,
        state,
        note: noteFor(lock, price)
      },
      closedSetups: closed.slice()
    }
  }
  return out
}
