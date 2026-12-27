import assert from 'node:assert/strict'
import test from 'node:test'
import { PassThrough } from 'node:stream'
import { EventEmitter, once } from 'node:events'
import { localModel } from '../local-model.js'
import { focusOf } from '../focus.js'

function setup(options = {}) {
  const log = []
  const events = new EventEmitter()
  let child,
    starts = 0,
    closes = 0
  const send = (packet) => child.stdout.write(JSON.stringify(packet) + '\n')
  function launch() {
    starts++
    const process = (child = Object.assign(new EventEmitter(), {
      stdin: new PassThrough(),
      stdout: new PassThrough(),
      kill() {
        closes++
        process.stdout.end()
        process.emit('exit')
      },
    }))
    process.stdin.on('data', (buffer) => {
      const job = JSON.parse(buffer.toString())
      log.push(job)
      if (job.guided) send({ ready: true, cached: 123 })
      if (job.prepare) send({ prepared: true })
      if (job.text === 'quick') {
        send({ token: 'app Fresh\nnum y = 3' })
        send({ done: true })
      }
      if (job.text === 'slow') send({ token: 'app Old\nnum stale = 1\n' })
      events.emit('job', job)
    })
    return process
  }
  const worker = localModel({ path: 'fake', ...options }, launch)
  return { worker, send, events, log, starts: () => starts, closes: () => closes }
}

test('only structural evidence narrows generation, with no preset control names', () => {
  for (const [query, expected] of [
    ['What is the volume of a cone?', 'equation'],
    ['구슬 세공에 드는 비용이 얼마지?', 'equation'],
    ['어느 동굴의 평균 습도가 가장 낮을까?', 'grouped'],
    ['Which alloy has the largest measured strain?', 'grouped'],
    ['When did I last inspect each smoke detector?', 'temporal'],
    ['체육관마다 마지막으로 언제 청소했는지 기억하고 싶어.', 'temporal'],
    ['I want to track orders I still have to package.', 'pending'],
    ['아직 끝내지 못한 수리를 기록하고 싶어.', 'pending'],
    ['I want to track repairs that are still open with the due date.', null],
    ['I want to track outstanding repair costs over time.', null],
    ['Change my app whenever I press the new button.', null],
    [null, null],
  ])
    assert.equal(focusOf(query), expected, query)
})

test('focused samples and adaptive controls share a model but keep separate grammars', async (t) => {
  const received = []
  const { worker, send, events, log, starts } = setup({
    outlines: 'focused',
    onEvent: (e) => {
      if (e.token) received.push(e)
    },
  })
  t.after(worker.close)
  const text = 'How much cloth for a circular rug?'
  assert.ok(await worker.prepare(text))
  assert.equal(log[0].focused, true)
  assert.equal(log[0].outlines, 'implicit')
  assert.equal(log[1].scope, undefined)
  const begin = async (options = {}) => {
    const pending = once(events, 'job')
    const result = Array.fromAsync(worker.generate({ text, ...options }))
    return { result, job: (await pending)[0] }
  }
  const a = await begin({ reuse: true })
  assert.equal(a.job.text, text)
  assert.equal(a.job.scope, 'equation')
  assert.ok(a.job.outline && a.job.reuse)
  send({ token: '=pi*Radius**2', scope: 'equation' })
  send({ done: true, scope: 'equation' })
  assert.match((await a.result)[0].source, /Radius/)
  assert.equal(received.at(-1).scope, 'equation')
  const b = await begin({ adaptiveControl: true })
  assert.equal(b.job.scope, undefined)
  assert.ok(b.job.outline)
  send({ token: 'by Room | count | desc' })
  send({ done: true })
  assert.match((await b.result)[0].source, /text Room/)
  assert.equal(received.at(-1).scope, undefined)
  const c = await begin()
  const next = once(events, 'job')
  send({ token: '?', scope: 'equation' })
  send({ done: true, scope: 'equation' })
  const [again] = await next
  assert.ok(!again.scope && !again.outline && !again.formula && !again.reuse)
  send({ token: 'app Surface\nnum Width = 1' })
  send({ done: true })
  assert.equal((await c.result).length, 1)
  const d = await begin()
  send({ token: 'UNSUPPORTED', scope: 'equation' })
  send({ done: true, scope: 'equation' })
  await assert.rejects(d.result, /Unsupported/)
  assert.equal(starts(), 1)
  assert.equal(log.filter((x) => x.text).length, 5)
})

test('a worker using a different grammar cannot publish the proposal', async (t) => {
  const { worker, events, send, closes } = setup({ outlines: 'focused' })
  t.after(worker.close)
  await worker.warm()
  const child = once(events, 'job')
  const out = Array.fromAsync(worker.generate({ text: 'What is the area of a circle?' }))
  const [ask] = await child
  assert.equal(ask.scope, 'equation')
  send({ token: 'by City | count', scope: 'grouped' })
  await assert.rejects(out, /grammar mismatch/)
  assert.equal(closes(), 1)
})

test('cancel a blocked request without passing stale packets into the next one', async (t) => {
  const { worker, send, events, log, starts, closes } = setup()
  t.after(worker.close)
  await worker.warm()
  const controller = new AbortController()
  const old = worker.generate({ text: 'slow', signal: controller.signal })
  assert.match((await old.next()).value.source, /Old/)
  const waiting = old.next()
  await assert.rejects(Array.fromAsync(worker.generate({ text: 'quick' })), /busy/)
  assert.equal(await worker.prepare('ignored'), false)
  controller.abort()
  await assert.rejects(waiting, { name: 'AbortError' })
  assert.deepEqual(log.at(-1), { cancel: log.at(-2).id })
  const next = Array.fromAsync(worker.generate({ text: 'quick' }))
  const received = once(events, 'job')
  send({ token: 'show ShouldNotSurvive = stale' })
  send({ error: true })
  await received
  assert.deepEqual(await next, [{ type: 'program', source: 'app Fresh\nnum y = 3' }])
  assert.equal(starts(), 1)
  assert.equal(closes(), 0)
})

test('early iterator return, preparation and one-use prefix reuse share the same process', async (t) => {
  const { worker, log, send, starts } = setup()
  t.after(worker.close)
  for await (const first of worker.generate({ text: 'slow' })) {
    assert.match(first.source, /Old/)
    break
  }
  assert.ok(log.at(-1).cancel)
  send({ done: true })
  assert.equal(await worker.prepare('qui'), true)
  for (let i = 0; i < 2; i++) {
    await Array.fromAsync(worker.generate({ text: 'quick', reuse: true }))
    assert.equal(log.at(-1).reuse, i === 0)
  }
  assert.equal(starts(), 1)
})

test('interrupted or malformed worker output cannot count as a finished proposal', async (t) => {
  const { worker, log, send } = setup()
  t.after(worker.close)
  const old = worker.generate({ text: 'slow' })
  await old.next()
  send({ token: 'bogus\n' })
  await assert.rejects(old.next(), /Invalid program prefix/)
  assert.ok(log.at(-1).cancel)
  send({ error: true })
  const fresh = await Array.fromAsync(worker.generate({ text: 'quick' }))
  assert.equal(fresh.length, 1)
  await assert.rejects(
    Array.fromAsync(worker.generate({ text: 'quick', signal: AbortSignal.abort() })),
    { name: 'AbortError' }
  )
})

// Relay actual token boundaries to the resident worker client. No model or
// network access is needed for the mode and cancellation checks.
const goal = 'How much soil do I need to fill a cylindrical planter?'

test('a checked sketch is atomic and can be superseded by a full design', async (t) => {
  const { worker, send, events, log } = setup()
  t.after(worker.close)
  for (const full of [false, true]) {
    const next = once(events, 'job')
    const collect = Array.fromAsync(worker.generate({ text: goal, full }))
    const [job] = await next
    if (job.guided) await once(events, 'job')
    assert.equal(log.at(-1).formula, !full)
    if (full) send({ token: 'app Custom\nnum depth = 2' })
    else {
      send({ token: 'pi * radius' })
      send({ token: '**2 * height\n' })
    }
    send({ done: true })
    const results = await collect
    assert.equal(results.length, 1)
    assert.match(results[0].source, full ? /^app Custom/ : /num radius = 1\nnum height = 1/)
  }
})

test('refusal, interrupted decoding and an invalid expression retry the full language once', async (t) => {
  const { worker, send, events, starts } = setup()
  t.after(worker.close)
  await worker.warm()
  for (const outcome of [{ token: '?' }, { token: 'a + document.cookie' }, { error: true }]) {
    const first = once(events, 'job')
    const collect = Array.fromAsync(worker.generate({ text: goal }))
    assert.equal((await first)[0].formula, true)
    const next = once(events, 'job')
    send(outcome)
    if (!outcome.error) send({ done: true })
    const [job] = await next
    assert.equal(job.formula, false)
    assert.equal(job.reuse, false)
    assert.equal(job.text, goal)
    send({ token: 'app Second\nnum liters = 2' })
    send({ done: true })
    assert.deepEqual(await collect, [{ type: 'program', source: 'app Second\nnum liters = 2' }])
  }
  assert.equal(starts(), 1)
})

test('a cancelled sketch cannot retry and an edit never takes the formula shortcut', async (t) => {
  const { worker, send, log, events } = setup()
  t.after(worker.close)
  await worker.warm()
  const controller = new AbortController()
  const first = once(events, 'job')
  const collect = Array.fromAsync(worker.generate({ text: goal, signal: controller.signal }))
  assert.ok((await first)[0].formula)
  send({ token: 'x*' })
  controller.abort()
  send({ error: true })
  await assert.rejects(collect, { name: 'AbortError' })
  const next = once(events, 'job')
  const previous = [{ type: 'program', source: 'app Already\nnum x = 1' }]
  const edited = Array.fromAsync(worker.generate({ text: goal, previous }))
  const [job] = await next
  assert.equal(job.formula, false)
  assert.match(job.text, /Previous program\napp Already/)
  send({ token: 'app Already\nnum x = 5' })
  send({ done: true })
  assert.equal((await edited).at(-1).source, 'app Already\nnum x = 5')
  assert.equal(log.filter((r) => r.text).length, 2)
})

test('prepare and generation see the same won value without changing an edit', async (t) => {
  const { worker, log, events, send } = setup()
  t.after(worker.close)
  const text = '장비 구입비 54만 3천 원을 모으고 싶어'
  const scaled = '장비 구입비 543000원을 모으고 싶어'
  assert.ok(await worker.prepare(text))
  assert.equal(log.at(-1).prepare, scaled)
  for (const editing of [false, true]) {
    const previous = editing ? [{ type: 'program', source: 'app First\nnum cost = 3' }] : []
    const first = once(events, 'job')
    const read = Array.fromAsync(worker.generate({ text, previous, reuse: !editing }))
    const [job] = await first
    if (editing) assert.ok(job.text.includes(text))
    else assert.equal(job.text, scaled)
    send({ token: 'app Equipment\nnum cost = 543000' })
    send({ done: true })
    assert.match((await read).at(-1).source, /543000/)
  }
})

test('optional relational generation receives just the goal and normalized facts', async (t) => {
  const { worker, send, events, log } = setup({ outlines: true })
  t.after(worker.close)
  const text = '상점마다 들인 재료비의 평균을 기록하고 싶어'
  assert.ok(await worker.prepare(text))
  assert.equal(log[0].outlines, true)
  assert.equal(log[0].formulas, false)
  assert.equal(log.at(-1).outline, true)
  const next = once(events, 'job')
  const result = Array.fromAsync(worker.generate({ text, reuse: true }))
  const [job] = await next
  assert.equal(job.text, text)
  assert.ok(job.outline && job.reuse && !job.formula)
  send({ token: '상점 재료비# | by 상점' })
  send({ token: ' | mean 재료비\n' })
  send({ done: true })
  const specs = await result
  assert.equal(specs.length, 1)
  assert.match(specs[0].source, /groupBy\(/)
  assert.match(specs[0].source, /mean\(/)
  assert.equal(log.filter((o) => o.text).length, 1)
})
test('invalid data designs restart the full model once and never leak prefixes', async (t) => {
  const { worker, send, events, starts } = setup({ outlines: true })
  t.after(worker.close)
  await worker.warm()
  const text = '예산 13만원 안에서 준비할 수 있을까?'
  for (const output of [
    '?',
    '품목 금액# | by 잘못 | sum 금액',
    '비용# | sum 비용 | remain 한도=9000',
    '비용# | sum 비용',
    '비용# | sum 비용\napp Anything',
    null,
  ]) {
    const initial = once(events, 'job')
    const result = Array.fromAsync(worker.generate({ text }))
    const [job] = await initial
    assert.ok(job.outline)
    const next = once(events, 'job')
    if (output) {
      send({ token: output })
      send({ done: true })
    } else send({ error: true })
    const [fallback] = await next
    assert.ok(!fallback.outline && !fallback.formula && !fallback.reuse)
    assert.equal(fallback.text, job.text)
    send({ token: 'app Simple\nnum budget = 130000' })
    send({ done: true })
    assert.deepEqual(await result, [{ type: 'program', source: 'app Simple\nnum budget = 130000' }])
  }
  assert.equal(starts(), 1)
})

test('outline refusal, unsupported sensors and cancellation all stop without another attempt', async (t) => {
  const { worker, send, events, log } = setup({ outlines: true })
  t.after(worker.close)
  await worker.warm()
  const text = '내가 찍은 사진에서 병뚜껑을 자동으로 세어 줘'
  assert.equal(await worker.prepare(text), false)
  await assert.rejects(Array.fromAsync(worker.generate({ text })), /Unsupported/)
  const ask = once(events, 'job')
  const denied = Array.fromAsync(worker.generate({ text: 'Find the nearest stop' }))
  await ask
  send({ token: 'UNSUPPORTED\n' })
  send({ done: true })
  await assert.rejects(denied, /Unsupported/)
  const controller = new AbortController()
  const again = once(events, 'job')
  const waiting = Array.fromAsync(
    worker.generate({ text: 'I want to compare three pots', signal: controller.signal })
  )
  await again
  send({ token: 'Name Cost# |' })
  controller.abort()
  send({ error: true })
  await assert.rejects(waiting, { name: 'AbortError' })
  assert.equal(log.filter((o) => o.text).length, 2)
  assert.equal(log.filter((o) => o.cancel).length, 1)
  for (const options of [
    { full: true },
    { previous: [{ type: 'program', source: 'app Big\nnum n = 1' }] },
  ]) {
    const next = once(events, 'job')
    const result = Array.fromAsync(worker.generate({ text: 'start', ...options }))
    const [job] = await next
    assert.ok(!job.outline && !job.formula)
    send({ token: 'app Big\nnum n = 9' })
    send({ done: true })
    assert.equal((await result)[0].source, 'app Big\nnum n = 9')
  }
  for (const settings of [{ guided: false }, { designer: false }, { brief: true }]) {
    assert.throws(() => setup({ outlines: true, ...settings }), /guided designer/)
  }
})

test('implicit fields share the resident decoder and are bound only on completion', async (t) => {
  const { worker, send, events, log } = setup({ outlines: 'implicit' })
  t.after(worker.close)
  const text = '가마마다 가장 최근에 언제 문을 열었는지 궁금해'
  assert.ok(await worker.prepare(text))
  assert.equal(log[0].outlines, 'implicit')
  const next = once(events, 'job')
  const result = Array.fromAsync(worker.generate({ text, reuse: true }))
  const [job] = await next
  assert.equal(job.text, text)
  assert.ok(job.outline && job.reuse && !job.formula)
  send({ token: 'by 가마 | latest 날짜' })
  send({ token: ' | desc\n' })
  send({ done: true })
  const [program] = await result
  assert.match(program.source, /dateText\(max\(/)
  assert.match(program.source, /orderBy\(/)
  assert.equal(log.filter((o) => o.text).length, 1)
  assert.throws(() => setup({ outlines: 'anything' }), /Unknown outline mode/)
})

test('adaptive generation avoids an outline for stateful actions, including prefill', async (t) => {
  const { worker, send, events, log } = setup({ outlines: 'adaptive' })
  t.after(worker.close)
  const text = 'Add three items whenever I press a button and block withdrawals below zero.'
  assert.ok(await worker.prepare(text))
  assert.equal(log[0].outlines, 'implicit')
  assert.equal(log[1].outline, undefined)
  const job = once(events, 'job')
  const out = Array.fromAsync(worker.generate({ text, reuse: true }))
  const [event] = await job
  assert.ok(!event.outline && !event.formula && event.reuse)
  send({ token: 'app Stock\nstate items = 0\nbutton Add => items+=3\nshow Total = items' })
  send({ done: true })
  const [app] = await out
  assert.match(app.source, /button Add/)
  assert.equal(log.filter((p) => p.text).length, 1)
})

test('adaptive generation uses a single worker and respects explicit full, refusal and retries', async (t) => {
  const { worker, send, events, log, starts } = setup({ outlines: 'adaptive' })
  t.after(worker.close)
  const text = '각 무대에서 가장 최근에 언제 리허설을 했는지 까먹어'
  assert.ok(await worker.prepare(text))
  assert.ok(log[1].outline)
  const begin = async (options = {}) => {
    const pending = once(events, 'job')
    const result = Array.fromAsync(worker.generate({ text, ...options }))
    return { result, first: (await pending)[0] }
  }
  const first = await begin({ reuse: true })
  assert.ok(first.first.outline && first.first.reuse)
  send({ token: 'by 무대 | latest 리허설일' })
  send({ done: true })
  assert.match((await first.result)[0].source, /dateText\(max\(/)
  const retry = await begin()
  const next = once(events, 'job')
  send({ token: '?' })
  send({ done: true })
  const [full] = await next
  assert.ok(!full.outline && !full.formula && !full.reuse)
  send({ token: 'app Rehearsal\ntext Stage = ""' })
  send({ done: true })
  await retry.result
  const force = await begin({ full: true })
  assert.ok(!force.first.outline)
  send({ token: 'app Full\ntext Stage = ""' })
  send({ done: true })
  await force.result
  const refusal = await begin()
  send({ token: 'UNSUPPORTED' })
  send({ done: true })
  await assert.rejects(refusal.result, /Unsupported/)
  assert.equal(starts(), 1)
  assert.equal(log.filter((p) => p.text).length, 5)
})
