import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { readFileSync, writeFileSync } from 'node:fs'
import { createMachine } from '../../public/program.js'

// Manual decisions in masked input order. Refuse to reuse judgments on changed inputs.
const batches = {
  free: ['f0a345f6ba6644131a3ba41be4c4dea58c2254b807a04fd5e7a1ad1f97664ba3', [
    '주별 거리 평균만 구하고 시간과 코스를 입력받지 않는다.',
    '기기 사용 상태만 관리하며 가구 배치와 충돌 검사가 없다.',
    '기기 사용 상태만 관리하며 색칠할 격자가 없다.',
    '색별 시간 합계만 있고 대칭 색칠과 지우기가 없다.',
    '날짜별로 한 값만 저장해 사람별 응답을 순환할 수 없다.',
    '두 항목만 저장하며 월별 상담 시간 집계가 없다.',
    '시간만 합산하며 남은 거리별 필요 페이스가 없다.',
    '가방별 체크만 가능하며 물건의 수량과 무게를 관리하지 않는다.',
    '두 수를 더할 뿐 무늬 단위에 맞는 코 수를 계산하지 않는다.',
    '항목별 비율만 구하며 두 사람의 요금 배분이 없다.',
    '재고만 관리하며 일정 재정렬과 시간 계산이 없다.',
    '정률 할인 한 가지만 계산하며 한도와 배송비 비교가 없다.',
    '수량 대신 배송비에 500 기준을 적용하고 할인을 계산하지 않는다.',
    '이름 목록만 관리하며 가구 치수와 회전을 지원하지 않는다.',
    '점수를 합산할 뿐 가중치와 필요 기말 점수를 계산하지 않는다.',
    '운동 시간 합계만 표시하며 자동 진행과 일시정지가 없다.',
    '할 일 완료 표시만 지원하며 수량과 단가 입력이 없다.',
    '지출별 합계만 구하며 결제자와 분담자를 지정할 수 없다.',
    '제작 상태만 관리하며 쿠폰별 실결제액 비교가 없다.',
    '사람별 건수만 집계하며 연도 선택과 참석 도서 목록이 없다.',
  ]],
  state: ['c92ba87d143dcdf10be96f1b33b23b3ff7ad03e560988b4228aad8c1980cfa63', [
    '희망자별 수치만 더하고 고양이별 입양 단계를 관리하지 않는다.',
    '제출과 검토만 가능하며 대출자 기록과 반납이 없다.',
    '수거 후 사용 가능으로 돌아가며 점검과 수리가 없다.',
    '접수 취소가 없고 완료 건을 다시 열 수 있다.',
    '신청 단계 기권이 없고 반려 후에도 재제출할 수 있다.',
    '수치 평균만 구하며 대여와 점검 단계가 없다.',
    '승인 후 발행 단계가 없고 반려 시 초안으로 돌아가지 않는다.',
    '반납과 수리 완료 직후 점검 없이 재대여할 수 있다.',
    '고객명별 수치만 기록하며 수리와 취소 단계가 없다.',
    '승인 여부를 직접 입력하며 검토와 발행 순서를 강제하지 않는다.',
    '작업 완료에 냉각 회차별 온도 제한이 없다.',
    '등록 목록만 있고 예선과 결승 전환이 없다.',
    '작업 시작에 희망자가 필요 없고 시험 입양 단계가 없다.',
    '두 발표를 동시에 시작할 수 있고 일시정지가 없다.',
    '촬영 시간 입력과 같은 시간 중복 확정 차단이 없다.',
    '완성 후에도 픽업으로 상태가 바뀌어 완료가 최종 상태가 아니다.',
    '완성에서 제조 중으로 되돌릴 수 없고 접수 취소가 가능하다.',
    '발표자별 수치만 받으며 진행과 일시정지가 없다.',
    '관리번호별 평균만 있고 대출자 갱신과 반납이 없다.',
    '팀별 수치만 더하며 테이블 예약과 이용 상태가 없다.',
    '온도를 합산하며 가열과 냉각 순서 및 꺼내기 제한이 없다.',
    '빈 테이블에서 바로 시작할 수 없고 종료 후 빈 상태로 돌아가지 않는다.',
    '수거에 온도 입력이 필요 없으며 작품을 기록하지 않는다.',
    '음료별 최솟값만 계산하며 주문 상태가 없다.',
    '완료 후 할 일로만 돌아가며 제조 단계 복귀와 수령이 없다.',
    '건조 표시 없이도 기준일을 덮어쓸 수 있다.',
  ]],
}

function probe(source) {
  const m = createMachine(source)
  const initial = m.view
  const field = (label) => m.view.find((v) => v.label === label)
  const act = (label, i) => assert.equal(m.press(label, i), true)
  if (field('현황')?.kind === 'table') {
    const first = m.view.find((v) => v.kind === 'button' && v.label !== '등록')
    assert.equal(m.press(first.label), false)
    for (const name of ['가', '나']) {
      m.set('이름', name)
      act('등록')
    }
    act('선택', 0)
    const before = m.view
    const [a, b] = field('현황').value
    act(first.label)
    const [changed, other] = field('현황').value
    assert.notEqual(changed[1], a[1])
    assert.deepEqual(other, b)
    assert.equal(m.press(first.label), false)
    assert(m.undo())
    assert.deepEqual(m.view, before)
    act(first.label)
    act('선택', 1)
    act(first.label)
    assert.deepEqual(field('현황').value.map((row) => row[1]), [changed[1], changed[1]])
  } else {
    for (const v of initial) {
      if (v.kind === 'text') m.set(v.label, v.format === 'date' ? '2026-05-04' : '가')
      if (v.kind === 'num') m.set(v.label, 2)
    }
    const button = m.view.find((v) => v.kind === 'button' && v.enabled !== false)
    if (button) act(button.label)
    assert.notDeepEqual(m.view, initial)
    assert(m.canUndo)
    assert(m.undo())
  }
}

for (const [group, [digest, reasons]] of Object.entries(batches)) {
  const dir = new URL('./results/' + group + '/', import.meta.url)
  const data = readFileSync(new URL('review.jsonl', dir), 'utf8')
  assert.equal(createHash('sha256').update(data).digest('hex'), digest)
  const rows = data.trim().split('\n').map(JSON.parse)
  assert.equal(new Set(rows.map((r) => r.key)).size, reasons.length)
  assert.equal(rows.length, reasons.length)
  const results = rows.map(({ key, specs }, i) => {
    assert.equal(specs.length, 1)
    probe(specs[0].source)
    return JSON.stringify({ key, pass: false, reason: reasons[i] })
  })
  const target = new URL('reviews.jsonl', dir)
  const output = results.join('\n') + '\n'
  try {
    writeFileSync(target, output, { flag: 'wx' })
  } catch (error) {
    if (error.code !== 'EEXIST') throw error
    assert.equal(readFileSync(target, 'utf8'), output)
  }
  console.log(group, rows.length, 'VM probes, 0 passes')
}
