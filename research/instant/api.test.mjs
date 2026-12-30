import test from 'node:test'
import assert from 'node:assert/strict'
import { generate } from './api.mjs'
const run = async (src, complete = true) => {
  const fetcher = async (url, { body }) => {
    assert.equal(JSON.parse(body).input, '합계')
    const events = [...src].map((delta) => ({ type: 'response.output_text.delta', delta }))
    if (complete) events.push({ type: 'response.completed' })
    const bytes = new TextEncoder().encode(
      events.map((x) => 'data: ' + JSON.stringify(x) + '\r\n\r\n').join('')
    )
    return new Response(
      new ReadableStream({
        start(c) {
          for (let i = 0; i < bytes.length; i += 7) c.enqueue(bytes.slice(i, i + 7))
          c.close()
        },
      })
    )
  }
  return Array.fromAsync(generate('합계', { fetcher, model: 'fixture', key: 'fixture' }))
}
test('split UTF-8 and SSE with valid program', async () => {
  const src = '합계\n?금액,세금\n>총액=금액+세금'
  const events = await run(src)
  assert.equal(events.at(-1).src, src)
  assert.equal(events.map((e) => e.delta).join(''), src)
})
test('no incomplete or invalid commit', async () => {
  await assert.rejects(run('계산\n?값', false))
  await assert.rejects(run('계산\n>결과=없는값'))
})
