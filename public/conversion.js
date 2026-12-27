// Tokenize longer units first. Resolve colloquial 킬로 from the other unit.
// The scale factors are relative to g, m, mL, or seconds respectively.
const measures = [
  ['무게', { kg: 1000, g: 1, mg: 0.001 }],
  ['길이', { km: 1000, m: 1, cm: 0.01, mm: 0.001 }],
  ['용량', { L: 1000, mL: 1 }],
  ['시간', { 시간: 3600, 분: 60, 초: 1 }],
]
const symbols = {
  킬로그램: 'kg',
  킬로미터: 'km',
  밀리그램: 'mg',
  그램: 'g',
  센티미터: 'cm',
  밀리미터: 'mm',
  미터: 'm',
  밀리리터: 'mL',
  리터: 'L',
  시간: '시간',
  분: '분',
  초: '초',
}
const units = new RegExp(Object.keys(symbols).join('|') + '|킬로|m[lL]|[kcm]?[mg]|[Ll]', 'g')

function rescale(text, calculation) {
  if (
    !/몇|얼마|환산|단위|바꾸|변환|치면|합쳐|총|전부/.test(text) ||
    /당|속도|속력|분속|시속|요금|가격|곱|나눠|들이|씩|마다|비율|몇개|면적|가로|세로|걸리|걸려|이동|사용량|빼|소요|출발|도착|무게차/.test(
      text
    )
  )
    return null
  const s = text
    .replace(/키로/g, '킬로')
    .replace(/그람/g, '그램')
    .replace(/센[티치](?!미터)/g, '센티미터')
    .replace(/센치미터/g, '센티미터')
  const found = Array.from(s.matchAll(units))
  if (found.length < 2 || found.length > 3) return null
  const ids = found.map(
    ([unit]) =>
      symbols[unit] ??
      (unit === '킬로' ? (/그램|무게|중량|[k]?g/.test(s) ? 'kg' : 'km') : unit.replace(/l$/, 'L'))
  )
  const unique = new Set(ids)
  if (unique.size !== 2) return null
  const pair = measures.find(([, table]) => ids.every((id) => Object.hasOwn(table, id)))
  if (!pair) return null
  const [kind, table] = pair
  const target = ids.at(-1)
  const source = Array.from(new Set(ids.slice(0, -1)))
  if (source.length === 1 && source[0] === target) return null
  const mixed = source.length === 2
  if (mixed && !/총|전부|합|모두|다해서|통틀어|더해|환산|치면/.test(s)) return null
  if (kind === '시간' && !/바꾸|변환|환산|치면|단위|총몇|합치/.test(s)) return null
  const { input, show } = calculation('units')
  const terms = source.map((id, i) => {
    const label = input(kind + '_' + id, i ? 15 : 2)
    const ratio = table[id] / table[target]
    return ratio === 1
      ? label
      : ratio > 1
        ? label + '*' + ratio
        : label + '/' + table[target] / table[id]
  })
  return show(
    (mixed ? '총 ' : '환산 ') + kind + ' · ' + target,
    terms.join('+'),
    source.join(' + ') + ' → ' + target + ' 단위로 환산'
  )
}

// Invert a single physical relation by its requested unit. Quantities
// supplied in the utterance are handled separately by the grounded path.
export function conversion(s, calculation) {
  if (/절약|저렴|누진|월별|효율|손실|예약|이자|매출|목표금액|주문|평균|순위|비교|가장|기록/.test(s))
    return null
  const scaled = rescale(s, calculation)
  if (scaled) return scaled
  if (/체질[량랑양][지짓]수|비엠아이|bmi/i.test(s)) {
    if (/몇키로|몇킬로|몇센티|목표|정상|적정|예상/.test(s)) return null
    const { input, fraction, show } = calculation('index')
    const height = input('키_cm', 170, '>0')
    return show(
      '체질량지수 BMI · kg/m²',
      fraction(input('몸무게_kg', 65) + '*10000', height + '*' + height),
      '키는 cm, 체중은 kg · 지수만 계산'
    )
  }
  if (
    /배터리|보조전원|충전량/.test(s) &&
    /몇시간|몇분|얼마나(?:오래|쓸|사용|걸|갈)|사용시간|몇번/.test(s)
  ) {
    if (/전압|전류|밀리암페어|전기차|암페어시|와트당|용량차이|전기요금/.test(s)) return null
    const { input, fraction, show, guards } = calculation('energy')
    const pct = /퍼센트|잔량|남은비율|남은전력|충전율/.test(s)
    const recharge = /다시충전|충전하려면|충전하는데|완충|가득충전/.test(s)
    const repeats = /몇번|몇회/.test(s)
    if (repeats && !/충전/.test(s)) return null
    let charge = input('배터리_용량_Wh', 60, '>0')
    if (pct) {
      const remaining = input('현재_잔량_퍼센트', 60)
      guards.add(remaining + '<=100')
      charge += '*(' + (recharge && !repeats ? '100-' : '') + remaining + ')/100'
    }
    if (repeats)
      return show(
        '완충 가능 횟수',
        fraction(charge, input('한번_충전량_Wh', 15), 'floor'),
        '충전 손실 제외 · 한 기기 기준'
      )
    const rate = input(recharge ? '충전_전력_W' : '소비_전력_W', 20)
    const minute = /몇분/.test(s)
    return show(
      (recharge ? '충전' : '사용') + ' 시간 · ' + (minute ? '분' : '시간'),
      fraction(charge, rate) + (minute ? '*60' : ''),
      '전력은 일정하고 변환 손실이 없는 경우'
    )
  }
  if (/파일|저장공간|데이터|사진용량|사진한장|동영상용량|메모리|다운로드|업로드/.test(s)) {
    if (/화질|속도차|증가율|디스크사용률/.test(s)) return null
    const { input, fraction, show, guards } = calculation('data')
    const binary = /이진|키비|기가바이트가이진|gib|mib/i.test(s)
    const base = binary ? 1024 : 1000
    const note = binary ? 'GiB는 1024 MiB' : 'GB는 1000 MB'
    const unit = binary ? 'MiB' : 'MB'
    const store = binary ? 'GiB' : 'GB'
    const single = /사진/.test(s) ? '사진_한장' : /동영상/.test(s) ? '영상_한편' : '파일_하나'
    if (/전송|다운로드|업로드|받는|내려받/.test(s) && /걸릴|몇분|몇초|얼마나|시간/.test(s)) {
      const large = /기가|gb/i.test(s)
      const size = input('파일_용량_' + (large ? store : unit), 100)
      const bits = /비트|mbps/i.test(s)
      const per = input(bits ? '전송속도_Mbps' : '초당_전송량_' + unit, 10)
      const mins = /몇분|분단위/.test(s)
      if (bits && binary) return null
      return show(
        '전송 시간 · ' + (mins ? '분' : '초'),
        fraction(size + '*' + (bits ? 8 : 1) + '*' + (large ? base : 1), per) + (mins ? '/60' : ''),
        note + ' · 일정한 전송 속도'
      )
    }
    if (/몇(?:개|장|편)|최대(?:수량|개수)/.test(s)) {
      const available = input('남은_공간_' + store, 4)
      const per = input(single + '_' + unit, 25)
      return show(
        '저장 가능 수량 · ' + (/사진/.test(s) ? '장' : '개'),
        fraction(available + '*' + base, per, 'floor'),
        note + ' · 각 파일의 크기가 같은 경우'
      )
    }
    if (
      /총|전체|몇기가|얼마나필요/.test(s) &&
      /한장|한개|하나|개당|장당|파일당|개수|장수/.test(s)
    ) {
      const per = input(single + '_' + unit, 5)
      const count = input('파일_개수', 200)
      guards.add('floor(' + count + ')==' + count)
      return show('총 용량 · ' + store, per + '*' + count + '/' + base, note)
    }
  }
  return null
}
