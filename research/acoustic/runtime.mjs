import { createInterface } from 'node:readline'
import { createSession } from '../../public/session.js'
import { createBook } from '../../public/book.js'
import { withTransformer } from '../relations/bridge.js'
import { compose } from '../relations/compose.js'
import { decode } from '../relations/codec.js'
import { lower } from '../relations/lower.js'

const empty = { source: null, slots: null }
function compile(key) {
  if (!key) return empty
  const [field, group, op, test, limit] = key
  const packet = compose(
    { kind: 'number', unit: field, keyName: '팀', threshold: limit || null },
    {
      partition: group ? 'key' : 'global',
      reducer: op,
      comparison: test === 'ge' ? 'inclusive' : 'strict',
    }
  )
  return { source: lower(packet).source, slots: decode(packet) }
}

// Diagnostic control only. Give the transcript a reader restricted to the
// very same small output domain. No acoustic confidence or ground truth.
function restricted(text) {
  const x = text.replace(/\s/g, '')
  if (
    /보내|지워|삭제|내일|엑셀|알림|가져|최소|이하|미만|빼|곱|나누|중앙|타이머|예약|친구|사진/.test(
      x
    )
  )
    return null
  const field = x.match(/점수|금액|시간|무게/)?.[0]
  const group = /팀|조별/.test(x)
  const op = /평균/.test(x)
    ? 'mean'
    : /가장큰|제일큰|최대|최댓|가장높|제일높|최고/.test(x)
      ? 'high'
      : /합계|총합|합산|더해|합쳐|더한|합을|더하|전부더|덧셈/.test(x)
        ? 'sum'
        : null
  if (!field || !op) return null
  const test = /이상|포함|부터|같거나/.test(x)
    ? 'ge'
    : /초과|넘[는어으긴]|보다[더]?[크큰높많]/.test(x)
      ? 'gt'
      : 'none'
  const limit = /이십|스무|스물|20/.test(x) ? 20 : /십|열|10/.test(x) ? 10 : 0
  if ((test === 'none') !== (limit === 0)) return null
  return [field, group, op, test, limit]
}

const ordinary = createBook({})
const book = withTransformer(ordinary)
let turn
function dispatch({ mode, text, key, final, planner }) {
  switch (mode) {
    case 'begin':
      turn = createSession(planner === 'public' ? ordinary : book).begin({ policy: 'guarded' })
      return empty
    case 'direct':
      return compile(key)
    case 'matched':
      return compile(restricted(text))
    case 'public':
    case 'text': {
      const { visible, design } = final ? turn.commit(text) : turn.preview(text)
      if (visible.length !== 1 || visible[0].type !== 'program')
        return { ...empty, other: visible.length > 0 }
      return { source: visible[0].source, slots: design?.relation?.slots ?? null }
    }
    default:
      throw Error('Invalid path')
  }
}

for await (const line of createInterface({ input: process.stdin })) {
  const result = dispatch(JSON.parse(line))
  process.stdout.write(JSON.stringify(result) + '\n')
}
