// Reference programs for the renderer test only. The model sees none of these.
export const genlet = {
  product: 'app 주문\nnum 수량 = 2\nnum 단가 = 1000\nshow 합계 = 수량 * 단가',
  counter: 'app 집계\nstate n = 0\nbutton 더하기 => n += 1\nbutton 빼기 => n -= 1\nshow 개수 = n',
  roster:
    'app 명단\ntext 이름 = ""\nstate rows = []\nbutton 등록 => rows = append(rows,이름); 이름 = ""\nlist 명단 = rows',
}
export const openui = {
  product:
    'root = Stack([Field("수량",$a),Field("단가",$b),Result("합계",$a * $b)])\n$a = 2\n$b = 1000',
  counter:
    'root = Stack([Button("더하기",@Set($n,$n + 1)),Button("빼기",@Set($n,$n - 1)),Result("개수",$n)])\n$n = 0',
  roster:
    'root = Stack([Text("이름",$name),Button("등록",Action([@Set($rows,@Append($rows,$name)),@Set($name,"")])),Rows($rows)])\n$name = ""\n$rows = []',
}

const bound = (path) => ({ $bindState: path })
const state = (path) => ({ $state: path })
const button = (label, action, params) => ({
  type: 'Button',
  props: { label },
  on: { press: { action, params } },
})
const spec = (state, children) =>
  JSON.stringify({
    root: 'r',
    state,
    elements: { r: { type: 'Stack', props: {}, children: Object.keys(children) }, ...children },
  })
export const jsonRender = {
  product: spec(
    { a: 2, b: 1000 },
    {
      a: { type: 'Field', props: { label: '수량', value: bound('/a') } },
      b: { type: 'Field', props: { label: '단가', value: bound('/b') } },
      v: {
        type: 'Result',
        props: {
          label: '합계',
          value: { $computed: 'mul', args: { a: state('/a'), b: state('/b') } },
        },
      },
    }
  ),
  counter: spec(
    { n: 0 },
    {
      a: button('더하기', 'adjust', { path: '/n', by: 1 }),
      b: button('빼기', 'adjust', { path: '/n', by: -1 }),
      v: { type: 'Result', props: { label: '개수', value: state('/n') } },
    }
  ),
  roster: spec(
    { name: '', rows: [] },
    {
      a: { type: 'Text', props: { label: '이름', value: bound('/name') } },
      b: button('등록', 'pushState', {
        statePath: '/rows',
        value: state('/name'),
        clearStatePath: '/name',
      }),
      v: { type: 'Rows', props: { items: state('/rows') } },
    }
  ),
}
