<script setup lang="ts">
const props = defineProps<{ symbol?: string }>()

const src = computed(() => {
  const sym = encodeURIComponent(props.symbol || 'OANDA:XAUUSD')
  return (
    `https://www.tradingview.com/widgetembed/?symbol=${sym}` +
    '&interval=15' +
    '&theme=dark' +
    '&style=1' +
    '&timezone=Asia%2FColombo' +
    '&locale=en' +
    '&hideideas=1' +
    '&hidesidetoolbar=1' +
    '&hidetoptoolbar=0' +
    '&symboledit=0' +
    '&saveimage=0' +
    '&withdateranges=1' +
    '&hidevolume=1' +
    '&hide_legend=0' +
    '&backgroundColor=080807' +
    '&gridColor=2c281f'
  )
})
</script>

<template>
  <div class="chart-frame">
    <ClientOnly>
      <iframe
        :key="props.symbol || 'OANDA:XAUUSD'"
        :title="(props.symbol || 'XAUUSD') + ' live chart'"
        :src="src"
        allowtransparency="true"
        frameborder="0"
        scrolling="no"
        allowfullscreen
      />
      <template #fallback>
        <div class="chart-fallback">Loading live chart…</div>
      </template>
    </ClientOnly>
  </div>
</template>
