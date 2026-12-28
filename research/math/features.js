// No entity list, reference programs, original values or item IDs in
// the learner's text features. Words remain useful across new nouns.
export function quantities(text) {
  if (
    typeof text !== 'string' ||
    text.length > 220 ||
    /[0-9][.,][0-9]|[-−]\s*[0-9]|%|[\p{Cc}\p{Zl}\p{Zp}]/u.test(text)
  )
    return null
  const segments = text.normalize().split(/[0-9]+/)
  const literals = text.match(/[0-9]+/g) ?? []
  if (
    literals.length < 2 ||
    literals.length > 6 ||
    literals.some((v) => !/^[1-9][0-9]{0,4}$/.test(v))
  )
    return null
  return { segments, values: literals.map(Number) }
}

// Compact integer feature keys keep the offline artifact small.
function key(s) {
  let x = 2166136261
  for (let i = 0; i < s.length; i++) x = Math.imul(x ^ s.charCodeAt(i), 16777619)
  return x >>> 0
}

// Collapse common inflections and case markers into an auxiliary character
// channel. Each cue is evidence for a relation, never a decoding rule.
function cues(s) {
  return s
    .replace(/잘못|실수|바르|대신|엉뚱|제대로|착각|틀리/g, '!')
    .replace(/어떤수|한수|미지수|어느수/g, '?')
    .replace(/나머지/g, 'R')
    .replace(/더하|더해|더한|더할|더했|합[으이을은과에]|보태|덧셈/g, 'P')
    .replace(/빼|뺀|뺄|뺐|차이|차[가를는]|뺏|덜어/g, 'S')
    .replace(/곱|배(?:가|한|를|만큼|인|는|하|입|더|의)/g, 'M')
    .replace(/나누|나눠|나눌|나눈|나눴|몫|나뉘/g, 'D')
    .replace(/처음|시작|전[에의]|먼저|원래/g, 'T')
    .replace(/전체|모두|총|다합|한데/g, 'A')
    .replace(/같|되[었면]|됐|결과|나왔|나오|얻[은었]|이다|입니다/g, 'E')
    .replace(/평균/g, 'V')
    .replace(/보다/g, 'C')
    .replace(/많[은다습아]|크[다며면고]|큰|높[다은아]|길[다어]|긴|늘[어었리]|무거/g, 'G')
    .replace(/적[은다습어]|작[은다습아]|낮[다은아]|짧[다은아]|가벼|줄[어었이]|덜/g, 'H')
    .replace(/각각|각|마다|씩|하나에|한개에|당/g, 'U')
    .replace(/에서/g, 'F')
    .replace(/으로|로/g, 'B')
    .replace(/을|를/g, 'O')
    .replace(/에/g, 'I')
    .replace(/몇|무엇|얼마/g, 'Q')
    .replace(/남[았은는]/g, 'L')
    .replace(/개|명|마리|장/g, 'X')
    .replace(/[^!?A-Z]/g, '')
}

export function pairs({ segments, values }) {
  const n = values.length
  const parts = segments.map((s) => s.replace(/[^\p{L}]/gu, '').toLowerCase())
  const all = parts.join('#')
  const tags = parts.map(cues)
  const verbs = tags.map((t) => t.match(/[PSMDGH]/)?.[0] ?? '_')
  const result = []
  for (let i = 0; i < n; i++)
    for (let j = i + 1; j < n; j++) {
      const f = new Map()
      const emit = (s, w = 1) => f.set(key(s), w)
      function grams(prefix, s, lo, hi, weight = 1) {
        if (!s) return
        const scale = weight / Math.sqrt(s.length)
        for (let k = lo; k <= hi; k++)
          for (let p = 0; p + k <= s.length; p++) emit(prefix + s.slice(p, p + k), scale)
      }
      const a = values[i],
        b = values[j]
      const size = Math.min(n, 4)
      const relative = a === b ? '=' : a > b ? '>' : '<'
      const quotient = Math.max(a, b) % Math.min(a, b) === 0
      const slot = String(size) + i + j
      emit('bias')
      emit('n' + size)
      emit('slot' + slot)
      emit('step' + (j - i))
      emit('order' + relative)
      emit('quot' + quotient)
      emit('dir' + relative + quotient)
      emit('rel' + slot + relative)
      emit('first' + (i === 0))
      emit('last' + (j === n - 1))
      const tail = parts.at(-1)
      const middle = parts.slice(i + 1, j + 1).join('#')
      grams('all:', all, 2, 4)
      grams('last:', tail, 1, 4)
      grams('between:', middle, 1, 4)
      for (const [which, k] of [
        ['a', i],
        ['b', j],
      ]) {
        const before = parts[k],
          after = parts[k + 1]
        grams(which + '<', before.slice(-10), 1, 4)
        grams(which + '>', after.slice(0, 12), 1, 4)
        for (let h = 1; h <= 3; h++) {
          emit(which + '^' + after.slice(0, h), 0.55)
          emit(which + '$' + before.slice(-h), 0.5)
        }
      }
      for (let h = 1; h <= 3; h++) {
        const x = parts[i + 1].slice(0, h),
          y = parts[j + 1].slice(0, h)
        if (x === y) emit('same' + h)
        emit('units' + x + '|' + y, 0.7)
      }
      const marked = tags
        .map((v, k) => (k === 0 ? v : (k - 1 === i ? '@' : k - 1 === j ? '$' : '#') + v))
        .join('')
      const simplified = marked.replace(/[XOBFI]/g, '')
      const structure = simplified.replace(/[!ETACUQL]/g, '')
      grams('marked:', marked, 2, 5, 1.35)
      grams('simple:', simplified, 2, 5, 1.5)
      grams('sequence:', structure, 2, 5, 1.5)
      const mode = (marked.includes('!') ? '!' : '') + (marked.includes('?') ? '?' : '')
      for (const [side, k] of [
        ['a', i],
        ['b', j],
      ]) {
        const t = tags[k + 1].replace(/[^PSMD]/g, '')
        const role = tags[k + 1].match(/[FIBO]/)?.[0] ?? ''
        if (t) {
          emit(side + 'verb' + t)
          emit(side + 'role' + role + t)
          emit(side + 'mode' + mode + role + t)
          emit(side + 'slot' + slot + mode + t)
          emit(side + 'pair' + slot + mode + role + t)
        }
      }
      if (mode) emit('case' + slot + mode)
      const between = tags.slice(i + 1, j + 1).join('')
      const inner = between.replace(/[^PSMDGH]/g, '')
      const left = verbs[i + 1],
        right = verbs[j + 1]
      for (const [tag, symbol] of [
        ['pre', verbs[i]],
        ['a', left],
        ['b', right],
        ['mid', inner],
        ['first', verbs[1]],
      ])
        if (symbol && symbol !== '_') {
          const token = tag + symbol
          emit('choice' + slot + token, 1.7)
          emit('match' + mode + token, 1.5)
          emit('choice' + slot + mode + token, 2)
        }
      if (marked.includes('?')) {
        const ord = structure.replace(/[PSMDGH]/g, '~')
        const sequence = structure.replace(/[^PSMDGH]/g, '')
        emit('ord' + ord, 1.1)
        for (let p = 0; p < sequence.length; p++) {
          const v = p + sequence[p]
          emit('caseVerb' + ord + v, 1.6)
          emit('caseVerb' + mode + slot + v, 1.4)
          emit('caseVerb' + slot + v, 1.1)
        }
      }
      const relations = marked.replace(/[^PSMDGHUAC@#$]/g, '')
      grams('rels:', relations, 2, 5, 1.35)

      result.push({ i, j, features: f })
    }
  return result
}
