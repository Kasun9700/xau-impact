<script setup lang="ts">
import type { BoardState } from '~/utils/types'

defineProps<{ board: BoardState }>()
</script>

<template>
  <section class="signal-deck">
    <div class="bias-pair">
      <div class="bias-cell">
        <div class="bias-kicker">Path bias</div>
        <div class="bias-value" :class="board.signal.usd">
          {{ board.signal.usd === 'bullish' ? 'Bullish USD' : 'Bearish USD' }}
        </div>
      </div>
      <div class="bias-cell">
        <div class="bias-kicker">XAUUSD signal</div>
        <div class="bias-value" :class="'xau-' + board.signal.xau">
          {{ board.signal.xau === 'sell' ? 'Sell' : 'Buy' }}
        </div>
      </div>
    </div>

    <div class="upcoming-label">High-impact USD · Sri Jayawardenepura (UTC+5:30)</div>
    <div class="event-stack">
      <EventCard v-for="card in board.upcomingCards" :key="card.id" :card="card" />
      <p v-if="!board.upcomingCards.length" class="why">No high-impact events in the next window.</p>
    </div>
  </section>
</template>
