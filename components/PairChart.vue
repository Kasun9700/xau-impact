<script setup lang="ts">
import type { MsnrLevel } from '~/utils/types'

const props = defineProps<{
  pair: string
  digits: number
  candles: Array<{ t: number; o: number; h: number; l: number; c: number }>
  levels?: MsnrLevel[]
  lastPrice?: number | null
}>()

const canvas = ref<HTMLCanvasElement | null>(null)
const wrap = ref<HTMLDivElement | null>(null)

function px(n: number) {
  return n.toLocaleString('en-US', {
    minimumFractionDigits: props.digits,
    maximumFractionDigits: props.digits
  })
}

function draw() {
  const el = canvas.value
  const box = wrap.value
  if (!el || !box) return
  const dpr = Math.min(window.devicePixelRatio || 1, 2)
  const w = Math.max(320, box.clientWidth)
  const h = Math.max(360, box.clientHeight || 480)
  el.width = Math.floor(w * dpr)
  el.height = Math.floor(h * dpr)
  el.style.width = `${w}px`
  el.style.height = `${h}px`
  const ctx = el.getContext('2d')
  if (!ctx) return
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
  ctx.clearRect(0, 0, w, h)
  ctx.fillStyle = '#0b0c10'
  ctx.fillRect(0, 0, w, h)

  const bars = props.candles
  if (!bars.length) {
    ctx.fillStyle = '#8d8678'
    ctx.font = '14px IBM Plex Sans, sans-serif'
    ctx.fillText('Waiting for 15m bars…', 24, h / 2)
    return
  }

  const padL = 12
  const padR = 72
  const padT = 16
  const padB = 28
  let lo = Math.min(...bars.map((b) => b.l))
  let hi = Math.max(...bars.map((b) => b.h))
  for (const lv of (props.levels || []).slice(0, 4)) {
    lo = Math.min(lo, lv.low)
    hi = Math.max(hi, lv.high)
  }
  if (props.lastPrice != null) {
    lo = Math.min(lo, props.lastPrice)
    hi = Math.max(hi, props.lastPrice)
  }
  const span = hi - lo || 1
  lo -= span * 0.04
  hi += span * 0.04
  const y = (p: number) => padT + ((hi - p) / (hi - lo)) * (h - padT - padB)
  const cw = (w - padL - padR) / bars.length

  ctx.strokeStyle = '#1c1f28'
  ctx.lineWidth = 1
  for (let i = 0; i < 5; i++) {
    const p = lo + ((hi - lo) * i) / 4
    const yy = y(p)
    ctx.beginPath()
    ctx.moveTo(padL, yy)
    ctx.lineTo(w - padR, yy)
    ctx.stroke()
    ctx.fillStyle = '#5c574d'
    ctx.font = '11px IBM Plex Mono, monospace'
    ctx.textAlign = 'left'
    ctx.fillText(px(p), w - padR + 8, yy + 4)
  }

  for (const lv of (props.levels || []).slice(0, 5)) {
    ctx.strokeStyle = lv.role === 'support' ? 'rgba(62,224,138,0.45)' : 'rgba(255,91,122,0.45)'
    ctx.setLineDash([4, 4])
    ctx.beginPath()
    ctx.moveTo(padL, y(lv.mid))
    ctx.lineTo(w - padR, y(lv.mid))
    ctx.stroke()
    ctx.setLineDash([])
    ctx.fillStyle = lv.role === 'support' ? '#3ee08a' : '#ff5b7a'
    ctx.font = '10px IBM Plex Sans, sans-serif'
    ctx.textAlign = 'left'
    ctx.fillText(lv.label, padL + 4, y(lv.mid) - 4)
  }

  bars.forEach((b, i) => {
    const x = padL + i * cw + cw * 0.5
    const up = b.c >= b.o
    ctx.strokeStyle = up ? '#3ee08a' : '#ff5b7a'
    ctx.fillStyle = up ? '#3ee08a' : '#ff5b7a'
    ctx.beginPath()
    ctx.moveTo(x, y(b.h))
    ctx.lineTo(x, y(b.l))
    ctx.stroke()
    const top = y(Math.max(b.o, b.c))
    const bot = y(Math.min(b.o, b.c))
    const bh = Math.max(1, bot - top)
    ctx.fillRect(x - Math.max(1, cw * 0.32), top, Math.max(2, cw * 0.64), bh)
  })

  if (props.lastPrice != null) {
    ctx.strokeStyle = '#f1d48a'
    ctx.setLineDash([6, 4])
    ctx.beginPath()
    ctx.moveTo(padL, y(props.lastPrice))
    ctx.lineTo(w - padR, y(props.lastPrice))
    ctx.stroke()
    ctx.setLineDash([])
    ctx.fillStyle = '#f1d48a'
    ctx.font = '11px IBM Plex Mono, monospace'
    ctx.textAlign = 'left'
    ctx.fillText(px(props.lastPrice), w - padR + 8, y(props.lastPrice) + 4)
  }
}

onMounted(() => {
  draw()
  const ro = new ResizeObserver(() => draw())
  if (wrap.value) ro.observe(wrap.value)
  onUnmounted(() => ro.disconnect())
})

watch(() => [props.candles, props.levels, props.lastPrice, props.pair], () => draw(), { deep: true })
</script>

<template>
  <div ref="wrap" class="chart-frame pair-chart">
    <canvas ref="canvas" />
    <a
      class="chart-tv-link"
      :href="`https://www.tradingview.com/chart/?symbol=${encodeURIComponent(pair)}`"
      target="_blank"
      rel="noreferrer"
    >Open in TradingView</a>
  </div>
</template>
