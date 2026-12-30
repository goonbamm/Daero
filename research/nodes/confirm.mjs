import { createMachine } from '../../public/program.js'
import { lines, read, jsonl, archive } from './blind/common.mjs'
import assert from 'node:assert/strict'
import { fileURLToPath } from 'node:url'
const eq = assert.deepEqual
for (const set of ['free', 'state']) {
  const dir = fileURLToPath(new URL('./results/' + set + '/', import.meta.url))
  const packet = lines(read(dir + 'review.jsonl'))
  const reasons = (
    set === 'free'
      ? '통과|통과|추첨 누락|통과|폭 역산 누락|통과|균등 배분 누락|통과|방문 제외 추첨 불가|통과|통과|차감 불가|인원 없음|공제 누락|통과|통과|동전별 집계 없음|방문 구분 없음|시각 입력 없음|통과|통과|찬성률 없음|통과|통과|명중률 없음|검침 차이 없음|중량 계산 없음|통과'
      : '통과|차감 누락|비율 누락|잔고 미만 출금 허용|통과|잔액 보호 없음|통과|통과|승패 증가 버튼 없음|통과|정오 분리와 비율 누락|표 차이 없음|추첨 없음|통과|통과|일괄 삭제 없음|통과|통과|통과|당첨자가 자동 제외되지 않음|호출 없음|통과|통과'
  ).split('|')
  eq(reasons.length, packet.length)
  const grades = packet.map(({ key, specs }, i) => {
    const reason = reasons[i],
      pass = reason === '통과'
    if (pass) {
      const m = createMachine(specs[0].source)
      const press = (label, index) => assert(m.press(label, index))
      const put = (name, x) => assert(m.set(name, x))
      const show = () => m.view.filter((v) => v.kind === 'show').map((v) => v.value)
      const get = (name) => m.view.find((v) => v.label === name).value
      const enter = (key, values) => {
        for (const v of values) {
          put(key, v)
          press('추가')
        }
      }
      const id = set[0] + i
      switch (id) {
        case 'f0':
          for (const x of ['A', 'B']) {
            put('앞면', x)
            put('뒷면', x + '1')
            press('카드 추가')
          }
          press('복습 시작')
          {
            const first = get('문제')
            for (const action of ['다시 볼게요', '맞았어요']) {
              press('정답 확인')
              eq(get('정답'), get('문제') + '1')
              press(action)
            }
            press('오답만 다시')
            eq(get('문제'), first)
            eq(get('남은 카드'), 1)
          }
          break
        case 'f1':
          enter('거리', [35, 20, 10])
          eq(show(), [65, 15])
          break
        case 'f27':
          enter('시간', [90, 1, 2, 3, 4, 5])
          eq(show(), [3, 90])
          break
        case 'f3':
        case 'f5':
        case 's13':
        case 's18':
        case 's21': {
          const old = ['f3', 's21'].includes(id)
          enter('이름', ['A', 'B', 'C'])
          if (['s13', 's21'].includes(id)) {
            put('이름', 'A')
            assert(!m.press('추가'))
          }
          if (id !== 's18') press(old ? '대기열 · 눌러서 삭제' : '눌러서 삭제', 1)
          press(old ? '다음 호출' : '호출')
          eq(get(old ? '현재 호출' : '선택'), 'A')
          eq(get(old ? '전체' : '인원'), id === 's18' ? 2 : 1)
          eq(get(old ? '다음 순서' : '다음'), id === 's18' ? 'B' : 'C')
          break
        }
        case 'f7':
          for (const n of [100, 200]) {
            put('금액', n)
            eq(show(), [n / 4, n * 0.75])
          }
          break
        case 'f9':
        case 'f20':
        case 'f23':
        case 's7':
        case 's9':
        case 's17': {
          const [a, b] = m.view.filter((x) => x.kind === 'button').map((v) => v.label)
          press(a)
          press(b)
          press(a)
          press(a)
          eq(show(), [
            3,
            1,
            ...{ f9: [4, 75], f20: [75], f23: [75], s7: [4, 2], s9: [75, 2], s17: [4, 75] }[id],
          ])
          if (id === 'f9') {
            assert(m.undo())
            eq(show().slice(0, 3), [2, 1, 3])
          }
          if (['s9', 'f20', 'f23'].includes(id)) {
            press('전체 비우기')
            assert(show().every((x) => x === 0))
          }
          break
        }
        case 'f10':
        case 's4':
        case 's22': {
          const old = id === 's22',
            field = old ? '후보' : '이름'
          enter(field, ['A', 'B'])
          put(field, 'A')
          assert(!m.press('추가'))
          press(old ? '목록 · 눌러서 삭제' : '눌러서 삭제', 0)
          press(old ? '뽑기' : '추첨')
          eq(old ? get('추첨 결과')[0] : get('선택'), 'B')
          break
        }
        case 'f14':
        case 'f22': {
          const study = id === 'f14'
          for (const [x, y] of [
            ['A', 6],
            ['B', 4],
            ['A', 10],
          ]) {
            put(study ? '과목' : '가게', x)
            put(study ? '시간' : '금액', y)
            press('추가')
          }
          eq(
            m.view.find((v) => v.kind === 'table').value,
            study
              ? [
                  ['A', 16, 6],
                  ['B', 4, 4],
                ]
              : [
                  ['A', 8, 16],
                  ['B', 4, 4],
                ]
          )
          break
        }
        case 'f15':
        case 's16':
          put('수량', 9)
          press('더하기')
          put('수량', 3)
          press('빼기')
          eq(show(), [6])
          assert(m.undo())
          eq(show(), [9])
          break
        case 'f19':
          put('연비_km_per_L', 10)
          put('리터당_가격_원', 100)
          for (const v of [50, 80]) {
            put('주행_거리_km', v)
            eq(show(), [v / 10, v * 10])
          }
          break
        case 's0':
          enter('이름', ['A', 'B'])
          press('눌러서 삭제', 0)
          eq(show(), [1])
          press('전체 비우기')
          eq(show(), [0])
          break
        case 's6':
        case 's14': {
          const [a, b] = m.view.filter((v) => v.kind === 'button').map((v) => v.label)
          press(a)
          press(a)
          press(b)
          eq(show(), [1])
          m.reset()
          eq(show(), [0])
          break
        }
        default:
          throw Error(id)
      }
    }
    return { key, pass, reason: pass ? '필수 동작과 결과를 VM에서 확인' : reason }
  })
  archive(dir + 'reviews.jsonl', jsonl(grades))
}
