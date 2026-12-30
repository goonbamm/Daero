// The very same tokenizer is used to export the training rows and to plan live.
// Hashing keeps the uncased OOV path fixed across folds. Cue flags are inputs,
// never target operators. A numeric span can be copied, not executed as code.
export const buckets = 4096
const cues = [
  /매번|마다|거듭|올때|번씩|여러번|누적|들어올|계속/,
  /수정|바꾸|바꿔|덮어|교체|고쳐|마지막|최근|최신|현재|다시/,
  /미만|작은|낮은|못미|안되|적은/,
  /이하|까지|않는|않은/,
  /이상|부터|넘거나|적어도/,
  /높은|넘[은는기어]|초과|큰|많은/,
  /합계|합쳐|더해|전부|모두|총|합산/,
  /평균|보통|한번에/,
  /횟수|개수|몇건|몇명|건수|번인|세어|세줘/,
  /각각|별|따로|마다/,
  /명단|이름|누구|목록|어느|뭐야/,
  /몇|얼마|값|가장|제일/,
  /제일|가장|최[대소]|동[률점]/,
  /여부|했는|인지|체크|있는지|했나|표시/,
  /와|랑|하고|과|둘|모두|함께/,
  /제[외하]|빼|차이|뺀|남[아는은길]|모자/,
  /나[눈눠누]|당|비율|절반|퍼센트|%/,
  /씩|배|곱|단가/,
  /날짜|일자|몇일|며칠|하루|일수/,
  /시각|몇시|자정|출근|퇴근|시작|끝난시/,
  /보내|연동|가져와|알림|전송|사진|자동으로|불러|공유/,
  /아니면|기준|적당|어떻게/,
  /만[보알남]|인것|인사람|경우|라면|다면|일때/,
  /[0-9]/,
]
export function numbers(text) {
  return (
    text.replace(/(?<=\d),(?=\d{3}(?:\D|$))/g, '').match(/(?:(?<!\d)-)?[0-9]+(?:\.[0-9]+)?/g) || []
  )
    .map(Number)
    .filter((n) => Number.isFinite(n) && Math.abs(n) <= 1e12)
}
export function features(text) {
  const x = text.slice(0, 512).normalize('NFC').toLowerCase().replace(/\s+/g, '')
  const s = '^' + x.replace(/[0-9.,]+/g, '#') + '$'
  const ids = new Set()
  for (let i = 0; i < s.length; i++) {
    let v = 2166136261
    for (let j = i; j < Math.min(i + 4, s.length); j++) {
      v = Math.imul(v ^ s.charCodeAt(j), 16777619)
      ids.add(((v >>> 16) ^ v) & (buckets - 1))
    }
  }
  const out = [...ids]
  cues.forEach((regex, i) => {
    if (regex.test(x)) for (let j = 0; j < 4; j++) out.push(buckets + i)
  })
  return out
}
export const vocabSize = buckets + cues.length
