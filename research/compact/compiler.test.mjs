import test from 'node:test'
import assert from 'node:assert/strict'
import { build, compile } from './compiler.mjs'
import { verify } from './verify.mjs'
test('nested lexical variables, aggregation and state', () => {
  const src = `유리판
?폭=2,길이=1,이름:s
$기록
&area(x,y)=x*y
:넓이=area(폭,길이)
!담기 if 이름!=""&&넓이>0 =>기록=append(기록,[이름,넓이])
>총면적=total(기록,it[1])
|현황|제품 면적|기록
@삭제=map(기록,it[0])=>기록=remove(기록,i)`
  assert.equal(
    verify({
      src,
      steps: [
        { '!담기': false },
        { 이름: '판', 폭: 3 },
        '담기',
        { '=총면적': 3, '=현황': [['판', 3]] },
        ['삭제', 0],
        { '=총면적': 0 },
        '~',
        { '=총면적': 3 },
      ],
    }),
    5
  )
})
test('loop scopes and pure routines', () => {
  const { machine: m } = build(`중첩
$xs=[2,3]
&scale(x)=total(xs,it*x)
:ys=scan(xs,0,acc+scale(it))
>값=by(ys,-it)`)
  assert.deepEqual(m.view[0].value, [25, 10])
})
test('delimiters, dates and enum', () => {
  const { machine: m } = build(`예시
?글="a,b",형=["x","y"],날:d="2028-02-28",폭:r=[3,0,5]
>표시=글+형+dateText(dayNumber(날)+1)`)
  assert.equal(m.view.at(-1).value, 'a,bx2028-02-29')
})
test('reject recursion, shadowed builtins, invalid scopes, host access, bad arity', () => {
  for (const line of [
    '&f(a)=f(a)',
    '&f(x,x)=x',
    '&sum(x)=x',
    '&f(x)=y',
    '&f(x)=random()',
    '>a=window.alert(1)',
    '&g(x)=x\n>a=g(1,2)',
    '?a=2,a=3',
    '?v:z=2',
  ])
    assert.throws(() => compile('T\n?u\n' + line))
})
test('failed write rolls back, work budget stops expansion', () => {
  const { machine: m } = build('T\n$x=1,y=0\n!go=>x=5;y=1/0')
  assert.throws(() => m.press('go'))
  assert.equal(m.read('x'), 1)
  assert.throws(() => build('T\n&f(x)=total(range(250),x)\n>값=total(range(250),f(it))'))
})
