<script setup lang="ts">
import type { ClosedSetup } from '~/utils/types'
import { fmtClock, fmtMonth } from '~/utils/format'

const props = defineProps<{ row: ClosedSetup; digits?: number }>()

function px(n: number | null | undefined) {
  if (n == null) return '—'
  const d = props.digits ?? 2
  return n.toLocaleString('en-US', { minimumFractionDigits: d, maximumFractionDigits: d })
}

const success = computed(() => props.row.outcome === 'profit')
const hitLabel = computed(() => {
  if (props.row.status === 'sl') return `SL ${px(props.row.sl)}`
  if (props.row.status === 'tp2') return `TP2 ${px(props.row.tp2)}`
  return `TP1 ${px(props.row.tp1)}`
})
</script>

<template>
  <article class="result-card" :class="success ? 'is-success' : 'is-fail'">
    <header class="result-head">
      <div>
        <div class="kicker">{{ row.pair }} · {{ success ? 'success' : 'failed' }}</div>
        <div class="fill-side" :class="'xau-' + row.side">
          {{ row.side === 'sell' ? 'Sell' : 'Buy' }}
        </div>
        <div class="fill-meta">
          {{ fmtMonth(row.hitAt) }} {{ fmtClock(row.hitAt) }} Sri Jayawardenepura
          · hit {{ hitLabel }}
        </div>
      </div>
      <span class="tag xau" :class="success ? 'xau-buy' : 'xau-sell'">
        {{ success ? 'Success' : 'Failed' }}
      </span>
    </header>
    <div class="fill-levels">
      <div>
        <span>Limit {{ row.entryLabel }}</span>
        <b>{{ px(row.entry) }}</b>
      </div>
      <div>
        <span>SL</span>
        <b class="neg">{{ px(row.sl) }}</b>
      </div>
      <div>
        <span>TP1 {{ row.tp1Label }}</span>
        <b class="pos">{{ px(row.tp1) }}</b>
        <em v-if="row.rr1 != null">{{ row.rr1 }}R</em>
      </div>
      <div>
        <span>TP2 {{ row.tp2Label }}</span>
        <b class="pos">{{ px(row.tp2) }}</b>
        <em v-if="row.rr2 != null">{{ row.rr2 }}R</em>
      </div>
    </div>
  </article>
</template>
