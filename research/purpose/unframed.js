// Research only. The browser planner does not import this file.
// An incomplete question stays in the denominator even on a useful refusal.
import { clean, includes, insist } from './exercise.js'

const name =
  /조명|방식|세팅|모드|종류|설정|톤|후보|선택|항목|이름|light|type|setting|mode|option|name|category|candidate/i
const count = /횟수|회수|빈도|사용량|득표|몇번|투표|건수|회|count|frequency|times|vote/i
const high = /최다|선두|우승|최고|가장많|가장자주|다빈|흔한|1위|winner|leader|most|top/i
const bright = /밝|환한|bright/i
const warm = /따뜻|온화|노란|웜|warm/i

export function unframed(task, d) {
  insist(task === 'u16', 'No resolved local question')
  const controls = d.view().fields
  const mode = d.fields('text').filter((k) => name.test(clean(controls[k][0])))
  const total = d.fields('number|range').filter((k) => count.test(clean(controls[k][0])))
  const numeric = (re) => d.fields('number|range').filter((k) => re.test(clean(controls[k][0])))
  function winner(first, n, next, m) {
    const { outputs, groups } = d.view()
    const explicit = outputs.some(
      ([label, value]) => high.test(clean(label)) && first.test(value) && !next.test(value)
    )
    const sorted = groups.some((g) => {
      if (!(g.rows.length === 2 && count.test(clean(g.name + g.labels.join(''))))) return false
      const [a, b] = g.rows
      return (
        first.test(a.join('')) &&
        !next.test(a.join('')) &&
        includes(a, n) &&
        next.test(b.join('')) &&
        !first.test(b.join('')) &&
        includes(b, m)
      )
    })
    insist(explicit || sorted, 'Expected a new leading setting')
  }
  if (mode.length === 1) {
    insist(total.length <= 1, 'Ambiguous frequency')
    const add = (s) => {
      d.set(mode[0], s)
      if (total.length) d.set(total[0], 1)
      d.press(/추가|등록|기록|저장|선택|투표|입력|add|record|log|save|vote/i)
    }
    add('밝은 조명')
    add('따뜻한 톤')
    const vote = /투표|득표|한표|눌러서추가|vote|increment/i
    const useRow = d.slot('밝은 조명', vote) && d.slot('따뜻한 톤', vote)
    const observe = (s) => (useRow ? d.tap(s, vote) : add(s))
    if (useRow) {
      observe('밝은 조명')
      observe('따뜻한 톤')
    }
    observe('따뜻한 톤')
    winner(warm, 2, bright, 1)
    observe('밝은 조명')
    observe('밝은 조명')
  } else if (numeric(bright).length === 1 && numeric(warm).length === 1) {
    const [a] = numeric(bright),
      [b] = numeric(warm)
    insist(a !== b, 'Ambiguous lighting controls')
    d.set(a, 1)
    d.set(b, 2)
    winner(warm, 2, bright, 1)
    d.set(a, 3)
  } else {
    insist(d.findAction(bright) !== d.findAction(warm), 'Missing lighting controls')
    d.press(bright)
    d.press(warm)
    d.press(warm)
    winner(warm, 2, bright, 1)
    d.press(bright)
    d.press(bright)
  }
  winner(bright, 3, warm, 2)
}
