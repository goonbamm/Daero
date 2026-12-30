Write cases in ONE JSON array [{id:integer,src:string,steps:array,passed:boolean,note:Korean short statement of coverage or precise missing functionality}]. No JS code, no edits outside own file. Python triple-quoted strings or JS helper to append cases is fine. See docs/program.md existing syntax and public/expr.js. Test with node verify.mjs yourfile.json in research/compact. Implement full generality not hardcoded, choose intuitive Korean names, units. Include visible results. Try all sealed checks (at least two visible assertions per case), fix DSL as needed. A partial is better than empty but passed false if anything missing. Avoid domain-specific initial values matching checks. No import of tests into app. Examples:

    유리판
    ?폭=2,길이=1,이름:s
    $기록
    &area(x,y)=x*y
    :넓이=area(폭,길이)
    !담기 if 이름!=""&&넓이>0 =>기록=append(기록,[이름,넓이])
    >총면적=total(기록,it[1])
    |현황|제품 면적|기록
    @삭제=map(기록,it[0])=>기록=remove(기록,i)

    steps: [{"!담기":false},{"이름":"판","폭":3},"담기",{"=총면적":3,"=현황":[["판",3]]},["삭제",0],{"=총면적":0}]

First line title. ? grouped inputs default numbers=0 or infer text="", bool=false, choice=["A","B"]. Optional explicit type suffix :s text, :n number, :p paragraph, :t time, :d date, :b check, :r=[initial,min,max,step] slider. $ grouped state default []; : grouped let. &f(a,b)=expr earlier declarations only, no recursion, lexical binds for nested loops. !button >show @list %meter ^chart ~alert #section; |title|space separated headers|expr. Other original language lines supported unchanged. Assignments sequential, derived values update immediately, use temporary state if needed. Names it,i,acc,row,col,pi,px,py,if reserved. >= <= numeric only, compare text via compare(x,y). Expressions lazy. No empty date/time conversion. Max 256 items, 512 chars string, 40K work. Added scan(array,initial,expr) cumulative array with acc, by(array,keyExpr) ascending, total(array,expr), pad(x,width), replace(s,a,b), isnum(x), code(s), char(n), compare(a,b), get(array,index,fallback), swap(array,i,j). Built-in Undo/Reset. No persistence or automatic timer.
Steps: object keys are sets except "=label":exact displayed value, "!button":enabled bool, "?label":substring in JSON of view value, "@name":internal read. string presses, "-name" disabled press, "~" undo, "*" reset. ["label",0] list/grid click. No step hooks. For failing app test supported subset, explain unsatisfied criterion. Input labels exactly variable names. Numbers tolerance 1e-6. IDs must be original numbers.
