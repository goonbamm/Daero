// Offline diagnosis only. The test operator can see the intended answer.
// No product code learns which recognition event would have passed.
import assert from 'node:assert/strict'
import { readFileSync, mkdtempSync, rmSync } from 'node:fs'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { execFileSync } from 'node:child_process'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { lines, sha } from './audit.js'
import { check } from './diagnose.js'

const root = fileURLToPath(new URL('.', import.meta.url))
const read = (file) => readFileSync(join(root, file), 'utf8')
const raw = read('corpus/ratios.jsonl')
const goals = lines(raw)
const lock = JSON.parse(read('ratios.lock.json'))
const voice = JSON.parse(read('../results/purpose/ratios-after.json'))
assert.equal(sha(raw), lock.corpus)
assert.equal(voice.corpusHash, lock.corpus)
assert.equal(read('../results/purpose/ratios-after.rev').trim(), lock.after)
const current = process.argv.includes('--current')
assert.match(lock.after, /^[0-9a-f]{40}$/)
const tmp = mkdtempSync(join(tmpdir(), 'daero-readings-'))
try {
  if (!current) {
    const payload = execFileSync('git', ['archive', lock.after, 'public', 'package.json'], {
      cwd: root + '/../..',
      maxBuffer: 32 * 1024 * 1024,
    })
    execFileSync('tar', ['-xf', '-', '-C', tmp], { input: payload })
  }
  const { plan } = await import(
    pathToFileURL(join(current ? root + '/../..' : tmp, 'public/index.js'))
  )
  const rows = goals.map((g, i) => {
    const r = voice.logs[i]
    assert.equal(g.id, r.id)
    const prior = r.events.slice(0, -1).map((a) => a[1])
    const one = (text) => Boolean(text && check(g, plan(text)?.[0]?.source).passed)
    const early = prior.some(one)
    const last = one(r.events.at(-1)?.[1])
    const main = one(r.review?.[1])
    const alt = one(r.review?.[2])
    const candidate = one(r.candidate?.[1])
    const any = early || last || main || alt || candidate
    return {
      id: r.id,
      voice: r.passed,
      early,
      last,
      main,
      alt,
      candidate,
      any,
      text: one(g.request),
    }
  })
  const keys = ['voice', 'early', 'last', 'main', 'alt', 'candidate', 'any', 'text']
  const table = [
    [
      '번호',
      '실제 음성',
      '이전 이벤트',
      '마지막 이벤트',
      '검토 원문',
      '두 번째 인식',
      '선택 후보',
      '어느 하나',
      '글 원문',
    ],
    Array(keys.length + 1).fill('---'),
    ...rows.map((r) => [r.id, ...keys.map((k) => (r[k] ? '✓' : '—'))]),
    ['통과', ...keys.map((k) => rows.filter((r) => r[k]).length)],
  ]
  const extra = rows.filter((r) => r.any && !r.voice).map((r) => r.id)
  const doc =
    [
      '# 중간 인식 문장 하나를 잘 고르면 얼마나 달라지는가',
      '[음성·글 원본](RATIOS-RESULTS.md) · [각 인식 이벤트](../results/purpose/ratios-after.json) · [검사 코드](rate-paths.js)',
      '실제 음성 열은 Chromium에서 최종 결과가 유지된 건수다. 나머지는 기록을 읽은 뒤 각 문장을 독립적인 글 입력으로 처리하고 같은 값 변경 검사를 실행한 결과다. ' +
        (current
          ? '현재 작업 사본을 사용했다.'
          : '실험에 사용한 ' + lock.after.slice(0, 7) + '의 설계기를 불러왔다.') +
        ' 조작 시간이나 음성 인식 시간을 다시 재지 않았다.',
      '이전 이벤트는 마지막을 제외한 모든 화면 입력 중 하나라도 맞은 경우다. 검토 원문, 두 번째 인식, 선택 후보는 각각 저장된 review의 두 문장과 candidate 기록이다. 어느 하나 열에서는 이 모든 문장과 마지막 이벤트까지 정답을 보고 고를 수 있다. 글 원문은 선택지에서 제외했다. 인식 문장을 편집하거나 서로 조합하지 않았다.',
      table.map((row) => '| ' + row.join(' | ') + ' |').join('\n'),
      '실제 음성에서 놓친 문장 중 사후에 하나를 골라 추가할 수 있었던 질문은 ' +
        extra.length +
        '건이다.' +
        (extra.length ? ' 해당 번호는 ' + extra.join(', ') + '이다.' : '') +
        ' 실제 사용자는 정답을 미리 알 수 없다. 이 수치는 같은 설계기로 저장된 문장 중 하나를 고르는 방식에만 해당한다. 인식기나 설계기를 바꾸면 결과도 달라진다.',
      'Git 이력이 있는 저장소 루트에서 `node research/purpose/rate-paths.js --check`로 확인한다. `--current`를 쓰면 현재 작업 사본의 진단만 출력한다.',
    ].join('\n\n') + '\n'
  if (process.argv.includes('--check')) {
    assert.ok(!current)
    assert.equal(doc, read('RATE-PATHS.md'))
    console.log('Replayed every rate recognition variant at', lock.after)
  } else process.stdout.write(doc)
} finally {
  rmSync(tmp, { recursive: true, force: true })
}
