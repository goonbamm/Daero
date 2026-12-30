import fs from 'node:fs'
import { chromium } from 'playwright'
import path from 'node:path'
export async function launch(){
return chromium.launch({executablePath:'/usr/bin/chromium'})
}
export async function open(browser,dir,id,width=1040){
 const file='app'+String(id).padStart(2,'0')+'.html'
 const html=fs.readFileSync(path.join(dir,file),'utf8')
 const context=await browser.newContext({viewport:{width,height:900},offline:true,serviceWorkers:'block',acceptDownloads:false,locale:'ko-KR',timezoneId:'Asia/Seoul'})
 const url='http://127.0.0.1:8030/'
 await context.route('**/*',r=>r.request().url()===url?r.fulfill({body:html,contentType:'text/html; charset=utf-8'}):r.abort())
 const page=await context.newPage()
 const errors=[],dialogs=[]
 page.on('pageerror',e=>errors.push(e.message))
 page.on('dialog',async d=>{dialogs.push(d.message());await d.accept()})
 page.setDefaultTimeout(2200)
 await page.goto(url,{waitUntil:'domcontentloaded',timeout:7000})
 return {page,errors,dialogs,close:()=>context.close(),text:()=>page.locator('body').innerText()}
}
if(import.meta.url===new URL('file://'+process.argv[1]).href){
 const dir=process.argv[2], out=process.argv[3]
 fs.mkdirSync(out,{recursive:true})
 const b=await launch()
 try{
 for(const file of fs.readdirSync(dir).filter(f=>/^app\d\d\.html$/.test(f))){
 const id=+file.slice(3,5)
 try{
 const {page,errors,close,text}=await open(b,dir,id)
 let t=await text()
 const form=await page.locator('input,button,select,textarea').evaluateAll(els=>els.map(e=>e.outerHTML.slice(0,200)))
 console.log(id,t.slice(0,50).replaceAll('\n',' '),form.length,errors)
 fs.writeFileSync(path.join(out,id+'.json'),JSON.stringify({t,form,errors},null,2))
 await page.screenshot({path:path.join(out,id+'.png'),fullPage:true})
 await close()
 }catch(e){console.log(id,String(e).slice(0,200))}
 }
 } finally {await b.close()}
}
