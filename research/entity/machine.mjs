// Only these authored transitions can enter the closed Daero VM.
// [button, permitted source states, destination]
const production = [
  ['제작 시작', ['접수'], '제작 중'],
  ['완성', ['제작 중'], '완성'],
  ['픽업', ['완성'], '수령 완료'],
]
const lending = [
  ['대여', ['대여 가능'], '대여 중'],
  ['반납', ['대여 중'], '대여 가능'],
]
const plans = {
  loan: ['대여 관리', '대여 가능', lending],
  repair: [
    '대여와 수리',
    '대여 가능',
    [...lending, ['훼손 반납', ['대여 중'], '수리 중'], ['수리 완료', ['수리 중'], '대여 가능']],
  ],
  review: [
    '제출과 검토',
    '작성 중',
    [
      ['제출', ['작성 중'], '검토 중'],
      ['승인', ['검토 중'], '승인'],
      ['반려', ['검토 중'], '반려'],
      ['재제출', ['반려'], '검토 중'],
    ],
  ],
  order: ['주문 관리', '접수', [...production, ['취소', ['접수'], '취소']]],
  paid: [
    '예약금과 제작',
    '입금 대기',
    [
      ['예약금 확인', ['입금 대기'], '접수'],
      ...production,
      ['취소', ['입금 대기', '접수'], '취소'],
    ],
  ],
  booking: [
    '예약과 참석',
    '예약',
    [
      ['확정', ['예약'], '확정'],
      ['취소', ['예약', '확정'], '취소'],
      ['참석', ['확정'], '참석 완료'],
    ],
  ],
  task: [
    '작업 관리',
    '할 일',
    [
      ['시작', ['할 일'], '진행 중'],
      ['완료', ['진행 중'], '완료'],
      ['다시 열기', ['완료'], '할 일'],
    ],
  ],
  check: [
    '완료 확인',
    '미완료',
    [
      ['완료', ['미완료'], '완료'],
      ['완료 취소', ['완료'], '미완료'],
    ],
  ],
  machine: [
    '기기 사용',
    '사용 가능',
    [
      ['사용 시작', ['사용 가능'], '사용 중'],
      ['종료', ['사용 중'], '수거 대기'],
      ['수거', ['수거 대기'], '사용 가능'],
    ],
  ],
  attendance: [
    '출입 관리',
    '입장 전',
    [
      ['입장', ['입장 전'], '입장'],
      ['퇴장', ['입장'], '퇴장'],
    ],
  ],
}

// The model predicts a label. No user-supplied strings are interpolated.
// Every transition preserves the identifier and updates one row atomically.
function build([title, start, transitions]) {
  return [
    'app ' + title,
    'text 이름 = ""',
    'state records = []',
    'state active = -1',
    'let key = trim(이름)',
    'let names = map(records,it[0])',
    'let duplicate = includes(names,key)',
    'let selected = active>=0?records[active][0]:""',
    'let status = active>=0?records[active][1]:""',
    'button 등록 if key!=""&&len(key)<=80&&!duplicate&&len(records)<100 => active=len(records); records=append(records,[key,' +
      JSON.stringify(start) +
      ']); 이름=""',
    'alert duplicate => "이미 등록된 이름입니다. 목록에서 선택하세요."',
    'alert len(key)>80 => "이름은 80자까지 입력할 수 있습니다."',
    'alert len(records)>=100 => "최대 100개까지 등록할 수 있습니다."',
    'show 선택한 이름 = active>=0?selected:"—"',
    'show 현재 상태 = active>=0?status:"—"',
    ...transitions.map(
      ([button, from, to]) =>
        'button ' +
        button +
        ' if includes(' +
        JSON.stringify(from) +
        ',status) => records=set(records,active,[selected,' +
        JSON.stringify(to) +
        '])'
    ),
    'list 선택 = names => active=i',
    'table 현황 = ["이름","상태"],records',
  ].join('\n')
}
const programs = new Map(Object.entries(plans).map(([name, plan]) => [name, build(plan)]))
export function compile(label) {
  if (!programs.has(label)) throw new TypeError('Unknown entity lifecycle')
  return [{ type: 'program', source: programs.get(label) }]
}
