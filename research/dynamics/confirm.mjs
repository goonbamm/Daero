import assert from 'node:assert/strict'
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { createMachine } from '../../public/program.js'

// Human review of blinded packets. An unseen key requires fresh review.
const failures = {
  '03d78afa592202d2': '정수만 이체할 수 있고 받는 탱크의 용량 검사와 이동 시각 기록이 없다.',
  '07c7e7b447bd40d0':
    '개별 상품이 3만 원 이상일 때만 합산하며 장바구니 합계에 대한 할인 계산이 없다.',
  '089b58aa5a99a99f': '체크한 건수만 세며 회원별 잔여 횟수와 입퇴장 상태를 관리하지 않는다.',
  '1a2672b6a63a1321': '금액을 인원으로 나눌 뿐 월별·책별 투표 한도와 회수, 마감 처리가 없다.',
  '35aa5d211b59b84f':
    '이름을 순서대로 호출하지만 가족 인원과 정원을 확인하지 않고 취소 후 자동 승급도 없다.',
  '36138065e63fe223': '입력값의 최솟값만 표시하며 탱크 간 이동과 용량 확인, 이력 기록이 없다.',
  '44786076f10ee1bd': '이름별 최대 금액만 구하며 대기액 확보, 가용액 확인과 승인·반려 처리가 없다.',
  '5b4775e798ca1bbe': '숫자만 합산하며 손님별 4통과 총 18통 한도, 취소량 검증이 없다.',
  '9ee5ff2020877384':
    '재고 초과 출고는 막지만 박스를 낱개로 환산하거나 잔량을 박스와 낱개로 나누지 않는다.',
  '0c97d277f86cb7a4': '날짜 입력과 이번 주 필터, 전체 거리 합계가 없다.',
  '173026ddcabcdff2': '도시별 날짜 차이는 계산하지만 숙소 이름과 전체 박수 합계가 없다.',
  '2681bfe5ae5922f0': '날짜별 숫자만 저장해 장소 이동과 순서 변경, 미정 보관이 불가능하다.',
  '278897f3f37583a7': '팀별 득점은 가능하지만 팀과 점수를 함께 좌우 교환할 수 없다.',
  '3177540c551b6297': '점수를 40으로 나눠 올린다. 목표 총점 입력과 가중치 계산, 불가 판정이 없다.',
  '4b60ea5af2656524': '봉지별 합계만 있고 한 끼 분량 입력과 몫·나머지 계산이 없다.',
  '6d3db64ce7cd40fe': '첫 이름을 순서대로 호출할 뿐 선물 배정과 결과 가리기가 없다.',
  '6e0cf993e2b12533': '식사 선택자의 입력 인원만 합산해 동반자 외 본인 한 자리가 누락된다.',
  '7c1024629bf4d193': '입력 장수 자체를 5와 비교한다. 롤별 용량에서 촬영 수를 빼지 않는다.',
  '810f369a8f54aa8b': '체크한 사람의 금액을 0으로 표시하며 식비와 술값을 따로 분배하지 않는다.',
  '8111bec2eb55f80b': '하나만 추첨하며 두 후보 비교, 고정과 찜 관리가 없다.',
  '84aca954638235cc': '문의 내용 입력이 없고 답변을 체크한 건만 센다.',
  '8a67ea7196697a86': '직전 거리와의 차이를 출력하며 100미터당 가격 계산과 정렬이 없다.',
  '8ec6c347446a5a97': '날짜별 숫자 합계만 있고 책별 시작·끝 쪽 입력과 양 끝 포함 계산이 없다.',
  a13e4112fc414615: '작품별 수치만 합산하며 실과 완성일 기록, 실별 완성작 조회가 없다.',
  a1c2c86666b5008d: '안건별 두 값만 더한다. 순서 변경과 누적 시작 시각 계산이 없다.',
  a2f5609b0acfc5ad: '날 목록만 있어 화분별 이력과 이번 달 미급수 화분을 구분할 수 없다.',
  a4858a0c7803d3ec: '칸별 숫자만 저장해 책의 이동이나 재정렬을 할 수 없다.',
  b88909dae6bbdf5d: '두 값의 곱만 합산하며 100부부터 적용할 할인과 배송료 처리가 없다.',
  d6b907adadc97cfa: '마트별 날짜만 덮어쓴다. 구매 금액 기록과 월별 합계가 없다.',
  ed5473c3d80542ac:
    '시간 최댓값만 표시하며 페이스와 중간 목표, 실제 기록과의 차이를 계산하지 않는다.',
  '23f95de182a44aa3': '입력 시간을 바로 합산한다. 출퇴근 순서와 승인·반려·재신청 절차가 없다.',
  '68eb2b1a75a3e48f': '평일 수를 계산하며 금액 대조, 사유 확인과 마감 잠금이 없다.',
  '9b982661d79d8ba2':
    '완료와 복원만 있어 대출 중복 차단이나 훼손 반납 후 수리 대기를 구현하지 못한다.',
  '9ec9367412667c29':
    '시각에 소요분을 더할 뿐 등록 여부 검사, 최초 사용 시각 보존과 취소 사유 확인이 없다.',
  de2f3eac4f986c0e: '체크한 수치의 최솟값만 구하며 입금·작업·취소·픽업 조건이 없다.',
  e635fa7c081c88cb: '순차 호출 목록에 정원과 확정자 구분이 없어 취소에 따른 자동 승급이 없다.',
  ec5267e265763dad: '짝만 배정하고 풀이 제출, 수정 요청과 통과 후 편집 잠금이 없다.',
}

function verifyCards(machine) {
  const cards = new Map([
    ['apple', '사과'],
    ['pear', '배'],
  ])
  const show = (label) => machine.view.find((v) => v.kind === 'show' && v.label === label).value
  const press = (label) => assert.equal(machine.press(label), true)
  for (const [front, back] of cards) {
    assert(machine.set('앞면', front))
    assert(machine.set('뒷면', back))
    press('카드 추가')
  }
  assert.equal(show('카드 수'), 2)
  press('복습 시작')
  const missed = show('문제')
  function reveal(front) {
    assert(cards.has(front))
    assert.equal(show('정답'), '—')
    press('정답 확인')
    assert.equal(show('정답'), cards.get(front))
  }
  reveal(missed)
  press('다시 볼게요')
  assert.notEqual(show('문제'), missed)
  reveal(show('문제'))
  press('맞았어요')
  assert.equal(show('남은 카드'), 0)
  assert.equal(show('맞힌 카드'), 1)
  assert.equal(show('다시 볼 카드'), 1)
  press('오답만 다시')
  assert.equal(show('남은 카드'), 1)
  assert.equal(show('문제'), missed)
  reveal(missed)
  press('맞았어요')
  assert.equal(show('남은 카드'), 0)
  assert.equal(show('다시 볼 카드'), 0)
}

for (const folder of ['free', 'state', 'numeric']) {
  const path = (name) => new URL(`results/${folder}/${name}.jsonl`, import.meta.url)
  const rows = readFileSync(path('review'), 'utf8').trim().split('\n').map(JSON.parse)
  const reviews = rows.map(({ key, specs }) => {
    assert.equal(specs.length, 1)
    if (Object.hasOwn(failures, key)) return { key, pass: false, reason: failures[key] }
    assert.equal(key, '03094790d1ee63d4', 'Unreviewed packet')
    verifyCards(createMachine(specs[0].source))
    return {
      key,
      pass: true,
      reason:
        '두 장을 작성해 정답을 공개하고 각각 분류한 뒤 헷갈린 한 장만 다시 출제됨을 확인했다.',
    }
  })
  const output = reviews.map((row) => JSON.stringify(row)).join('\n') + '\n'
  const file = path('reviews')
  if (existsSync(file)) assert.equal(readFileSync(file, 'utf8'), output)
  else writeFileSync(file, output, { flag: 'wx' })
  console.log(folder, reviews.filter((row) => row.pass).length, '/', reviews.length)
}
