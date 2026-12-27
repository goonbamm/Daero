// Read visible controls on the terminal machine. No access to variable
// storage or hidden expressions. See DECODER.md for the predeclared tasks.
import assert from 'node:assert/strict'
import { createMachine } from '../../public/program.js'

function evaluate(id, m) {
  const all = (...kinds) => m.view.filter((v) => kinds.includes(v.kind))
  const input = (kind, pattern) => {
    const controls = all(...kind).filter((v) => pattern.test(v.label))
    assert.equal(controls.length, 1, 'missing or ambiguous ' + pattern)
    return controls[0].label
  }
  const name = (re) => input(['text'], re)
  const num = (re) => input(['num', 'slider'], re)
  const changes = (pairs) => {
    assert.equal(new Set(pairs.map(([k]) => k)).size, pairs.length, 'ambiguous controls')
    for (const [k, v] of pairs) assert.ok(m.set(k, v), 'could not enter ' + k)
  }
  const add = (pairs) => {
    changes(pairs)
    const b = all('button').find((v) =>
      /추가|기록|저장|등록|입력|add|log|save|record/i.test(v.label)
    )
    assert.ok(b && m.press(b.id), 'missing or disabled record action')
  }
  const shows = (pairs, value) => {
    changes(pairs)
    assert.ok(
      all('show').some((v) => typeof v.value === 'number' && Math.abs(v.value - value) < 1e-6),
      'wrong calculated result'
    )
  }
  const table = () => {
    const [t] = all('table')
    assert.ok(t, 'missing result table')
    return t.value
  }
  const check = (rows) =>
    assert.deepEqual([...table()].sort(), [...rows].sort(), 'wrong group associations')

  switch (id) {
    case 'x01': {
      const key = name(/품종|종류|효모|이름|variety|yeast/i)
      const n = num(/거품|높이|foam|height/i)
      const sample = (k, v) =>
        add([
          [key, k],
          [n, v],
        ])
      sample('A', 11)
      sample('A', 3)
      sample('B', 9)
      check([
        ['A', 11],
        ['B', 9],
      ])
      sample('B', 17)
      check([
        ['A', 11],
        ['B', 17],
      ])
      break
    }
    case 'x02': {
      const key = name(/분재|나무|이름|화분|식물|tree|plant|name/i)
      const day = name(/날짜|분갈이일|분갈일|일자|date/i)
      const log = (k, v) =>
        add([
          [key, k],
          [day, v],
        ])
      log('birch', '2025-03-30')
      log('cedar', '2025-04-15')
      log('birch', '2025-05-03')
      for (const [label, value] of [
        ['birch', '2025-05-03'],
        ['cedar', '2025-04-15'],
      ])
        assert.ok(
          all('table', 'list').some(({ value: rows }) =>
            rows.some((r) => String(r).includes(label) && String(r).includes(value))
          ),
          'missing correct date for ' + label
        )
      break
    }
    case 'x03': {
      const key = name(/활주로|항목|장소|runway/i)
      const bird = all('text').find((v) => /새|조류|bird/i.test(v.label) && v.label !== key)
      const tap = (runway) => add([[key, runway], ...(bird ? [[bird.label, 'wren']] : [])])
      tap('A')
      tap('B')
      tap('B')
      assert.deepEqual(
        table(),
        [
          ['B', 2],
          ['A', 1],
        ],
        'wrong initial leader'
      )
      tap('A')
      tap('A')
      assert.deepEqual(
        table(),
        [
          ['A', 3],
          ['B', 2],
        ],
        'wrong new leader'
      )
      break
    }
    case 'x04': {
      const cards = num(/장수|엽서|매수|장|카드|cards?/i)
      const amount = (v) =>
        all('num', 'slider').length === 3
          ? [
              [num(/시작|이전|쓰기전|처음|전량|before|start/i), 14],
              [num(/남은|이후|쓴후|끝|잔량|after|end/i), 14 - v],
            ]
          : [[num(/잉크|사용|소모|소비|용량|밀리|ink|ml/i), v]]
      shows([[cards, 8], ...amount(4)], 0.5)
      shows([[cards, 24], ...amount(6)], 0.25)
      break
    }
    case 'x05': {
      const side = num(/tile|square|^side$|타일/i)
      const edges = all('num', 'slider')
        .map((v) => v.label)
        .filter(
          (k) => k !== side && /length|width|height|depth|side_?[ab]|^[lwh]$|가로|세로/i.test(k)
        )
      assert.equal(edges.length, 2, 'missing board dimensions')
      const [a, b] = edges
      shows(
        [
          [a, 10],
          [b, 7],
          [side, 4],
        ],
        2
      )
      shows(
        [
          [a, 20],
          [b, 11],
          [side, 3],
        ],
        18
      )
      break
    }
    case 'x06': {
      const feeder = name(/feeder|급이|먹이통/i)
      const bird = name(/bird|species|새|조류/i)
      const visit = (k, v) =>
        add([
          [feeder, k],
          [bird, v],
        ])
      visit('F', 'wren')
      visit('G', 'wren')
      visit('F', 'jay')
      const common = () =>
        table()
          .filter((row) => row.some((v) => /모두 해당|^all$|^true$/i.test(v)))
          .flatMap((row) => row.filter((v) => v === 'wren' || v === 'jay'))
          .sort()
      assert.deepEqual(common(), ['wren'], 'wrong intersection')
      try {
        visit('F', 'jay')
      } catch (error) {
        assert.match(error.message, /disabled record/)
      }
      assert.deepEqual(common(), ['wren'], 'repeated visitor counted twice')
      visit('G', 'jay')
      assert.deepEqual(common(), ['jay', 'wren'], 'missing new common visitor')
      break
    }
    case 'x07': {
      const roll = name(/roll|film|item|name|task|필름|이름/i)
      for (const k of ['R1', 'R2']) add([[roll, k]])
      const [pending] = all('list')
      assert.ok(pending && /완료|현상|pending|done|develop/i.test(pending.label), 'no pending list')
      assert.deepEqual(pending.value.flat(), ['R1', 'R2'])
      assert.ok(m.press(pending.id, 0), 'cannot resolve a pending item')
      const [open, closed] = all('list')
      assert.deepEqual(open.value.flat(), ['R2'])
      assert.ok(closed?.value.flat().includes('R1'), 'resolved item is lost')
      break
    }
    case 'x08': {
      const factor = num(/factor|ratio|^scale$|배율|비율/i)
      const dims =
        all('num', 'slider').length === 3
          ? [
              [num(/width|length|^w$|가로/i), 3],
              [num(/height|^h$|세로/i), 4],
            ]
          : [[num(/area|면적|넓이/i), 12]]
      shows([...dims, [factor, 2]], 48)
      shows([...dims, [factor, 0.5]], 3)
      break
    }
    default:
      throw new Error('Unknown extra request')
  }
}

export function extraCheck(id, source, build = createMachine) {
  if (!source) return 'no terminal program'
  try {
    evaluate(id, build(source))
    return null
  } catch (error) {
    return error.message.split('\n')[0].slice(0, 100)
  }
}
