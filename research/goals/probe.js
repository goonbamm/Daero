// A black-box contract for each wish. Exercise the same controls on a VM
// and on a live DOM. Only the judge sees test values or reference outcomes.
export function verifies(id, driver) {
  const { fill, press, item, outputs, list, fields } = driver
  const has = (...wanted) => {
    const found = outputs().flatMap((x) =>
      typeof x === 'number'
        ? [x]
        : (
            String(x)
              .replaceAll(',', '')
              .match(/-?\d+(?:\.\d+)?/g) ?? []
          ).map(Number)
    )
    return wanted.every((n) => found.some((x) => Math.abs(x - n) < 0.005))
  }
  const contains = (name) => outputs().some((x) => String(x) === name)
  const initial = (n) => fields().includes(n) || has(n)
  const count = (button, n) => {
    for (let i = 0; i < n; i++) press(button)
  }
  const add = (name) => {
    fill('text', 0, name)
    press(/추가|등록|저장|add|join|enter|save|register/i)
  }
  const charge = (label, n) => {
    fill('number', /금액|수량|amount|deposit|value|cost|payment/i, n)
    press(label)
  }
  try {
    switch (id) {
      case 'en-raise':
      case 'ko-trip': {
        const goal = id === 'ko-trip' ? 1200000 : 850
        if (!initial(goal)) return false
        const button = /저축|기록|적립|추가|save|deposit|add|give|record/i
        charge(button, 137)
        if (!has(goal - 137)) return false
        charge(button, 56)
        return has(goal - 193)
      }
      case 'ko-food': {
        if (!initial(150000)) return false
        const button = /지출|기록|사용|spend|add|record/i
        charge(button, 3200)
        if (!has(146800)) return false
        charge(button, 5200)
        return has(141600)
      }
      case 'ko-duty':
        for (const name of ['연', '샘', '이슬']) add(name)
        for (const name of ['연', '샘', '이슬', '연']) {
          if (!contains(name)) return false
          press(/다음|교대|넘겨|next|rotate/i)
        }
        return true
      case 'ko-fair':
        fill('number', /고정|임대|fixed|rent/i, 113)
        fill('number', /판매|price/i, 11)
        fill('number', /개당|^비용$|원가|^cost$|variable/i, 4)
        if (!has(17)) return false
        fill('number', /판매|price/i, 17)
        return has(9)
      case 'ko-height':
      case 'en-running':
        for (const value of [21, 25, 29]) {
          fill('number', 0, value)
          press(/기록|관측|측정|추가|add|log|save|record/i)
        }
        return has(8) || has(-8) || /21.*25.*29/.test(list())
      case 'ko-whose':
        for (const [person, title] of [
          ['채린', '나무'],
          ['한결', '보름달'],
        ]) {
          fill('text', 0, person)
          fill('text', 1, title)
          press(/기록|추가|등록|대여|add|lend/i)
        }
        if (!/채린.*나무.*한결.*보름달/.test(list())) return false
        item(0)
        return !/채린|나무/.test(list()) && /한결.*보름달/.test(list())
      case 'ko-bulk':
        ;[3300, 300, 5400, 600].forEach((n, i) => fill('number', i, n))
        if (!has(11, 9)) return false
        fill('number', 1, 660)
        return has(5, 9)
      case 'ko-vote':
        add('후보하나')
        add('후보둘')
        item(1)
        item(1)
        item(0)
        if (!has(3) || !contains('후보둘')) return false
        item(0)
        item(0)
        return has(5) && contains('후보하나')
      case 'ko-regular':
        if (!initial(2)) return false
        fill('number', /수량|마신|섭취|amount|glass|volume/i, 0.35)
        count(/기록|마시|추가|log|add|drink/i, 2)
        return has(0.7, 1.3)
      case 'ko-line':
        for (const name of ['연', '샘', '별']) add(name)
        press(/다음|호출|안내|next|serve/i)
        if (!/샘.*별/.test(list()) || list().includes('연')) return false
        press(/다음|호출|안내|next|serve/i)
        return list().includes('별') && !list().includes('샘')
      case 'ko-seat':
        if (!initial(30)) return false
        count(/입장|받기|enter|admit/i, 30)
        if (!has(0, 30)) return false
        if (press(/입장|받기|enter|admit/i) !== false) return false
        press(/퇴장|나가|leave|exit/i)
        return has(1, 29)
      case 'ko-bike':
        fill('number', /기존|교통|before|transit|fare/i, 2100)
        fill('number', /변경|자전거|after|bike/i, 100)
        fill('number', /일수|횟수|days/i, 18)
        if (!has(36000)) return false
        fill('number', /일수|횟수|days/i, 13)
        return has(26000)
      case 'en-limit':
        if (!initial(2)) return false
        press(/log|cup|record|add|drink/i)
        if (!has(1)) return false
        press(/log|cup|record|add|drink/i)
        return has(2, 0)
      case 'en-raffle':
        add('Orion')
        press(/추첨|뽑기|당첨|draw|pick|winner|choose/i)
        if (!contains('Orion')) return false
        add('Maple')
        press(/추첨|뽑기|당첨|draw|pick|winner|choose/i)
        return list().includes('Maple') && (contains('Orion') || contains('Maple'))
      case 'en-rate':
        fill('number', /distance|km|miles/i, 455)
        fill('number', /fuel|lit(er|re)|gallon/i, 35)
        if (!has(13)) return false
        fill('number', /distance|km|miles/i, 630)
        return has(18)
      case 'en-lot':
        fill('number', /amount|change|quantity/i, 19)
        press(/add|restock|receive/i)
        if (!has(19)) return false
        fill('number', /amount|change|quantity/i, 7)
        press(/use|remove|consume/i)
        return has(12)
      case 'en-deadline':
        if (!initial(360) || !initial(12) || !has(30)) return false
        charge(/add|read|record|log/i, 67)
        if (!has(293)) return false
        fill('number', /days/i, 10)
        return has(30)
      case 'en-compost':
        charge(/record|save|add|weigh/i, 2.1)
        charge(/record|save|add|weigh/i, 3.7)
        if (!has(5.8)) return false
        press(/new|next|week|period/i)
        return has(0)
    }
  } catch {
    return false
  }
  return false
}

export function virtual(m) {
  const all = (kind) => m.view.filter((v) => v.kind === kind)
  return {
    fill(kind, key, x) {
      const inputs = all(kind === 'number' ? 'num' : 'text')
      const v = typeof key === 'number' ? inputs[key] : inputs.find((f) => key.test(f.label))
      m.set(v.label, x)
    },
    fields: () => all('num').map((v) => v.value),
    press: (key) => m.press(all('button').find((v) => key.test(v.label)).id),
    item: (i) => m.press(all('list').find((v) => v.interactive).id, i),
    outputs: () => all('show').map((v) => v.value),
    list: () =>
      all('list')
        .map((v) => String(v.value))
        .join(' '),
  }
}

// This adapter exercises actual page events, not the in-memory evaluator.
export function live(root) {
  const all = (sel) => [...root.querySelectorAll(sel)]
  return {
    fill(kind, key, x) {
      const inputs = all('.pg-input input[type=' + kind + ']')
      const v = typeof key === 'number' ? inputs[key] : inputs.find((f) => key.test(f.ariaLabel))
      v.value = String(x)
      v.dispatchEvent(new Event('input', { bubbles: true }))
      if (v.getAttribute('aria-invalid') === 'true') throw Error('Input rejected')
    },
    fields: () => all('.pg-input input[type=number]').map((v) => v.valueAsNumber),
    press(key) {
      const node = all('.pg-actions button').find((v) => key.test(v.textContent))
      if (node.disabled) return false
      node.click()
      return true
    },
    item: (i) => all('.pg-list button')[i].click(),
    outputs: () => all('.pg-value output').map((v) => v.value),
    list: () =>
      all('.pg-list .pg-cell')
        .map((v) => v.textContent)
        .join(' '),
  }
}
