<script setup lang="ts">
import { PAIR_SPECS } from '~/utils/instruments'
import type { MacroOverlay, MarketQuote, MarketTape } from '~/utils/types'
import { signed } from '~/utils/format'

const props = defineProps<{ markets: MarketTape; macro?: MacroOverlay | null; cot?: import('~/utils/types').CotBook | null }>()

function px(n: number, d = 2) {
  return n.toLocaleString('en-US', { minimumFractionDigits: d, maximumFractionDigits: d })
}

function q(id: string): MarketQuote | null {
  return props.markets.quotes?.[id] || (id === 'xauusd' ? props.markets.gold : null)
}

const livePairs = computed(() =>
  PAIR_SPECS.map((p) => ({ spec: p, quote: q(p.id) })).filter((x) => x.quote)
)
</script>

<template>
  <div class="tape">
    <div v-for="row in livePairs" :key="row.spec.id" class="tape-item">
      <span>{{ row.spec.label }} <i class="live-pip" /></span>
      <b>{{ px(row.quote!.price, row.spec.digits) }}</b>
      <em :class="row.quote!.changePct >= 0 ? 'pos' : 'neg'">{{ signed(row.quote!.changePct) }}%</em>
    </div>
    <div class="tape-item" v-if="markets.dxy">
      <span>DXY</span>
      <b>{{ px(markets.dxy.price, 3) }}</b>
      <em :class="markets.dxy.changePct >= 0 ? 'pos' : 'neg'">{{ signed(markets.dxy.changePct) }}%</em>
    </div>
    <div class="tape-item" v-if="markets.us10y">
      <span>US 10Y</span>
      <b>{{ px(markets.us10y.price, 3) }}%</b>
      <em :class="markets.us10y.changePct >= 0 ? 'pos' : 'neg'">{{ signed(markets.us10y.changePct) }}%</em>
    </div>
    <div class="tape-item" v-if="macro?.realYield != null">
      <span>10Y real</span>
      <b>{{ px(macro.realYield, 2) }}%</b>
      <em
        v-if="macro.realYieldChange != null"
        :class="macro.realYieldChange >= 0 ? 'neg' : 'pos'"
      >{{ signed(macro.realYieldChange, 2) }}</em>
    </div>
    <div class="tape-item" v-if="macro?.gdpNow != null">
      <span>GDPNow</span>
      <b>{{ px(macro.gdpNow, 1) }}%</b>
    </div>
    <div class="tape-item" v-if="cot?.oilPrice != null">
      <span>WTI</span>
      <b>{{ px(cot.oilPrice, 2) }}</b>
      <em v-if="cot.oilChangePct != null" :class="cot.oilChangePct >= 0 ? 'pos' : 'neg'">{{ signed(cot.oilChangePct) }}%</em>
    </div>
    <div class="tape-item" v-if="macro?.hikeBp != null">
      <span>FF priced</span>
      <b>{{ signed(macro.hikeBp, 0) }}bp</b>
    </div>
    <div class="tape-item muted" v-if="!livePairs.length && !markets.dxy">
      <span>Tape</span>
      <b>waiting</b>
    </div>
  </div>
</template>
