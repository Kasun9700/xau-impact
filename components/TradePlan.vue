<script setup lang="ts">
import type { TradePlan, TradeState } from '~/utils/types'

const props = defineProps<{ plan: TradePlan; digits?: number }>()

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

function px(n: number | null) {
  if (n == null) return '—'
  const d = props.digits ?? 2
  return n.toLocaleString('en-US', { minimumFractionDigits: d, maximumFractionDigits: d })
}

const slLabel = computed(() => (props.plan.side === 'sell' ? 'SL above spike wick' : 'SL below spike wick'))
</script>

<template>
  <section class="trade-plan" :class="'xau-' + plan.side">
    <div class="trade-head">
      <div>
        <div class="kicker">ATAS/Rithmic · footprint · DOM · PA</div>
        <h2>
          {{ plan.side === 'sell' ? 'Sell' : 'Buy' }}
          · {{ stateText[plan.state] }}
        </h2>
        <p class="why" style="margin: 6px 0 0">{{ plan.storyline }}</p>
      </div>
      <span
        class="tag xau"
        :class="
          plan.outcome === 'loss' || plan.lockStatus === 'sl'
            ? 'xau-sell'
            : plan.outcome === 'profit'
              ? 'xau-buy'
              : plan.state === 'entry'
                ? 'xau-' + plan.side
                : 'xau-wait'
        "
      >
        {{
          plan.outcome === 'loss' || plan.lockStatus === 'sl'
            ? 'Loss setup'
            : plan.outcome === 'profit'
              ? 'Profit setup'
              : plan.filled
                ? 'Limit filled'
                : plan.locked
                  ? 'Limit locked'
                  : stateText[plan.state]
        }}
      </span>
    </div>

    <ol class="trade-steps">
      <li :class="{ on: true }">{{ plan.storyline }}</li>
      <li :class="{ on: plan.liqHigh != null || plan.liqLow != null }">
        Liquidity {{ plan.liqLabel }} {{ px(plan.side === 'sell' ? plan.liqHigh : plan.liqLow) }}
      </li>
      <li :class="{ on: plan.spike }">Spike into the pool</li>
      <li :class="{ on: plan.failed }">Failed auction (wick through, close back)</li>
      <li :class="{ on: plan.absorption }">Heavy absorption</li>
      <li :class="{ on: plan.bigOrders }">Big orders</li>
      <li :class="{ on: plan.delta != null && ((plan.side === 'sell' && (plan.delta || 0) < 0) || (plan.side === 'buy' && (plan.delta || 0) > 0)) }">
        Footprint Δ {{ plan.delta != null ? (plan.delta >= 0 ? '+' : '') + plan.delta : '—' }}
      </li>
      <li :class="{ on: !!plan.bid && !!plan.ask }">DOM {{ px(plan.bid ?? null) }} / {{ px(plan.ask ?? null) }}</li>
      <li :class="{ on: plan.displacement }">Displacement away</li>
      <li :class="{ on: plan.entry != null }">ATAS limit {{ plan.entryLabel }} {{ px(plan.entry) }}</li>
    </ol>

    <div class="trade-levels">
      <div>
        <span>ATAS limit {{ plan.entryLabel || '' }}</span>
        <b>{{ px(plan.entry) }}</b>
      </div>
      <div>
        <span>{{ slLabel }}</span>
        <b class="neg">{{ px(plan.sl) }}</b>
      </div>
      <div>
        <span>TP1 {{ plan.tp1Label || 'EQ' }}</span>
        <b class="pos">{{ px(plan.tp1) }}</b>
        <em v-if="plan.rr1 != null">{{ plan.rr1 }}R</em>
      </div>
      <div>
        <span>TP2 {{ plan.tp2Label || '' }}</span>
        <b class="pos">{{ px(plan.tp2) }}</b>
        <em v-if="plan.rr2 != null">{{ plan.rr2 }}R</em>
      </div>
    </div>
    <p class="why" style="margin-top: 12px">{{ plan.note }}</p>
  </section>
</template>
