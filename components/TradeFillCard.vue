<script setup lang="ts">
import type { DailyBias, TradeState } from '~/utils/types'
import type { PairSpec } from '~/utils/instruments'
import { signed } from '~/utils/format'

const props = defineProps<{ spec: PairSpec; bias?: DailyBias | null }>()

const stateText: Record<TradeState, string> = {
  'no-setup': 'No setup',
  'wait-level': 'Wait liquidity',
  'wait-sweep': 'Wait failed auction',
  'wait-mss': 'Wait failed auction',
  'wait-fvg': 'Wait for limit',
  'wait-entry': 'Wait for limit',
  entry: 'Limit tagged',
  skip: 'Skip'
}

function px(n: number | null | undefined) {
  if (n == null) return '—'
  return n.toLocaleString('en-US', {
    minimumFractionDigits: props.spec.digits,
    maximumFractionDigits: props.spec.digits
  })
}

const plan = computed(() => props.bias?.trade || null)
const outcome = computed(() => plan.value?.outcome || null)
const filled = computed(() => !!plan.value?.filled || plan.value?.state === 'entry')
const locked = computed(() => !!plan.value?.locked)
const market = computed(() => props.bias?.goldPrice ?? null)
const showLimitHint = computed(() => {
  const e = plan.value?.entry
  const px0 = market.value
  return locked.value && !filled.value && e != null && px0 != null && Math.abs(e - px0) > 0.4
})
const lockStatus = computed(() => plan.value?.lockStatus || null)
const side = computed(() => plan.value?.side || props.bias?.side || 'buy')
const slLabel = computed(() => (side.value === 'sell' ? 'SL above spike wick' : 'SL below spike wick'))
const statusLabel = computed(() => {
  if (outcome.value === 'loss' || lockStatus.value === 'sl') return 'Loss setup'
  if (outcome.value === 'profit' || lockStatus.value === 'tp1' || lockStatus.value === 'tp2') return 'Profit setup'
  if (plan.value?.filled) return 'Limit filled'
  if (locked.value) return 'Limit locked'
  return plan.value ? stateText[plan.value.state] : 'Loading'
})
const statusClass = computed(() => {
  if (outcome.value === 'loss' || lockStatus.value === 'sl') return 'xau-sell'
  if (outcome.value === 'profit' || lockStatus.value === 'tp1' || lockStatus.value === 'tp2') return 'xau-buy'
  return filled.value ? 'xau-' + side.value : 'xau-wait'
})
const displayNote = computed(() => {
  const n = plan.value?.note || ''
  return n
    .replace(/\s*·\s*high-impact USD print is the trigger[^·]*/gi, '')
    .replace(/\s*·\s*wait actual vs previous, then rest the limit/gi, '')
    .replace(/\s{2,}/g, ' ')
    .trim()
})

const steps = computed(() => {
  const t = plan.value
  if (t?.factors?.length) {
    return t.factors
      .filter((f) => f.id !== 'news')
      .map((f) => ({
        on: f.on,
        label: `${f.label}  ${f.pts}/${f.max}${f.detail ? ` · ${f.detail}` : ''}`
      }))
  }
  return [{ on: !!props.bias?.side, label: `Daily ${side.value === 'sell' ? 'Sell' : 'Buy'}` }]
})
</script>

<template>
  <article
    class="fill-card"
    :class="[
      'xau-' + side,
      filled ? 'is-fill' : '',
      locked ? 'is-lock' : '',
      outcome === 'profit' ? 'is-profit' : '',
      outcome === 'loss' ? 'is-loss' : ''
    ]"
  >
    <header class="fill-head">
      <div>
        <div class="kicker">{{ spec.pair }} · ATAS/Rithmic · footprint · DOM · absorption</div>
        <div class="fill-side" :class="'xau-' + side">
          {{ side === 'sell' ? 'Sell' : 'Buy' }}
        </div>
        <div class="fill-meta">
          Daily {{ side === 'sell' ? 'Sell' : 'Buy' }} · {{ bias?.strength || '—' }}
          <template v-if="bias?.goldPrice != null"> · now {{ px(bias.goldPrice) }}</template>
        </div>
      </div>
      <div class="fill-grade">
        <b :class="plan?.grade === 'A+' ? 'g-aplus' : plan?.grade === 'A' ? 'g-a' : plan?.grade === 'B' ? 'g-b' : 'g-skip'">{{ plan?.grade || '—' }}</b>
        <em>{{ plan ? `${plan.score}/${plan.scoreMax || 14}` : '' }}</em>
        <span class="tag xau" :class="statusClass">{{ statusLabel }}</span>
      </div>
    </header>

    <MtfStrip :mtf="bias?.mtf" compact />

    <div v-if="plan?.liqHigh != null || plan?.liqLow != null" class="liq-box">
      <span>Liquidity</span>
      <span v-if="plan.pdh != null">PDH {{ px(plan.pdh) }}</span>
      <span v-if="plan.swingHigh != null">Swing H {{ px(plan.swingHigh) }}</span>
      <span v-if="plan.eq != null">EQ {{ px(plan.eq) }}</span>
      <span v-if="plan.swingLow != null">Swing L {{ px(plan.swingLow) }}</span>
      <span v-if="plan.pdl != null">PDL {{ px(plan.pdl) }}</span>
      <b>{{ plan.liqLabel }}{{ plan.liqHigh != null && side === 'sell' ? ' ' + px(plan.liqHigh) : plan.liqLow != null && side === 'buy' ? ' ' + px(plan.liqLow) : '' }}</b>
      <em>{{
        plan.failed
          ? 'Failed auction — wick through, close back'
          : plan.spike
            ? 'Into the pool — wait the fail, do not hit the spike'
            : 'Wait for the spike into the pool'
      }}</em>
    </div>

    <div v-if="plan" class="flow-box">
      <span>Orderflow</span>
      <span v-if="plan?.delta != null">Δ {{ plan.delta >= 0 ? '+' : '' }}{{ plan.delta }}</span>
      <span v-if="plan?.bid != null && plan?.ask != null">Bid {{ px(plan.bid) }} / Ask {{ px(plan.ask) }}</span>
      <span v-if="plan?.spread != null">Spr {{ plan.spread.toFixed(2) }}</span>
      <b v-if="plan?.absorption">Absorption</b>
      <b v-if="plan?.bigOrders">Big orders</b>
      <em>{{ plan?.flowNote || 'Watch ATAS footprint + DOM at the pool' }}</em>
      <em v-if="plan?.bookNote">{{ plan.bookNote }}</em>
    </div>

    <ol class="fill-steps">
      <li v-for="(s, i) in steps" :key="i" :class="{ on: s.on }">{{ s.label }}</li>
    </ol>

    <div class="fill-levels">
      <div>
        <span>ATAS limit {{ plan?.entryLabel || '' }}</span>
        <b>{{ px(plan?.entry) }}</b>
        <em>rest on the book · not market</em>
      </div>
      <div>
        <span>{{ slLabel }}</span>
        <b class="neg">{{ px(plan?.sl) }}</b>
      </div>
      <div>
        <span>TP1 {{ plan?.tp1Label || 'EQ' }}</span>
        <b class="pos">{{ px(plan?.tp1) }}</b>
        <em v-if="plan?.rr1 != null">{{ plan.rr1 }}R</em>
      </div>
      <div>
        <span>TP2 {{ plan?.tp2Label || '' }}</span>
        <b class="pos">{{ px(plan?.tp2) }}</b>
        <em v-if="plan?.rr2 != null">{{ plan.rr2 }}R</em>
      </div>
    </div>
    <p v-if="showLimitHint" class="why" style="margin: 10px 0 0">
      Rest ATAS {{ side === 'sell' ? 'Sell' : 'Buy' }} limit at {{ px(plan?.entry) }} · live {{ px(market) }} is not the entry
    </p>
    <p v-if="displayNote" class="why" style="margin: 12px 0 0">{{ displayNote }}</p>
    <p v-else class="why" style="margin: 12px 0 0">Waiting on liquidity.</p>
    <div v-if="bias?.goldDayPct != null" class="fill-chg" :class="bias.goldDayPct >= 0 ? 'pos' : 'neg'">
      {{ signed(bias.goldDayPct) }}% vs prior close
    </div>
  </article>
</template>
