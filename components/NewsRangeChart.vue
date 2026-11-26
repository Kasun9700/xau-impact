<script setup lang="ts">
import type { ChartTf, MtfBook, XauSignal } from '~/utils/types'

const props = defineProps<{
  spot: number
  side: XauSignal
  pending?: boolean
  dollarsLow: number
  dollarsHigh: number
  mtf?: MtfBook | null
}>()

const canvas = ref<HTMLCanvasElement | null>(null)
const wrap = ref<HTMLDivElement | null>(null)

const TF_ORDER: ChartTf[] = ['5m', '15m', '1H', '4H', '1D', '1W', '1M']

function px(n: number) {
  return n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
}

function draw() {
  const el = canvas.value
  const box = wrap.value
  if (!el || !box || !props.spot) return
  const dpr = Math.min(window.devicePixelRatio || 1, 2)
  const w = Math.max(280, box.clientWidth)
  const h = Math.max(280, box.clientHeight || 320)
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

  const spot = props.spot
  const up = Math.max(props.dollarsHigh || 0, props.dollarsLow || 0, 8)
  const upNear = Math.max(props.dollarsLow || 0, up * 0.45)
  const reach = Math.max(up * 2.6, 140)
  const reachFar = Math.max(up * 4.2, 260)

  type Line = { price: number; label: string; color: string }
  const lines: Line[] = []
  const prices = [spot, spot + up, spot - up]
  for (const tf of TF_ORDER) {
    const frame = props.mtf?.frames.find((f) => f.tf === tf)
    if (!frame) continue
    const limit = tf === '1W' || tf === '1M' || tf === '1D' ? reachFar : reach
    if (Math.abs(frame.high - spot) <= limit) {
      prices.push(frame.high)
      lines.push({ price: frame.high, label: `${tf} high`, color: '#ff8fa3' })
    }
    if (Math.abs(frame.low - spot) <= limit) {
      prices.push(frame.low)
      lines.push({ price: frame.low, label: `${tf} low`, color: '#7dffa8' })
    }
  }

  let lo = Math.min(...prices)
  let hi = Math.max(...prices)
  const span0 = hi - lo || 1
  lo -= span0 * 0.06
  hi += span0 * 0.06

  const padL = 14
  const padR = 132
  const padT = 18
  const padB = 16
  const yOf = (p: number) => padT + ((hi - p) / (hi - lo)) * (h - padT - padB)
  const plotR = w - padR

  const sellTop = yOf(spot)
  const sellBot = yOf(Math.max(lo, spot - up))
  const sellIn = yOf(Math.max(lo, spot - upNear))
  const buyBot = yOf(spot)
  const buyTop = yOf(Math.min(hi, spot + up))
  const buyIn = yOf(Math.min(hi, spot + upNear))
  const showSell = props.pending || props.side === 'sell'
  const showBuy = props.pending || props.side === 'buy'
  const sellA = props.side === 'sell' || props.pending ? 0.22 : 0.08
  const buyA = props.side === 'buy' || props.pending ? 0.2 : 0.08

  if (showSell) {
    ctx.fillStyle = `rgba(255,91,122,${sellA})`
    ctx.fillRect(padL, sellTop, plotR - padL, Math.max(2, sellBot - sellTop))
    ctx.fillStyle = `rgba(255,91,122,${sellA + 0.12})`
    ctx.fillRect(padL, sellTop, plotR - padL, Math.max(2, sellIn - sellTop))
  }
  if (showBuy) {
    ctx.fillStyle = `rgba(62,224,138,${buyA})`
    ctx.fillRect(padL, buyTop, plotR - padL, Math.max(2, buyBot - buyTop))
    ctx.fillStyle = `rgba(62,224,138,${buyA + 0.1})`
    ctx.fillRect(padL, buyIn, plotR - padL, Math.max(2, buyBot - buyIn))
  }

  ctx.strokeStyle = '#1c1f28'
  ctx.lineWidth = 1
  for (let i = 0; i < 5; i++) {
    const p = lo + ((hi - lo) * i) / 4
    const yy = yOf(p)
    ctx.beginPath()
    ctx.moveTo(padL, yy)
    ctx.lineTo(plotR, yy)
    ctx.stroke()
  }

  const drawn: number[] = []
  const sorted = [...lines].sort((a, b) => b.price - a.price)
  ctx.font = '11px IBM Plex Sans, sans-serif'
  ctx.textAlign = 'left'
  for (const line of sorted) {
    const yy = yOf(line.price)
    if (drawn.some((p) => Math.abs(p - yy) < 13)) continue
    drawn.push(yy)
    ctx.strokeStyle = line.color
    ctx.globalAlpha = 0.55
    ctx.setLineDash([3, 4])
    ctx.beginPath()
    ctx.moveTo(padL, yy)
    ctx.lineTo(plotR, yy)
    ctx.stroke()
    ctx.setLineDash([])
    ctx.globalAlpha = 1
    ctx.fillStyle = line.color
    ctx.fillText(`${line.label}  ${px(line.price)}`, plotR + 8, yy + 4)
  }

  const nowY = yOf(spot)
  ctx.strokeStyle = '#f1d48a'
  ctx.lineWidth = 1.5
  ctx.setLineDash([])
  ctx.beginPath()
  ctx.moveTo(padL, nowY)
  ctx.lineTo(plotR, nowY)
  ctx.stroke()
  ctx.fillStyle = '#f1d48a'
  ctx.font = '12px IBM Plex Mono, monospace'
  ctx.fillText(`now ${px(spot)}`, plotR + 8, nowY + 4)

  ctx.font = '11px IBM Plex Sans, sans-serif'
  if (showSell) {
    ctx.fillStyle = '#ff5b7a'
    ctx.fillText(`Sell ${px(spot - upNear)}–${px(spot - up)}`, padL + 8, Math.min(h - 8, sellBot - 6))
  }
  if (showBuy) {
    ctx.fillStyle = '#3ee08a'
    ctx.fillText(`Buy ${px(spot + upNear)}–${px(spot + up)}`, padL + 8, Math.max(16, buyTop + 14))
  }
}

onMounted(() => {
  draw()
  const ro = new ResizeObserver(() => draw())
  if (wrap.value) ro.observe(wrap.value)
  onUnmounted(() => ro.disconnect())
})

watch(
  () => [props.spot, props.side, props.pending, props.dollarsLow, props.dollarsHigh, props.mtf?.note],
  () => draw()
)
</script>

<template>
  <div ref="wrap" class="news-range">
    <canvas ref="canvas" />
  </div>
</template>
