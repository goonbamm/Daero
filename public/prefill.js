// Extract only fields the speaker has explicitly asked to enter. These are
// provisional local inputs, never a substitute for a working program.
const korean = /[가-힣]/
const stop =
  /^(?:값|내용|항목|숫자|문자|정보|글자|데이터|one|some|the|a|it|them|something|data|numbers?|values?)$/i
const verb =
  /(?:\s*(?:을|를)(?:\s*(?:각각|따로|직접|두\s*개|숫자로|문자로|텍스트로))?\s*(?:입력|넣|기입|적어|적으|작성)|\s+(?:입력란|입력창))/
const en =
  /\b(?:enter|input|take|type(?: in)?|let (?:me|us) (?:enter|type|set)|ask (?:me )?for|inputs? for)\s+(.+?)\s*(?=(?:,?\s+(?:and\s+)?(?:add|save|track|show|display|view|see|calculate|compute|automatically|then|instantly|each|using|press|to|in)\b)|[.?!;]|$)/i

export function anticipate(input) {
  if (typeof input !== 'string' || input.length > 2000) return []
  const names = []
  for (const part of input.normalize().split(/[.?!;:。:\n]|(?:그리고|그다음)\s+/)) {
    let raw
    const ko = part.match(verb)
    if (ko)
      raw = part
        .slice(0, ko.index)
        .split(/(?:에서|하고|해서|먼저|각각|한번에|직접|다음에|다음의|처음에|으려면)\s+/)
        .at(-1)
    else raw = part.match(en)?.[1]
    if (!raw) continue
    for (const item of raw.split(/\s*(?:,|，|와(?=\s)|과(?=\s)|및\s+|하고\s+|\band\b|&)\s*/i)) {
      const label = item
        .trim()
        .replace(/^(?:[\d]+\s+|(?:the|a|an|my|your|both)\s+)/i, '')
        .replace(/\s*\([^()]{1,16}\)\s*$/, '')
        .trim()
      const words = label.split(/\s+/)
      if (
        words.length > (korean.test(label) ? 2 : 4) ||
        label.length > 28 ||
        stop.test(label) ||
        !/^[\p{L}][\p{L}\p{N}_ ]*$/u.test(label)
      )
        continue
      if (!names.includes(label)) names.push(label)
      if (names.length === 4) return names
    }
  }
  return names
}

const key = (s) => s.toLowerCase().replace(/[\s_]/g, '')
export function createPrefill(root) {
  const body = root.querySelector('div')
  const status = root.querySelector('p')
  let entries = []
  function clear() {
    root.hidden = true
    entries = []
    body.replaceChildren()
  }
  function offer(text) {
    const next = anticipate(text)
    if (!next.length) return clear()
    status.textContent =
      '입력칸을 먼저 열었어요. 같은 이름의 칸에만 값이 옮겨지며 입력값은 모델에 보내지 않습니다.'
    if (next.length === entries.length && next.every((n, i) => n === entries[i].name)) return
    entries = next.map((name) => {
      const existing = entries.find((v) => v.name === name)
      if (existing) return existing
      const label = document.createElement('label')
      const box = document.createElement('input')
      box.autocomplete = 'off'
      box.maxLength = 512
      box.type = 'text'
      box.setAttribute('aria-label', name + ' 미리 입력')
      label.append(name, box)
      return { name, label, box }
    })
    root.hidden = false
    body.replaceChildren(...entries.map((v) => v.label))
  }
  function transfer(surface, final = false) {
    if (!entries.length) return
    const boxes = Array.from(surface.querySelectorAll('.program .pg-input input')).filter((v) =>
      ['number', 'text'].includes(v.type)
    )
    entries = entries.filter(({ name, box, label }) => {
      const targets = boxes.filter(
        (t) => key(t.dataset?.variable ?? t.getAttribute('aria-label')) === key(name)
      )
      const value = box.value
      if (!value && !final && !targets.length) return true
      if (value) {
        if (targets.length !== 1 || entries.filter((e) => key(e.name) === key(name)).length !== 1)
          return true
        const target = targets[0]
        if (target.type === 'number' && !/^[+-]?(?:\d+(?:\.\d+)?|\.\d+)$/.test(value.trim()))
          return true
        const old = target.value
        target.value = target.type === 'number' ? String(Number(value)) : value
        target.dispatchEvent(new Event('input', { bubbles: true }))
        if (target.getAttribute('aria-invalid') === 'true') {
          target.value = old
          target.dispatchEvent(new Event('input', { bubbles: true }))
          return true
        }
      }
      if (box === document.activeElement) targets[0]?.focus({ preventScroll: true })
      label.remove()
      return false
    })
    if (!entries.length) clear()
    else if (final)
      status.textContent =
        '일치하는 입력칸이 없거나 값이 맞지 않아 옮기지 못했어요. 필요하면 아래 값을 복사하세요.'
  }
  return { clear, offer, transfer }
}
