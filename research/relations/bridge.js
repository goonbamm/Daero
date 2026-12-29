import {markProposal,proposalFor} from '../../public/schema.js'
import {blocked,createPlanner} from './planner.js'

function proposal(prediction) {
  if(!prediction)return null
  const {source,slots,choices,rank,notes,speechReady,learned}=prediction
  return markProposal([{type:'program',source}],Object.freeze({
    source,caption:prediction.packet.title,isolated:true,examples:[],
    features:['relations'],interpretation:notes,
    relation:{slots,choices,rank,speechReady,learned}
  }))
}

// Exactly one active preview can be reused for an identical submission.
// Earlier prompts, VM rows, and another session never enter this cache.
export function withTransformer(book){
  const infer=createPlanner()
  const drafts=new WeakMap()
  let recipes=false
  function run(text,base,preview){
    const prior=preview?book.interimPlanner:book.planner
    if(recipes)return prior(text,base)
    if(blocked(text))return null
    const slot=base&&Object.isFrozen(base)?base:null
    const draft=slot&&!preview?drafts.get(slot):null
    if(slot)drafts.delete(slot)
    const result=draft&&draft.text===text?draft.result:proposal(infer(text))
    if(preview&&slot)drafts.set(slot,{text,result})
    return result??prior(text,base)
  }
  return {
    ...book,
    planner:(text,base)=>run(text,base,false),
    interimPlanner:(text,base)=>run(text,base,true),
    guard(text,next,base) {
      const prediction=proposalFor(next)?.relation
      return prediction?prediction.speechReady:book.guard(text,next,base)
    },
    disableForRecipes(flag){recipes=flag}
  }
}
