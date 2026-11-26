<script setup lang="ts">
import type { GovNewsItem } from '~/utils/types'
import { fmtWhen } from '~/utils/format'

defineProps<{ items: GovNewsItem[] }>()

function toneLabel(t: number) {
  if (t >= 0.25) return 'risk'
  if (t <= -0.25) return 'hawk'
  return 'neutral'
}
</script>

<template>
  <section class="panel pad" style="margin: 18px 0 28px">
    <div class="kicker">US government news · live</div>
    <h2 style="margin: 8px 0 12px">Fed · Treasury · BLS · BEA · White House</h2>
    <ul v-if="items?.length" class="gov-list">
      <li v-for="n in items.filter((x) => !/patriot day|september 11|9\/11|sept\.?\s*11/i.test(x.title)).slice(0, 18)" :key="n.id">
        <span class="gov-src">{{ n.source }}</span>
        <span class="gov-tone" :class="toneLabel(n.tone)">{{ toneLabel(n.tone) }}</span>
        <a :href="n.link || '#'" target="_blank" rel="noreferrer">{{ n.title }}</a>
        <em>{{ fmtWhen(n.time) }}</em>
      </li>
    </ul>
    <p v-else class="why" style="margin-top: 8px">Updating Fed, White House, BLS, BEA and Treasury feeds…</p>
  </section>
</template>
