// Hand-specified packets written *after* first-pass scoring. The interpreter
// and vocabulary are unchanged. These are never imported by the planner.
import { translate } from './translate.mjs'

const num = (label) => ['num', label, 0]
const text = (label) => ['text', label]
const at = (expect, ...rows) => [[{ rows, expect }]]
const plans = {
  H1a: { item: '어항', field: '온도', extra: at(9, ['강', 14], ['별', 9], ['강', 2]) },
  H1b: { item: '매점', field: '인원', extra: at(6, ['앞', 7], ['뒤', 6], ['앞', 0]) },
  H2a: {
    item: '부스',
    field: '매출',
    limit: 50000,
    extra: at(1, ['돌', 50000], ['해', 49999], ['해', 2]),
  },
  H2b: { item: '참가자', field: '거리', limit: 10, extra: at(1, ['물', 10], ['숲', 6], ['숲', 7]) },
  H3a: {
    item: '동네',
    field: '담요',
    limit: 10,
    extra: at(15, ['돌', 4], ['돌', 6], ['길', 20], ['해', 4]),
  },
  H3b: {
    item: '아이',
    field: '독서분',
    limit: 60,
    extra: at(70, ['숲', 60], ['못', 40], ['못', 40], ['잎', 30]),
  },
  H4a: {
    item: '근무자',
    extra: at(
      [
        ['새', 85],
        ['들', 40],
      ],
      ['새', '23:40', '00:50', 10],
      ['들', '07:00', '07:40', 0],
      ['새', '09:10', '09:40', 5]
    ),
  },
  H4b: {
    item: '망원경',
    extra: at(
      [
        ['물', 70],
        ['해', 20],
      ],
      ['물', '23:30', '00:20', 5],
      ['물', '15:00', '15:30', 5],
      ['해', '05:00', '05:30', 10]
    ),
  },
  H5a: {
    item: '팀',
    field: '점수',
    limit: 100,
    extra: at(
      [
        ['한', 100],
        ['둘', 7],
      ],
      ['한', 60],
      ['둘', 7],
      ['한', 90]
    ),
  },
  H5b: {
    item: '이름',
    field: '차비',
    limit: 12000,
    extra: at(
      [
        ['빛', 12000],
        ['샘', 500],
      ],
      ['빛', 8000],
      ['빛', 9000],
      ['샘', 500]
    ),
  },
  H6a: {
    item: '이름',
    field: '차비',
    limit: 12000,
    extra: at(
      [
        ['빛', 20000],
        ['샘', 500],
      ],
      ['빛', 8000],
      ['빛', 13000],
      ['샘', 500]
    ),
  },
  H6b: {
    item: '봉사자',
    field: '봉사분',
    limit: 120,
    extra: at(
      [
        ['꿈', 195],
        ['길', 8],
      ],
      ['꿈', 170],
      ['길', 8],
      ['꿈', 75]
    ),
  },
  H7a: { item: '소품', extra: at(1, ['흰', '2021-05-01'], ['검', '2021-05-02'], ['2021-05-02']) },
  H7b: {
    item: '식품',
    extra: at(2, ['콩', '2024-03-01'], ['채', '2024-02-29'], ['물', '2024-03-02'], ['2024-03-01']),
  },
  H8a: {
    item: '선수',
    field: '오차',
    extra: at(['강', '땅'], ['강', 6], ['강', 2], ['땅', 4], ['솔', 5]),
  },
  H8b: {
    item: '차량',
    field: '초',
    extra: at(['산', '숲'], ['산', 5], ['산', 3], ['숲', 4], ['길', 5]),
  },
}

function connect(id, { item, field, limit }) {
  const write = ['append', '추가', 0, 1]
  const input = [text(item), num(field)]
  const base = [...input, write]
  const sum = ['gSum', '', 2, 0, 1]
  const constant = ['const', '', limit]
  switch (id[1]) {
    case '1':
      return [...input, ['upsert', '저장', 0, 1], ['high', '', 2, 1], ['show', '현재 최댓값', 3]]
    case '2':
      return [
        ...base,
        sum,
        constant,
        ['gt', '', 1, 4],
        ['where', '', 3, 5],
        ['count', '', 6],
        ['show', '초과 수', 7],
      ]
    case '3':
      return [
        ...base,
        sum,
        constant,
        ['ge', '', 1, 4],
        ['where', '', 3, 5],
        ['mean', '', 6, 1],
        ['show', '평균', 7],
      ]
    case '4':
      return [
        text(item),
        ['time', '시작'],
        ['time', '종료'],
        num('휴식분'),
        ['append', '추가', 0, 1, 2, 3],
        ['elapsed', '', 1, 2],
        ['sub', '순시간분', 5, 3],
        ['gSum', '', 4, 0, 6],
        ['table', '누적', 7, 0, 6],
      ]
    case '5':
      return [...base, sum, constant, ['min', '인정', 1, 4], ['table', '상한 적용', 3, 0, 5]]
    case '6':
      return [
        ...base,
        constant,
        ['min', '인정', 1, 3],
        ['gSum', '', 2, 0, 4],
        ['table', '인정 합계', 5, 0, 4],
      ]
    case '7':
      return [
        text(item),
        ['date', '기한'],
        ['date', '기준일'],
        write,
        [id.endsWith('a') ? 'lt' : 'le', '', 1, 2],
        ['where', '', 3, 4],
        ['count', '', 5],
        ['show', '건수', 6],
      ]
    case '8':
      return [...base, ['gMean', '', 2, 0, 1], ['bottom', '', 3, 1], ['list', '공동 선두', 4, 0]]
    default:
      throw Error('unexpected family')
  }
}
export function targeted() {
  return Object.entries(plans).map(([id, p]) => {
    const slots = connect(id, p),
      last = slots.at(-1)
    const button = slots.find((s) => s[0] === 'append' || s[0] === 'upsert')
    const fields = button.slice(2).map((i) => slots[i][1])
    const config = {
      fields,
      save: button[1],
      ref: id[1] === '7' ? '기준일' : null,
      label: last[1],
      column: last[0] === 'table' ? 1 : null,
      reason: '사후 수동 구성. 원래 조작을 같은 순서와 단위로 입력한다.',
    }
    const { vm, ui, coverage, focus } = translate(id, id, config)
    const { vm: extra } = translate(id, id, { ...config, program: p.extra })
    return {
      id,
      slots,
      vm,
      ui,
      coverage,
      focus,
      extra,
      scope: '지정한 연산에 필요한 입력을 직접 연결했다. 하루·주·방학은 한 기록장의 범위로 다룬다.',
    }
  })
}
