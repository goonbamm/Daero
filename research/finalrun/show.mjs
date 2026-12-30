import {launch,open} from './browser.mjs'
import assert from 'node:assert/strict'
const b=await launch()
try{
for(let width of [1060,390]){
const {page:p,close,errors,dialogs}=await open(b,'apps',8,width)
p.setDefaultTimeout(15000)
const fill=async(k,v)=>p.fill('#'+k,String(v))
const vote=async(viewerId,workTitle,score)=>{
for(let [k,v] of Object.entries({viewerId,workTitle,score}))await fill(k,v)
await p.click('#submitVote')
}
const frame=async n=>{
const rows=await p.locator('#rankingTable tr').allInnerTexts()
console.log(width,n,rows,dialogs,errors)
await p.screenshot({path:process.argv[2]+'/'+width+'-'+n+'.png',fullPage:true})
return rows
}
await vote(1,'여름의 끝',5);await vote(2,'여름의 끝',3);await vote(1,'첫눈',4)
assert.deepEqual(await frame(1),['여름의 끝\t4.0\t2','첫눈\t4.0\t1'])
await vote(1,'여름의 끝',1)
assert.deepEqual(await frame(2),['첫눈\t4.0\t1','여름의 끝\t2.0\t2'])
await fill('minVotes',2);await p.click('#updateRanking')
assert.deepEqual(await frame(3),['여름의 끝\t2.0\t2'])
await close()
}
}finally{await b.close()}
