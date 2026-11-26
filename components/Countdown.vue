<script setup lang="ts">
const props = defineProps<{ iso: string }>()
const label = ref('—')

function tick() {
  const ms = new Date(props.iso).getTime() - Date.now()
  if (ms <= 0) {
    label.value = 'printing window'
    return
  }
  const s = Math.floor(ms / 1000)
  const d = Math.floor(s / 86400)
  const h = Math.floor((s % 86400) / 3600)
  const m = Math.floor((s % 3600) / 60)
  const sec = s % 60
  const pad = (n: number) => String(n).padStart(2, '0')
  label.value = d > 0 ? `${d}d ${pad(h)}:${pad(m)}:${pad(sec)}` : `${pad(h)}:${pad(m)}:${pad(sec)}`
}

let timer: ReturnType<typeof setInterval> | undefined
onMounted(() => {
  tick()
  timer = setInterval(tick, 1000)
})
onUnmounted(() => clearInterval(timer))
watch(() => props.iso, tick)
</script>

<template>
  <span class="mono">{{ label }}</span>
</template>
