const $ = (id) => document.getElementById(id),
  money = (n) => n.toLocaleString('ko-KR') + '원'
const items = [
  ['쌀', 'g', 400, 20, 1000, 5100],
  ['달걀', '개', 4, 2, 10, 3900],
  ['두부', 'g', 300, 1, 300, 1700],
  ['닭고기', 'g', 250, 0, 500, 6200],
  ['감자', 'g', 300, 5, 500, 2300],
  ['양파', 'g', 190, 4, 500, 1900],
  ['토마토', 'g', 300, 2, 500, 4200],
  ['버섯', 'g', 100, 1, 200, 2300],
  ['돼지고기', 'g', 0, 0, 400, 5400],
  ['고구마', 'g', 150, 6, 600, 3600],
]
const recipes = [
  ['닭고기 덮밥', '🍗', { 쌀: 90, 닭고기: 125, 양파: 40 }],
  ['두부 버섯솥밥', '🍚', { 쌀: 85, 두부: 120, 버섯: 50 }],
  ['토마토 달걀볶음', '🍅', { 달걀: 2, 토마토: 150, 쌀: 80 }],
  ['감자 오믈렛', '🍳', { 달걀: 2, 감자: 150, 양파: 40 }],
  ['두부 스테이크', '🥗', { 두부: 150, 양파: 45, 감자: 100 }],
  ['포크 라이스', '🍛', { 돼지고기: 100, 쌀: 90, 양파: 50 }],
  ['닭고기 감자구이', '🥔', { 닭고기: 110, 감자: 150 }],
  ['버섯 리소토', '🍄', { 버섯: 80, 쌀: 100, 양파: 40 }],
  ['돼지고기 두부찜', '🥘', { 두부: 130, 돼지고기: 100 }],
  ['토마토 감자수프', '🍲', { 토마토: 160, 감자: 170, 양파: 30 }],
  ['고구마 닭구이', '🍠', { 닭고기: 100, 고구마: 180 }],
  ['감자 버섯볶음', '🥔', { 감자: 180, 버섯: 80 }],
  ['고구마 달걀 샐러드', '🥚', { 고구마: 180, 달걀: 2 }],
  ['두부 토마토볼', '🥙', { 두부: 150, 토마토: 120 }],
]
const key = 'daero.week.v1',
  iso = (d) =>
    [
      d.getFullYear(),
      String(d.getMonth() + 1).padStart(2, '0'),
      String(d.getDate()).padStart(2, '0'),
    ].join('-')
function date(start, i) {
  let d = new Date(start + 'T12:00:00')
  d.setDate(d.getDate() + i)
  return d
}
let start = iso(new Date()),
  s = {
    start,
    n: 2,
    limit: 30000,
    people: [
      ['지민', []],
      ['민재', ['돼지고기']],
    ],
    food: items.map(([name, u, q, t, p, c]) => [q, iso(date(start, t)), p, c]),
    locks: Array(7).fill(null),
    checks: {},
  }
try {
  s = JSON.parse(localStorage.getItem(key)) || s
} catch {}
function save() {
  try {
    localStorage.setItem(key, JSON.stringify(s))
    $('saved').textContent = '자동 저장됨'
  } catch {
    $('saved').textContent = '저장 불가'
  }
}
function solve() {
  let bad = new Set(s.people.flatMap((p) => p[1]))
  let ok = recipes
    .map((r, i) => i)
    .filter((i) => Object.keys(recipes[i][2]).every((k) => !bad.has(k)))
  let rejected = 0
  s.locks = s.locks.map((i) => {
    if (i === null || i === -1 || ok.includes(i)) return i
    rejected++
    return null
  })
  let stock = Object.fromEntries(
    items.map(([name], i) => {
      let [qty, t, pack, price] = s.food[i]
      return [
        name,
        { qty, expiry: (Date.parse(t) - Date.parse(s.start)) / 86400000, extra: 0, pack, price },
      ]
    })
  )
  let needs = recipes.map((r) =>
    Object.fromEntries(Object.entries(r[2]).map(([k, v]) => [k, v * s.n]))
  )
  let beam = [{ stock, cost: 0, list: [], bought: {}, repeat: 0 }]
  for (let day = 0; day < 7; day++) {
    let pool = []
    for (let a of beam)
      for (let i of s.locks[day] === null ? (ok.length ? ok : [-2]) : [s.locks[day]]) {
        let next = i < 0 ? { stock: a.stock, cost: 0, bought: {} } : consume(a.stock, needs[i], day)
        let bought = { ...a.bought }
        for (let [k, v] of Object.entries(next.bought)) if (v) bought[k] = (bought[k] || 0) + v
        let repeat =
          a.repeat +
          (i >= 0 && a.list.includes(i) ? 7000 : 0) +
          (i >= 0 && a.list.at(-1) === i ? 4000 : 0)
        let cost = a.cost + next.cost
        let waste = Object.values(next.stock).reduce(
          (w, x) =>
            w + (x.expiry <= 6 ? ((x.qty * x.price) / x.pack) * (x.expiry <= day ? 2 : 1) : 0),
          0
        )
        pool.push({
          stock: next.stock,
          cost,
          list: [...a.list, i],
          bought,
          repeat,
          score: cost + waste + repeat + 1000 * Math.max(0, cost - s.limit),
        })
      }
    pool.sort((a, b) => a.score - b.score)
    let seen = new Set()
    beam = []
    for (let x of pool) {
      let signature =
        x.list.slice().sort().join() +
        ':' +
        x.list.at(-1) +
        ':' +
        Object.values(x.stock)
          .map((o) => o.qty)
          .join()
      if (!seen.has(signature)) {
        beam.push(x)
        seen.add(signature)
      }
      if (beam.length === 90) break
    }
  }
  return { ...beam[0], ok, needs, rejected }
}
const show = (i) => (i === -1 ? '외식' : i === -2 ? '추천 불가' : recipes[i][0])
function render() {
  let a = solve(),
    diff = s.limit - a.cost
  s.list = a.list
  $('intro').textContent =
    `${s.start.replaceAll('-', '.')}부터 7일 · ${s.n}인 · 집밥 ${a.list.filter((i) => i >= 0).length}회`
  $('warning').textContent = [
    a.rejected ? '알레르기와 충돌하는 고정을 해제했습니다.' : '',
    a.list.includes(-2) ? '허용된 메뉴가 없습니다. 식재료 설정을 확인하세요.' : '',
    diff < 0 ? '추천안이 예산을 넘습니다. 고정 메뉴나 예산을 조정하세요.' : '',
  ].join(' ')
  $('days').innerHTML = a.list
    .map((i, j) => {
      let d = date(s.start, j),
        pin = s.locks[j] !== null
      return `<article><span class=date><b>${'일월화수목금토'[d.getDay()]}</b><br><small>${d.getMonth() + 1}/${d.getDate()}</small></span><span class=ico>${i < 0 ? '🍽️' : recipes[i][1]}</span><div><select aria-label="${j + 1}일 메뉴" data-day="${j}">${[...a.ok, -1, ...(i === -2 ? [-2] : [])].map((k) => `<option value="${k}" ${i === k ? 'selected' : ''}>${show(k)}</option>`).join('')}</select><small>${
        i < 0
          ? ''
          : Object.entries(a.needs[i])
              .map(([k, v]) => k + ' ' + v + unit(k))
              .join(' · ')
      }</small></div><button data-lock="${j}" class="${pin ? 'pin' : ''}" ${i === -2 ? 'disabled' : ''}>${pin ? '고정 해제' : '고정'}</button></article>`
    })
    .join('')
  $('budget').innerHTML =
    `<section><b>예상 장보기 비용</b><span class="${diff < 0 ? 'bad' : 'tag'}">${money(Math.abs(diff))} ${diff < 0 ? '초과' : '남음'}</span></section><b id=money>${money(a.cost)}</b> <small> / ${money(s.limit)}</small><progress max="${s.limit || 1}" value="${a.cost}"></progress>`
  let buys = Object.entries(a.bought)
  $('count').textContent = buys.length + '종'
  $('shopping').innerHTML =
    buys
      .map(([k, n]) => {
        let x = a.stock[k],
          id = k + n + '-' + x.pack
        return `<article><input type=checkbox aria-label="${k} 구매" data-buy="${id}" ${s.checks[id] ? 'checked' : ''}><div><b>${k}</b> · ${x.pack}${unit(k)} × ${n}팩<br><small>구매분 잔량 ${x.extra}${unit(k)}</small></div><b>${money(n * x.price)}</b></article>`
      })
      .join('') || '추가 구매가 없어요.'
  $('left').innerHTML =
    Object.entries(a.stock)
      .filter(([k, x], i) => s.food[i][0])
      .map(
        ([k, x]) =>
          `<article><div>${k} <small>· ${s.food[items.findIndex((y) => y[0] === k)][1]}까지</small></div><b class="${x.qty && x.expiry <= 6 ? 'bad' : ''}">${x.qty && x.expiry <= 6 ? '폐기 예상 ' : ''}${x.qty}${unit(k)}</b></article>`
      )
      .join('') || '등록된 재고가 없습니다.'
  save()
}
function unit(k) {
  return items.find((x) => x[0] === k)[1]
}
$('days').onchange = (e) => {
  s.locks[e.target.dataset.day] = Number(e.target.value)
  render()
}
$('days').onclick = (e) => {
  let j = e.target.dataset.lock
  if (j !== undefined) {
    s.locks[j] = s.locks[j] === null ? s.list[j] : null
    render()
  }
}
$('shopping').onchange = (e) => {
  s.checks[e.target.dataset.buy] = e.target.checked
  save()
}
$('reset').onclick = () => {
  s.locks.fill(null)
  render()
}
