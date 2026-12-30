import {launch,open} from './browser.mjs'
import fs from 'node:fs'
const b=await launch(), evidence=[]
try {
for(const id of [6,7,8,9,10]){
 const {page:p,errors,dialogs,close,text}=await open(b,'apps',id)
 p.setDefaultTimeout(10000)
 const steps=[]
 const log=async action=>steps.push({action,body:await text(),dialogs:dialogs.splice(0)})
 const run=async(fields,selector)=>{
  for(const [key,value] of Object.entries(fields)) await p.fill('#'+key,String(value))
  await p.click(selector)
  await log({fields,selector})
 }
 await log('initial')
 if(id===6){
  const loan=()=>run({bookId:'01',loanDate:'2024-02-16'},'#addBtn')
  await loan()
  await p.reload()
  await log('reload')
  if(!(await text()).includes('2024')) await loan()
  await loan()
  for(const referenceDate of ['2024-03-01','2024-03-02']) await run({referenceDate},'#processBtn')
  await run({bookId:'01',loanDate:'2024-03-02'},'#addBtn')
 }
 if(id===7)for(const windowArea of [2,12,13])await run({wallCount:2,wallArea:6,windowArea,marginRate:10,boxArea:1.5,boxPrice:20000},'#calculate')
 if(id===8){
  const vote=(viewerId,workTitle,score)=>run({viewerId,workTitle,score},'#submitVote')
  await vote(1,'A',5)
  await vote(2,'A',3)
  await vote(1,'B',4)
  await vote(1,'A',1)
  await run({minVotes:2},'#updateRanking')
  await vote(1,'A',6)
  await run({minVotes:1},'#updateRanking')
  await p.reload()
  await vote(1,'B',4)
  await vote(1,'A',5)
  await vote(2,'A',3)
 }
 if(id===9){
  const add=(distance,speed)=>run({distance,speed,restTime:20},'button:has-text("구간 추가")')
  await add(15,15)
  await add(10,20)
  await add(10,0)
  await run({},'button:has-text("계산 시작")')
  await add(15,15)
  await run({},'button:has-text("계산 시작")')
 }
 if(id===10){
  await run({'item-name':'펜','safe-qty':5,'target-qty':20},'#add-item')
  for(const [op,qty] of [['in',14],['out',9],['out',6],['in',1]])await run({[op+'-qty']:qty},'#add-'+op)
 }
 evidence.push({id,errors,steps})
 await close()
}
fs.writeFileSync('judgeB.json',JSON.stringify(evidence,null,2)+'\n')
}finally{await b.close()}
