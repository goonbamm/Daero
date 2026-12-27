// One low-priority generation per utterance. The returned stream is kept
// unread until exact confirmation. Every byte still goes through the same
// program validation and amount checks as a fresh request.
const ending =
  /[.!?。！？]$|(?:싶어|싶은데|싶어요|궁금해|궁금해요|줘|주세요|줄래|있을까|볼까|해야돼|어떡해|모르겠어|헷갈려|어려워|될까|필요해|필요해요|해야해)$/u

export function plausibleEnding(raw) {
  if (typeof raw !== 'string' || raw.length > 256) return false
  const text = raw.trim().normalize('NFC')
  return text.length >= 10 && !/[\p{Cc}\p{Zl}\p{Zp}]/u.test(raw) && ending.test(text)
}

export function aheadOfFinal({
  allowed,
  begin,
  delay = 380,
  now = () => performance.now(),
  schedule = setTimeout,
  clear = clearTimeout,
}) {
  let timer,
    current,
    closed = false,
    sent = false
  const normalize = (s) => s.trim().normalize('NFC')
  function drop() {
    clear(timer)
    current?.controller?.abort()
    current = undefined
  }
  function cancel() {
    closed = true
    drop()
  }
  function eligible(text) {
    try {
      return Boolean(allowed(text))
    } catch {
      return false
    }
  }
  function observe(raw) {
    if (closed) return
    if (!plausibleEnding(raw)) return drop()
    const text = normalize(raw)
    if (current?.text === text) return
    drop()
    if (sent) return
    const item = { text }
    current = item
    timer = schedule(() => {
      if (closed || item !== current || !eligible(item.text)) return
      sent = true
      item.controller = new AbortController()
      item.started = now()
      try {
        item.response = Promise.resolve(begin(item.text, item.controller.signal))
          .catch(() => null)
          .then((res) => {
            if (current === item && !res?.ok) drop()
            return res
          })
      } catch {
        drop()
      }
    }, delay)
  }
  function take(raw) {
    if (
      !closed &&
      current?.response &&
      plausibleEnding(raw) &&
      normalize(raw) === current.text &&
      eligible(current.text)
    ) {
      const claim = current
      current = undefined
      closed = true
      return claim
    }
    cancel()
    return null
  }
  return Object.freeze({ observe, take, cancel })
}

// The final transcript can arrive while the speculative request is still
// waiting for HTTP headers. Retry once on transport failure before the first
// byte. After a byte has arrived, never splice two different program streams.
// A worker error packet is a real response, not a transport failure.
export async function* confirmedChunks(claim, signal, open, reused) {
  let consumed = false
  if (claim) {
    try {
      const response = await claim.response
      if (response?.ok && response.body) {
        for await (const chunk of response.body) {
          if (!chunk.byteLength) continue
          signal.throwIfAborted()
          if (!consumed) reused()
          consumed = true
          yield chunk
        }
      }
    } catch (error) {
      if (consumed || signal.aborted) throw error
    }
    if (consumed) return
  }
  signal.throwIfAborted()
  const response = await open()
  if (!response?.ok || !response.body) throw new Error('Generation failed')
  yield* response.body
}
