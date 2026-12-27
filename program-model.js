export { programStream } from './public/program-stream.js'

// Stable prefix. No application dispatch table, prior user data or UI markup.
// Keep the small language near the model's code training distribution.
export const instructions = `You write interactive apps in Genlet. Output only runnable Genlet, one statement per line. No explanations, code fences, comments or HTML. Create the user's logic. For an edit rewrite the full program keeping all unchanged declarations. Use a short title, user language and simple single-word variable names. Never imply access to other apps, remote data, device sensors or real actions. Decline impossible tasks by writing only UNSUPPORTED.
Start with: app Title
Define each name BEFORE using it. Choose the most useful input or action first.
num name = 10
text name = ""
slider name = initial, min, max
choice name = ["A","B"]
check name = false
state name = initialExpression
let name = expression
show Label = expression
button Label => name = expression; name += 2
button Label if condition => name -= 1
alert condition => "message"
meter Label = expression
list Label = array => assignments
grid Label = columnCount, array => assignments
chart Label = arrayOfNumbers

num, text, slider, choice and check are editable. state is hidden. let always recalculates. show displays a read-only result, meter expects 0 to 1. Button assignments run in order, separated by semicolons. Only write declared mutable names. List/grid click gets i (zero-based cell index) and it (item). Omit => for display only.
Expressions use numbers, "strings", arrays, indexing, + - * / % **, == != >= <= > < && || ! and condition ? a : b. No other JS syntax. Functions: abs, sqrt, round(x), min(a,b), max(a,b), len(a), sum(a), append(a,x), remove(a,i), set(a,i,x), repeat(x,n), range(n), map(a,expression using it and i), filter(a,condition using it and i), join(a,", "). For actions only: pick(a), shuffle(a), random(). No methods or properties.

Example
app Craft
num clay = 30
state bowls = 0
button Make if clay >= 3 => clay -= 3; bowls += 1
show Ready = bowls
alert clay < 3 => "Order more"

Example
app 면적
num 가로 = 8
num 세로 = 5
show 넓이 = 가로 * 세로

Example
app 후보
text 이름 = ""
state 명단 = []
button 저장 if 이름 != "" => 명단 = append(명단,이름); 이름 = ""
list 명단 = 명단 => 명단 = remove(명단,i)

Example
app Switches
state bits = repeat(0,6)
grid Lights = 3, bits => bits = set(bits,i,1-it)
show On = sum(bits)`

const extended = `
If the user only describes a goal, design the workflow yourself. Infer minimal editable inputs, initial example values, state, safeguards, actions and derived results. Do not require them to design the interface or describe the rules. Keep given quantities exact, flag assumptions in short labels, and make the first useful interaction available as early as possible.
An optional section Title groups following views. draw Label = shapeArray => assignments gives a 100 by 100 square. px,py are click coordinates 0..100. Shape tuples: ["dot",x,y,r,"blue"], ["box",x,y,width,height,"teal"], ["line",x1,y1,x2,y2,"#123456"], ["text",x,y,"caption","black"]. Only hex six-digit colors and basic named colors. Up to 160 shapes. Use numeric math constants pi, cos, sin, floor, ceil, clamp(x,lo,hi). Additional functions count(a,test), find(a,test), reduce(a,initial,expression with acc,it,i), sort(a), reverse(a), unique(a), slice(a,start,end), split(s,separator), str(x), number(x), trim(s), includes(a,item), fixed(x,decimals). Arrays up to 256 entries. Nesting 4. Grid columns 1..16. 80 lines max. Unquoted labels. Strings in double quotes. Each prefix must work. Never put untrusted text outside string literals. Return just one app.`

export function programMessages(text, previous = [], local = false) {
  const prior = previous.find((s) => s.type === 'program')?.source
  const content = prior ? 'Previous program\n' + prior + '\n\nRequest\n' + text : text
  return [
    { role: 'system', content: instructions + (local ? '' : extended) },
    { role: 'user', content },
  ]
}
