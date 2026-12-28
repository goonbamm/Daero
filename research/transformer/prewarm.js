// Optional latency experiment after the blind evaluation. Prepare both stages
// before the load event. The same frozen planner still handles every user input.
import { infer, withTransformer as attach } from '../../public/transformer.js'

export function withTransformer(book) {
  const planner = attach(book)
  const development = [
    '가게별로 매출 평균이랑 최고 보고 싶어',
    '친구들과 놀러 왔는데 남은 예산을 확인하고 싶어',
    '노트에 적고 있는데 자꾸 틀려. 지점별로 매출을 기록하고 50000 이상인 것만 합산해서 한눈에 보고 싶어',
  ]
  // Exercise variable-length attention and the non-neural fallback. Neither
  // keeps these inputs in the user's session or stores a prediction by text.
  for (const text of development) infer(text)
  const scratch = Object.freeze([])
  book.interimPlanner(development[1], scratch)
  book.planner(development[1], scratch)
  return planner
}
