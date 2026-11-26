import { createEventStream } from 'h3'

export default defineEventHandler(async (event) => {
  setHeader(event, 'Cache-Control', 'no-store')
  await getFreshBoard()
  const stream = createEventStream(event)
  let last = ''

  const tick = async () => {
    const state = getBoard()
    const q = state.markets.quotes || {}
    const stamp = `${q.xauusd?.price}|${q.eurusd?.price}|${q.gbpusd?.price}|${q.btcusd?.price}|${state.pairBias?.xauusd?.trade?.score}|${state.pairBias?.btcusd?.trade?.state}|${state.govNews?.[0]?.id}|${state.govNews?.length}|${state.asOf}`
    if (stamp !== last) {
      last = stamp
      await stream.push(JSON.stringify(state))
    } else {
      await stream.push(JSON.stringify({ heartbeat: true, asOf: state.asOf }))
    }
  }

  const interval = setInterval(() => {
    void tick()
  }, 3000)

  const refresh = setInterval(() => {
    void refreshBoard()
  }, 20_000)

  const tape = setInterval(() => {
    void refreshTape()
  }, 3000)

  stream.onClosed(() => {
    clearInterval(interval)
    clearInterval(refresh)
    clearInterval(tape)
  })

  void tick()
  return stream.send()
})
