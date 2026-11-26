<script setup lang="ts">
import type { CotBook } from '~/utils/types'
import { signed } from '~/utils/format'

defineProps<{ cot: CotBook | null }>()

function n(v: number | null | undefined) {
  if (v == null) return '—'
  return v.toLocaleString('en-US')
}
</script>

<template>
  <section class="panel pad" style="margin: 18px 0 28px">
    <div class="kicker">CFTC · COT · crude oil</div>
    <h2 style="margin: 8px 0 12px">Positioning from CFTC.gov, Tradingster, InsiderWeek</h2>
    <template v-if="cot">
      <div class="cot-grid">
        <article v-if="cot.gold" class="cot-card">
          <div class="kicker">Gold COT</div>
          <div class="val" :class="cot.gold.bias === 'buy' ? 'pos' : cot.gold.bias === 'sell' ? 'neg' : ''">
            Index {{ cot.gold.cotIndex }}
          </div>
          <p>
            Spec net {{ signed(cot.gold.specNet, 0) }} ({{ signed(cot.gold.specNetChg, 0) }}) · commercials
            {{ signed(cot.gold.commNet, 0) }} · OI {{ n(cot.gold.openInterest) }}
          </p>
          <p class="why">As of {{ cot.gold.date }} · {{ cot.gold.bias === 'buy' ? 'Buy gold' : cot.gold.bias === 'sell' ? 'Sell gold' : 'Neutral' }}</p>
        </article>
        <article class="cot-card">
          <div class="kicker">Crude oil WTI</div>
          <div class="val">{{ cot.oilPrice != null ? cot.oilPrice.toFixed(2) : '—' }}</div>
          <p v-if="cot.oilChangePct != null" :class="cot.oilChangePct >= 0 ? 'pos' : 'neg'">
            {{ signed(cot.oilChangePct) }}%
          </p>
          <p v-if="cot.oil">
            Spec net {{ signed(cot.oil.specNet, 0) }} · commercials {{ signed(cot.oil.commNet, 0) }} · COT
            {{ cot.oil.cotIndex }}
          </p>
        </article>
        <article v-if="cot.insiderWeek" class="cot-card">
          <div class="kicker">InsiderWeek</div>
          <div class="val">{{ cot.insiderWeek.bias }} {{ cot.insiderWeek.chance }}%</div>
          <p class="why">{{ cot.insiderWeek.note }}</p>
        </article>
      </div>
      <p class="why" style="margin-top: 12px">
        {{ cot.note }}
        ·
        <a :href="cot.cftcUrl" target="_blank" rel="noreferrer">CFTC.gov</a>
        ·
        <a :href="cot.tradingsterUrl" target="_blank" rel="noreferrer">Tradingster</a>
        ·
        <a :href="cot.insiderWeekUrl" target="_blank" rel="noreferrer">InsiderWeek</a>
      </p>
    </template>
    <p v-else class="why">Updating CFTC COT, Tradingster, InsiderWeek and WTI…</p>
  </section>
</template>
