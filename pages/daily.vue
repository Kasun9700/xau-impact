<script setup lang="ts">
import { PAIR_SPECS } from '~/utils/instruments'
import type { ClosedSetup, DailyBias } from '~/utils/types'

useHead({ title: 'Trades · XAU Impact' })
const { state, connected, connect } = useBoard()

onMounted(() => connect())

const spec = PAIR_SPECS[0]
const bias = computed<DailyBias | null>(
  () => state.value?.pairBias?.xauusd || state.value?.dailyBias || null
)
const nowPx = computed(() => bias.value?.goldPrice ?? state.value?.markets?.gold?.price ?? null)
const closed = computed<ClosedSetup[]>(() => state.value?.closedSetups || bias.value?.closedSetups || [])
const success = computed(() => closed.value.filter((r) => r.outcome === 'profit'))
const failed = computed(() => closed.value.filter((r) => r.outcome === 'loss'))
</script>

<template>
  <div class="wrap">
    <AppNav />
    <div class="live-head">
      <div>
        <div class="kicker">XAUUSD · one limit</div>
        <h1 style="font-size: 42px; margin: 6px 0 0">Trade setups</h1>
      </div>
      <div class="status">
        <i :class="{ off: !connected }" />
        {{ connected ? 'live' : 'reconnecting' }}
        <span v-if="nowPx != null">
          · now
          {{
            nowPx.toLocaleString('en-US', {
              minimumFractionDigits: spec.digits,
              maximumFractionDigits: spec.digits
            })
          }}
        </span>
      </div>
    </div>

    <template v-if="state">
      <div class="upcoming-label">Limit setup · entry/SL/TP frozen until success or failed</div>
      <div class="setup-stack">
        <TradeFillCard :spec="spec" :bias="bias" />
      </div>

      <div class="upcoming-label">Success setups</div>
      <div v-if="success.length" class="setup-stack">
        <SetupResultCard v-for="row in success" :key="row.id" :row="row" :digits="spec.digits" />
      </div>
      <p v-else class="why" style="margin: 0 0 22px">No success setups yet.</p>

      <div class="upcoming-label">Failed setups</div>
      <div v-if="failed.length" class="setup-stack">
        <SetupResultCard v-for="row in failed" :key="row.id" :row="row" :digits="spec.digits" />
      </div>
      <p v-else class="why" style="margin: 0 0 22px">No failed setups yet.</p>
    </template>
    <p v-else class="why">Loading live setups…</p>
  </div>
</template>
