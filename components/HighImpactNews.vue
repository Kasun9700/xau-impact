<script setup lang="ts">
import type { BoardState, EventSignalCard, XauSignal } from '~/utils/types'
import { isHighImpactUsd, isInverted } from '~/utils/classify'
import { fmtClock, fmtDay, fmtMonth, fmtPrint, signed } from '~/utils/format'
import { fmtPipDollars, fmtPipRange } from '~/utils/news-pips'

const props = defineProps<{ board: BoardState }>()

const hits = computed(() => {
  const now = +new Date(props.board.asOf)
  return (props.board.upcomingCards || [])
    .filter((c) => isHighImpactUsd(c.long || c.short, c.country, c.currency))
    .sort((a, b) => +new Date(a.time) - +new Date(b.time))
})

const next = computed(() => {
  const now = +new Date(props.board.asOf)
  const recent = [...hits.value]
    .filter((c) => {
      const t = +new Date(c.time)
      return t <= now && now - t < 3 * 60 * 60 * 1000 && c.actual != null
    })
    .sort((a, b) => +new Date(b.time) - +new Date(a.time))[0]
  const major = props.board.nextMajor
  const majorOk =
    major && isHighImpactUsd(major.long || major.short, major.country, major.currency)
      ? major
      : null
  const upcoming = hits.value.find((c) => +new Date(c.time) >= now - 3 * 60_000)
  return recent || upcoming || majorOk || hits.value[hits.value.length - 1] || null
})

const upcoming = computed(() => {
  const id = next.value?.id
  return hits.value.filter((c) => c.id !== id).slice(0, 5)
})

const spot = computed(
  () => props.board.markets?.gold?.price ?? props.board.dailyBias?.goldPrice ?? null
)

function sideText(s: XauSignal) {
  return s === 'sell' ? 'Sell' : 'Buy'
}

function printOf(card: EventSignalCard, n: number | null | undefined) {
  return fmtPrint(n ?? null, card.unit)
}

function callSide(card: EventSignalCard): XauSignal {
  return card.calledSide || card.pairSide
}

function rule(card: EventSignalCard) {
  const inv = isInverted(card.long || card.short)
  if (card.actual != null) {
    const tape =
      card.status === 'failed'
        ? 'gold went the other way'
        : card.status === 'success'
          ? 'gold agreed'
          : 'waiting on the gold tape'
    return `Called ${sideText(callSide(card))} · actual ${printOf(card, card.actual)} vs previous ${printOf(card, card.previous)} · ${tape}`
  }
  const hot = inv ? 'lower than forecast (fewer claims / tighter labor)' : 'hotter than forecast'
  const cold = inv ? 'higher than forecast (weaker labor)' : 'cooler than forecast'
  return `If ${hot} → gold Sell. If ${cold} → gold Buy. Street ${printOf(card, card.forecast)} · last ${printOf(card, card.previous)}.`
}
</script>

<template>
  <section v-if="next" class="hi-news">
    <div class="hi-kicker">High-impact USD · trade the print · Sri Jayawardenepura UTC+5:30</div>
    <article class="hi-hero" :class="'xau-' + callSide(next)">
      <div>
        <div class="hi-when">
          <b>{{ fmtDay(next.time) }} {{ fmtMonth(next.time) }}</b>
          <span>{{ fmtClock(next.time) }}</span>
          <ClientOnly v-if="next.status === 'pending'">
            <Countdown :iso="next.time" />
          </ClientOnly>
          <em>{{
            next.status === 'pending'
              ? 'PENDING'
              : next.status === 'success'
                ? 'SUCCESS'
                : next.status === 'failed'
                  ? 'FAILED'
                  : 'PRINTED'
          }}</em>
        </div>
        <h2>{{ next.short }}</h2>
        <p class="hi-rule">{{ rule(next) }}</p>
      </div>
      <div class="hi-side">
        <span>XAUUSD</span>
        <b>{{ sideText(callSide(next)) }}</b>
      </div>
    </article>
    <div v-if="next.newsMove" class="hi-pips" :class="'xau-' + callSide(next)">
      <div>
        <span>XAUUSD {{ next.newsMove.window }} impulse · 1 pip = 0.1</span>
        <b>{{
          next.newsMove.realized != null
            ? next.newsMove.realized + ' pips printed'
            : fmtPipRange(next.newsMove)
        }}</b>
        <em>{{
          next.newsMove.realized != null
            ? `Went ${fmtPipDollars(next.newsMove)} after the timestamp. Sized ${next.newsMove.expectedLow}–${next.newsMove.expectedHigh} pips for this print.`
            : `${fmtPipDollars(next.newsMove)} · typical ${next.newsMove.typicalLow}–${next.newsMove.typicalHigh} pips · ${next.newsMove.note}`
        }}</em>
      </div>
    </div>
    <div v-if="spot != null && next.newsMove" class="hi-chart">
      <div class="hi-kicker">Possible move · chart ranges · 5m to 1M</div>
      <NewsRangeChart
        :spot="spot"
        :side="next.pairSide"
        :pending="next.actual == null"
        :dollars-low="next.newsMove.dollarsLow"
        :dollars-high="next.newsMove.dollarsHigh"
        :mtf="board.mtf || board.dailyBias?.mtf"
      />
      <p v-if="next.newsMove.techNote" class="hi-path">{{ next.newsMove.techNote }}</p>
    </div>
    <MtfStrip :mtf="board.mtf || board.dailyBias?.mtf" />
    <div class="hi-prints">
      <div>
        <span>Previous</span>
        <b>{{ printOf(next, next.previous) }}</b>
      </div>
      <div>
        <span>Forecast</span>
        <b>{{ printOf(next, next.forecast) }}</b>
      </div>
      <div>
        <span>Nowcast</span>
        <b>{{ printOf(next, next.nowcast) }}</b>
      </div>
      <div>
        <span>Actual</span>
        <b :class="next.actual != null ? (next.pairSide === 'sell' ? 'neg' : 'pos') : ''">{{ printOf(next, next.actual) }}</b>
      </div>
    </div>
    <ol v-if="upcoming.length" class="hi-list">
      <li v-for="c in upcoming" :key="c.id">
        <span>{{ fmtClock(c.time) }} {{ c.short }}</span>
        <em>P {{ printOf(c, c.previous) }} · F {{ printOf(c, c.forecast) }} · {{ fmtPipRange(c.newsMove) }}</em>
        <b :class="'xau-' + c.pairSide">{{ sideText(c.pairSide) }}</b>
      </li>
    </ol>
    <p v-if="board.composite != null" class="hi-path">
      Path G {{ signed(board.composite) }} · {{ board.signal.xau === 'sell' ? 'Sell' : 'Buy' }} until the actual prints
    </p>
  </section>
</template>
