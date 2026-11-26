<script setup lang="ts">
import { goldClass, signed } from '~/utils/format'

const { state, connected, connect } = useBoard()

onMounted(() => connect())

const stanceLabel: Record<string, string> = {
  'gold-positive': 'Gold-positive path · Buy',
  'gold-negative': 'Gold-negative path · Sell'
}
</script>

<template>
  <div class="wrap">
    <AppNav />
    <section class="hero">
      <div>
        <div class="kicker">XAUUSD · next high-impact USD</div>
        <template v-if="state?.nextMajor">
          <h1>{{ state.nextMajor.short }}</h1>
          <p class="lede">
            {{ state.nextMajor.long }}. {{ state.nextMajor.pair }}
            {{ state.nextMajor.pairSide === 'sell' ? 'Sell' : 'Buy' }} from nowcast vs forecast,
            then previous, then the path. Forecast
            {{ state.nextMajor.forecast ?? '—' }} vs previous
            {{ state.nextMajor.previous ?? '—' }}.
          </p>
        </template>
        <template v-else>
          <h1>The next print is unknown.<br />The path is not.</h1>
          <p class="lede">
            Rates, inflation, labor, growth, and unscheduled wires. Each released actual vs forecast
            updates a gold pressure score.
          </p>
        </template>
        <div class="actions">
          <NuxtLink class="btn gold" to="/live">Open live board</NuxtLink>
          <NuxtLink class="btn" to="/daily">Trades</NuxtLink>
        </div>
      </div>
      <aside v-if="state" class="score-card">
        <div class="score-label">Composite G · XAUUSD</div>
        <div class="score-num" :class="goldClass(state.composite)">{{ signed(state.composite) }}</div>
        <div class="score-sub">{{ stanceLabel[state.stance] }} · {{ connected ? 'live' : 'snapshot' }}</div>
      </aside>
    </section>

    <MarketStrip v-if="state" :markets="state.markets" :macro="state.macro" :cot="state.cot" />
    <HighImpactNews v-if="state" :board="state" />
    <EventCard v-if="state?.nextMajor" :card="state.nextMajor" featured />

    <CotPanel v-if="state" :cot="state.cot || null" />
    <GovNews v-if="state" :items="state.govNews || []" />
    <SignalDeck v-if="state" :board="state" />

    <section id="model" class="panel pad" style="margin-bottom: 36px">
      <div class="kicker">Model</div>
      <h2 style="margin: 8px 0 12px">Built from released events only</h2>
      <p class="why">
        Every card is Buy or Sell — no wait. The call is this nowcast versus street first, then
        versus the last print, then the rate / inflation / labor / growth / unscheduled path.
        Success/Failed is whether the printed number confirmed that call.
      </p>
    </section>
    <p class="foot">
      Every major card is a Buy or Sell on that pair. {{ state?.feedNote }} · printed {{ state?.printed }} · upcoming {{ state?.upcoming }}
    </p>
  </div>
</template>
