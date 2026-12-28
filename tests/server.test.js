import test from 'node:test'
import assert from 'node:assert/strict'
import { once } from 'node:events'
import { createApp } from '../server.js'
import { valid } from '../public/schema.js'

test('rejects unsafe or unbounded specs and duplicate types', () => {
  assert.equal(valid([]), true)
  for (const value of [
    null,
    {},
    [null],
    [{ type: 'notes', html: 'unsafe' }],
    [{ type: 'notes' }, { type: 'notes' }],
    [{ type: 'script' }],
    [{ type: 'timer', seconds: 6000, rest: 1 }],
    [{ type: 'counter', goal: 0 }],
    [{ type: 'checklist', items: [''] }],
    [{ type: 'split', amount: 0.5, people: 1 }],
    [{ type: 'tracker', title: 'log', fields: [{ label: 'url', kind: 'url' }] }],
  ])
    assert.equal(valid(value), false)
})

async function start(t, options) {
  const server = createApp(options).listen(0, '127.0.0.1')
  await once(server, 'listening')
  t.after(() => {
    server.close()
    server.closeAllConnections()
  })
  const origin = 'http://127.0.0.1:' + server.address().port
  const post = (body, source = origin) =>
    fetch(origin + '/generate', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: source },
      body: JSON.stringify(body),
    })
  return { origin, post }
}

const body = { text: '메모장', previous: [] }
test('no model requests in default mode and no access to server sources', async (t) => {
  const { origin, post } = await start(t, { ai: false })
  assert.equal((await post(body)).status, 403)
  assert.equal((await fetch(origin + '/server.js')).status, 404)
  assert.equal((await fetch(origin + '/model.js')).status, 404)
  assert.match(await (await fetch(origin)).text(), /<title>Daero · 말하는 대로 만드는 앱<\/title>/)
})

test('model gateway accepts only same-origin bounded requests and streams allowed data', async (t) => {
  const { post } = await start(t, {
    ai: true,
    async *generator() {
      yield { type: 'notes' }
    },
  })
  assert.equal((await post(body, 'http://elsewhere.invalid')).status, 403)
  assert.equal((await post({ ...body, previous: [{ type: 'script' }] })).status, 400)
  assert.equal((await post({ ...body, text: 'a'.repeat(33000) })).status, 413)
  assert.equal(await (await post(body)).text(), '{"spec":{"type":"notes"}}\n{"done":true}\n')
})

test('failed generation never commits a partial result', async (t) => {
  const { post } = await start(t, {
    ai: true,
    async *generator() {
      yield { type: 'notes' }
      yield { type: 'timer', seconds: -1, rest: 60 }
    },
  })
  assert.equal(await (await post(body)).text(), '{"spec":{"type":"notes"}}\n{"error":true}\n')
})

test('a resident worker gets complete validated requests and publishes growing programs only', async (t) => {
  const first = { type: 'program', source: 'app K\nnum w = 3' }
  const second = { type: 'program', source: first.source + '\nbutton Run => w+=8' }
  const calls = []
  const { origin, post } = await start(t, {
    ai: false,
    worker: {
      async *generate(args) {
        calls.push(args)
        yield first
        yield args.text === 'broken' ? { type: 'program', source: 'app Z\nnum k = 2' } : second
      },
    },
  })
  assert.deepEqual(await (await fetch(origin + '/config')).json(), { ai: true, worker: true })
  assert.equal((await post({ ...body, mode: 'code' })).status, 400)
  assert.equal(
    (await post({ ...body, previous: [{ type: 'program', source: 'throw 8' }] })).status,
    400
  )
  assert.equal((await post(body, 'https://another.invalid')).status, 403)
  assert.equal(calls.length, 0)
  const stream = (await (await post({ ...body, mode: 'program' })).text())
    .trim()
    .split('\n')
    .map(JSON.parse)
  assert.deepEqual(stream, [{ spec: first }, { spec: second }, { done: true }])
  assert.equal(calls[0].mode, 'program')
  const rejected = (await (await post({ ...body, text: 'broken' })).text())
    .trim()
    .split('\n')
    .map(JSON.parse)
  assert.deepEqual(rejected, [{ spec: first }, { error: true }])
})
test('an approved HTTPS origin for a worker must match the host and request origin', async (t) => {
  const { post } = await start(t, {
    worker: {
      async *generate() {
        yield { type: 'notes' }
      },
    },
    origin: 'https://preview.example',
  })
  assert.equal((await post(body, 'https://preview.example')).status, 403)
})

test('preparing a spoken prefix requires a local model and an exact origin', async (t) => {
  const submissions = []
  const { origin, post } = await start(t, {
    worker: {
      async prepare(text) {
        submissions.push(text)
        return true
      },
      async *generate(args) {
        submissions.push(args.reuse)
        yield { type: 'program', source: 'app A\nnum n = 1' }
      },
    },
  })
  const prime = (url, body, source = url) =>
    fetch(url + '/prepare', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: source },
      body: JSON.stringify(body),
    })
  const input = { text: 'a phrase from an utterance' }
  assert.equal((await prime(origin, input, 'https://elsewhere.invalid')).status, 403)
  assert.equal((await prime(origin, { ...input, previous: [] })).status, 400)
  assert.equal((await prime(origin, { text: 'a'.repeat(257) })).status, 400)
  assert.equal((await post({ ...body, reuse: 'yes' })).status, 400)
  const provider = await start(t, { ai: true })
  assert.equal((await prime(provider.origin, input)).status, 403)
  assert.equal((await provider.post({ ...body, reuse: true })).status, 400)
  assert.deepEqual(submissions, [])
  assert.deepEqual(await (await fetch(origin + '/config')).json(), {
    ai: true,
    worker: true,
    prefill: true,
  })
  assert.equal((await prime(origin, input)).status, 204)
  assert.equal((await post({ ...body, reuse: true })).status, 200)
  assert.deepEqual(submissions, [input.text, true])
})

test('voice assets and the same-origin speech option are gated on a live worker', async (t) => {
  const local = await start(t, { ai: false })
  assert.equal((await fetch(local.origin + '/local.js')).status, 404)
  assert.equal((await fetch(local.origin + '/pcm.js')).status, 404)
  const voice = { port: 1, language: 'ko', refine: true, close() {} }
  const { origin } = await start(t, { ai: false, voice })
  const config = await fetch(origin + '/config')
  assert.deepEqual(await config.json(), { ai: false, speech: { language: 'ko', refine: true } })
  assert.ok(config.headers.get('content-security-policy').includes(origin.replace('http:', 'ws:')))
  assert.equal((await fetch(origin + '/local.js')).status, 200)
  assert.equal((await fetch(origin + '/pcm.js')).status, 200)
  assert.equal((await fetch(origin + '/server.py')).status, 404)
  voice.tail = true
  assert.equal((await (await fetch(origin + '/config')).json()).speech.tail, true)
  assert.equal((await fetch(origin + '/tail.py')).status, 404)
  assert.equal((await (await fetch(origin + '/config')).json()).speech.drafts, undefined)
  voice.drafts = true
  assert.equal((await (await fetch(origin + '/config')).json()).speech.drafts, true)
  assert.equal((await fetch(origin + '/operators.txt')).status, 404)
  voice.words = true
  assert.equal((await (await fetch(origin + '/config')).json()).speech.words, true)
  assert.equal((await fetch(origin + '/korean.py')).status, 404)
  voice.port = 0
  assert.deepEqual(await (await fetch(origin + '/config')).json(), { ai: false })
})

test('foreground generations preempt a single local speculative stream, never a provider', async (t) => {
  const early = { text: 'Plan unfinished work.', previous: [], mode: 'program', speculative: true }
  const remote = await start(t, {
    ai: true,
    generator: async function* () {
      throw Error('provider')
    },
  })
  assert.equal((await remote.post(early)).status, 400)
  const calls = []
  const { post } = await start(t, {
    worker: {
      async *generate({ signal, text }) {
        calls.push(text)
        if (text === early.text) {
          await new Promise((resolve) => signal.addEventListener('abort', resolve, { once: true }))
          throw Error('cancelled')
        }
        yield { type: 'program', source: 'app Ready\nnum n = 1' }
      },
    },
  })
  for (const extra of [
    { previous: [{ type: 'notes' }] },
    { text: 'x'.repeat(257) },
    { full: true },
    { mode: 'catalog' },
    { speculative: 'yes' },
  ])
    assert.equal((await post({ ...early, ...extra })).status, 400)
  assert.deepEqual(calls, [])
  const stream = await post(early)
  assert.equal((await post(early)).status, 409)
  const foreground = await post({ ...body, text: 'Another goal.' })
  assert.match(await foreground.text(), /"done":true/)
  assert.match(await stream.text(), /"error":true/)
  assert.deepEqual(calls, [early.text, 'Another goal.'])
})
