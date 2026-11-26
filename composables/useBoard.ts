import type { BoardState } from '~/utils/types'

function boardUrls() {
  const base = (useRuntimeConfig().app.baseURL || '/').replace(/\/?$/, '/')
  const prefixed = [`${base}api/state`, `${base}state.json`]
  if (base === '/') return prefixed
  if (import.meta.server) return ['/api/state', '/state.json', ...prefixed]
  return prefixed
}

async function loadBoard() {
  const urls = boardUrls()
  let last: unknown
  for (const url of urls) {
    try {
      const stamp = url.includes('state.json') ? `?t=${Date.now()}` : ''
      return await $fetch<BoardState>(`${url}${stamp}`)
    } catch (err) {
      last = err
    }
  }
  throw last
}

export function useBoard() {
  const { data: state, refresh } = useAsyncData('board', () => loadBoard())
  const connected = useState('board-connected', () => false)
  let source: EventSource | null = null
  let pollTimer: ReturnType<typeof setTimeout> | null = null
  let stopped = false
  let staticHost = false

  function pollDelay() {
    return staticHost ? 20_000 : 4000
  }

  async function poll() {
    if (stopped) return
    try {
      await refresh()
      connected.value = true
    } catch {
      if (!source || source.readyState !== EventSource.OPEN) connected.value = false
    }
    if (!stopped) pollTimer = setTimeout(() => void poll(), pollDelay())
  }

  function connect() {
    if (!import.meta.client) return
    stopped = false
    source?.close()
    if (pollTimer) clearTimeout(pollTimer)

    const api = boardUrls()[0]
    source = new EventSource(api.replace(/api\/state$/, 'api/stream'))
    source.onopen = () => {
      connected.value = true
      staticHost = false
    }
    source.onmessage = (ev) => {
      try {
        const data = JSON.parse(ev.data)
        if (data?.heartbeat) {
          if (state.value) state.value = { ...state.value, asOf: data.asOf }
          return
        }
        if (data?.buckets) {
          state.value = data
          connected.value = true
        }
      } catch {
        /* ignore malformed ticks */
      }
    }
    source.onerror = () => {
      staticHost = true
      source?.close()
      source = null
    }

    void poll()
  }

  onUnmounted(() => {
    stopped = true
    source?.close()
    if (pollTimer) clearTimeout(pollTimer)
  })

  return { state, connected, connect }
}
