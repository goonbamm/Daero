import {launch,open} from './browser.mjs'
import assert from 'node:assert/strict'
const b=await launch()
try {
for(const width of [1060,390]){
const {page:p,errors,close}=await open(b,process.argv[2],5,width)
for(const [i,v] of ['3','8','10','5','4','2'].entries()) await p.locator('input[type=number]').nth(i).fill(v)
const check=async(a,b,c,d)=>{assert.deepEqual(await p.locator('.amount b').allTextContents(),[a,b]);assert.equal(await p.innerText('#liters'),c);assert.equal(await p.innerText('#count'),d)}
await check('20 L','0 L','20 L','3통')
await p.screenshot({path:process.argv[2]+'/'+width+'.png',fullPage:true})
await p.fill('#rain','5')
await check('0 L','0 L','0 L','0통')
await p.fill('#bucket','0')
assert.match(await p.innerText('#warning'),/0보다/)
await p.click('#add')
assert.equal(await p.locator('.plot').count(),3)
await p.locator('.plot button').last().click()
assert.equal(await p.locator('.plot').count(),2)
assert.deepEqual(errors,[])
console.log(width,'pass',await p.evaluate(()=>document.documentElement.scrollWidth))
await close()
}
}finally{await b.close()}
