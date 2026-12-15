const {chromium}=require(process.env.LM_PLAYWRIGHT||'playwright-core')
const path=require('path'),fs=require('fs'),{pathToFileURL}=require('url'),assert=require('assert').strict
const root=path.resolve(__dirname,'..'),dest=path.join(root,'build/relay/screens')
fs.mkdirSync(dest,{recursive:true})
const href=pathToFileURL(path.join(root,'LastMove-Relay.html')).href
async function run(){
 const browser=await chromium.launch({executablePath:process.env.LM_CHROME||undefined,headless:true})
 const errs=[]
 try{
 const open=async(width,height,zh=false)=>{
  const p=await browser.newPage({viewport:{width,height},offline:true,acceptDownloads:true})
  p.setDefaultTimeout(8500)
  p.on('pageerror',e=>{errs.push(e.message);console.error(e)})
  p.on('request',r=>{if(/^https?:/.test(r.url()))errs.push(r.url())})
  await p.goto(href+(zh?'#zh':''));await p.waitForSelector('#car50')
  return p
 }
 const p=await open(1600,1000)
 const click=s=>p.click('#'+s),close=()=>click('close'),get=fn=>p.evaluate(fn)
 const shot=async(name)=>p.screenshot({path:path.join(dest,name+'.png'),fullPage:true})
 async function save(button,name){
   const wait=p.waitForEvent('download')
   await click(button);const d=await wait;const file=path.join(dest,name);await d.saveAs(file)
   return fs.readFileSync(file,'utf8')
 }
 const set=async(k,v)=>p.locator('#'+k).evaluate((el,v)=>{el.value=v;el.dispatchEvent(new Event('input'))},v)
 await shot('desk')
 assert.match(await p.innerText('#ttl5'),/234.7/)
 const rows=fs.readFileSync(path.join(__dirname,'selected.csv'),'utf8').trim().split(/\r?\n/).slice(1).map(x=>x.split(',').map(Number))
 const failures=await p.evaluate(rows=>{
    let failed=[]
    for(const s of rows){
      const r=Relay.solve(db.byLine.get(s[0]),{rail:300,load:900,L:3,a:.8,fixed:!!s[2]})
      const d=[r.action,r.code,r.checks,r.used/1000,+r.staleOK,r.stale.travel/1000,r.stale.edge/1000,r.stale.sway/1000,r.chosen.gap,r.chosen.share,r.chosen.travel/1000,r.chosen.edge/1000,r.chosen.sway/1000,r.direct.travel/1000,r.direct.edge/1000,r.direct.sway/1000,+(r.need>290),r.need/1000,r.latest/1000,r.prior.travel/1000,r.prior.edge/1000,r.prior.gap,r.prior.share]
      if(d.some((v,i)=>!(Math.abs(v-s[i+3])<1e-6)))failed.push(s[0])
    }
    return failed
 },rows)
 assert.deepEqual(failures,[]);console.log(rows.length,'native rows match browser')
 await click('play5');await p.waitForTimeout(160);await click('play5');await set('seek5',510);await shot('moving')
 await set('seek5',1000);await click('receipt5');await shot('qnx')
 assert.equal((await save('raw5','serial.txt')).replaceAll('\r',''),fs.readFileSync(path.join(__dirname,'audit.txt'),'utf8').replaceAll('\r',''))
 await click('bench5');await shot('policies');await close();await click('case604');await shot('retime')
 await click('case1310');await shot('miss');assert.equal(JSON.parse(await save('export5','miss.json')).model.action,2)
 await click('case28287');await shot('tonne');await click('fresh5');await shot('reset')
 await set('rangerail',450);await click('receipt5');assert.match(await p.innerText('#modalBody'),/No matching/);await close()
 await click('defaults5');await click('case2698');await click('read5');await shot('inputs');await close()
 await click('batch5');await p.waitForSelector('#csv5',{timeout:90000});await shot('batch')
 const csv=await save('csv5','scan.csv')
 assert.equal(csv.trim().split('\n').length,31301)
 assert.match(await p.innerText('#modalBody'),/5,945.*31,300/s)
 assert.match(await p.innerText('#modalBody'),/2,532.*20/s);await p.locator('#modalBody tbody button').first().click();assert.equal(JSON.parse(await save('export5','ranked.json')).model.action,2)
 await click('mode');await shot('review');await click('mode');await click('lang');await click('case2698');await shot('cn');await click('lang')

 await click('cycle5');await p.waitForSelector('#saveReceipt')
 await shot('guestcase');assert.match(await p.innerText('#modalBody'),/80.8/)
 const linked=JSON.parse(await save('saveReceipt','validated.json'));await close()
 assert.equal(linked.rows.at(-1)[0],710)
 const upload=async doc=>{
   const [picker]=await Promise.all([p.waitForEvent('filechooser'),click('upload5')])
   await picker.setFiles({name:'receipt.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(doc))})
   await p.waitForSelector('#modal[open]')
 }
 await upload(linked);await p.waitForSelector('#saveReceipt');await close()
 await upload({...linked,sha256:'0'.repeat(64)});assert.match(await p.innerText('#modalBody'),/digest/);await close()
 await upload({...linked,serial:linked.serial.replace('LM_RESULT 3 of 3','LM_RESULT 2 of 3')});assert.match(await p.innerText('#modalBody'),/Incomplete/);await close()
 await click('open');await click('loadPublic');await p.waitForSelector('#case2698')
 let header='time_ms,x_mm,y_mm,height_mm,swayx_deg,swayy_deg,alarm,group'
 const prefix=[header,'0,0,0,1000,1,0,0,A','250,40,0,1000,1,0,0,A','500,80,0,1000,1,0,0,A'].join('\n')
 const paste=async(s,first=false)=>{
   await click('open');await p.fill('#paste',prefix+'\n'+s);await click('readPaste')
   if(first)await shot('map')
   await click('importNow');await p.waitForSelector('#modal',{state:'hidden'})
   return JSON.parse(await save('export5','local.json'))
 }
 const first=await paste('750,120,0,1000,1,0,0,A',true)
 assert.equal(first.qnxVirtualDrive.length,0);assert.ok(first.model.action<2)
 await shot('local')
 const second=await paste('750,185,0,1000,1,0,0,A')
 assert.equal(first.model.latest,second.model.latest);assert.deepEqual(first.model.prior,second.model.prior)
 for(const [s,c] of [['750,120,0,1000,1,0,1,A',2],['750,120,0,1000,,,0,A',4],['750,120,0,1000,1,0,0,B',1],['750,80,0,1000,1,0,0,A',6]]){
  let r=await paste(s);assert.equal(r.model.code,c);assert.equal(r.model.action,3)
 }
 await p.close()
 for(const [w,h,z] of [[390,844,true],[360,800,false],[1280,820,false],[768,1024,false]]){
   let m=await open(w,h,z)
   await m.screenshot({path:path.join(dest,'view'+w+'.png'),fullPage:true})
   assert.equal(await m.evaluate(()=>document.documentElement.scrollWidth),w)
   await m.click('#case604');await m.click('#receipt5');await m.click('#close');await m.close()
 }
 assert.deepEqual(errs,[]);console.log('Offline UI, CSV, proof, prior-only forecast, invalid inputs and 4 viewports passed.')
 }finally{await browser.close()}
}
run().catch(e=>{console.error(e);process.exitCode=1})
