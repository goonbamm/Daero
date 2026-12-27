import assert from 'node:assert/strict'
import test from 'node:test'
import { equationProgram, wantsEquation } from '../equation-model.js'
import { programStream } from '../program-model.js'
import { createMachine } from '../public/program.js'

const goal = 'How much soil would fill a cylindrical planter?'
test('one novel expression can supply editable free variables, a live value and divisor guards', () => {
  const app = equationProgram(goal, 'pi * radius**2 * height')
  assert.equal(app.type, 'program')
  const m = createMachine(app.source)
  const result = (m) => m.view.find((v) => v.kind === 'show').value
  assert.deepEqual(
    m.view.filter((v) => v.kind === 'num').map((x) => x.label),
    ['radius', 'height']
  )
  m.set('radius', 5)
  m.set('height', 8)
  assert.ok(Math.abs(result(m) - Math.PI * 200) < 1e-8)
  m.set('radius', 3)
  assert.ok(Math.abs(result(m) - Math.PI * 72) < 1e-8)
  const flow = createMachine(
    equationProgram('물을 채우는 데 몇 분이나 걸릴까?', 'capacity / flow_rate').source
  )
  flow.set('capacity', 370)
  flow.set('flow_rate', 10)
  assert.equal(result(flow), 37)
  flow.set('flow_rate', 0)
  assert.equal(result(flow), '—')
  assert.ok(flow.view.some((v) => v.kind === 'alert' && v.enabled))
})

test('reject arbitrary code, injected statements, constants without inputs and dropped or made-up numbers', () => {
  for (const input of [
    null,
    '?',
    'answer = a*b',
    '1+1',
    'sqrt(100)',
    'volume/120',
    '2*pi',
    'only_a_name',
    'foo/bar\nbutton Clear => foo=0',
    'x;\nalert 1 => "ok"',
    'x + random()',
    'fetch("data")',
    'constructor+10',
    'a.b+c',
    'x+Infinity()',
    'x*__proto__',
    'x+1e9',
    'x+it',
    'a+b+c+d+e+f+g',
    '1/n + '.repeat(70) + 'k',
    'sqrt(-2) + y',
    '1/(a-a)',
    'let x=5',
    '<a> * b',
    'process.exit()',
  ])
    assert.equal(equationProgram(goal, input), null, String(input))
  assert.equal(equationProgram('What will 31 bags cost?', 'bags*price'), null)
  assert.ok(equationProgram('What will 31 bags cost?', '31*price'))
  assert.equal(equationProgram('20% set aside', 'earnings*0.15'), null)
  assert.ok(equationProgram('20% set aside', 'earnings*0.20'))
  assert.ok(equationProgram('20% off', 'price*0.8'))
})

test('decoder choice skips stateful, explicit and external requests', () => {
  assert.ok(wantsEquation(goal))
  assert.ok(wantsEquation('내 수조의 부피가 얼마나 되는지 궁금해'))
  for (const s of [
    'How long will I last? Start a timer',
    'how much did I spend today?',
    'How high? Show both options',
    '서점 매출을 매일 기록하고 싶어',
    '지도를 그려줘',
    'How many? Click a button',
    'How long will it take to send an email?',
    'How much?'.repeat(70),
  ])
    assert.equal(wantsEquation(s), false, s)
})

test('hidden-only button programs acquire an observable state on successful completion', async () => {
  const raw = 'app Growth\nstate n = 4\nbutton Grow => n*=3'
  const normal = await Array.fromAsync(programStream([raw]))
  assert.equal(normal.at(-1).source, raw)
  const assisted = await Array.fromAsync(programStream([raw], { assist: true }))
  assert.ok(assisted.at(-1).source.startsWith(raw + '\n'))
  const m = createMachine(assisted.at(-1).source)
  m.press('Grow')
  assert.equal(m.view.find((v) => v.kind === 'show').value, 12)
  const shown = raw + '\nshow Total = n'
  assert.equal(
    (await Array.fromAsync(programStream([shown], { assist: true }))).at(-1).source,
    shown
  )
})

test('only complete cycles of pure variable copies become simultaneous in assisted decoding', async () => {
  const header = 'app Shift\ntext a = "A"\ntext b = "B"\ntext c = "C"'
  const raw = header + '\nbutton Shift => a=b; b=c; c=a'
  const parts = await Array.fromAsync(
    programStream([raw.substring(0, 30), raw.substring(30)], { assist: true })
  )
  const m = createMachine(parts.at(-1).source)
  m.press('Shift')
  const values = (machine) => ['a', 'b', 'c'].map((x) => machine.read(x)).join('')
  assert.equal(values(m), 'BCA')
  m.press('Shift')
  assert.equal(values(m), 'CAB')
  m.undo()
  assert.equal(values(m), 'BCA')
  const sequential = createMachine(raw)
  sequential.press('Shift')
  assert.equal(values(sequential), 'BCB')
  for (const action of ['a=b; b=c', 'a=b; b=b', 'a=c; b=c', 'a=b; b=a+"1"']) {
    const original = header + '\nbutton Copy => ' + action
    assert.equal(
      (await Array.fromAsync(programStream([original], { assist: true }))).at(-1).source,
      original
    )
  }
})
