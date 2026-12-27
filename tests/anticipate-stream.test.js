import { test } from 'node:test'
import assert from 'node:assert/strict'
import { setTimeout as after } from 'node:timers/promises'
import { aheadOfFinal, confirmedChunks } from '../public/anticipate-stream.js'

const phrase = '내가 정한 열두 가지 무늬를 비교해 볼까?'
function setup() {
  const calls = []
  let enabled = true
  const gate = aheadOfFinal({
    delay: 0,
    now: () => 20,
    allowed: () => enabled,
    begin(text, signal) {
      calls.push({ text, signal })
      return Promise.resolve({ ok: true })
    },
  })
  return {
    gate,
    calls,
    disable: () => {
      enabled = false
    },
  }
}

test('one response is portable only to its exact final transcript', async () => {
  const { gate, calls } = setup()
  gate.observe(phrase)
  gate.observe(' ' + phrase)
  await after(0)
  assert.equal(calls.length, 1)
  const job = gate.take(phrase.normalize('NFD'))
  assert.equal(job.started, 20)
  assert.equal(job.text, phrase)
  assert.ok((await job.response).ok)
  gate.cancel()
  assert.equal(gate.take(phrase), null)
  assert.ok(!calls[0].signal.aborted)
  job.controller.abort()
  assert.ok(calls[0].signal.aborted)
})

test('a revision, new quantity or later user edit cannot adopt a stale draft', async () => {
  for (const final of [
    phrase.replace('열두', '열한'),
    phrase.slice(0, -1),
    phrase.replace('비교', '추가'),
  ]) {
    const { gate, calls } = setup()
    gate.observe(phrase)
    await after(0)
    assert.equal(gate.take(final), null)
    assert.ok(calls[0].signal.aborted)
  }
  const { gate, calls, disable } = setup()
  gate.observe(phrase)
  await after(0)
  disable()
  assert.equal(gate.take(phrase), null)
  assert.ok(calls[0].signal.aborted)
})

test('at most one attempt, with no traffic for an early final, fragments or disabled use', async () => {
  const { gate, calls } = setup()
  for (const invalid of [
    null,
    '',
    'short',
    'x'.repeat(256) + '.',
    'continuing here',
    '가\n나다라마바아자카타파하?',
  ]) {
    gate.observe(invalid)
    await after(0)
  }
  assert.equal(calls.length, 0)
  gate.observe(phrase)
  await after(0)
  gate.observe(phrase.replace('무늬', '구슬'))
  await after(0)
  assert.equal(calls.length, 1)
  assert.ok(calls[0].signal.aborted)
  assert.equal(gate.take(phrase), null)

  for (const action of ['cancel', 'take', 'disable']) {
    const f = setup()
    f.gate.observe(phrase)
    if (action === 'cancel') f.gate.cancel()
    if (action === 'take') assert.equal(f.gate.take(phrase), null)
    if (action === 'disable') f.disable()
    await after(0)
    assert.equal(f.calls.length, 0)
  }
})

test('20,000 deterministic correction, cancellation and timeout schedules leave no stale jobs', () => {
  const turns = 20000
  let seed = 526176,
    step = () => (seed = (1664525 * seed + 1013904223) >>> 0) / 2 ** 32
  let t = 0,
    seq = 1,
    queue = new Map()
  const move = (until) => {
    for (const [k, [at, f]] of queue)
      if (at <= until) {
        t = at
        queue.delete(k)
        f()
      }
    t = until
  }

  const phrases = [
    '가지고 싶은 색종이가 19장인데',
    '몇 번 접으면 될까?',
    '색종이 19장을 몇 번 접어야 할까?',
    '색종이 91장을 몇 번 접어야 할까?',
    '색종이 19장을 몇 번 접어야 할까.',
    '다른 요청은 얼마나 길까?',
    '',
  ]
  let invalid = 0,
    sent = 0,
    claimed = 0,
    cancelled = 0,
    saved = 0
  for (let i = 0; i < turns; i++) {
    let alive = true,
      calls = [],
      allowed = true,
      final = ''
    const reader = aheadOfFinal({
      schedule(f, ms) {
        const key = seq++
        queue.set(key, [t + ms, f])
        return key
      },
      clear: (id) => queue.delete(id),
      now: () => t,
      allowed: () => allowed,
      begin: (s, signal) => {
        if (!allowed || !alive || calls.length) invalid++
        calls.push([s, signal])
        sent++
        return s
      },
    })
    for (let n = 0; n < 2 + Math.floor(step() * 9); n++) {
      let txt = phrases[Math.floor(step() * phrases.length)]
      if (step() < 0.13) allowed = false
      reader.observe(txt)
      move(t + Math.floor(step() * 800))
      if (step() < 0.1) {
        reader.cancel()
        alive = false
      }
      if (step() < 0.7) final = txt
    }
    const candidate = reader.take(final)
    reader.cancel()
    move(t + 2000)
    if (candidate) {
      if (
        !alive ||
        !allowed ||
        candidate.text !== final ||
        calls.length !== 1 ||
        calls[0][1].aborted
      )
        throw Error('bad take')
      claimed++
    } else if (calls.length) {
      if (!calls[0][1].aborted) throw Error('leaked stream')
      cancelled++
    } else saved++
    if (queue.size) throw Error('orphaned timers')
  }

  assert.equal(invalid, 0)
  assert.equal(sent, claimed + cancelled)
  assert.equal(saved + sent, turns)
  assert.ok(claimed > 0 && cancelled > 0 && saved > 0)
})

test('a failed preflight cannot suppress a normal generation after confirmation', async () => {
  for (const begin of [
    () => Promise.reject(Error('transport')),
    () => ({ ok: false, status: 409 }),
    () => {
      throw Error('permission')
    },
  ]) {
    const gate = aheadOfFinal({ allowed: () => true, begin, delay: 0, now: () => 1 })
    gate.observe(phrase)
    await after(0)
    assert.equal(gate.take(phrase), null)
  }
})

test('a claim still waiting for a header can fail before the first byte', async () => {
  for (const failed of [
    null,
    { ok: false, status: 409 },
    { ok: true, body: [] },
    {
      ok: true,
      body: {
        async *[Symbol.asyncIterator]() {
          throw Error('disconnect')
        },
      },
    },
  ]) {
    const controller = new AbortController()
    let opens = 0
    const chunks = confirmedChunks(
      { response: Promise.resolve(failed) },
      controller.signal,
      () => {
        opens++
        return { ok: true, body: [new Uint8Array([7])] }
      },
      () => {
        throw Error('unexpected reuse')
      }
    )
    let sum = 0
    for await (const chunk of chunks) sum += chunk[0]
    assert.equal(sum, 7)
    assert.equal(opens, 1)
  }
})

test('cancellation, a damaged stream and an accepted claim cannot start a second generation', async () => {
  for (const mode of ['abort', 'broken', 'ok']) {
    const controller = new AbortController()
    let opens = 0,
      adoptions = 0,
      lines = 0,
      failed = false
    const claim = {
      response:
        mode === 'abort'
          ? null
          : {
              ok: true,
              body: {
                async *[Symbol.asyncIterator]() {
                  yield new Uint8Array([])
                  yield new Uint8Array([1])
                  if (mode === 'broken') throw Error('tail missing')
                  yield new Uint8Array([2])
                },
              },
            },
    }
    const chunks = confirmedChunks(
      claim,
      controller.signal,
      () => {
        opens++
      },
      () => {
        adoptions++
      }
    )
    if (mode === 'abort') controller.abort()
    try {
      for await (const chunk of chunks) lines += chunk[0]
    } catch {
      failed = true
    }
    assert.equal(opens, 0)
    assert.equal(failed, mode !== 'ok')
    assert.equal(lines, mode === 'ok' ? 3 : mode === 'broken' ? 1 : 0)
    assert.equal(adoptions, mode === 'abort' ? 0 : 1)
  }
})
