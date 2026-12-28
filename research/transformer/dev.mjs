import { infer, propose } from '../../public/transformer.js'
for (const text of [
  '가게별로 매출 평균이랑 최고 보고 싶어',
  '가게별 매출 합계 알려줘',
  '한 달에 쓴 비용 총합하고 평균을 보여줘',
  '점수 기록하고 17점 이상인 것만 합계',
  '오늘부터 숙제를 끝내면 체크해볼래',
  '동아리 친구들 발표 순서를 섞고 싶어',
  '영화 목록 중에서 아무거나 하나 골라줘',
  '횃불과 모래 점수판',
  '내일은 퇴근하고 산책을 나가야지',
  '이번주에 가장 좋은 날씨가 언제야',
  '오늘은 왠지 달이 밝아',
  '가로 세로로 면적 계산해줘',
  '물건의 단가와 수량을 곱해서 바로 계산',
  '모임에서 식비 더치페이',
  '치즈랑 와인을 한 줄로 저장하기',
  '친구들과 놀러 왔는데 남은 예산을 확인하고 싶어',
  '카페에서 대기 시간 기록해서 평균 보고 싶어',
]) {
  const t = performance.now()
  const r = infer(text)
  console.log(
    text,
    Math.round(performance.now() - t),
    propose(text) ? 'ok' : 'no',
    r?.minimum.toFixed(2),
    r?.score.toFixed(2),
    r?.ir.fields.map((f) => f.name).join(','),
    r?.ir.ops.map((o) => o.op + (o.value ?? '')).join(' ')
  )
}
