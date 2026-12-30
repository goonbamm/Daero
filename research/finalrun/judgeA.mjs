import {launch,open} from './browser.mjs'
import fs from 'node:fs'
const b=await launch()
const evidence=[]
try{
for(let id=1;id<=5;id++){
 const {page:p,errors,dialogs,close,text}=await open(b,'apps',id)
 p.setDefaultTimeout(10000)
 const steps=[]
 evidence.push({id,steps,errors,dialogs})
 const fill=async values=>{for(const [key,v] of Object.entries(values)) await p.fill('#'+key,String(v))}
 const snap=async action=>steps.push({action,body:await text(),inputs:await p.locator('input,select').evaluateAll(es=>es.map(e=>[e.id||e.outerHTML,e.value])),dialogCount:dialogs.length})
 const click=async (key,values={})=>{await fill(values);await p.click('#'+key);await snap([key,values])}
 try{
 await snap('initial')
 if(id===1){
 const book=async(room,a,z)=>click('bookBtn',{room,start:'2026-06-01T'+a,end:'2026-06-01T'+z})
 await book(1,'10:00','10:31')
 await book(1,'10:30','11:00')
 await book(2,'10:30','11:00')
 await book(1,'10:31','11:01')
 if(await p.locator('#cancelId option').count())await p.selectOption('#cancelId',{index:0})
 await click('cancelBtn')
 await book(1,'10:00','10:30')
 }
 if(id===2){
 await click('calculate',{targetWeight:500,ratio1:40,ratio2:60,price1:20000,price2:30000,stock1:0.2,stock2:0.299})
 await click('confirm')
 await click('calculate',{stock2:0.3})
 await click('confirm')
 await click('calculate')
 await click('cancel')
 await click('calculate')
 await click('confirm')
 await click('cancel')
 }
 if(id===3){
 const fields=(d,name='콩이')=>({dateInput:'2026-06-0'+d,dogNameInput:name})
 for(const [d,n,name] of [[1,30],[2,10],[2,20],[2,5,'별이']])await click('addWalkBtn',{...fields(d,name),walkCountInput:n})
 await click('calculateBtn',fields(2))
 await click('calculateBtn',fields(3))
 }
 if(id===4){
 await click('calculateBtn',{totalAmount:3000,deliveryRatio:100/30,memberCount:3})
 const dep=p.locator('input[data-member]')
 if(await dep.count()>=2){await dep.nth(0).fill('1100');await dep.nth(1).fill('1000');await click('calculateBtn')}
 await click('calculateBtn',{totalAmount:3000,deliveryRatio:1/30,memberCount:2})
 }
 if(id===5){
 for(const [areaName,areaSize,waterDepth] of [['A',10,5],['B',4,2]])await click('addArea',{areaName,areaSize,waterDepth,rainfall:3,tankCapacity:8})
 await click('calculate')
 await click('calculate',{rainfall:5})
 await click('calculate',{tankCapacity:0})
 }
 }catch(e){errors.push(String(e))}finally{await close()}
}
} finally {await b.close();fs.writeFileSync('judgeA.json',JSON.stringify(evidence,null,2)+'\n')}
