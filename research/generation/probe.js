// Functional probes are deliberately independent of the generator and never
// supplied to a model. Check changed outputs after actions, not source text.
import { createMachine } from '../../public/program.js'
import { solvesStory } from './stories.js'
const close = (x, n) => typeof x === 'number' && Math.abs(x - n) <= 0.015
const numbers = (value) =>
  typeof value === 'number'
    ? [value]
    : typeof value === 'string'
      ? (value.match(/-?\d+(?:\.\d+)?/g) ?? []).map(Number)
      : []

export function passes(id, source, build = createMachine) {
  try {
    const m = build(source)
    if (id.startsWith('story-')) return solvesStory(id, m)
    const items = (kind) => m.view.filter((v) => v.kind === kind)
    const controls = m.view.filter((v) => ['num', 'slider'].includes(v.kind))
    const results = () => items('show').flatMap((v) => numbers(v.value))
    const output = (...values) => values.every((x) => results().some((y) => close(y, x)))
    const visible = (...values) => {
      const all = [
        ...results(),
        ...m.view
          .filter((v) => ['num', 'slider', 'text'].includes(v.kind))
          .flatMap((v) => numbers(v.value)),
      ]
      for (const x of values) {
        const pos = all.findIndex((y) => close(y, x))
        if (pos < 0) return false
        all.splice(pos, 1)
      }
      return true
    }
    const set = (i, x) => m.set(controls[i].label, x)
    function button(re, alternative = false) {
      const candidates = items('button')
      const b = candidates.find((v) => re.test(v.label))
      if (b) return b.id
      if (alternative && candidates.length === 1) return candidates[0].id
      throw new Error('No matching action')
    }
    const tap = (key, n = 1) => {
      for (let i = 0; i < n; i++) m.press(key)
    }
    switch (id) {
      case 'ko-temp':
        return [
          [0, 32],
          [20, 68],
          [-10, 14],
        ].every(([x, y]) => set(0, x) && output(y))
      case 'en-speed':
        return [
          [6, 10],
          [4, 15],
          [7.5, 8],
        ].every(([x, y]) => set(0, x) && output(y))
      case 'ko-tip': {
        const percent = controls.findIndex((v) => /율|비율|퍼센트|tip|rate|percent/i.test(v.label))
        if (percent < 0 || controls.length < 2) return false
        return [
          [3000, 10, 300],
          [12500, 16, 2000],
        ].every(
          ([bill, rate, tip]) =>
            set(1 - percent, bill) && set(percent, rate) && output(tip, bill + tip)
        )
      }
      case 'en-net':
        return [
          [8, 50, 352],
          [6, 25, 132],
        ].every(([x, y, z]) => set(0, x) && set(1, y) && output(z))
      case 'ko-capacity': {
        const enter = button(/입장|들어|입실|enter|in\b|도착|좌석\s*감소/i)
        const exit = button(/퇴장|퇴실|나가|나갈|나가기|exit|leave|좌석\s*증가/i)
        // A displayed boolean must agree with whether there are seats.
        const vacancy = (n) =>
          visible(n) &&
          items('show')
            .filter((v) => /만석|full/i.test(v.label) && typeof v.value === 'boolean')
            .every((v) => v.value === (n === 0))
        if (!vacancy(17)) return false
        tap(enter)
        if (!vacancy(16)) return false
        tap(enter, 17)
        if (!vacancy(0) || visible(-1)) return false
        tap(exit)
        return vacancy(1)
      }
      case 'en-queue': {
        const add = button(/add|join|enqueue|register/i)
        const call = button(/call|next|dequeue|serve/i)
        for (const name of ['Ari', 'Rae', 'Kim']) {
          m.set(items('text')[0].label, name)
          tap(add)
        }
        const waiting = () =>
          [...items('list'), ...items('show')].some(
            (v) => /Rae.*Kim/.test(String(v.value)) && !String(v.value).includes('Ari')
          )
        if (waiting()) return false
        tap(call)
        if (!waiting()) return false
        tap(call)
        return [...items('list'), ...items('show')].some(
          (v) => String(v.value).includes('Kim') && !/Rae|Ari/.test(String(v.value))
        )
      }
      case 'ko-score': {
        const a = button(/청|파랑|blue/i),
          b = button(/백|흰|white/i)
        if (a === b) return false
        tap(a, 4)
        tap(b)
        if (!visible(4, 1, 3)) return false
        tap(b, 5)
        return visible(4, 6, 2)
      }
      case 'en-stamp': {
        const earn = button(/stamp|visit|earn|add/i)
        const use = button(/redeem|claim|free|use/i)
        // A correct editable count can coexist with a contradictory display.
        // Check every output explicitly claiming to be the balance as well.
        const balance = (n) =>
          visible(n) &&
          items('show')
            .filter((v) => /balance/i.test(v.label))
            .every((v) => numbers(v.value).some((x) => close(x, n)))
        if (!balance(0)) return false
        tap(earn, 8)
        tap(use)
        if (!balance(8)) return false
        tap(earn, 2)
        if (!balance(10)) return false
        tap(use)
        return balance(1)
      }
      case 'ko-cycle': {
        const next = button(/다음|넘기|next|교대/i, true)
        return ['민지', '유나', '준호', '민지', '유나'].every((name) => {
          const ok = [...items('show'), ...items('text')].some((v) => String(v.value) === name)
          tap(next)
          return ok
        })
      }
      case 'en-ballot': {
        const ids = [/pear/i, /lime/i, /fig/i].map((re) => button(re))
        if (new Set(ids).size !== 3) return false
        ids.forEach((key, i) => tap(key, i + 1))
        if (!visible(1, 2, 3, 6)) return false
        tap(ids[2], 2)
        return visible(1, 2, 5, 8)
      }
      case 'ko-seats': {
        const grid = items('grid')[0]
        if (grid?.cols !== 6 || grid.value.length !== 18 || !output(18)) return false
        m.press(grid.id, 17)
        m.press(grid.id, 0)
        if (!output(16)) return false
        m.press(grid.id, 17)
        return (
          output(17) &&
          items('grid')[0].value[17] === grid.value[17] &&
          items('grid')[0].value[0] !== grid.value[0]
        )
      }
      case 'en-dispatch': {
        const dispatch = button(/dispatch|send|transfer|move/i, true)
        if (!visible(8, 3)) return false
        tap(dispatch)
        if (!visible(6, 5)) return false
        tap(dispatch, 4)
        return visible(0, 11) && !visible(-2)
      }
      case 'ko-oven': {
        const up = button(/불|가열|올리|상승|heat|warm/i)
        const down = button(/식히|냉|내리|하강|불을?\s*끄|cool/i)
        if (!visible(20)) return false
        tap(up, 2)
        if (!visible(90)) return false
        tap(down, 2)
        if (!visible(60)) return false
        tap(down, 5)
        if (!visible(20)) return false
        // A minimum does not imply an arbitrary maximum.
        tap(up, 4)
        return visible(160)
      }
      case 'en-climb': {
        const rise = controls.findIndex((v) => /rise|height|vertical|altitude|gain/i.test(v.label))
        return (
          rise >= 0 &&
          [
            [4, 50, 8],
            [3, 8, 37.5],
            [0, 1, 0],
          ].every(([x, y, z]) => set(1 - rise, y) && set(rise, x) && output(z))
        )
      }
      case 'ko-round':
        return [
          [0, 0],
          [1, 1],
          [8, 1],
          [9, 2],
          [35, 5],
        ].every(([x, y]) => set(0, x) && output(y))
      case 'en-flip': {
        const toggle = button(/sign|toggle|switch|flip|change/i, true)
        return ['OPEN', 'BUSY', 'OPEN', 'BUSY', 'OPEN'].every((name) => {
          const ok = [...items('show'), ...items('text')].some((v) => v.value === name)
          tap(toggle)
          return ok
        })
      }
      case 'en-weight': {
        const save = button(/add|record|save|weigh|enter/i, true)
        const data = [37, 55, 18, 26]
        for (const x of data) {
          set(0, x)
          tap(save)
        }
        const history = [...items('list'), ...items('show')].some((v) =>
          /37.*55.*18.*26/.test(String(v.value))
        )
        return history && output(55, 18)
      }
      case 'ko-exchange': {
        const trade = button(/교환|전환|바꾸|바꿔|trade|exchange/i, true)
        if (!visible(14, 0)) return false
        tap(trade)
        if (!visible(9, 2)) return false
        tap(trade, 3)
        return visible(4, 4) && !visible(-1)
      }
      case 'en-inspect': {
        const pass = button(/pass|success|good|accept/i),
          fail = button(/fail|reject|bad/i)
        tap(pass, 3)
        tap(fail, 1)
        if (!output(75)) return false
        tap(fail, 2)
        return output(50)
      }
      case 'ko-swap': {
        const swap = button(/교체|교환|바꾸|뒤집|swap/i, true)
        const fields = items('text')
        for (const [i, v] of ['stráž', '모래'].entries()) m.set(fields[i].label, v)
        tap(swap)
        if (items('text')[0].value !== '모래' || items('text')[1].value !== 'stráž') return false
        tap(swap)
        return items('text')[0].value === 'stráž' && items('text')[1].value === '모래'
      }
      default:
        return false
    }
  } catch {
    return false
  }
}
