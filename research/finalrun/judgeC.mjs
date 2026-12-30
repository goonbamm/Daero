import { launch, open } from './browser.mjs'
import fs from 'node:fs'
const b=await launch(), results=[]
try{
for(const id of [11,12,13,14,15]){
 const {page,errors,dialogs,close,text}=await open(b,'apps',id)
 page.setDefaultTimeout(10000)
 const steps=[]
 const run=async (fields,button,expected,selector='#result')=>{
  for(const [key,value] of Object.entries(fields)) await page.fill('#'+key,String(value))
  await page.click('#'+button)
  const actual=selector==='body'?await text():selector==='#resultList'?await page.inputValue(selector):await page.innerText(selector)
  steps.push({fields,button,expected,actual,dialogs:dialogs.splice(0)})
  return actual
 }
 try{
 if(id===11){
 for(const [inputUSD,inputKRW,expected] of [[100,130000,1300],[200,280000,1366.67]]) await run({inputUSD,inputKRW},'recordBtn','avg '+expected,'body')
 await run({spendUSD:150},'spendBtn','150 USD / 205000 KRW','body')
 await run({inputUSD:50,inputKRW:75000},'recordBtn','200 USD / avg 1400','body')
 await run({spendUSD:201},'spendBtn','reject','body')
 await run({spendUSD:200},'spendBtn','0 USD / 0 KRW','body')
 }
 if(id===12){
 page.removeAllListeners('dialog')
 let answers=[]
 page.on('dialog',async d=>{
 const reply=answers.shift()??''
 dialogs.push({message:d.message(),reply})
 await d.accept(reply)
 })
 for(const [hint,answer] of [['가능','할 수 있다'],['과일','사과']]) await run({hint,answer},'addProblem','answers hidden','body')
 answers=['할수있다',' 사과 ']
 await run({},'checkAll','1 wrong','body')
 answers=['할 수 있다']
 await run({},'showWrong','retry first only then 0 wrong','body')
 answers=['할 수 있다',' 사과 ']
 await run({},'checkAll','retry first only','body')
 answers=['할  수 있다',' 사과 ']
 await run({},'checkAll','1 wrong (internal double space)','body')
 }
 if(id===13){
 steps.push({volumeInputCheck:await text()})
 for(const [initialConcentration,newWaterConcentration,removeRatio,expected] of [[80,0,50,'40,20 ppm / 2 / 100 L'],[20,0,50,'0'],[80,20,50,'unreachable'],[80,20,100,'1']]) await run({initialConcentration,newWaterConcentration,removeRatio,targetConcentration:20},'calculateBtn',expected)
 }
 if(id===14){
 const originalList='a.raw.JPG\nb.png\ntrip001.jpg'
 for(const [startNum,exclude,expected] of [[1,'trip001.jpg','trip001.JPG, trip002.png, trip001.jpg + warning'],[999,'a.raw.JPG','a.raw.JPG, trip999.png, trip1000.jpg']]) await run({originalList,prefix:'trip',startNum,exclude},'processBtn',expected,'#resultList')
 }
 if(id===15){
 const periods=['03~05','05~06','13~14','17~19'].map(x=>x.split('~').map(d=>'2025-01-'+d).join('~'))
 for(const [n,day] of [[2,14],[3,16],[4,16]]) await run({startDate:'2025-01-01',usageDays:10,pausePeriods:periods.slice(0,n).join(', ')},'calculateBtn','2025-01-'+day)
 }
 results.push({id,steps,errors})
 }finally{await close()}
}
}finally{await b.close()}
fs.writeFileSync('judgeC.json',JSON.stringify(results,null,2)+'\n')
