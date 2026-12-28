// Lower event features to the bounded Daero language. All identifiers and
// expressions come from this compiler. Only finite numbers enter as literals.
import { isProgram } from './program.js'

export function events(g) {
  const feature = (slot) => (key) => Array.isArray(g?.[slot]) && g[slot].includes(key)
  const has = feature('state')
  if (!has('counter')) return null
  const guard = feature('condition')
  const calc = feature('calculation')
  const act = feature('action')
  const pair = has('opponent')
  const roster = has('roster')
  const phase = has('phase')
  // The model learns the margin and rotation separately. Their conjunction
  // implies one-point rotation from (goal - 1) all. There is no separate
  // learned deuce tag, and a margin by itself never introduces rotation.
  const deuce = pair && (calc('deuce') || (guard('leadTwo') && calc('turn')))
  const rotate = roster || calc('turn') || deuce
  const victory = guard('victory') || (pair && guard('leadTwo'))
  const goal = victory || deuce || guard('cap') || calc('balance') || calc('progress')
  const variable = act('variable')
  const amount = variable ? '변경량' : '_증감폭'
  const title = pair
    ? '점수판'
    : roster
      ? '순번표'
      : phase
        ? '단계별 진행'
        : goal
          ? '목표 달성'
          : '수량 관리'
  const lines = ['app ' + title]
  const controls = []
  const outputs = []
  const alerts = []
  const ready = []
  const input = (name, key, fallback) => {
    const n = g.numbers?.[key]
    const value = Number.isFinite(n) && Math.abs(n) <= 1e12 ? n : fallback
    const literal = String(value).includes('e') ? 'number("' + value + '")' : value
    lines.push('num ' + name + ' = ' + literal)
  }
  const requireSetting = (test, message) => {
    ready.push('(' + test + ')')
    alerts.push('alert !(' + test + ') => "' + message + '"')
  }
  input('시작값', 'start', 0)
  if (goal) {
    input('목표', 'goal', pair ? 11 : 100)
    requireSetting('목표>0', '목표는 0보다 커야 합니다.')
  }
  input(variable ? '변경량' : '증감폭', 'step', 1)
  const intervals = []
  if (calc('period')) {
    input('알림간격', 'period', 5)
    intervals.push('알림간격')
  }
  if (rotate) {
    input('교대간격', 'turn', 1)
    intervals.push('교대간격')
  }
  if (phase) {
    lines.push('text 첫단계 = "첫 단계"', 'text 둘째단계 = "둘째 단계"')
    input('첫단계길이', 'first', 3)
    input('둘째단계길이', 'second', 2)
    intervals.push('첫단계길이', '둘째단계길이')
  }
  if (intervals.length) {
    lines.push(
      'let _간격유효 = ' + intervals.map((n) => n + '>0&&' + n + '==floor(' + n + ')').join('&&')
    )
    requireSetting('_간격유효', '간격과 단계 길이는 1 이상의 정수로 입력하세요.')
  }
  if (roster) {
    lines.push('state _명단 = []', 'text 이름 = ""')
    controls.push(
      'button 이름 추가 if trim(이름)!=""&&len(_명단)<256 => _명단 = append(_명단,trim(이름)); 이름 = ""'
    )
    ready.push('len(_명단)>0')
  }

  // A single immutable snapshot lets the start field stay live until the
  // first event. Editing it later cannot rewrite a round already in progress.
  lines.push('state _값 = []', 'let _가 = len(_값)?_값[0]:시작값')
  if (pair) lines.push('let _나 = len(_값)?_값[1]:시작값')
  lines.push('let _시작 = len(_값)?_값[-1]:시작값')
  if (!variable) lines.push('let _증감폭 = len(_값)?_값[-2]:증감폭')
  const changed = '_시작!=시작값' + (variable ? '' : '||_증감폭!=증감폭')
  const note = act('reset')
    ? '변경한 설정은 다시 시작할 때 적용됩니다.'
    : '시작 후에는 설정이 고정됩니다. 초기화 후 다시 입력하세요.'
  alerts.push('alert ' + changed + ' => "' + note + '"')
  requireSetting(
    amount + '>=0.00000001',
    variable ? '변경량은 0보다 커야 합니다.' : '증감폭은 0보다 커야 합니다.'
  )
  lines.push('let _합 = ' + (pair ? 'round(_가+_나,8)' : '_가'))
  if (has('history')) lines.push('state _기록 = []')
  if (guard('nonnegative'))
    requireSetting('len(_값)>0||시작값>=0', '시작값을 0 이상으로 입력하세요.')
  if (guard('cap')) requireSetting('len(_값)>0||시작값<=목표', '시작값은 목표 이하여야 합니다.')
  const high = pair ? 'max(_가,_나)' : '_가'
  if (pair) {
    outputs.push('show 가 점수 = _가', 'show 나 점수 = _나')
    if (calc('gap') || victory) lines.push('let _차 = round(abs(_가-_나),8)')
    if (calc('gap')) outputs.push('show 점수 차이 = _차')
    if (calc('winner') || victory) lines.push('let _선두 = _가==_나?"동점":_가>_나?"가":"나"')
  } else outputs.push('show 현재 값 = _가')
  if (calc('total')) outputs.push('show 합계 = _합')
  if (victory) {
    const margin = !pair ? '' : guard('leadTwo') ? '&&_차>=2' : '&&_차>0'
    lines.push('let _종료 = 목표>0&&' + high + '>=목표' + margin)
    ready.push('!_종료')
    alerts.push('alert _종료 => ' + (pair ? '_선두+" 승리"' : '"목표를 달성했습니다."'))
  }
  if (pair && calc('winner')) {
    if (victory) outputs.push('show 승자 = _종료?_선두:"미정"')
    outputs.push('show 현재 선두 = _선두')
  }
  if (calc('balance')) outputs.push('show 목표까지 = max(0,round(목표-' + high + ',8))')
  if (calc('progress')) outputs.push('meter 진행률 = 목표>0?' + high + '/목표:0')
  if (calc('period')) {
    lines.push('let _남은간격 = _간격유효?round(알림간격-(_합%알림간격+알림간격)%알림간격,8):0')
    outputs.push('show 다음 알림까지 = _간격유효?_남은간격:"—"')
    alerts.push('alert _간격유효&&_합>0&&_남은간격==알림간격 => _합+" 도달"')
  }
  if (phase) {
    lines.push(
      'let _주기 = 첫단계길이+둘째단계길이',
      'let _위치 = _간격유효?(_합%_주기+_주기)%_주기:0'
    )
    outputs.push(
      'show 현재 단계 = !_간격유효?"—":_위치<첫단계길이?첫단계:둘째단계',
      'show 단계 변경까지 = _간격유효?(_위치<첫단계길이?첫단계길이:_주기)-_위치:"—"'
    )
  }
  if (rotate) {
    if (!roster) lines.push('let _명단 = ["가","나"]')
    // Count completed rotations up to deuce at the regular interval.
    // Thereafter each additional point advances the turn once.
    let rotations = 'floor(_합/교대간격)'
    if (deuce) {
      lines.push('let _듀스 = 목표>0&&min(_가,_나)>=목표-1', 'let _기준 = 2*(목표-1)')
      rotations = '_듀스?floor(_기준/교대간격)+floor(_합-_기준):' + rotations
      alerts.push(
        'alert _듀스' + (victory ? '&&!_종료' : '') + ' => "듀스 이후에는 1점마다 교대합니다."'
      )
    }
    lines.push('let _순번 = _간격유효?' + rotations + ':0')
    const playing = victory ? '!_종료&&' : ''
    outputs.push(
      'show 현재 차례 = ' + playing + '_간격유효&&len(_명단)>0?_명단[_순번%len(_명단)]:"—"'
    )
  }

  // Use the same computed next value for both the guard and the write.
  lines.push('let _가능 = ' + ready.join('&&'))
  function change(label, target, sign) {
    const next = 'round(' + target + sign + amount + ',8)'
    const checks = ['_가능']
    if (sign === '-' && guard('nonnegative')) checks.push(next + '>=0')
    if (sign === '+' && guard('cap')) checks.push(next + '<=목표')
    const values = pair ? ['_가', '_나'] : ['_가']
    const updated = values.map((name) => (name === target ? next : name))
    if (!variable) updated.push('_증감폭')
    updated.push('_시작')
    const writes = ['_값 = [' + updated + ']']
    if (has('history')) {
      const row = ['"' + label + '"', sign + amount, ...values]
      writes.push('_기록 = append(slice(_기록,-255),[' + row + '])')
    }
    controls.push('button ' + label + ' if ' + checks.join('&&') + ' => ' + writes.join('; '))
  }
  if (act('increase')) change(pair ? '가 득점' : '추가', '_가', '+')
  if (pair && act('scoreOther')) change('나 득점', '_나', '+')
  if (act('decrease')) {
    change(pair ? '가 차감' : '차감', '_가', '-')
    if (pair) change('나 차감', '_나', '-')
  }
  // The VM supplies undo. A round reset keeps the editable settings and roster.
  if (act('reset'))
    controls.push('button 다시 시작 => _값 = []' + (has('history') ? '; _기록 = []' : ''))
  if (roster) outputs.push('list 순서 = _명단')
  if (has('history')) {
    const heads = pair ? ['동작', '변경량', '가 점수', '나 점수'] : ['동작', '변경량', '변경 후']
    outputs.push('table 최근 변경 기록 = ' + JSON.stringify(heads) + ',_기록')
  }
  const source = [...lines, ...controls, ...alerts, ...outputs].join('\n')
  return isProgram(source) ? source : null
}
