// Document the missing operation identified on manual inspection of each
// first program. The two partial solutions below also have executable probes.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createMachine } from '../../public/program.js'
const read = (name) => readFileSync(new URL(name, import.meta.url), 'utf8')
const [meta, ...rows] = read('open-runs.jsonl').trim().split('\n').map(JSON.parse)
const goals = JSON.parse(read('open.json'))
const missing = {
  A01: '개인 주문과 공동 요리마다 비용을 부담할 사람을 따로 정할 수 없다.',
  A02: '오르막 시간이 늘어나면 하산 시간도 늘어나는 조건을 반영하지 못한다.',
  A03: '두 가지 병 크기와 종류별 재고를 모두 적용할 수 없다.',
  A04: '한자와 정답을 대조하고 틀린 문제만 재출제할 수 없다.',
  A05: '두 가방의 무게 한도를 따로 유지하면서 물건을 옮길 수 없다.',
  A06: '여러 사람의 시간 구간을 교차해 각 구간의 마지막 시작 시각을 구하지 못한다.',
  A07: '보증금과 도보 시간 한도를 동시에 적용하면서 월세와 관리비 합계를 비교할 수 없다.',
  A08: '읽은 책을 제외한 다음 사람별 첫 유효 표만 합산하지 못한다.',
  A09: '사람마다 기록 세 개에서 가장 짧은 하나만 제외할 수 없다.',
  A10: '배우별 등장 장면과 의상 교체 사이의 시간 부족을 판정하지 못한다.',
  A11: '품종별 발아율과 목표에 추가로 필요한 정수 개수를 계산하지 못한다.',
  A12: '선택한 메뉴끼리 재료를 합치고 집에 있는 양을 한 번만 차감하지 못한다.',
  B01: '잔 수와 원두 비율을 적용한 뒤 얼음의 무게를 빼지 못한다.',
  B03: '마지막으로 읽은 쪽 다음부터 가능한 날짜마다 페이지 구간을 배분하지 못한다.',
  B04: '서로 다른 액자 폭을 누적하면서 균등 여백으로 위치를 계산하지 못한다.',
  B05: '두 가방 사이에 물건을 옮길 때 양쪽 잔여 무게를 동시에 갱신할 수 없다.',
  B06: '공연 사이의 교체 시간을 더해 팀별 시작 시각과 종료 시각 초과분을 구하지 못한다.',
  B07: '두 재료 중 먼저 소진되는 재료에 맞춰 생산 수와 양쪽 잔량을 구하지 못한다.',
  B08: '두 희망 목록의 교집합에서 이미 본 작품과 시간 초과 작품을 모두 제외하지 못한다.',
  B09: '두 사람의 시간 구간 교집합을 수업 길이에 따라 거르고 시작 가능한 마지막 시각을 구하지 못한다.',
  B10: '필수 재료가 모두 있는 요리만 골라 오늘까지 쓸 재료 수로 정렬할 수 없다.',
  B11: '팀별 승점을 누적하고 승점이 같으면 골 득실 차로 순위를 정할 수 없다.',
  B12: '늘림 횟수의 상한이 없다. 목표를 달성한 뒤 다음 늘림을 중단하지 못한다.',
}
function probe(r) {
  const trace = []
  if (r.declined || !r.source) return trace
  const vm = createMachine(r.source)
  if (r.id === 'A07' && r.arm === 2 && r.route.includes('Graph Transformer')) {
    for (const [label, price, fee] of [
      ['솔집', 500000, 80000],
      ['달집', 530000, 30000],
      ['별집', 450000, 20000],
    ]) {
      assert.ok(
        vm.set('항목', label) && vm.set('값', price) && vm.set('추가값', fee) && vm.press('추가')
      )
      trace.push({ label, price, fee, minimum: vm.view.find((x) => x.label === '최소').value })
    }
    assert.equal(trace.at(-1).minimum, 470000)
    trace.at(-1).expectedWithDepositLimit = 560000
  }
  if (r.id === 'B12' && r.arm === 2 && r.route.includes('Graph Transformer')) {
    assert.ok(vm.set('알림간격', 4))
    for (let i = 1; i <= 13; i++) {
      assert.ok(vm.press('추가'))
      if ([7, 8, 13].includes(i))
        trace.push({ rows: i, untilNext: vm.view.find((x) => x.label === '다음 알림까지').value })
    }
    assert.equal(trace.at(-1).untilNext, 3)
    trace.at(-1).expected = 'No further increases'
    assert.ok(vm.press('차감') && vm.press('차감'))
    trace.push({ rows: 11, untilNext: vm.view.find((x) => x.label === '다음 알림까지').value })
  }
  return trace
}
missing.B02 =
  '총액과 인원수만 입력할 수 있어 각 사람의 선결제액을 기준으로 송금액을 계산할 수 없다.'
assert.equal(rows.length, 6 * goals.length)
const result = goals.map(({ id }, i) => {
  const first = rows.slice(i * 6, i * 6 + 3).sort((a, b) => a.arm - b.arm)
  assert.ok(missing[id])
  const programs = first.map((r, arm) => {
    assert.equal(r.id, id)
    assert.equal(r.arm, arm)
    assert.ok(r.j < 3)
    return {
      arm: meta.arms[r.arm],
      j: r.j,
      route: r.route,
      declined: r.declined,
      pass: false,
      trace: probe(r),
    }
  })
  return { id, missing: missing[id], programs }
})
console.log(
  JSON.stringify(
    {
      scope:
        'Manual first-attempt review. Two partial graph programs probed in the VM. Inspect programs and screens using id and j in open-runs.jsonl.',
      result,
    },
    null,
    2
  )
)
