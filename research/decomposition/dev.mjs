// Development-only requests, collected before the evaluation code freeze.
import model from '../../public/graph-weights.js'
import { createGraphNetwork } from '../../public/graph-net.js'
const predict = createGraphNetwork(model)
for (const text of [
  '회사에서 한 팀씩 점수를 적어두고 제일 많이 받은 팀이랑 평균 알고 싶어',
  '매일 얼마나 읽었는지 기록하고 목표 500쪽까지 얼마나 왔는지 알고 싶어',
  '매일 밤 영수증을 모아 놓고 교통비와 식비를 종류별로 합쳐서 가장 큰 것부터 보고 싶어.',
  '친구들이랑 뛰는데 하나씩 할 때마다 수를 올리고 10번마다 쉬고 싶어.',
  '서랍에 남은 물건을 세는데, 지금 10개야. 쓰면 빼고 들어오면 더하고, 마이너스가 되면 안 돼.',
  '친구들과 함께 쓰는 비용을 기록하고 100000원 예산에서 얼마나 남았는지 알고 싶어.',
  '쓰러진 핀의 수를 적고 가장 많은 값과 평균을 알고 싶어',
  '독서 모임에서 각자 궁금한 걸 모아서 하나씩 무작위로 뽑되 한 번 나온 질문은 두 번 나오지 않았으면 좋겠어',
  '필요한 준비물을 적어 두고 다 챙겼는지 확인할래',
  '탁구 시합 중인데 먼저 11점 내는 사람이 이겨. 몇 점 차인지도 궁금해',
  '이건 할인받으면 얼마야',
  '원래 가격을 바꿔 가며 10% 붙고 3명이서 나눠 내면 얼마일까?',
  '집 근처에 맛있는 카페 있으면 알려줘',
  '알람을 맞추고 싶은데 시간을 알려줄래?',
  '번갈아가며 한 명씩 돌아가면서 누가 할지 순번을 정하고 싶어.',
]) {
  const { scores, numbers } = predict(text)
  console.log(
    text,
    Object.entries(scores)
      .filter(([, v]) => v > 0.31)
      .map(([k, v]) => k + Math.round(v * 100))
      .join(' '),
    numbers
  )
}
