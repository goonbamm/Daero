// Only archived submissions and separately authored witnesses are packaged.
// This build does not import the planner, the language parser or model.
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { readFileSync, writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { build } from 'esbuild'
import { cases, prove } from '../represent/check.mjs'
import { read, lines } from '../../field/mask.mjs'
import { valid } from '../../../../public/schema.js'
const loc = (p) => new URL(p, import.meta.url)
const field = (name) => read(loc('../../field/data/' + name + '.json'))
const input = (path) => readFileSync(loc(path), 'utf8')
const titles = {
  A01: '세 사람 여행 정산',
  A03: '교대 휴무일',
  A06: '세 칸 이어 놓기',
  A07: '서울과 뉴욕 시차',
  A10: '다음 책 투표',
  A11: '목도리 단수',
  A12: '교실 짝 짓기',
  A13: '스콘 재료 환산',
  A14: '행사 이름 글자 수',
  A16: '도서관 반납 순서',
  B01: '밥값과 택시비',
  B03: '냉동밥 재고',
  B04: '연극 대사 연습',
  B05: '야간 근무 시간',
  B06: '가게에서 보여 줄 말',
  B08: '자원봉사 안내문',
  B09: '마지막 돌',
  B10: '함께 가고 싶은 곳',
  B12: '산책 중 만난 새',
  B13: '소설 인물 관계',
  H1a: '가장 따뜻한 어항',
  H1b: '매점별 대기 인원',
  H2a: '목표 매출을 넘긴 부스',
  H2b: '걷기 목표를 넘긴 사람',
  H3a: '동네별 담요 평균',
  H3b: '아이들 독서 시간',
  H4a: '사람별 야간 근무',
  H4b: '망원경별 관측 시간',
  H5a: '팀별 점수 상한',
  H5b: '출장비 합계 상한',
  H6a: '택시비 건별 한도',
  H6b: '하루 봉사 시간 한도',
  H7a: '반납일이 지난 소품',
  H7b: '소비기한이 된 식품',
  H8a: '다트 평균 거리',
  H8b: '미니카 평균 기록',
}
const scripts = (t) => ({ steps: t.coverage.map((xs) => Math.max(...xs) + 1), ui: t.ui })
function pack() {
  const goals = field('goals'),
    scores = field('score')
  const bank = lines(loc('../../field/data/review.jsonl.gz'))
  const reviews = field('review1')
  const bindings = field('bindings')
  const demos = cases()
  const { work, records } = prove(demos)
  assert.deepEqual(JSON.parse(JSON.stringify(records)), read(loc('../represent/summary.json')))
  assert.deepEqual(
    Object.keys(titles).sort(),
    demos.map((t) => t.id)
  )
  return demos.map((manual, i) => {
    const id = manual.id
    const reference = work[i].submissions[0]
    const goal = goals.find((r) => r.id === id)
    const result = scores.rows.find((t) => t.id === id)
    const first = result.arms.lab
    const items = bank.find((t) => t.id === id)?.submissions ?? []
    assert(!first.direct || result.pool[result.chosen] === first.token)
    const ids = [...new Set([first.token, ...result.pool])]
    const answers = ids.map((token, j) => {
      if (!token) return { token: null }
      const { source, tools } = items.find((row) => row.token === token)
      assert(!tools && source && valid([{ type: 'program', source }]))
      const vote = scores.votes[token]
      const binding = bindings.find((t) => t.token === token)
      const replay = !!(binding?.ui && binding.coverage.length === goal.steps.length)
      assert(!vote.success || replay)
      if (j === 0) assert.equal(vote.success, first.success)
      return {
        token,
        source,
        ok: vote.success,
        index: result.pool.indexOf(token),
        reason: reviews.find((r) => r.token === token).reason,
        script: replay ? scripts(binding) : null,
      }
    })
    assert(valid([{ type: 'program', source: reference.source }]))
    return {
      id,
      title: titles[id],
      text: goal.text,
      guide: goal.steps,
      ms: first.ms,
      route: first.route,
      answers,
      manual: {
        source: reference.source,
        scope: id[0] === 'H' ? goal.criteria : manual.scope,
        slots: manual.slots?.length ?? 0,
        script: scripts(manual),
      },
    }
  })
}
const digest = (code) => createHash('sha256').update(code).digest('base64')
export async function bundle() {
  const data = pack()
  const { outputFiles } = await build({
    entryPoints: [fileURLToPath(loc('./viewer.js'))],
    bundle: true,
    minify: true,
    charset: 'utf8',
    format: 'iife',
    target: 'es2022',
    legalComments: 'none',
    write: false,
    define: { __CASES__: JSON.stringify(data) },
  })
  const script = outputFiles[0].text
  assert(!/<\/script/i.test(script))
  const landscape =
    'data:image/webp;base64,' +
    readFileSync(loc('../../../../public/valley.webp')).toString('base64')
  const css =
    input('../../../../public/widgets.css').replaceAll('./valley.webp', landscape) +
    '\n' +
    input('./viewer.css')
  assert(!/<\/style/i.test(css))
  const replacements = {
    style: css,
    logo: input('../../../../public/logo.svg'),
    license: input('../../../../LICENSE').replaceAll('&', '&amp;').replaceAll('<', '&lt;'),
    script,
    hash: digest(script),
  }
  const html = input('./shell.html')
    .replace('<!-- bundled-script -->', '<script>{{script}}</script>')
    .replaceAll(/\{\{(\w+)\}\}/g, (_, k) => {
      assert(Object.hasOwn(replacements, k))
      return replacements[k]
    })
  assert(html.includes('<script>' + script + '</script>') && html.includes(css))
  assert(html.includes('sha256-' + digest(script)) && html.includes(replacements.logo))
  assert(html.includes(replacements.license))
  return html
}
if (import.meta.main) {
  const path = process.argv[2]
  assert(path, 'Supply a new output HTML path')
  const html = await bundle()
  writeFileSync(path, html, { flag: 'wx' })
  console.log(Buffer.byteLength(html), 'bytes in the offline comparison')
}
