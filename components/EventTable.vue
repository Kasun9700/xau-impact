<script setup lang="ts">
import type { Bucket, ScoredEvent } from '~/utils/types'
import {
  currentMonthKey,
  dayHeading,
  fmtNum,
  fmtWhen,
  goldClass,
  monthKey,
  monthLabel,
  shiftMonthKey,
  signed
} from '~/utils/format'
import { fmtPipRange } from '~/utils/news-pips'
import { isHighImpactUsd } from '~/utils/classify'

const props = defineProps<{ events: ScoredEvent[] }>()
const filter = ref<'all' | Bucket>('all')
const ccy = ref('USD')
const selectedMonth = ref(currentMonthKey())
const now = Date.now()

function ccyOf(e: ScoredEvent) {
  return e.currency || e.country || '—'
}

const monthOptions = computed(() => {
  const keys = new Set(props.events.map((e) => monthKey(e.time)))
  keys.add(currentMonthKey())
  keys.add(selectedMonth.value)
  keys.add(shiftMonthKey(selectedMonth.value, -1))
  keys.add(shiftMonthKey(selectedMonth.value, 1))
  return [...keys].sort().map((key) => ({ key, label: monthLabel(key) }))
})

const ccyChips = computed(() => {
  const set = new Set(props.events.map(ccyOf).filter((x) => x && x !== '—'))
  return ['USD']
})

const rows = computed(() => {
  const list = props.events.filter(
    (e) =>
      e.source !== 'gov' &&
      isHighImpactUsd(e.name, e.country, e.currency) &&
      monthKey(e.time) === selectedMonth.value &&
      (filter.value === 'all' ? true : e.bucket === filter.value) &&
      (ccy.value === 'all' ? ccyOf(e) === 'USD' : ccyOf(e) === ccy.value) &&
      !/patriot day|september 11|9\/11/i.test(e.name) &&
      !(ccyOf(e) === 'USD' && /nonfarm|payroll/i.test(e.name) && new Date(e.time).getUTCMonth() === 8 && new Date(e.time).getUTCDate() === 11)
  )
  return [...list].sort((a, b) => +new Date(a.time) - +new Date(b.time))
})

const grouped = computed(() => {
  const groups: Array<{ heading: string; items: ScoredEvent[] }> = []
  for (const e of rows.value) {
    const heading = dayHeading(e.time)
    const last = groups[groups.length - 1]
    if (!last || last.heading !== heading) groups.push({ heading, items: [e] })
    else last.items.push(e)
  }
  return groups
})

const chips: Array<{ id: 'all' | Bucket; label: string }> = [
  { id: 'all', label: 'All' },
  { id: 'rates', label: 'Rates' },
  { id: 'inflation', label: 'Inflation' },
  { id: 'labor', label: 'Labor' },
  { id: 'growth', label: 'Growth' },
  { id: 'unscheduled', label: 'Unscheduled' }
]

function prevMonth() {
  selectedMonth.value = shiftMonthKey(selectedMonth.value, -1)
}
function nextMonth() {
  selectedMonth.value = shiftMonthKey(selectedMonth.value, 1)
}
</script>

<template>
  <div>
    <div class="filters">
      <button
        v-for="c in chips"
        :key="c.id"
        class="chip"
        :class="{ on: filter === c.id }"
        @click="filter = c.id"
      >
        {{ c.label }}
      </button>
    </div>
    <div class="filters">
      <button
        v-for="code in ccyChips"
        :key="code"
        class="chip"
        :class="{ on: ccy === code }"
        @click="ccy = code"
      >
        {{ code === 'all' ? 'All FX' : code }}
      </button>
    </div>
    <div class="month-title">{{ monthLabel(selectedMonth) }} · {{ rows.length }} high-impact USD</div>
    <div class="scroll panel">
      <table>
        <thead>
          <tr>
            <th>Time</th>
            <th>Event</th>
            <th>Prev</th>
            <th>Forecast</th>
            <th>Actual</th>
            <th>Signal</th>
            <th>Pips</th>
            <th>Gold score</th>
          </tr>
        </thead>
        <tbody>
          <template v-for="group in grouped" :key="group.heading">
            <tr class="day-row">
              <td colspan="8">{{ group.heading }}</td>
            </tr>
            <tr
              v-for="e in group.items"
              :key="e.id"
              :class="+new Date(e.time) > now ? 'upcoming' : 'printed'"
            >
              <td class="mono">
                <span class="dot" :class="e.importance" />
                {{ fmtWhen(e.time) }}
              </td>
              <td>
                <div>{{ ccyOf(e) }} · {{ e.name }}</div>
                <div style="color: var(--dim); font-size: 11px; letter-spacing: 0.08em; text-transform: uppercase; margin-top: 3px">
                  {{ e.bucket }}
                </div>
              </td>
              <td class="mono">{{ fmtNum(e.previous) }}</td>
              <td class="mono">{{ fmtNum(e.forecast) }}</td>
              <td class="mono">{{ fmtNum(e.actual) }}</td>
              <td class="mono" :class="e.pairSide === 'sell' ? 'neg' : 'pos'">
                {{ e.pair || '—' }} {{ e.pairSide === 'sell' ? 'Sell' : 'Buy' }}
              </td>
              <td class="mono">{{ fmtPipRange(e.newsMove) }}</td>
              <td class="mono" :class="goldClass(e.goldScore == null ? null : e.goldScore * 40)">
                {{ e.goldScore == null ? '—' : signed(e.goldScore * 40, 0) }}
              </td>
            </tr>
          </template>
          <tr v-if="!rows.length">
            <td colspan="8" class="empty-month">No high-impact USD prints in {{ monthLabel(selectedMonth) }}.</td>
          </tr>
        </tbody>
      </table>
    </div>
    <div class="month-bar">
      <button class="btn" type="button" @click="prevMonth">Previous month</button>
      <select v-model="selectedMonth" class="month-pick" aria-label="Pick month">
        <option v-for="opt in monthOptions" :key="opt.key" :value="opt.key">
          {{ opt.label }}
        </option>
      </select>
      <button class="btn" type="button" @click="nextMonth">Next month</button>
    </div>
  </div>
</template>
