// Confirm what a blanket fallback removal would lose on the public demos.
import assert from 'node:assert/strict'
import { writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { lines, read, sha } from '../field/mask.mjs'
import { execute } from '../field/action.mjs'
import { binding } from './represent/translate.mjs'
const actions = {
  example1(t) {
    t.set('금액_원', 90000)
    t.press('저축')
    t.expect('남은 금액 · 원', 360000, {}, 'output[aria-label="남은 금액 · 원"]')
    t.expect('달성률', 0.2, {}, 'output[aria-label="달성률"]', '20%')
    t.set('금액_원', 45000)
    t.press('저축')
    t.expect('남은 금액 · 원', 315000, {}, 'output[aria-label="남은 금액 · 원"]')
  },
  example2(t) {
    for (const who of ['가', '나', '다']) {
      t.set('참여자', who)
      t.press('참여자 추가')
    }
    t.set('참여자', '가')
    t.set('결제_원', 90000)
    t.press('결제 기록')
    const label = '정산 · 받으면 +, 내면 −'
    t.expect(label, [
      ['가', 90000, 30000, 60000],
      ['나', 0, 30000, -30000],
      ['다', 0, 30000, -30000],
    ])
    t.set('참여자', '나')
    t.set('결제_원', 30000)
    t.press('결제 기록')
    t.expect(label, [
      ['가', 90000, 40000, 50000],
      ['나', 30000, 40000, -10000],
      ['다', 0, 40000, -40000],
    ])
  },
  example3(t) {
    const add = (n, d) => {
      t.set('식재료', n)
      t.set('소비기한', d)
      t.press('추가')
    }
    const label = '누르면 완료',
      selector = '.pg-caption:text-is("누르면 완료") + .pg-list'
    add('배', '2028-01-03')
    add('콩', '2027-12-31')
    const rows = [
      ['콩', '2027-12-31'],
      ['배', '2028-01-03'],
    ]
    t.expect(
      label,
      rows,
      {},
      selector,
      rows.map((r) => r.join(' · '))
    )
    t.press(label, 0, selector + ' > button:nth-child(1)')
    t.expect(label, [rows[1]], {}, selector, [rows[1].join(' · ')])
  },
  example6(t) {
    t.set('개당_가격_원', 1600)
    t.set('수량', 3)
    t.set('배송비_원', 1200)
    t.set('인원', 2)
    t.expect('한 명당 금액 · 원', 3000)
    t.set('인원', 3)
    t.expect('한 명당 금액 · 원', 2000)
  },
}
const [, ...rows] = lines(new URL('./paired.jsonl.gz', import.meta.url))
const work = [],
  scripts = [],
  summary = []
for (const [id, act] of Object.entries(actions)) {
  const trials = rows.filter((r) => r.id === id)
  const replies = trials.filter((r) => r.arm === 'lab')
  const { source } = replies[0]
  assert(source && trials.length === 4 && replies.length === 2)
  assert(replies.every((t) => t.source === source && t.route === '목적에서 설계'))
  assert(trials.filter((t) => t.arm === 'omit').every((t) => t.declined))
  const t = binding(id, '기존 공개 예시의 입력과 결과를 변경해 확인한다.')
  act(t)
  const vm = execute(source, t.vm)
  assert(vm.pass, JSON.stringify(vm))
  work.push({ id, submissions: [{ token: id, source }] })
  scripts.push(t.out)
  summary.push({ id, sourceHash: sha(source), vm })
}
const [cmd, directory] = process.argv.slice(2)
if (cmd === 'prepare') {
  const save = (f, s) => writeFileSync(join(directory, f), s + '\n', { flag: 'wx' })
  save('review.jsonl', work.map((t) => JSON.stringify(t)).join('\n'))
  save('scripts.json', JSON.stringify(scripts, null, 2))
} else {
  assert(cmd === 'check')
  const ui = read(new URL('./restored.json', import.meta.url))
  assert.equal(ui.rows.length, 4)
  for (const [i, v] of ui.rows.entries()) {
    assert(v.pass && v.token === summary[i].id)
    assert(v.entries.length === summary[i].vm.events.length && v.entries.every((e) => e.pass))
  }
  console.log(JSON.stringify(summary, null, 2))
}
