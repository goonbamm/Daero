function member([name, blocked]) {
  let row = document.createElement('details')
  row.open = true
  row.className = 'person'
  row.innerHTML = `<summary>가족별 제외 재료</summary><div class="row pad"><input aria-label="가족 이름" required placeholder="이름"><button type=button>삭제</button></div><div class=row style="flex-wrap:wrap">${items.map(([k]) => `<label style="display:flex;align-items:center;flex:none"><input type=checkbox value="${k}" ${blocked.includes(k) ? 'checked' : ''}>${k}</label>`).join('')}</div>`
  row.querySelector('input').value = name
  row.querySelector('button').onclick = () => row.remove()
  $('people').append(row)
}
$('edit').onclick = () => {
  let number = (v, min, max) =>
    `<input type=number value="${v}" required min="${min}" max="${max}">`
  $('config').innerHTML =
    `<h2>식탁 설정</h2><div class=row><label>시작일<input type=date id=start required value="${s.start}"></label><label>식사 인원${number(s.n, 1, 50)}</label><label>예산 (원)${number(s.limit, 0, 100000000)}</label></div><section><h3>알레르기</h3><button type=button id=add>＋ 가족 추가</button></section><div id=people></div><h3>재고와 판매 단위</h3><p class=sub>등록한 재고가 없으면 0으로 입력하세요. 포장 가격은 원 단위입니다.</p>${items
      .map(([k, u], i) => {
        let [q, t, p, c] = s.food[i]
        return `<div class=food><b>${k} (${u})</b><label>재고${number(q, 0, 100000)}</label><label>소비기한<input type=date required value="${t}"></label><label>팩당 수량${number(p, 1, 100000)}</label><label>팩 가격${number(c, 1, 1000000)}</label></div>`
      })
      .join(
        ''
      )}<footer><button id=cancel type=button>취소</button><button class=primary>저장하고 다시 짜기</button></footer>`
  s.people.forEach(member)
  $('add').onclick = () => member(['', []])
  $('cancel').onclick = () => $('panel').close()
  $('panel').showModal()
  $('panel').scrollTop = 0
}
$('config').onsubmit = (e) => {
  e.preventDefault()
  let [t, n, b] = $('config').querySelectorAll('input')
  if (s.start !== t.value) s.locks.fill(null)
  s.start = t.value
  s.n = +n.value
  s.limit = +b.value
  s.people = [...document.querySelectorAll('.person')].map((row) => [
    row.querySelector('input').value,
    [...row.querySelectorAll(':checked')].map((x) => x.value),
  ])
  s.food = [...document.querySelectorAll('.food')].map((row) =>
    [...row.querySelectorAll('input')].map((x) => (x.type === 'date' ? x.value : +x.value))
  )
  s.checks = {}
  $('panel').close()
  render()
}
render()
