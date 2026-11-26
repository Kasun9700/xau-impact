<script setup lang="ts">
import type { MtfBook } from '~/utils/types'

defineProps<{ mtf?: MtfBook | null; compact?: boolean }>()

function px(n: number) {
  return n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
}
</script>

<template>
  <section v-if="mtf?.frames?.length" class="mtf-strip" :class="{ compact }">
    <div class="mtf-kicker">
      Charts 1M · 1W · 1D · 4H · 1H · 15m · 5m
      <b :class="mtf.aligned === 'mixed' ? 'xau-wait' : 'xau-' + mtf.aligned">
        {{ mtf.aligned === 'sell' ? 'Sell' : mtf.aligned === 'buy' ? 'Buy' : 'Mixed' }}
        {{ mtf.sell }}/{{ mtf.frames.length }} Sell · {{ mtf.buy }}/{{ mtf.frames.length }} Buy
      </b>
    </div>
    <div class="mtf-grid">
      <div v-for="f in mtf.frames" :key="f.tf" class="mtf-cell" :class="'xau-' + f.side">
        <span>{{ f.tf }}</span>
        <b>{{ f.side === 'sell' ? 'Sell' : 'Buy' }}</b>
        <em>{{ px(f.high) }}</em>
        <em>{{ px(f.low) }}</em>
        <i>{{ f.where }} {{ f.pct }}%</i>
      </div>
    </div>
  </section>
</template>
