<script setup lang="ts">
import type { EventSignalCard, PredictStatus, XauSignal } from '~/utils/types'
import { fmtClock, fmtDay, fmtMonth, fmtPrint, goldClass, predictStrength, signed, vsDir } from '~/utils/format'
import { fmtPipDollars, fmtPipRange, fmtTechRange } from '~/utils/news-pips'

const props = defineProps<{
  card: EventSignalCard
  featured?: boolean
}>()

const sideText: Record<XauSignal, string> = {
  buy: 'Buy',
  sell: 'Sell'
}
const statusText: Record<PredictStatus, string> = {
  pending: 'Pending',
  printed: 'Printed',
  success: 'Success',
  failed: 'Failed'
}

function stripe(card: EventSignalCard) {
  return pairSide(card) === 'sell' ? 'stripe-sell' : 'stripe-buy'
}

function ccyCode(card: EventSignalCard) {
  return card.currency || card.country || 'USD'
}

function biasText(card: EventSignalCard) {
  const ccy = ccyCode(card)
  if (card.ccyBias === 'bearish') return `Bearish ${ccy}`
  return `Bullish ${ccy}`
}

function unitOf(card: EventSignalCard) {
  const u = (card.unit || '').toLowerCase()
  if (u === 'percent' || u === '%') return 'percent'
  if (/cpi|pce|ppi|fomc|ecb|boe|boj|rba|gdp|rate/i.test(`${card.short} ${card.long}`)) return 'percent'
  return card.unit
}

function print(card: EventSignalCard, value: number | null) {
  return fmtPrint(value, unitOf(card))
}

function arrow(dir: 'up' | 'down' | 'flat') {
  if (dir === 'up') return '▲'
  if (dir === 'down') return '▼'
  return '●'
}

function predictedPrint(card: EventSignalCard) {
  return card.nowcast ?? card.forecast
}

function pairSide(card: EventSignalCard): 'buy' | 'sell' {
  return (card.calledSide || card.pairSide) === 'sell' ? 'sell' : 'buy'
}

function predictText(card: EventSignalCard) {
  const side = pairSide(card)
  const strength = predictStrength(card.predictScore)
  const core = `${strength} ${sideText[side]}`
  if (card.actual == null) return core
  if (card.status === 'failed') return `Called ${core} · gold went the other way`
  if (card.status === 'success') return `Called ${core} · gold agreed`
  return `Called ${core}`
}
</script>

<template>
  <article class="event-card" :class="[stripe(card), { featured: props.featured }]">
    <span class="status-pill" :class="card.status">
      <i />
      {{ statusText[card.status] }}
    </span>
    <div class="event-date">
      <b>{{ fmtDay(card.time) }}</b>
      <span>{{ fmtMonth(card.time) }}</span>
      <span class="event-clock">{{ fmtClock(card.time) }}</span>
      <ClientOnly v-if="card.status === 'pending'">
        <span class="event-count"><Countdown :iso="card.time" /></span>
      </ClientOnly>
    </div>
    <div class="event-body">
      <div v-if="featured" class="kicker" style="margin-bottom: 6px">Next major</div>
      <h3>
        <span class="ccy-pill">{{ card.currency || card.country }}</span>
        {{ card.short }}
      </h3>
      <p>{{ card.long }}</p>
      <div class="event-tags">
        <span class="tag usd" :class="card.ccyBias === 'bearish' ? 'bearish' : 'bullish'">
          {{ card.ccyBias === 'bearish' ? '▼' : '▲' }}
          {{ biasText(card) }}
        </span>
        <span class="tag xau" :class="'xau-' + pairSide(card)">{{ card.pair }} {{ sideText[pairSide(card)] }}</span>
      </div>
      <div v-if="card.newsMove" class="move-row">
        <span :class="'xau-' + pairSide(card)">
          {{ fmtPipRange(card.newsMove) }} · {{ fmtPipDollars(card.newsMove) }} · {{ card.newsMove.window }}
          <template v-if="fmtTechRange(card.newsMove)"> · tech {{ fmtTechRange(card.newsMove) }}</template>
        </span>
        <span v-if="card.goldMovePct != null" :class="goldClass(card.goldMovePct * 80)">
          Gold {{ signed(card.goldMovePct) }}%
        </span>
        <span v-if="card.dxyMovePct != null">DXY {{ signed(card.dxyMovePct) }}%</span>
      </div>
      <div v-else-if="card.pair === 'XAUUSD' && (card.goldMovePct != null || card.dxyMovePct != null)" class="move-row">
        <span v-if="card.goldMovePct != null" :class="goldClass(card.goldMovePct * 80)">
          Gold {{ signed(card.goldMovePct) }}%
        </span>
        <span v-if="card.dxyMovePct != null">DXY {{ signed(card.dxyMovePct) }}%</span>
      </div>
      <div class="stat-grid">
        <div class="stat">
          <span>Previous</span>
          <b class="stat-val">{{ print(card, card.previous) }}</b>
        </div>
        <div class="stat">
          <span>Forecast</span>
          <b class="stat-val" :class="vsDir(card.forecast, card.previous)">
            {{ print(card, card.forecast) }}
            <i>{{ arrow(vsDir(card.forecast, card.previous)) }}</i>
          </b>
        </div>
        <div class="stat">
          <span>Actual</span>
          <b v-if="card.actual == null" class="stat-val">—</b>
          <b v-else class="stat-val" :class="vsDir(card.actual, card.forecast)">
            {{ print(card, card.actual) }}
            <i>{{ arrow(vsDir(card.actual, card.forecast)) }}</i>
          </b>
        </div>
        <div class="stat predict">
          <span>Predict score</span>
          <b class="stat-val" :class="[vsDir(predictedPrint(card), card.previous), 'xau-' + pairSide(card)]">
            {{ print(card, predictedPrint(card)) }}
            <i>{{ arrow(vsDir(predictedPrint(card), card.previous)) }}</i>
          </b>
          <em>{{ predictText(card) }}</em>
        </div>
      </div>
    </div>
  </article>
</template>
