// Vary names, parameters, operations and outputs. Warm-up rows are distinct
// from measured ones. The baseline uses the seven cases from benchmark.js.
const classic = [
  ['장보기 체크리스트에 우유, 달걀, 빵 넣어 줘', '.checklist input'],
  ['86,000원 4명이서 더치페이', '.split input'],
  ['물 8잔 마시기 카운터', '.counter button'],
  ['메모장', '.notes textarea'],
  ['운동 기록표에 날짜, 운동명, 무게(kg), 횟수(회)', '.tracker input'],
  ['주문 계산기: 단가 4500원 × 수량 12개 - 쿠폰 500원', '.calculator input'],
  ['25분 집중하고 5분 쉬는 타이머 만들어 줘', '.timer .primary'],
]

export function task(i, program) {
  if (!program) {
    const [text, selector] = classic[i % 7]
    return { text, selector: '.widget' + selector, kind: selector.split(' ')[0].slice(1) }
  }
  const title = '연습 ' + i
  const code = String.fromCharCode(97 + (i % 26), 97 + (Math.floor(i / 26) % 26))
  const a = 2 + (i % 7) + (Math.floor(i / 7) % 3),
    b = 1 + ((i * 13) % 17)
  const prefix = title + ': '
  const key = '원료' + code,
    result = '결실' + code
  const base = { title, selector: '.program .pg-actions button' }
  const product = 'prod' + code,
    supply = 'feed' + code
  const f = (x) => x * a + b
  switch (i % 7) {
    case 0:
      return {
        ...base,
        kind: 'guard',
        text:
          prefix +
          key +
          ' ' +
          a * 4 +
          '개로 시작하고 만들기 버튼을 누르면 ' +
          key +
          '가 ' +
          a +
          ' 이상일 때만 ' +
          key +
          '를 ' +
          a +
          '개 쓰고 ' +
          result +
          '가 ' +
          b +
          ' 늘어. 합산은 ' +
          result +
          ' 곱하기 ' +
          (i + 1) +
          '. ' +
          key +
          '가 ' +
          a +
          ' 이하면 보충 표시',
        expected: b * (i + 1),
      }
    case 1:
      return {
        ...base,
        kind: 'transfer',
        text:
          prefix +
          'Start with ' +
          a * 9 +
          ' ' +
          supply +
          ' and zero ' +
          product +
          '. Press move' +
          code +
          ' to spend ' +
          a +
          ' ' +
          supply +
          ' and add ' +
          b +
          ' to ' +
          product +
          '. Show Yield = ' +
          product +
          ' * ' +
          supply,
        expected: b * a * 8,
      }
    case 2:
      return {
        ...base,
        kind: 'examples',
        text:
          prefix +
          '증폭 버튼을 누르면 ' +
          key +
          '가 1에서 ' +
          f(1) +
          ', 3에서 ' +
          f(3) +
          ', 9에서 ' +
          f(9) +
          '로 바뀌어.',
        expected: f(f(1)),
      }
    case 3:
      return {
        ...base,
        kind: 'log',
        text:
          prefix +
          key +
          ' ' +
          b +
          ', 채집 버튼을 누르면 ' +
          key +
          '를 자료에 추가하고 자료를 그래프로 보여 줘',
        check: '.pg-list button',
        expected: b,
      }
    case 4:
      return {
        ...base,
        kind: 'space',
        text:
          prefix + (a + 1) + '행 ' + (4 + (b % 7)) + '열 격자에서 누른 칸과 상하좌우를 반전해 줘',
        selector: '.program .pg-grid button',
        expected: 3,
      }
    case 5:
      return {
        ...base,
        kind: 'slider',
        text:
          prefix +
          key +
          ' ' +
          a +
          '부터 ' +
          (a + 9) +
          '까지 슬라이더. 합산은 ' +
          key +
          ' 곱하기 ' +
          b,
        selector: '.program input[type=range]',
        set: a + 4,
        expected: (a + 4) * b,
      }
    case 6:
      return {
        ...base,
        kind: 'surface',
        text:
          prefix +
          [
            [1, 1],
            [2, 3],
            [5, 4],
            [2, 6],
          ]
            .map(([x, y]) => '폭 ' + x + '와 높이 ' + y + '이면 ' + result + ' ' + f(x * y))
            .join(', '),
        selector: '.program input[type=number]',
        set: 11,
        expected: f(11),
      }
  }
}
export function summary(samples) {
  const result = {}
  for (const mode of new Set(samples.map((s) => s[0]))) {
    const rows = samples.filter((s) => s[0] === mode)
    const q = (col, p) =>
      rows.map((row) => row[col]).sort((a, b) => a - b)[Math.ceil(p * rows.length) - 1]
    result[mode] = {
      count: rows.length,
      readyP50: q(3, 0.5),
      readyP95: q(3, 0.95),
      frameP50: q(4, 0.5),
      frameP95: q(4, 0.95),
      under16_7: rows.filter((row) => row[3] <= 16.7).length,
    }
  }
  return result
}
