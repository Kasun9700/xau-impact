<script setup lang="ts">
import type { DailyBias } from '~/utils/types'
import { signed } from '~/utils/format'

defineProps<{ bias: DailyBias }>()
</script>

<template>
  <section class="daily-strip">
    <div class="daily-strip-copy">
      <div class="kicker">XAUUSD · daily bias</div>
      <div class="daily-strip-row">
        <b class="daily-strip-side" :class="'xau-' + bias.side">
          {{ bias.side === 'sell' ? 'Sell' : 'Buy' }}
        </b>
        <span class="daily-strip-dir">
          {{ bias.strength }} · session {{ bias.direction }}
        </span>
      </div>
      <div class="daily-strip-meta">
        <span>{{ bias.dayLabel }}</span>
        <span>G {{ signed(bias.score) }}</span>
        <span v-if="bias.goldDayPct != null">Gold {{ signed(bias.goldDayPct) }}%</span>
        <span v-if="bias.dxyDayPct != null">DXY {{ signed(bias.dxyDayPct) }}%</span>
        <span v-if="bias.zone">
          Area {{ bias.zone.zoneLow.toFixed(0) }} – {{ bias.zone.zoneHigh.toFixed(0) }}
        </span>
      </div>
    </div>
    <NuxtLink class="btn gold" to="/daily">Open daily bias</NuxtLink>
  </section>
</template>
