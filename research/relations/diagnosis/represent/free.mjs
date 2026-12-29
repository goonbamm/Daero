// Post hoc witnesses only. Reference numbers, names and assay values do
// not leak into inference. Every program also runs a changed-input test.
import { binding } from './translate.mjs'
const k = (value) => ['const', '', value]
const num = (key, initial = 0) => ['num', key, initial]
const text = (key) => ['text', key]
const date = (key) => ['date', key]
const append = (...a) => ['append', '추가', ...a]
const show = (label, i) => ['show', label, i]
const all = { unordered: true }
const programs = {
  A03: {
    slots: [
      date('주간첫날'),
      date('조회일'),
      ['day', '', 0],
      ['day', '', 1],
      ['sub', '', 3, 2],
      k(6),
      ['div', '', 4, 5],
      ['floor', '', 6],
      ['mul', '', 7, 5],
      ['sub', '', 4, 8],
      k(4),
      ['ge', '', 9, 10],
      ['literal', '휴무'],
      ['literal', '근무'],
      ['if', '', 11, 12, 13],
      show('일정', 14),
    ],
    scope: '6일 주기에서 휴무 여부를 표시한다. 근무 종류를 세분하지 않는다.',
    script(t, other) {
      t.set('주간첫날', other ? '2028-02-27' : '2026-12-29')
      const day = (v, off) => {
        t.set('조회일', v)
        t.expect('일정', off ? '휴무' : '근무')
      }
      if (other) {
        day('2028-03-02', true)
        day('2028-03-04', false)
        return
      }
      day('2026-12-31', false)
      day('2027-01-01', false)
      t.checkpoint()
      day('2027-01-02', true)
      day('2027-01-03', true)
      day('2027-01-04', false)
      t.checkpoint()
      day('2027-03-03', true)
      day('2027-03-04', true)
      t.checkpoint()
    },
  },
  A11: {
    slots: [
      num('완료나풀기', 1),
      append(0),
      ['sum', '', 1, 0],
      show('완료 단수', 2),
      k(6),
      ['div', '', 2, 4],
      ['ceil', '', 5],
      k(1),
      ['max', '', 6, 7],
      ['mul', '', 8, 4],
      ['sub', '', 9, 2],
      show('교체까지 남은 단수', 10),
      ['add', '', 2, 0],
      ['nonnegative', '', 12],
      ['guard', '', 1, 13],
    ],
    scope:
      '뜬 단수는 양수, 푼 단수는 음수로 기록한다. 6단 완료 시 교체까지 0단이다. 정수 입력을 가정한다.',
    script(t, other) {
      const put = (n, total, remain) => {
        t.set('완료나풀기', n)
        t.press('추가')
        t.expect('완료 단수', total, {}, 'output[aria-label="완료 단수"]')
        t.expect('교체까지 남은 단수', remain, {}, 'output[aria-label="교체까지 남은 단수"]')
      }
      if (other) {
        put(17, 17, 1)
        put(-5, 12, 0)
        return
      }
      put(5, 5, 1)
      t.checkpoint()
      put(1, 6, 0)
      t.checkpoint()
      put(1, 7, 5)
      put(-2, 5, 1)
      t.checkpoint()
    },
  },
  A13: {
    slots: [
      text('재료'),
      num('원래무게'),
      num('목표개수', 8),
      append(0, 1),
      k(8),
      ['div', '', 2, 4],
      ['mul', '필요량g', 1, 5],
      ['table', '꺼낼 양', 3, 0, 6],
    ],
    scope: '8개 배합을 재료별로 기록한 뒤 목표만 바꾼다. 무게 단위는 그램이다.',
    script(t, other) {
      const add = (key, n) => {
        t.set('재료', key)
        t.set('원래무게', n)
        t.press('추가')
      }
      const view = (n, rows) => {
        t.set('목표개수', n)
        t.expect('꺼낼 양', rows, all)
        t.checkpoint()
      }
      if (other) {
        add('우유', 125)
        add('귀리', 54)
        view(2, [
          ['우유', 31.25],
          ['귀리', 13.5],
        ])
        return
      }
      add('밀가루', 240)
      add('버터', 80)
      add('설탕', 32)
      view(12, [
        ['밀가루', 360],
        ['버터', 120],
        ['설탕', 48],
      ])
      view(5, [
        ['밀가루', 150],
        ['버터', 50],
        ['설탕', 20],
      ])
      view(8, [
        ['밀가루', 240],
        ['버터', 80],
        ['설탕', 32],
      ])
    },
  },
  B01: {
    slots: [
      num('저녁값'),
      num('택시비'),
      k(4),
      k(2),
      ['div', '', 0, 2],
      ['div', '', 1, 3],
      ['add', '', 4, 5],
      show('소라', 6),
      show('민호', 4),
      show('주영', 4),
    ],
    scope:
      '원래 문장에 직접 등장하는 참석자와 4인 식사·2인 택시를 고정한다. 나누어떨어지는 비용을 시험한다.',
    script(t, other) {
      const check = (x, y) => {
        for (const [k, n] of [
          ['소라', x],
          ['민호', y],
          ['주영', y],
        ])
          t.expect(k, n, {}, 'output[aria-label="' + k + '"]')
        t.checkpoint()
      }
      if (other) {
        t.set('저녁값', 36000)
        t.set('택시비', 6000)
        check(12000, 9000)
        return
      }
      t.set('저녁값', 74000)
      t.set('택시비', 16400)
      check(26700, 18500)
      t.set('저녁값', 82000)
      check(28700, 20500)
      t.set('택시비', 12000)
      check(26500, 20500)
    },
  },
  B03: {
    slots: [
      date('냉동일'),
      num('입출고', 1),
      append(0, 1),
      ['gSum', '', 2, 0, 1],
      k(0),
      ['gt', '', 1, 4],
      ['where', '', 3, 5],
      ['day', '', 0],
      ['bottom', '', 6, 7],
      ['list', '다음 날짜', 8, 0],
      ['table', '남은 수량', 6, 0, 1],
    ],
    scope:
      '추가는 양수, 소비는 음수로 입력한다. 일별 잔량과 가장 오래된 재고 날짜를 표시한다. 초과 소비 검사는 없다.',
    script(t, other) {
      const add = (day, n) => {
        t.set('냉동일', day)
        t.set('입출고', n)
        t.press('추가')
      }
      const check = (day, rows) => {
        t.expect('다음 날짜', [day], all)
        t.expect('남은 수량', rows, all)
        t.checkpoint()
      }
      if (other) {
        add('2026-04-15', 2)
        add('2026-04-15', 3)
        add('2025-05-04', 1)
        check('2025-05-04', [
          ['2026-04-15', 5],
          ['2025-05-04', 1],
        ])
        return
      }
      const a = '2026-03-08',
        b = '2026-03-02'
      add(a, 3)
      add(b, 2)
      check(b, [
        [a, 3],
        [b, 2],
      ])
      add(b, -1)
      check(b, [
        [a, 3],
        [b, 1],
      ])
      add(b, -1)
      check(a, [[a, 3]])
    },
  },
  B05: {
    slots: [
      ['time', '시작'],
      ['time', '종료'],
      num('휴식분'),
      append(0, 1, 2),
      ['elapsed', '', 0, 1],
      ['sub', '', 4, 2],
      ['sum', '', 3, 5],
      show('총분', 6),
      ['edit', '수정', 3],
    ],
    scope: '주 단위로 기록장을 분리한다. 퇴근 시간이 이르면 자정을 통과한 것으로 처리한다.',
    script(t, other) {
      const shift = (a, b, n, minutes) => {
        t.set('시작', a)
        t.set('종료', b)
        t.set('휴식분', n)
        t.press('추가')
        t.expect('총분', minutes)
        t.checkpoint()
      }
      if (other) {
        shift('23:15', '00:05', 12, 38)
        shift('14:15', '15:30', 1, 112)
        return
      }
      shift('21:30', '02:10', 20, 260)
      shift('17:50', '22:20', 30, 500)
      t.press('수정', 1, '.pg-list > button:nth-child(2)')
      t.set('종료', '22:35')
      t.press('추가')
      t.expect('총분', 515)
      t.checkpoint()
    },
  },
  B10: {
    slots: [
      text('사람'),
      text('희망지'),
      ['upsert', '저장', 0, 1],
      ['explode', '장소', 2, 0, 1],
      ['gCount', '사람수', 3, 3],
      k(2),
      ['eq', '', 4, 5],
      ['where', '', 4, 6],
      ['list', '공통 희망지', 7, 3],
    ],
    scope: '두 사람의 희망지를 각자 쉼표로 구분해 저장한다. 장소명 내부의 쉼표는 지원하지 않는다.',
    script(t, other) {
      const pick = (who, places) => {
        t.set('사람', who)
        t.set('희망지', places)
        t.press('저장')
      }
      const check = (rows) => {
        t.expect('공통 희망지', rows, all)
        t.checkpoint()
      }
      if (other) {
        pick('한', '꽃집,시장,꽃집')
        pick('둘', '공원,시장,시장')
        check(['시장'])
        return
      }
      pick('나', '솔숲길,등대,유리공방')
      pick('친구', '유리공방,어시장,등대')
      check(['등대', '유리공방'])
      pick('친구', '유리공방,어시장')
      check(['유리공방'])
      pick('나', '솔숲길,등대')
      // The existing renderer uses an empty-state sentence for an empty list.
      t.vm.push(['expect', '공통 희망지', [], all])
      t.note('text', '.pg-empty', '아직 항목이 없어요.')
      t.checkpoint()
    },
  },
  B12: {
    slots: [
      text('종류'),
      num('마릿수'),
      append(0, 1),
      ['gSum', '', 2, 0, 1],
      ['table', '관찰 합계', 3, 0, 1],
      ['clear', '새 산책', 2],
    ],
    scope: '한 산책 안에서 종류별로 합산하고 다음 산책에서 초기화한다.',
    script(t, other) {
      const seen = (who, n) => {
        t.set('종류', who)
        t.set('마릿수', n)
        t.press('추가')
      }
      const check = (value) => {
        t.expect('관찰 합계', value, all)
        t.checkpoint()
      }
      if (other) {
        seen('까치', 2)
        seen('까치', 2)
        check([['까치', 4]])
        return
      }
      seen('참새', 4)
      seen('직박구리', 2)
      seen('참새', 3)
      check([
        ['참새', 7],
        ['직박구리', 2],
      ])
      seen('직박구리', 1)
      check([
        ['참새', 7],
        ['직박구리', 3],
      ])
      t.press('새 산책')
      seen('참새', 1)
      check([['참새', 1]])
    },
  },
  B13: {
    slots: [
      text('인물'),
      text('상대'),
      text('관계'),
      text('검색'),
      append(0, 1, 2),
      ['eq', '', 0, 3],
      ['eq', '', 1, 3],
      ['or', '', 5, 6],
      ['filled', '', 3],
      ['not', '', 8],
      ['or', '', 7, 9],
      ['where', '', 4, 10],
      ['table', '관계 목록', 11, 0, 1, 2],
    ],
    scope: '두 인물과 방향을 담은 원래 관계를 함께 보존한다. 정확한 이름으로 검색한다.',
    script(t, other) {
      const add = ([a, b, c]) => {
        t.set('인물', a)
        t.set('상대', b)
        t.set('관계', c)
        t.press('추가')
      }
      const check = (who, rows) => {
        if (who) t.set('검색', who)
        t.expect('관계 목록', rows, all)
        t.checkpoint()
      }
      if (other) {
        const m = ['노을', '서리', '선배'],
          n = ['돌', '노을', '후배']
        ;[m, n].forEach(add)
        check('노을', [m, n])
        check('돌', [n])
        return
      }
      const a = ['유라', '건', '사촌'],
        b = ['민', '유라', '선생님'],
        c = ['건', '재이', '동업자']
      ;[a, b, c].forEach(add)
      check('', [a, b, c])
      check('유라', [a, b])
      check('건', [a, c])
    },
  },
}
export function free() {
  return Object.entries(programs).map(([id, { scope, slots, script }]) => {
    const sample = binding(id, scope),
      extra = binding(id, scope)
    script(sample, false)
    script(extra, true)
    const { vm, ui, coverage } = sample.out
    return { id, slots, scope, vm, ui, coverage, extra: extra.vm }
  })
}
