import { check } from './codec.js'

const math = { add: '+', sub: '-', mul: '*', div: '/', min: 'min', max: 'max' }
const cmp = { eq: '==', ne: '!=', gt: '>', ge: '>=', lt: '<', le: '<=' }
const dates = new Set(['date', 'time', 'text'])
const yes = (p, x, y) => ['if', p, x, y]
const sub = (a, b) => ['-', a, b]
const add = (a, b) => ['+', a, b]
const mul = (a, b) => ['*', a, b]
const div = (a, b) => ['/', a, b]
export const filled = (x) => ['!=', x, '']
const day = (x) => yes(filled(x), ['dayNumber', x], 1)
const minute = (x) => yes(filled(x), ['minuteNumber', x], 0)
const weekday = (d) => add(mul(5, ['floor', div(d, 7)]), ['min', ['%', d, 7], 5])
export const safeDivide = (a, b) => yes(['!=', b, 0], div(a, b), 0)

// Validate all nodes, including unused intermediate calculations. The VM
// resolves the same typed expression against either an input form or a row.
export function scalar(op, args) {
  const kinds = args.map((a) => a.type)
  const [a, b, c, d, e] = kinds
  const expect = (...wanted) =>
    check(
      kinds.length === wanted.length && kinds.every((k, i) => k === wanted[i]),
      'bad operands for ' + op
    )
  const number = (f) => ({ type: 'num', f })
  const predicate = (f) => ({ type: 'check', f })
  if (Object.hasOwn(math, op)) {
    expect('num', 'num')
    return number(op === 'div' ? safeDivide : (x, y) => [math[op], x, y])
  }
  if (Object.hasOwn(cmp, op)) {
    check(
      a === b &&
        (['num', 'time', 'date'].includes(a) ||
          (['check', 'text'].includes(a) && ['eq', 'ne'].includes(op))),
      'comparison type'
    )
    return predicate((x, y) => {
      const cast = (z) => (a === 'date' ? ['dayNumber', z] : a === 'time' ? ['minuteNumber', z] : z)
      const p = [cmp[op], cast(x), cast(y)]
      return a === 'time' || a === 'date' ? ['&&', filled(x), ['&&', filled(y), p]] : p
    })
  }
  switch (op) {
    case 'global':
      check(args[0].field, 'global requires a field')
      return { type: a, f: () => args[0].symbol }
    case 'nonnegative':
      expect('num')
      return predicate((x) => ['>=', x, 0])
    case 'not':
      expect('check')
      return predicate((x) => ['!', x])
    case 'filled':
      check(dates.has(a))
      return predicate(filled)
    case 'and':
    case 'or':
      expect('check', 'check')
      return predicate((x, y) => [op === 'and' ? '&&' : '||', x, y])
    case 'if':
      check(a === 'check' && b && c)
      return { type: b === c ? b : 'display', f: yes }
    case 'case':
      check(a === b && a === 'num' && c && c === d && c === e)
      return {
        type: c,
        f: (x, y, more, tie, less) => yes(['>', x, y], more, yes(['==', x, y], tie, less)),
      }
    case 'sign':
      expect('num', 'text', 'text')
      return {
        type: 'text',
        f: (x, more, less) => yes(['>', x, 0], more, yes(['<', x, 0], less, '일치')),
      }
    case 'abs':
    case 'floor':
    case 'round':
    case 'ceil':
      expect('num')
      return number((x) => [op, x])
    case 'day':
      expect('date')
      return number(day)
    case 'minutes':
      expect('time')
      return number(minute)
    case 'elapsed':
      expect('time', 'time')
      return number((x, y) => ['%', add(sub(minute(y), minute(x)), 1440), 1440])
    case 'clock':
      expect('num')
      return { type: 'time', f: (x) => ['clockText', ['floor', x]] }
    case 'shift':
    case 'offset':
      expect('date', 'num')
      return {
        type: 'date',
        f: (x, y) =>
          yes(
            filled(x),
            ['dateText', add(day(x), ['floor', op === 'offset' ? div(y, 1440) : y])],
            ''
          ),
      }
    case 'weekdays':
      expect('date', 'date')
      return number((x, y) =>
        yes(
          ['&&', filled(x), filled(y)],
          ['max', 0, sub(weekday(day(y)), weekday(sub(day(x), 1)))],
          0
        )
      )
    case 'align':
      expect('num', 'num', 'num')
      return number((start, target, step) =>
        yes(
          ['>', step, 0],
          add(start, mul(step, ['max', 0, ['ceil', div(sub(target, start), step)]])),
          start
        )
      )
    default:
      throw new SyntaxError('missing operator ' + op)
  }
}
