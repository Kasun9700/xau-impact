<script setup lang="ts">
import { signed } from '~/utils/format'
import { fmtPipDollars, fmtPipRange } from '~/utils/news-pips'

useHead({ title: 'Live board · XAU Impact' })
const { state, connected, connect } = useBoard()

onMounted(() => connect())
</script>

<template>
  <div class="wrap">
    <AppNav />
    <div class="live-head">
      <div>
        <div class="kicker">Live board</div>
        <h1 style="font-size: 42px; margin: 6px 0 0">XAUUSD impact tape</h1>
      </div>
      <div class="status">
        <i :class="{ off: !connected }" />
        {{ connected ? 'live' : 'reconnecting' }}
        <span v-if="state">· G {{ signed(state.composite) }}</span>
      </div>
    </div>

    <template v-if="state">
      <MarketStrip :markets="state.markets" :macro="state.macro" :cot="state.cot" />
      <HighImpactNews :board="state" />
      <SignalDeck :board="state" />
      <CotPanel :cot="state.cot || null" />
      <GovNews :items="state.govNews || []" />
      <div v-if="state.next" class="next-grid">
        <div class="panel pad">
          <div class="kicker">Next event</div>
          <h2 style="margin-top: 8px">{{ state.next.event.name }}</h2>
          <div class="meta">
            <span>{{ state.next.event.currency }}</span>
            <span>{{ state.next.event.pair }} {{ state.next.event.pairSide === 'sell' ? 'Sell' : 'Buy' }}</span>
            <span>Prev {{ state.next.event.previous ?? '—' }}</span>
            <span>Forecast {{ state.next.event.forecast ?? '—' }}</span>
            <span>Actual pending</span>
            <ClientOnly>
              <Countdown :iso="state.next.event.time" />
            </ClientOnly>
          </div>
        </div>
        <div class="panel pad">
          <div class="kicker">XAUUSD pips · {{ state.next.newsMove?.window || '15–45m' }}</div>
          <div class="score-num" style="font-size: 56px; color: var(--gold-2)">
            {{ state.next.newsMove ? fmtPipRange(state.next.newsMove) : state.next.predictedImpact }}
          </div>
          <p class="why">
            {{
              state.next.newsMove
                ? `${fmtPipDollars(state.next.newsMove)} · 1 pip = 0.1 · ${state.next.newsMove.note}`
                : 'Updates after each actual vs forecast in rates, inflation, labor, growth, unscheduled.'
            }}
          </p>
          <p v-if="state.next.newsMove?.techNote" class="why">{{ state.next.newsMove.techNote }}</p>
        </div>
      </div>
      <MtfStrip :mtf="state.mtf || state.dailyBias?.mtf" />
      <EventTable :events="state.events" />
      <p class="foot">{{ state.feedNote }} · as of {{ state.asOf }}</p>
    </template>
  </div>
</template>
