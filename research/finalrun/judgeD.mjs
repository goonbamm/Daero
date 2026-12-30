import {launch,open} from './browser.mjs'
const browser=await launch()
try{
for(let id=16;id<=20;id++){
const {page:p,errors,dialogs,close,text}=await open(browser,'apps',id)
p.setDefaultTimeout(12000)
let log=[]
const enter=async pairs=>{for(let [k,v] of Object.entries(pairs))await p.fill('#'+k,String(v))}
const click=k=>p.click('#'+k)
const record=async()=>log.push([await text(),dialogs.splice(0),errors.splice(0)])
try{
if(id===16){
 await enter({'transition-time':20,'performance-time-min':8,'performance-time-sec':0})
 for(let [name,m,s] of [['A',3,40],['B',4,10]]){
 await enter({'song-name':name,'song-duration-min':m,'song-duration-sec':s})
 await click('add-song')}
 await click('calculate');await record()
}
if(id===17){
 for(let memberId=1;memberId<=9;memberId++){await enter({memberId});await click('addMember')}
 await click('startMatch');await click('startMatch');await record()
 await enter({memberId:1});await click('addMember');await click('startMatch');await record()
}
if(id===18){
 await enter({'reference-day':5})
 for(let [d,n] of [[4,2],[5,3],[7,4]]){await enter({'item-name':'식빵','expiry-day':d,'stock-qty':n});await click('add-item')}
 await click('calculate');await record()
}
if(id===19){
 await enter({'discount-rate':10,'advance-amount':140000})
 for(let [name,h,r] of [['A',2.5,40000],['B',1,50000]]){await enter({'task-name':name,'task-time':h,'task-rate':r});await p.click('button')}
 await record();await p.selectOption('#vat-included','false');await record()
 await enter({'advance-amount':135000});await p.keyboard.press('Tab');await record()
}
if(id===20){
 for(let [teamName,teamSize] of [['A',4],['B',3],['C',2]]){await enter({teamName,teamSize});await click('addTeam')}
 await click('updateOrder');await record()
 p.removeAllListeners('dialog');p.on('dialog',d=>d.accept('A'))
 await click('cancelTeam');await record()
}
}catch(e){log.push(String(e).slice(0,320))}
console.log(JSON.stringify({id,log}))
await close()
}
}finally{await browser.close()}
