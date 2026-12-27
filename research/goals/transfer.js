// Compound and unfamiliar requests. Published only in research. App
// generation cannot access the expected values or these control sequences.
import { createMachine } from '../../public/program.js'
import { verifies, virtual } from './probe.js'

export function checkTransfer(row, source, build = createMachine) {
  if (!source && build === createMachine) return false
  try {
    const machine = build(source)
    const d = virtual(machine)
    const { fields, fill, outputs, press } = d
    const has = (n) => outputs().some((x) => typeof x === 'number' && Math.abs(x - n) < 0.005)
    const reuse = {
      trend: 'ko-height',
      rotate: 'ko-duty',
      pair: 'ko-whose',
      compare: 'ko-bulk',
      vote: 'ko-vote',
      breakEven: 'ko-fair',
      draw: 'en-raffle',
    }
    if (Object.hasOwn(reuse, row.test)) return verifies(reuse[row.test], d)
    switch (row.test) {
      case 'cups':
        if (!fields().includes(2) && !has(2)) return false
        press(/마시|기록|추가|섭취|잔|log|cup|record|add|drink/i)
        if (!has(1)) return false
        press(/마시|기록|추가|섭취|잔|log|cup|record|add|drink/i)
        return has(0) && has(2)
      case 'redemption': {
        fill('number', /보유|현재|잔액|누적|마일|current|balance|saved/i, 27)
        fill('number', /목표|사용|교환|필요|요구|비용|cost|price|goal|target|required/i, 83)
        if (!has(56)) return false
        fill('number', /보유|현재|잔액|누적|마일|current|balance|saved/i, 45)
        return has(38)
      }
      case 'period':
      case 'limit': {
        const { goal, period } = row
        if (!fields().includes(goal)) return false
        if (period && (!fields().includes(period) || !has(Math.ceil(goal / period)))) return false
        fill('number', /amount|수량|금액|deposit|value|payment/i, 113)
        press(/저축|지출|기록|적립|추가|record|add|save|deposit|spend/i)
        if (!has(goal - 113)) return false
        if (period) {
          fill('number', /남은|left|days|weeks/i, 3)
          return has(Math.ceil((goal - 113) / 3))
        }
        return true
      }
      case 'balance':
        fill('number', /수량|amount/i, 23)
        press(/추가|입고|add/i)
        fill('number', /수량|amount/i, 7)
        press(/사용|출고|use/i)
        return has(16)
      case 'cells': {
        const grid = machine.view.find((x) => x.kind === 'grid')
        if (grid.cols !== row.cols || grid.value.length !== row.cols * row.rows) return false
        machine.press(grid.id, 3)
        if (!has(row.rows * row.cols - 1)) return false
        machine.press(grid.id, 3)
        return has(row.rows * row.cols)
      }
      case 'rate':
        press(/승리|이김|이긴|win/i)
        press(/패배|패전|진 경기|loss/i)
        if (!has(50) && !has(0.5)) return false
        press(/승리|이김|이긴|win/i)
        return has(200 / 3) || has(2 / 3)
      case 'repay':
        fill('number', /원금|빌려준|대출|loan/i, 25000)
        fill('number', /상환|받은|payment/i, 6000)
        for (const expected of [19000, 13000]) {
          press(/기록|추가|입금|받기|상환|repay/i)
          if (!has(expected)) return false
        }
        return true
      case 'bottleneck':
        for (const [a, b, expected] of [
          [30, 7, 7],
          [30, 13, 10],
        ]) {
          fill('number', /^(?:fabric|cloth)(?:stock|_available|_stock)?$/i, a)
          fill('number', /^zipper(?:s|stock|_available|_stock)?$/i, b)
          fill('number', /(?:fabric|cloth).*per/i, 3)
          fill('number', /zipper.*per/i, 1)
          if (!has(expected)) return false
        }
        return true
      case 'pairings': {
        for (const name of ['Oak', 'Yew', 'Ash', 'Fir']) {
          fill('text', 0, name)
          press(/추가|등록|add|join/i)
        }
        const seen = new Set()
        for (let run = 0; run < 3; run++) {
          press(/다음 조합|짝|매치|pair|match|round/i)
          const pairs = machine.view.find((v) => v.kind === 'list' && v.value.length === 2)?.value
          if (!pairs) return false
          const current = new Set()
          for (const pair of pairs) {
            const names = String(pair).match(/Oak|Yew|Ash|Fir/g) ?? []
            if (names.length !== 2 || seen.has(names.sort().join())) return false
            seen.add(names.join())
            names.forEach((n) => current.add(n))
          }
          if (current.size !== 4) return false
        }
        return true
      }
    }
  } catch {
    return false
  }
  return false
}
