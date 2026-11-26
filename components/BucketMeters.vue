<script setup lang="ts">
import type { BucketState } from '~/utils/types'
import { goldClass, signed } from '~/utils/format'

defineProps<{ buckets: BucketState[] }>()

function left(score: number) {
  return `${50 + score / 2}%`
}
</script>

<template>
  <div class="meters">
    <article v-for="b in buckets" :key="b.id" class="meter">
      <h3>{{ b.label }} · {{ Math.round(b.weight * 100) }}%</h3>
      <div class="val" :class="goldClass(b.score)">{{ signed(b.score) }}</div>
      <div class="bar"><i :style="{ left: left(b.score) }" /></div>
    </article>
  </div>
</template>
