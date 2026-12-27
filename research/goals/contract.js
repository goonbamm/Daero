// Reader-only descriptions of the frozen behavioral probes. This module
// has no imports in the playground, runtime, worker, training or scoring.
const checks = {
  period:
    '요청한 목표와 기간으로 시작해 113을 기록합니다. 남은 기간을 3으로 바꿔 기간당 필요량이 올림한 값과 맞는지 봅니다.',
  limit: '요청한 초기값에서 113을 한 번 기록했을 때 남은 금액이 그만큼 줄어야 합니다.',
  cups: '초기 한도 2에서 두 번 기록합니다. 남은 양이 1, 0으로 줄고 누적이 2인지 봅니다.',
  pairings:
    '네 명을 추가해 세 번 짝을 짓습니다. 매 회차 전원이 등장하고 여섯 쌍이 모두 달라야 합니다.',
  rotate: '세 명을 등록해 다음 차례를 넘기면 등록 순서대로 등장하고 첫 사람에게 돌아와야 합니다.',
  pair: '서로 다른 두 사람과 물건을 각각 추가합니다. 첫째 항목을 누르면 둘째 기록만 남아야 합니다.',
  redemption: '보유량 27, 목표 83일 때 부족량은 56입니다. 보유량을 45로 바꾸면 38이어야 합니다.',
  rate: '승리와 패배를 기록하면 승률이 1/2, 다시 승리하면 2/3인지 확인합니다.',
  balance: '수량을 23 추가하고 7 사용하면 16이 남아야 합니다.',
  breakEven:
    '고정비 113, 판매가 11, 원가 4에서 최소 수량은 17입니다. 판매가만 17로 올리면 9가 돼야 합니다.',
  draw: '첫 이름을 등록해 한 명을 뽑고 둘째 이름도 추가합니다. 매번 실제 참가자 중 한 명이 나와야 합니다.',
  vote: '두 후보를 등록하고 투표합니다. 총 3표일 때와 5표일 때의 선두가 달라져야 합니다.',
  trend: '21, 25, 29를 차례로 기록합니다. 차이 8 또는 −8, 혹은 세 기록이 순서대로 보여야 합니다.',
  compare: '두 상품의 단가가 11과 9입니다. 첫째 상품의 용량만 바꾸면 5와 9가 되어야 합니다.',
}
const calculations = {
  product: '두 입력의 곱',
  cylinder: '원기둥 밑면 넓이와 높이의 곱',
  perimeter: '가로와 세로의 합을 두 배 한 값',
  ratio: '전체 양을 단위 시간당 처리량으로 나눈 값',
  sector: '반지름과 중심각으로 계산한 부채꼴 넓이',
  nights: '총 전력량을 하룻밤에 쓰는 전력량으로 나눈 값',
  cone: '원뿔 밑면 넓이와 높이를 곱해 3으로 나눈 값',
  pyramid: '밑면 넓이와 높이를 곱해 3으로 나눈 값',
  mix: '섞은 두 성분의 양에 비례한 가중 평균',
  shadow: '높이와 각도 또는 높이와 광원의 위치로 구한 그림자 길이',
  intervals: '길이를 간격으로 나눈 뒤 올림하고 양 끝을 위해 1을 더한 개수',
  floorRatio: '전체 양을 한 개에 필요한 양으로 나눠 내림한 값',
  drainRound: '원통의 부피를 단위 시간당 유량으로 나눈 값',
  approach: '두 사람 사이의 거리를 두 속도의 합으로 나눈 시간',
  cutout: '직사각형 벽의 넓이에서 창문 넓이를 뺀 값',
  original: '세일 가격을 (1 − 할인율 ÷ 100)으로 나눈 원래 가격',
  returnSpeed: '거리가 같은 두 구간의 속도를 조화평균한 값',
  perimeterCost: '직사각형 둘레와 단위 길이당 가격의 곱',
  coneMass: '원뿔의 부피와 밀도의 곱',
  batchEnergy: '요청한 수량을 만들 때 필요한 총에너지',
  semicircle: '직선 부분을 제외한 반원의 호 길이',
  tiles: '정사각형의 한 변 길이와 마당의 가로·세로로 계산한 정수 개수',
  payback: '초기 비용을 월 순절약액으로 나눈 기간',
  load: '직접 수정 가능한 한도에서 사람 두 명과 짐 무게를 각각 뺀 수치',
  lunches: '예산에서 고정 교통비를 한 번 뺀 뒤 식대로 나누어 내림한 개수',
  weighted: '총액과 두 사람의 고정된 가중치 입력란에서 계산한 두 사람 각각의 몫',
}

// Post-run reading aid. The frozen payback test accepts a mathematically
// identical sales equation, even with entirely wrong inputs and units.
// Leave scores and latencies intact, flag that case on either surface.
export function interpretation(sample, source) {
  if (sample.test === 'payback' && source?.includes('show 최소판매수량'))
    return '목적 불일치 · 수식의 형태가 같아 자동 검사를 통과했습니다. 하지만 구매 비용을 회수할 기간을 물었는데 판매가와 최소 판매 수량이 나왔습니다.'
  return null
}

export function contract(sample) {
  if (sample.measures) {
    if (sample.speaker)
      return (
        '‘' +
        sample.keys[0] +
        '’, ‘' +
        sample.measures[0][1] +
        '’ 두 항목에 A 12, B 15, A 20을 기록합니다. 평균 A 16, B 15가 유지되는지, ' +
        (sample.rank === 'low' ? 'B가 낮은 값' : 'A가 높은 값') +
        '으로 첫 행에 오는지 봅니다. 마지막 기록을 지웠을 때 선두가 바뀌고 실행 취소하면 돌아와야 합니다.'
      )
    const labels = {
      net: '합계(매출에서 재료비 차감)',
      sum: '합계',
      mean: '평균',
      min: '최솟값',
      max: '최댓값',
      rate: '발생 비율',
      count: '횟수',
    }
    const metrics = sample.measures.map(([op, label]) => '‘' + label + '’ ' + labels[op]).join(', ')
    return (
      sample.keys.join(' · ') +
      ' 항목을 바꿔 여러 번 기록합니다. ' +
      metrics +
      ' 및 표의 값을 매번 확인합니다. ' +
      (sample.rank ? '첫 행과 선두 표시를 확인합니다. ' : '') +
      '마지막 행을 지우고 실행 취소해 다시 검사합니다.'
    )
  }
  const key = sample.test
  if (!key) return ''
  if (Object.hasOwn(checks, key)) return checks[key]
  if (!Object.hasOwn(calculations, key)) throw new Error('Missing test description for ' + key)
  const what =
    sample.id === 'barrel' ? '두 입력의 곱이나 세 변의 길이를 곱한 부피' : calculations[key]
  return '입력을 네 차례 바꿀 때마다 같은 칸에서 ‘' + what + '’에 해당하는 결과가 나오는지 봅니다.'
}
