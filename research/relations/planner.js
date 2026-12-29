import model from './model/selector.json' with {type:'json'}
import {loadSelector} from './score.js'
import {readContract} from './scan.js'
import {expand,order} from './candidates.js'
import {decode} from './codec.js'
import {metrics} from './compose.js'

// Calibrated on synthetic full-program outcomes. See results/aligned.
const mix=0.125
const operator={top:'최고 값의',bottom:'최저 값의'}
export function interpretation({facts:f},e) {
  const notes=[]
  if(f.kind==='date'){
    const direction=f.below?'이전':'이후'
    return ['기준일 '+direction+(e.comparison==='inclusive'?' · 당일 포함':' · 당일 제외')]
  }
  if(e.identity==='replace')notes.push('같은 이름은 최신 값으로 교체')
  if(f.kind==='duration') notes.push(e.measure==='net'?'다음 날 종료 가능 · 휴식 차감':'다음 날 종료 가능 · 휴식 포함')
  const stat=metrics[f.kind==='tally'?'count':e.reducer]
  const aggregate=(e.partition==='key'?'이름별 ':f.named?'전체 ':'')+stat
  if(f.threshold!=null){
    const cmp=e.comparison==='inclusive'?(f.below?'이하':'이상'):(f.below?'미만':'초과')
    const test=e.effect==='cap'?'상한 '+f.threshold:f.threshold+' '+cmp+'만'
    notes.push(e.attach==='row'?'건별 '+test+' → '+aggregate:aggregate+' → '+test)
  }else notes.push(aggregate+(f.secondary?' · '+metrics[f.secondary]:''))
  if(f.ranking)notes.push(operator[e.extreme]+' 이름 모두')
  if(f.outer)notes.push('대상 '+metrics[f.outer])
  return notes
}

function ready(analysis) {
  const s=analysis.normalized
  // A bare "record the amount and ..." may still acquire an aggregate or
  // condition. This check only gates speech partials. Text stays eager.
  if(/(?:말고|대신|아니라|부터|그런데|그리고|이고|하고|기를|구하고)$/.test(s))return false
  return /합계|평균|총[계액점합량거시]|더해|가장[가-힣]{1,5}값|최[대소댓솟]|누적|합산|기준일|몇건|개수|횟수|초과|이상|이하|미만|넘긴|건수|휴게/.test(s)
}

export function createPlanner({learned=true,reuse=true,parse=readContract}={}){
  const scorer=learned?loadSelector(model,{reuse}):null
  return function infer(text){
    const analysis=parse(text)
    if(!analysis)return null
    const pool=expand(analysis,true)
    const ranked=order(pool,analysis,scorer,mix)
    if(!ranked.length)return null
    const selected=ranked[0]
    const bindings=selected.bindings
    const slots=decode(selected.packet)
    return {
      source:selected.source,
      packet:selected.packet,
      slots,
      facts:analysis.facts,
      bindings,
      choices:pool.length,
      rank:(selected.rank??0)+1,
      notes:interpretation(analysis,bindings),
      speechReady:ready(analysis),
      learned:!!scorer&&pool.length>1
    }
  }
}
export {blocked} from './scan.js'
