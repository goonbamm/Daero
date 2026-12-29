// Offline upper-bound diagnostic. Keep the operator, later graph and every
// argument except one. Never call the planner or grade a new model here.
import assert from 'node:assert/strict'
import { inputs, signature, localRule } from './fragments.mjs'
import { encode } from '../codec.js'
import { lower } from '../lower.js'
import { numeric } from '../novelty/graph.mjs'
import { read,sha } from '../field/mask.mjs'

const omitted = new Set(['edit','remove','show','list','table'])
const arms=['any','valid','link','local','prefer']

function probe({id,slots},catalog) {
  const tasks=[]
  const links=new Set(catalog.flatMap(item=>item.links))
  const local=new Set(catalog.flatMap(item=>item.local))
  const operator=i=>slots[i][0]
  for(const [at,[op,,...ks]] of slots.entries()){
    if(omitted.has(op)||numeric(op))continue
    for(const [index,expected] of ks.entries()){
      const any=Array.from({length:at},(_,j)=>j)
      const valid=[],link=[],rules=[]
      const rejected={}
      for(const candidate of any){
        const args=ks.with(index,candidate)
        const mutation=slots.with(at,[op,slots[at][1],...args])
        try{
          lower(encode(id,mutation))
        }catch(err){
          if(!(err instanceof SyntaxError)||candidate===expected)throw err
          rejected[candidate]=err.message
          continue
        }
        valid.push(candidate)
        if(links.has(operator(candidate)+'→'+op)) link.push(candidate)
        if(local.has(localRule(op,args,operator)))rules.push(candidate)
      }
      assert(valid.includes(expected))
      assert.equal(Object.keys(rejected).length+valid.length,any.length)
      assert(rules.every(j=>link.includes(j)))
      const prefer=rules.length?rules:link.length?link:valid
      tasks.push({at,op,index,expected,any,valid,link,local:rules,prefer,rejected})
    }
  }
  assert(tasks.length)
  return {id,shape:signature(slots,true).id,tasks}
}

function summary(rows,multiple) {
  const keep=t=>!multiple||t.any.length>1
  const tests=rows.flatMap(r=>r.tasks.filter(keep))
  const result={}
  for(const arm of arms) {
    const lengths=tests.map(t=>t[arm].length).sort((a,b)=>a-b)
    const n=tests.length
    const lost=tests.filter(t=>!t[arm].includes(t.expected))
    const totals=[0,0,0]
    for(const t of tests)if(t[arm].includes(t.expected)){
      const size=t[arm].length
      totals[size===1?0:size<=4?1:2]++
    }
    const dropped=rows.filter(r=>r.tasks.some(t=>keep(t)&&!t[arm].includes(t.expected)))
    result[arm]={
      slots:lengths.reduce((a,b)=>a+b,0),
      median:(lengths[(n-1)>>1]+lengths[n>>1])/2,
      max:lengths.at(-1),
      missing:lost.length, single:totals[0], twoToFour:totals[1], fiveOrMore:totals[2],
      dropped:dropped.map(t=>t.id)
    }
    assert.equal(totals.reduce((a,b)=>a+b,0)+lost.length,n)
  }
  return {graphs:rows.filter(r=>r.tasks.some(keep)).length,n:tests.length,arms:result}
}

function run(){
  const {trainingHash,training,manual,auto}=inputs()
  const first=new Map()
  for(const slots of training){
    const shape=signature(slots,true)
    if(!first.has(shape.id))first.set(shape.id,{slots,shape})
  }
  const catalog=[...first.values()].map(r=>r.shape)
  const prev=read(new URL('./fragments.json',import.meta.url))
  assert.equal(prev.trainingHash,trainingHash)
  assert.equal(catalog.length,prev.full.shapes)
  for(const row of catalog)assert.deepEqual(prev.full.dictionary[row.id],row.rows)
  const trainingRows=[...first.values()].map(({slots,shape},i)=>{
    const r=probe({id:'T'+(i+1),slots},catalog.filter(s=>s.id!==shape.id))
    assert.equal(r.shape,shape.id)
    return r
  })
  const inspect=rows=>({all:summary(rows,false),multiple:summary(rows,true),rows})
  const archive=rows=>inspect(rows.map(r=>probe(r,catalog)))
  return {
    trainingHash,
    leaveOneShapeOut:inspect(trainingRows),
    open:archive(manual.filter(t=>!t.id.startsWith('H'))),
    targeted:archive(manual.filter(t=>t.id.startsWith('H'))),
    captured:archive(auto)
  }
}
const results=run()
const raw=JSON.stringify(results)
console.log(JSON.stringify({sha256:sha(raw),...results}))
