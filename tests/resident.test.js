import test from 'node:test'
import assert from 'node:assert/strict'
import { openResident, residentResponse } from '../public/resident.js'
import { createMachine } from '../public/program.js'

const question = '여름 정원에서 표식을 정하고 싶어'
const output = 'app Mark\nstate mark = 2\nbutton Fold => mark = mark*2+1\nshow Next = mark'
function simulate({ model = 'available', translator = 'available', reply = output } = {}) {
  const prompts = [],
    translated = [],
    released = [],
    created = []
  const host = {
    LanguageModel: {
      availability: async () => model,
      async create(config) {
        created.push('model')
        assert.equal(config.initialPrompts.length, 1)
        assert.equal(config.initialPrompts[0].role, 'system')
        return {
          async clone() {
            created.push('copy')
            return {
              async *promptStreaming(text) {
                prompts.push(text)
                for (const part of [reply.slice(0, 4), reply.slice(4, 28), reply.slice(28)])
                  yield part
              },
              destroy() {
                released.push('copy')
              },
            }
          },
          destroy() {
            released.push('model')
          },
        }
      },
    },
    Translator: {
      availability: async () => translator,
      async create() {
        created.push('translator')
        return {
          async translate(text) {
            translated.push(text)
            return 'Track my custom marker'
          },
          destroy() {
            released.push('translator')
          },
        }
      },
    },
  }
  return { host, prompts, translated, released, created }
}

test('resident fallback never starts a browser download', async () => {
  for (const model of ['downloading', 'downloadable', 'unavailable']) {
    const f = simulate({ model })
    await assert.rejects(openResident(new AbortController().signal, f.host))
    assert.deepEqual(f.created, [])
  }
  const f = simulate({ translator: 'downloadable' })
  const device = await openResident(new AbortController().signal, f.host)
  assert.ok(device.unavailable(question))
  assert.ok(device.unavailable('Use my camera to count red buttons'))
  await assert.rejects(Array.fromAsync(device.generate(question, new AbortController().signal)))
  assert.deepEqual(f.created, ['model'])
  device.close()
  assert.deepEqual(f.released, ['model'])
})

test('a task gets its own model context and a working cumulative program', async () => {
  const f = simulate()
  const master = new AbortController()
  const device = await openResident(master.signal, f.host)
  assert.equal(device.korean, true)
  for (const prompt of [question, 'Choose a new number pattern']) {
    const apps = await Array.fromAsync(device.generate(prompt, new AbortController().signal))
    const app = createMachine(apps.at(-1).source)
    assert.equal(app.view.find((x) => x.label === 'Next').value, 2)
    app.press(app.view.find((x) => x.kind === 'button').id)
    assert.equal(app.view.find((x) => x.label === 'Next').value, 5)
    for (let i = 1; i < apps.length; i++)
      assert.ok(apps[i].source.startsWith(apps[i - 1].source + '\n'))
  }
  master.abort()
  device.close()
  await assert.rejects(Array.fromAsync(device.generate('new task', new AbortController().signal)))
  assert.deepEqual(f.prompts, ['Track my custom marker', 'Choose a new number pattern'])
  assert.deepEqual(f.translated, [question])
  assert.deepEqual(f.released, ['copy', 'copy', 'model', 'translator'])
})

test('an aborted turn releases its clone even if the stream has a valid prefix', async () => {
  const f = simulate()
  const device = await openResident(new AbortController().signal, f.host)
  const job = new AbortController()
  const generator = device.generate('Track changing markers', job.signal)
  assert.equal((await generator.next()).done, false)
  job.abort()
  await assert.rejects(generator.next())
  device.close()
  assert.deepEqual(f.released, ['copy', 'model', 'translator'])
})

test('resident output has strict size, capability and program boundaries', async () => {
  for (const reply of [
    'UNSUPPORTED',
    '<script>alert(1)</script>',
    output + '\nfetch("any")',
    'x'.repeat(9000),
  ]) {
    const f = simulate({ reply })
    const device = await openResident(new AbortController().signal, f.host)
    assert.ok(device.unavailable('x'.repeat(201)))
    assert.ok(device.unavailable('약을 두 번 먹어도 될까?'))
    await assert.rejects(
      Array.fromAsync(device.generate('Track changing markers', new AbortController().signal))
    )
    device.close()
    assert.deepEqual(f.released, ['copy', 'model', 'translator'])
  }
})

test('closing a pending activation or a translator never installs a stale session', async () => {
  const f = simulate()
  const job = new AbortController()
  const create = f.host.Translator.create
  f.host.Translator.create = async () => {
    const translator = await create()
    job.abort()
    return translator
  }
  await assert.rejects(openResident(job.signal, f.host))
  assert.deepEqual(f.released, ['model', 'translator'])
})

test('the same body reader distinguishes a final marker from rejected output', async () => {
  for (const reply of [output, output + '\n<script>']) {
    const f = simulate({ reply })
    const device = await openResident(new AbortController().signal, f.host)
    const response = residentResponse(device, question, new AbortController().signal)
    const rows = (await response.text())
      .trim()
      .split('\n')
      .map((x) => JSON.parse(x))
    assert.deepEqual(rows.at(-1), reply === output ? { done: true } : { error: true })
    device.close()
    assert.deepEqual(f.released, ['copy', 'model', 'translator'])
  }
})
