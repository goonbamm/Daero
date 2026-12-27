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
  assert.match(await (await fetch(origin)).text(), /Genlet/)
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
