import test, { beforeEach } from 'node:test'
import assert from 'node:assert/strict'
import { generate } from '../model.js'

// Every call uses an injected fake transport. No key or model service is needed.
beforeEach(() => {
  process.env.GENAPP_API_KEY = 'fake-test-key'
  delete process.env.GENAPP_BASE_URL
  delete process.env.GENAPP_MODEL
  delete process.env.GENAPP_FORMAT
})

const frame = (data) => `data: ${data}\r\n\r\n`
const token = (content, finish_reason = null) =>
  frame(JSON.stringify({ choices: [{ delta: { content }, finish_reason }] }))
const done = frame('[DONE]')
const notes = '{"type":"notes"}'
const counter = '{"type":"counter","goal":8}'
const parse = (sse, args = {}) =>
  Array.fromAsync(generate({ text: '메모장', ...args }, async () => new Response(sse)))

test('sends the request and prior app to a configured endpoint without leaking the key into the prompt', async () => {
  process.env.GENAPP_BASE_URL = 'http://127.0.0.1:9999/v1/'
  process.env.GENAPP_MODEL = 'local-model'
  const previous = [{ type: 'counter', goal: 8 }]
  let request
  const answer = await Array.fromAsync(
    generate({ text: '메모장', previous }, async (url, options) => {
      request = { url, ...options }
      return new Response(token(notes, 'stop') + done)
    })
  )
  assert.equal(String(request.url), 'http://127.0.0.1:9999/v1/chat/completions')
  assert.equal(request.method, 'POST')
  assert.equal(request.redirect, 'error')
  assert.equal(request.headers.Authorization, 'Bearer fake-test-key')
  assert.equal(request.body.includes('fake-test-key'), false)
  const body = JSON.parse(request.body)
  assert.equal(body.model, 'local-model')
  assert.equal(body.stream, true)
  assert.deepEqual(JSON.parse(body.messages[1].content), { text: '메모장', previous })
  assert.deepEqual(answer, [{ type: 'notes' }])
})

test('yields the first control while the next is incomplete, with arbitrary byte and token boundaries', async () => {
  let source
  const stream = new ReadableStream({
    start(controller) {
      source = controller
    },
  })
  const feed = (data) => {
    for (const byte of Buffer.from(data)) source.enqueue(Uint8Array.of(byte))
  }
  const results = generate({ text: '목록과 메모' }, async () => new Response(stream))
  feed(': idle\r\n\r\n' + token('{"type":"checklist","items":["사과') + token('"]}\n{"type"'))
  assert.deepEqual((await results.next()).value, { type: 'checklist', items: ['사과'] })
  feed(token(':"notes"}\n' + counter) + token(null, 'stop') + frame('{"choices":[]}') + done)
  assert.deepEqual(await Array.fromAsync(results), [
    { type: 'notes' },
    { type: 'counter', goal: 8 },
  ])
})

test('accepts multiline SSE events and multiple objects in one delta', async () => {
  const stream = token(notes + '\n' + counter + '\n').replace('{"choices":', '{"choices":\ndata: ')
  assert.deepEqual(await parse(stream + done), [{ type: 'notes' }, { type: 'counter', goal: 8 }])
})

test('rejects incomplete, oversized and malformed streams without exposing provider errors', async () => {
  for (const stream of [
    done,
    token(notes + '\n'),
    token(notes, 'length') + done,
    token('{') + done,
    token('[{}]') + done,
    token((notes + '\n').repeat(7)) + done,
    token(notes + ' '.repeat(16384)) + done,
    ':'.repeat(1024 * 1024) + '\n\n' + token(notes) + done,
    frame('{"error":"provider private details"}') + done,
    frame('not json') + done,
  ]) {
    await assert.rejects(parse(stream), { message: '모델의 응답을 처리할 수 없습니다.' })
  }
})

test('a disconnected request never starts a call and insecure remote URLs are blocked', async () => {
  let calls = 0
  const mock = () => {
    calls++
  }
  await assert.rejects(
    Array.fromAsync(generate({ text: '메모', signal: AbortSignal.abort() }, mock)),
    /취소/
  )
  process.env.GENAPP_BASE_URL = 'http://example.org/v1'
  await assert.rejects(Array.fromAsync(generate({ text: '메모' }, mock)), /모델/)
  delete process.env.GENAPP_API_KEY
  await assert.rejects(Array.fromAsync(generate({ text: '메모' }, mock)), /API/)
  assert.equal(calls, 0)
})

test('stopping after a draft aborts the provider request', async () => {
  let observedSignal
  const results = generate({ text: '메모장' }, async (_, { signal }) => {
    observedSignal = signal
    return new Response(token(notes + '\n') + done)
  })
  assert.deepEqual((await results.next()).value, { type: 'notes' })
  await results.return()
  assert.equal(observedSignal.aborted, true)
})

test('a partial app remains a draft if the provider disconnects', async () => {
  const results = generate({ text: '메모와 카운터' }, async () => new Response(token(notes + '\n')))
  assert.deepEqual((await results.next()).value, { type: 'notes' })
  await assert.rejects(results.next(), /모델의 응답/)
})

test('cancelling an in-flight call hides the provider error', async () => {
  const controller = new AbortController()
  const results = generate(
    { text: '메모', signal: controller.signal },
    (_, { signal }) =>
      new Promise((resolve, reject) => {
        signal.addEventListener('abort', () => reject(new Error('private provider details')))
      })
  )
  const pending = results.next()
  controller.abort()
  await assert.rejects(pending, { message: '생성을 취소했습니다.' })
})

test('the compact dialect decodes to the exact same checked specs', async () => {
  process.env.GENAPP_FORMAT = 'compact'
  assert.deepEqual(await parse(token('["timer",600,300]\n["notes"]') + done), [
    { type: 'timer', seconds: 600, rest: 300 },
    { type: 'notes' },
  ])
  await assert.rejects(parse(token('["timer",1]') + done))
  await assert.rejects(parse(token('["notes"]\n["notes"]') + done))
  await assert.rejects(parse(token('["calc","1+2"]') + done))
})

test('program mode streams whole validated cumulative declarations on split tokens', async () => {
  const p = 'app 과수원\nnum 바구니 = 6\nbutton 수확 => 바구니 += 4'
  const previous = [{ type: 'program', source: 'app 과수원\nnum 바구니 = 6' }, { type: 'notes' }]
  const calls = []
  const res = generate({ text: 'new action', previous, mode: 'program' }, async (url, request) => {
    calls.push(JSON.parse(request.body))
    return new Response(Array.from(p, (x) => token(x)).join('') + token('', 'stop') + done)
  })
  const specs = await Array.fromAsync(res)
  assert.deepEqual(specs, [previous[0], { type: 'program', source: p }])
  const [system, user] = calls[0].messages
  assert.ok(!system.content.includes('과수원') && !system.content.includes('fake-test-key'))
  assert.ok(user.content.includes(previous[0].source) && user.content.includes('new action'))
  assert.ok(!user.content.includes('notes'))
})
test('program provider requires stop and DONE and rejects malformed, empty or unsupported code', async () => {
  const valid = 'app Draft\nnum k = 4\n'
  for (const wire of [
    token(valid, 'stop'),
    token(valid) + done,
    token(valid, 'length') + done,
    token(valid, 'stop') + token('more') + done,
    token(valid + 'button Bad =>', 'stop') + done,
    token('app Oops\nshow Read = fetch("sky")', 'stop') + done,
    token('UNSUPPORTED', 'stop') + done,
  ])
    await assert.rejects(parse(wire, { mode: 'program' }))
})
