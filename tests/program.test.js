import test from 'node:test'
import assert from 'node:assert/strict'
import {
  createMachine,
  isProgram,
  valid,
  encodeLine,
  decodeLine,
  compileRecipes,
  createSession,
} from '../public/index.js'
import { programMessages, programStream } from '../program-model.js'

const statement = `app Alloy
num raw = 7
state made = 0
let used = made * 3
button Shape if raw >= 3 => raw -= 3; made += 1
button Refund if made > 0 => made -= 1; raw += 3
show Used = used
alert raw < 3 => "Restock"`

test('user-defined actions change multiple variables and recompute guards and expressions', () => {
  const m = createMachine(statement)
  assert.equal(m.press('Refund'), false)
  assert.ok(m.press('Shape'))
  assert.equal(m.read('used'), 3)
  assert.ok(m.press('Shape'))
  assert.equal(m.press('Shape'), false)
  assert.equal(m.read('raw'), 1)
  assert.equal(m.view.at(-1).value, 'Restock')
  m.press('Refund')
  assert.equal(m.view.at(-1).enabled, false)
  m.undo()
  assert.equal(m.read('raw'), 1)
  m.reset()
  assert.equal(m.read('raw'), 7)
  m.undo()
  assert.equal(m.read('made'), 2)
  assert.throws(() => m.set('made', 150))
  assert.throws(() => m.set('raw', 'abc'))
  assert.throws(() => m.set('raw', NaN))
  assert.throws(() => m.press('Random'))
  assert.equal(m.read('raw'), 1)
})
test('a late failing assignment cannot commit any part of an event', () => {
  const m = createMachine(`app Transactions
num x = 2
num y = 0
let double = x * 2
button Try => x += 1; y = double / y
button Next => x += 1; y = double
show Inverse = 1 / x`)
  assert.throws(() => m.press('Try'))
  assert.equal(m.read('x'), 2)
  assert.equal(m.canUndo, false)
  assert.throws(() => m.set('x', 0))
  assert.equal(m.read('x'), 2)
  m.press('Next')
  assert.equal(m.read('y'), 6)
  assert.equal(m.read('x'), 3)
})
test('a program can generate nested arrays, filter, reduce, and change individual rows', () => {
  const m = createMachine(`app Bathymetry
text station = ""
num depth = 4
state samples = []
button Add if station != "" => samples = append(samples,[station,depth]); station = ""
list Drop = map(samples, it[0] + " · " + it[1]) => samples = remove(samples,i)
chart Data = map(samples,it[1])
show Total = reduce(samples,0,acc + it[1])
show Deep = join(map(filter(samples,it[1] > 5),it[0]),";")
show Sorted = reverse(sort(map(samples,it[1])))`)
  for (const [s, d] of [
    ['N', 8],
    ['E', 4],
    ['W', 7],
  ]) {
    assert.ok(m.set('station', s))
    m.set('depth', d)
    m.press('Add')
    assert.equal(m.press('Add'), false)
  }
  assert.deepEqual(
    m.view.slice(-3).map((p) => p.value),
    [19, 'N;W', [8, 7, 4]]
  )
  assert.throws(() => m.read('samples').push(['x', 1]))
  m.press('Drop', 1)
  assert.deepEqual(
    m.view.slice(-3).map((p) => p.value),
    [15, 'N;W', [8, 7]]
  )
  assert.throws(() => m.press('Drop', 4))
  m.undo()
  assert.equal(m.read('samples').length, 3)
})
test('closures scope per-cell coordinates separately from per-iteration indexes', () => {
  const m = createMachine(`app Grid
state leds = repeat(0,12)
grid Flip = 4, leds => leds = map(leds, row == floor(i/4) || col == i%4 ? 1-it : it)
meter Active = sum(leds) / len(leds)
show Index = find(leds,it==1)`)
  m.press('Flip', 5)
  assert.deepEqual(m.read('leds'), [0, 1, 0, 0, 1, 1, 1, 1, 0, 1, 0, 0])
  assert.equal(m.view.at(-2).value, 0.5)
  assert.equal(m.view.at(-1).value, 1)
  m.press('Flip', 5)
  assert.equal(m.view.at(-1).value, -1)
})
test('a bounded drawing is data and every coordinate event is reversible', () => {
  const m = createMachine(`app Dots
state marks = []
draw Canvas = marks => marks = append(marks,["dot",px,py,2,"#2266FF"])
show Count = len(marks)`)
  m.press('Canvas', 15, 27)
  assert.deepEqual(m.view[0].value, [['dot', 15, 27, 2, '#2266FF']])
  assert.throws(() => m.press('Canvas', 101, 34))
  assert.equal(m.view[1].value, 1)
  m.undo()
  assert.equal(m.view[1].value, 0)
})
test('choice, slider, booleans and lazy expressions are type checked', () => {
  const m = createMachine(`app Profile
choice role = ["student","adult"]
check member = false
slider days = 0, 0, 20
let fee = role == "student" || member ? 9 : 12
show Daily = days > 0 ? round(fee / days,2) : "–"
show Equation = 2 + 3 * 4 ** 2 % 7`)
  assert.throws(() => m.set('role', 'unknown'))
  assert.throws(() => m.set('days', 30))
  assert.equal(m.view.at(-2).value, '–')
  assert.equal(m.view.at(-1).value, 8)
  m.set('days', 4)
  assert.equal(m.view.at(-2).value, 2.25)
  m.set('role', 'adult')
  assert.equal(m.view.at(-2).value, 3)
  m.set('member', true)
  assert.equal(m.view.at(-2).value, 2.25)
})
test('fork keeps compatible declarations and isolates edits and cancellations', () => {
  const a = createMachine(statement)
  a.press('Shape')
  const b = a.fork(statement + '\nbutton Collect => raw += 8')
  b.press('Collect')
  assert.equal(a.read('raw'), 4)
  assert.equal(b.read('raw'), 12)
  assert.equal(b.read('made'), 1)
  assert.equal(a.fork(statement.replace('= 7', '= 11')).read('raw'), 11)
  assert.equal(a.fork(statement.replace('Alloy', 'Different')).read('raw'), 7)
})
test('syntax, names, structure and quantity limits apply even to hidden variables', () => {
  const bad = [
    'state a = 1',
    'num x = 1\nnum x = 2',
    'num toString = 10\nshow Bad = toString()',
    'num __proto__ = 42',
    'show Test = window',
    'show Test = new Date()',
    'show Test = 2/0',
    'show Test = fetch("https://invalid.example")',
    'show Test = [1,2].length',
    'show Test = unknown(1)',
    'show Test = true ? 1 : missing',
    'let next = next + 1\nshow Value = next',
    'show Expensive = map(range(240),sum(map(range(240),it)))',
    'show Test = repeat(repeat(repeat(0,200),200),200)',
    'show Test = "x".repeat(10)',
    'draw Point = [["image",1,2,"red"]]',
    'draw Point = [["dot",1,2,3,"url(example)"]]',
    'show Bad = len("x",2)',
    'list Bad = 42',
    'grid Bad = 17, [1,2,3]',
    'num value = 1\nbutton Bad => value = value; write = 1',
    'show Bad = ' + '('.repeat(40) + '1' + ')'.repeat(40),
    'show Bad = 2 ** 100',
    'num val = 1\n' + 'section x\n'.repeat(100),
    'num v = 1\nbutton Loop => v += 1;'.repeat(600),
  ]
  for (const example of bad)
    assert.equal(isProgram('app X\n' + example), false, example.slice(0, 64))
  assert.equal(valid([{ type: 'program', source: statement, extra: true }]), false)
  assert.equal(
    valid([
      { type: 'program', source: statement },
      { type: 'program', source: statement },
    ]),
    false
  )
})
test('an edit introducing a new calculation skips undo states that would fail it', () => {
  const source = 'app K\nnum x = 2'
  const old = createMachine(source)
  old.set('x', 0)
  old.set('x', 7)
  const next = old.fork(source + '\nshow Fee = 12 / x')
  assert.ok(next.undo())
  assert.equal(next.read('x'), 2)
  assert.equal(next.canUndo, false)
  assert.equal(old.read('x'), 7)
})
test('program source round-trips in the existing stream, recipe and session API', () => {
  const spec = { type: 'program', source: statement }
  const encoded = encodeLine(spec)
  assert.equal(encoded.split('\n').length, 1)
  assert.deepEqual(decodeLine(encoded), spec)
  const app = compileRecipes(['## Alloy bench', '```genlet', encoded, '```'].join('\n')).get(
    'alloy bench'
  )
  assert.deepEqual(app, [spec])
  const session = createSession({ initial: app })
  const draft = session.begin()
  draft.stage([{ type: 'program', source: statement + '\nshow Extra = 3' }])
  assert.equal(draft.cancel().visible[0].source, statement)
})
test('stream exposes valid complete prefixes, requires a complete interactive app', async () => {
  const chars = Array.from(statement)
  const received = await Array.fromAsync(programStream(chars))
  assert.equal(received[0].source, 'app Alloy\nnum raw = 7')
  assert.equal(received.at(-1).source, statement)
  assert.ok(received.every((v) => valid([v])))
  for (const invalid of [
    statement + '\nshow X =',
    statement + '\nINVALID',
    'app X\nshow Label = 3',
    'UNSUPPORTED',
    'app X\nstate x = []',
  ]) {
    await assert.rejects(Array.fromAsync(programStream([invalid])))
  }
  const messages = programMessages('edit', [received.at(-1)])
  assert.equal(messages.length, 2)
  assert.ok(messages[1].content.includes(statement))
  assert.ok(!messages[0].content.includes(statement))
})

test('stream accepts both Daero and legacy Markdown fences, including split tokens', async () => {
  for (const tag of ['daero', 'genlet', 'text']) {
    const fenced = ['```' + tag, statement, '```'].join('\n')
    const chunks = await Array.fromAsync(programStream(Array.from(fenced)))
    assert.equal(chunks.at(-1).source, statement)
  }
  await assert.rejects(Array.fromAsync(programStream(['```daero-extra\n', statement])))
})

test('brief declarations become explicit, bounded and live programs', async () => {
  const input =
    'hours = 4\nrate = 6\nsamples = []\nPay = hours * rate\nbutton Save => samples = append(samples,Pay)\nSum = sum(samples)'
  const script = await Array.fromAsync(programStream(Array.from(input), { brief: true }))
  assert.equal(script[0].source, 'app hours\nnum hours = 4')
  const m = createMachine(script.at(-1).source)
  assert.equal(m.read('Pay'), 24)
  m.press('Save')
  m.set('hours', 7)
  m.press('Save')
  assert.equal(m.read('Sum'), 66)
  for (const source of [
    'x = fetch("url")',
    'x = 5\nother = ghost',
    'x = 5\nx = 6',
    'x = 5\nalert 2 => window',
    '__proto__ = 42',
  ]) {
    await assert.rejects(Array.fromAsync(programStream([source], { brief: true })))
  }
  await assert.rejects(Array.fromAsync(programStream([input])))
})
