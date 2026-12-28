// Lower a sequence of independent price transformations. Numeric inputs are
// editable. No text from the user is interpolated into the program.
import { isProgram } from './program.js'

export function formula(g) {
  if (!g.state.includes('formula')) return null
  const ops = new Set(g.calculation)
  const inputs = [],
    expressions = [],
    conditions = []
  function input(name, key, fallback, rule) {
    const v = g.numbers?.[key]
    const value =
      Number.isFinite(v) && Math.abs(v) <= 1e10 && !String(v).includes('e') ? v : fallback
    inputs.push('num ' + name + ' = ' + value)
    if (rule) conditions.push('(' + rule + ')')
  }
  const show = []
  const transform = (name, expr) => {
    expressions.push('let ' + name + ' = ' + expr)
    return name
  }
  input('가격', 'price', 1000, '가격>=0')
  let value = '가격'
  if (ops.has('product')) {
    input('수량', 'quantity', 1, '수량>=0')
    value = transform('_subtotal', value + '*수량')
  }
  if (ops.has('discount') || ops.has('markup')) {
    const down = ops.has('discount')
    const rate = down ? '할인율' : '가산율'
    input(rate, 'rate', 10, rate + '>=0' + (down ? '&&할인율<=100' : ''))
    value = transform(
      '_adjusted',
      'round(' + value + '*(1' + (down ? '-' : '+') + rate + '/100),8)'
    )
  }
  if (ops.has('plus') || ops.has('minus')) {
    const sign = ops.has('plus') ? '+' : '-'
    const name = sign === '+' ? '추가액' : '차감액'
    input(name, 'extra', 0, name + '>=0')
    value = transform('_net', value + sign + name)
    conditions.push(value + '>=0')
  }
  show.push(['계산 금액', value])
  if (ops.has('share')) {
    input('인원', 'people', 2, '인원>0&&인원==floor(인원)')
    const share = value + '/인원'
    const divided = transform(
      '_each',
      '인원>0?' + (g.condition.includes('whole') ? 'floor(' + share + ')' : share) + ':0'
    )
    show.push(['한 사람당', divided])
    if (ops.has('remainder')) show.push(['나머지', value + '-_each*인원'])
  }
  if (ops.has('balance') || ops.has('capacity')) {
    input('예산', 'budget', 10000, '예산>=0')
    if (ops.has('capacity')) {
      conditions.push(value + '>0')
      const max = transform('_max', value + '>0?floor(예산/' + value + '):0')
      show.push(['최대 수량', max])
      if (ops.has('remainder')) show.push(['잔액', 'round(예산-' + max + '*' + value + ',8)'])
    } else show.push(['잔액', '예산-' + value])
  }
  const source = [
    'app 금액 계산',
    ...inputs,
    ...expressions,
    'let _ok = ' + conditions.join('&&'),
    'alert !_ok => "가격, 수량, 비율과 인원을 확인하세요."',
    ...show.map(([k, x]) => 'show ' + k + ' = _ok?' + x + ':"—"'),
  ].join('\n')
  return isProgram(source) ? source : null
}
