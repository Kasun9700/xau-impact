export type PairId = 'xauusd'

export interface PairSpec {
  id: PairId
  pair: string
  label: string
  tv: string
  yahoo: string
  digits: number
  pip: number
  currency: string
}

export const PAIR_SPECS: PairSpec[] = [
  { id: 'xauusd', pair: 'XAUUSD', label: 'XAUUSD', tv: 'OANDA:XAUUSD', yahoo: 'GC=F', digits: 2, pip: 0.5, currency: 'USD' }
]

export function specOf(id: string): PairSpec {
  return PAIR_SPECS.find((p) => p.id === id) || PAIR_SPECS[0]
}
