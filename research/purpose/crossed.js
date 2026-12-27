// Randomize only the *assignment*. All operators, vocabulary and
// constructions below are public. Do not use this file to train a planner.
import { createHash, randomBytes } from 'node:crypto'
import { readFileSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'

const domains = {
  ratio: [
    '벌통 벌수 꿀수확량',
    '수경대 용액량 모종수',
    '막장 굴진일수 채굴량',
    '발행처 발행부수 반품수',
    '선박 항해일수 연료량',
    '전시장 방문수 문의수',
    '발전소 일조량 발전량',
    '온실 파종량 발아량',
  ],
  absolute: [
    '정류소 예상대기분 실제대기분',
    '방송국 예상청취율 실청취율',
    '발사대 계획고도 도달고도',
    '등급 추정량 실측량',
    '침전조 초기탁도 최종탁도',
    '침엽수종 원격수고 실측수고',
    '작업반 견적액 정산액',
    '구름층 예측치 관측치',
  ],
  net: [
    '전시장 입장수 퇴장수',
    '제방 유입량 방류량',
    '작업소 완성량 폐기량',
    '활주로 착륙수 이륙수',
    '마을 전입수 전출수',
    '작물 수확량 손실량',
    '판매대 매출액 재료비',
    '묘목장 입고량 출고량',
  ],
  product: [
    '원단 폭 길이',
    '나사 묶음수 묶음당수량',
    '수조 수심 바닥면적',
    '수송선 컨테이너수 적재단가',
    '독주자 곡수 곡당출연료',
    '온풍기 운전시간 소비전력',
    '광고주 노출수 노출단가',
    '선반 층수 칸넓이',
  ],
  perUnit: [
    '품종 수확량 폐기량 재배면적',
    '사육장 사료량 잔량 마릿수',
    '강좌 수강료 대관료 수강생수',
    '장비 출력량 손실량 소비량',
    '매대 총매출 반품액 거래수',
    '채굴장 생산량 불량분 장비수',
    '여객선 총수입 유류비 운항수',
    '배송소 반입량 파손량 기사수',
  ],
}

const suffix = (word, final, vowel) =>
  word + ((word.charCodeAt(word.length - 1) - 44032) % 28 ? final : vowel)
const object = (s) => suffix(s, '을', '를')
const withWord = (s) => suffix(s, '과', '와')
const subject = (s) => suffix(s, '이', '가')
const hash = (value) => createHash('sha256').update(value).digest('hex')

export function draw(seed) {
  let n = 0
  const choice = (size) => Number.parseInt(hash(seed + ':' + n++).slice(0, 8), 16) % size
  const shuffle = (arr) => {
    const values = arr.slice()
    for (let i = values.length - 1; i > 0; i--) {
      const j = choice(i + 1)
      ;[values[i], values[j]] = [values[j], values[i]]
    }
    return values
  }
  const tasks = []
  for (const [op, labels] of Object.entries(domains)) {
    const pool = shuffle(labels)
    const limits = shuffle(['이상', '이하', '미만', '초과', '이상', '이하', '미만', '초과'])
    const modifiers = shuffle([0, 1, 2, 3, 0, 1, 2, 3])
    for (const reducer of ['평균', '합계', '최댓값', '최솟값'])
      for (const high of [true, false]) {
        const [entity, a, b, c] = pool.pop().split(' ')
        const flags = modifiers.pop()
        const daily = Boolean(flags & 1),
          pair = Boolean(flags & 2)
        const keys = pair ? ['지역', entity] : [entity]
        const divisor = c ? suffix(c, '으로', '로') : ''
        const expr = {
          ratio: [a + ' 대비 ' + b, a + ' 한 단위당 ' + b],
          net: [a + '에서 ' + object(b) + ' 뺀 값', a + '에서 ' + object(b) + ' 제외한 값'],
          absolute: [withWord(a) + ' ' + b + '의 차이', withWord(b) + ' ' + a + '의 절대 차이'],
          product: [withWord(a) + ' ' + b + '의 곱', withWord(b) + ' ' + object(a) + ' 곱한 값'],
          perUnit: [
            a + '에서 ' + object(b) + ' 빼고 ' + divisor + ' 나눈 값',
            a + '에서 ' + object(b) + ' 뺀 값을 ' + divisor + ' 나눈 값',
          ],
        }[op][choice(2)]
        const label = pair ? '지역과 ' + entity : entity
        const unique = daily
          ? ['하루에 한 번만 기록할 때', '같은 날 중복 없이 기록해서'][choice(2)] + ' '
          : ''
        const threshold = 5 + choice(15)
        const limit = limits.pop()
        const direction = high ? ['높은', '큰'] : ['낮은', '작은']
        const request =
          label +
          '별로 ' +
          unique +
          expr +
          '의 ' +
          subject(reducer) +
          ' ' +
          threshold +
          ' ' +
          limit +
          '인 경우 중 ' +
          ['제일', '가장'][choice(2)] +
          ' ' +
          direction[choice(2)] +
          ' 건 뭘까?'
        tasks.push({
          request,
          keys,
          operands: [a, b, ...(c ? [c] : [])],
          op,
          reducer,
          limit,
          threshold,
          high,
          daily,
        })
      }
  }
  return shuffle(tasks).map((r, i) => ({ id: 'c' + String(i + 1).padStart(2, '0'), ...r }))
}
export function dataset(folder) {
  const bytes = readFileSync(resolve(folder, 'crossed.seed'), 'utf8')
  const goals = draw(bytes.trim())
  const expected = goals.map((g) => JSON.stringify(g) + '\n').join('')
  const actual = readFileSync(resolve(folder, 'crossed.jsonl'), 'utf8')
  if (actual !== expected) throw Error('Assignment mismatch')
  console.log('crossed.seed', hash(bytes))
  console.log('crossed.jsonl', hash(actual))
  return goals
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [, , mode, folder] = process.argv
  if (mode === '--draw') {
    const seed = randomBytes(16).toString('hex')
    writeFileSync(resolve(folder, 'crossed.seed'), seed + '\n', { flag: 'wx' })
    writeFileSync(
      resolve(folder, 'crossed.jsonl'),
      draw(seed)
        .map((r) => JSON.stringify(r) + '\n')
        .join(''),
      { flag: 'wx' }
    )
  } else if (mode !== '--check') throw Error('Use --draw or --check and a directory')
  dataset(folder)
}
