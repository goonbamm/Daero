import assert from 'node:assert/strict'
import test from 'node:test'
import { readFile } from 'node:fs/promises'
import { passes } from '../research/generation/probe.js'
import { programStream } from '../program-model.js'
import { plan } from '../public/index.js'

// Positive controls for the research harness only. Neither generator can read
// these programs, and these do not count as successes in any experiment.
const references = {
  'ko-temp': 'num c = 4\nshow F = c*1.8+32',
  'en-speed': 'num pace = 6\nshow speed = 60/pace',
  'ko-tip':
    'num bill = 40\nnum rate = 8\nlet tip = bill*rate/100\nshow tip = tip\nshow total = bill+tip',
  'en-net': 'num time = 1\nnum price = 1\nshow net = time*price*0.88',
  'ko-capacity':
    'num room = 17\nbutton 입장 if room>0 => room-=1\nbutton 퇴장 if room<17 => room+=1',
  'en-queue':
    'text name = ""\nstate q = []\nbutton Add => q=append(q,name)\nbutton Next if len(q)>0 => q=remove(q,0)\nlist Line = q',
  'ko-score': 'num a = 0\nnum b = 0\nbutton 청 => a+=1\nbutton 백 => b+=1\nshow 차 = abs(a-b)',
  'en-stamp': 'num n = 0\nbutton Visit => n+=1\nbutton Redeem if n>=9 => n-=9',
  'ko-cycle': 'state n = 0\nbutton 다음 => n=(n+1)%3\nshow 차례 = ["민지","유나","준호"][n]',
  'en-ballot':
    'num a = 0\nnum b = 0\nnum c = 0\nbutton Pear => a+=1\nbutton Lime => b+=1\nbutton Fig => c+=1\nshow Total = a+b+c',
  'ko-seats': 'state a = repeat(0,18)\ngrid 좌석 = 6,a => a=set(a,i,1-it)\nshow 남음 = 18-sum(a)',
  'en-dispatch': 'num a = 8\nnum b = 3\nbutton Send if a>=2 => a-=2; b+=2',
  'ko-oven': 'num 열 = 20\nbutton 가열 => 열+=35\nbutton 냉각 => 열=max(20,열-15)',
  'en-climb': 'num rise = 1\nnum run = 1\nshow Grade = rise*100/run',
  'ko-round': 'num n = 1\nshow 답 = ceil(n/8)',
  'en-flip': 'state flag = true\nbutton Flip => flag=!flag\nshow Sign = flag?"OPEN":"BUSY"',
  'en-weight':
    'num mass = 0\nstate bag = []\nbutton Save => bag=append(bag,mass)\nlist History = bag\nshow Low = len(bag)?min(bag):0\nshow High = len(bag)?max(bag):0',
  'ko-exchange': 'num 돌 = 14\nnum 보석 = 0\nbutton 교환 if 돌>=5 => 돌-=5; 보석+=2',
  'en-inspect':
    'state ok = 0\nstate n = 0\nbutton Pass => ok+=1; n+=1\nbutton Fail => n+=1\nshow P = n?100*ok/n:0',
  'ko-swap': 'text 좌 = ""\ntext 우 = ""\nstate tmp = ""\nbutton 교체 => tmp=좌; 좌=우; 우=tmp',
}

test('positive and negative controls for each independent functional probe', async () => {
  const fixtures = []
  for (const file of ['prompts', 'holdout']) {
    const text = await readFile(
      new URL('../research/generation/' + file + '.jsonl', import.meta.url),
      'utf8'
    )
    fixtures.push(...text.trim().split('\n').map(JSON.parse))
  }
  assert.deepEqual(
    Object.keys(references),
    fixtures.map((r) => r.id)
  )
  for (const { id, request } of fixtures) {
    const example = 'app Reference\n' + references[id]
    const stream = await Array.fromAsync(programStream([example]))
    assert.equal(stream.at(-1).source, example)
    assert.equal(passes(id, example), true, id)
    assert.equal(passes(id, 'app Wrong\nnum y = 6\nbutton X => y+=1'), false, id)
    const inferred = plan(request)
    if (inferred) {
      assert.equal(inferred.length, 1)
      assert.equal(inferred[0].type, 'program', 'Avoid substituting a catalog item for ' + id)
      assert.ok(passes(id, inferred[0].source), 'Wrong inferred behavior for ' + id)
    }
  }
})
test('a display cannot contradict the underlying count for the stamp prompt', () => {
  assert.equal(
    passes('en-stamp', 'app Loyalty\n' + references['en-stamp'] + '\nshow Balance = n%9'),
    false
  )
})
test('a full house cannot display a false vacancy flag', () => {
  const app = 'app Seats\n' + references['ko-capacity'] + '\nshow 만석상태 = '
  assert.equal(passes('ko-capacity', app + 'false'), false)
  assert.equal(passes('ko-capacity', app + 'room==0'), true)
})
test('a lower threshold should not create a hidden upper cap', () => {
  assert.equal(
    passes('ko-oven', 'app Heat\n' + references['ko-oven'].replace('열+=35', '열=min(100,열+35)')),
    false
  )
})

test('the external stories require both correct defaults and two live recalculations', async () => {
  const stories = (
    await readFile(new URL('../research/generation/stories.jsonl', import.meta.url), 'utf8')
  )
    .trim()
    .split('\n')
    .map(JSON.parse)
  const controls = [
    [16, '(x-3-4)*2'],
    [2, 'x+x/2'],
    [80000, 'x*1.5-50000'],
    [60, '3*3*x'],
    [20, 'x*3-15-25'],
    [16, 'floor(x/2)*8+(x%2)*5'],
    [20, 'x+4*x+8*x'],
    [200, 'x*0.4/2+20+x/2'],
    [60, '3*x-0.5*30-1.5*80'],
    [45, '10*min(40,x)+12*max(0,x-40)'],
  ]
  assert.equal(stories.length, controls.length)
  for (const [i, [start, expression]] of controls.entries()) {
    const id = 'story-' + (i + 1)
    assert.equal(stories[i].id, id)
    const base = 'app Reference\nnum x = ' + start + '\nshow Result = '
    assert.equal(passes(id, base + expression), true, id)
    assert.equal(passes(id, base + expression.replace(/\bx\b/g, String(start))), false, id)
  }
})
