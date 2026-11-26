<script setup lang="ts">
import type { DailyZone } from '~/utils/types'
import { signed } from '~/utils/format'

const props = defineProps<{ zone: DailyZone; digits?: number }>()

function px(n: number) {
  const d = props.digits ?? 2
  return n.toLocaleString('en-US', { minimumFractionDigits: d, maximumFractionDigits: d })
}

const scale = computed(() => {
  const z = props.zone
  const vals = [z.current, z.target, z.likely, z.invalidation, z.zoneLow, z.zoneHigh]
  if (z.high != null) vals.push(z.high)
  if (z.low != null) vals.push(z.low)
  const min = Math.min(...vals)
  const max = Math.max(...vals)
  const pad = (max - min) * 0.08 || 8
  return { min: min - pad, max: max + pad }
})

function top(price: number) {
  const { min, max } = scale.value
  return `${((max - price) / (max - min)) * 100}%`
}

function bandStyle() {
  const z = props.zone
  return {
    top: top(z.zoneHigh),
    height: `calc(${top(z.zoneLow)} - ${top(z.zoneHigh)})`
  }
}
</script>

<template>
  <aside class="zone-panel" :class="'xau-' + zone.side">
    <div class="kicker">Possible area</div>
    <h2 style="margin-top: 8px">
      {{ zone.side === 'sell' ? 'Down' : 'Up' }}
      {{ px(zone.zoneLow) }} – {{ px(zone.zoneHigh) }}
    </h2>
    <div class="zone-ladder">
      <div class="zone-track">
        <i class="zone-band" :style="bandStyle()" />
        <span class="zone-mark now" :style="{ top: top(zone.current) }">
          <b>{{ px(zone.current) }}</b>
          <em>Now</em>
        </span>
        <span class="zone-mark likely" :style="{ top: top(zone.likely) }">
          <b>{{ px(zone.likely) }}</b>
          <em>Likely</em>
        </span>
        <span class="zone-mark target" :style="{ top: top(zone.target) }">
          <b>{{ px(zone.target) }}</b>
          <em>Target</em>
        </span>
        <span class="zone-mark inv" :style="{ top: top(zone.invalidation) }">
          <b>{{ px(zone.invalidation) }}</b>
          <em>Invalid</em>
        </span>
        <span v-if="zone.high != null" class="zone-mark sess" :style="{ top: top(zone.high) }">
          <b>{{ px(zone.high) }}</b>
          <em>High</em>
        </span>
        <span v-if="zone.low != null" class="zone-mark sess" :style="{ top: top(zone.low) }">
          <b>{{ px(zone.low) }}</b>
          <em>Low</em>
        </span>
      </div>
    </div>
    <div class="zone-stats">
      <div>
        <span>Move</span>
        <b :class="zone.pct >= 0 ? 'pos' : 'neg'">{{ signed(zone.pct) }}%</b>
      </div>
      <div>
        <span>Likely</span>
        <b>{{ px(zone.likely) }}</b>
      </div>
      <div>
        <span>Stretch</span>
        <b>{{ px(zone.target) }}</b>
      </div>
    </div>
  </aside>
</template>
