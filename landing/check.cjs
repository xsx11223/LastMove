// Offline end-to-end checks. Set LM_PLAYWRIGHT and LM_CHROME for custom installations.
const {chromium}=require(process.env.LM_PLAYWRIGHT||'playwright-core')
const {pathToFileURL}=require('node:url'),fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict')
const root=path.resolve(__dirname,'..'),b=path.join(root,'build/review')
const address=pathToFileURL(path.join(root,'LastMove-Review.html')).href
async function run(){
 fs.mkdirSync(b,{recursive:true})
 const browser=await chromium.launch({executablePath:process.env.LM_CHROME||undefined,headless:true})
 try{
 const errors=[]
 async function open(width=1440){
  const p=await browser.newPage({viewport:{width,height:width>800?965:844},acceptDownloads:true})
  p.setDefaultTimeout(5500)
  p.on('pageerror',e=>errors.push(e.message))
  p.on('request',r=>{if(/^https?:/.test(r.url()))errors.push(r.url())})
  await p.goto(address);await p.waitForSelector('.item')
  return p
 }
 const p=await open()
 const get=expression=>p.evaluate(expression)
 const click=sel=>p.click(sel),input=(sel,s)=>p.fill(sel,s)
 const modalClose=()=>click('#close')
 const save=async(sel,out)=>{
  const event=p.waitForEvent('download');await click(sel);const item=await event;await item.saveAs(path.join(b,out))
 }
 assert.deepEqual(await get(()=>[db.frames.length,db.groups,db.result.checked,selected.row,selected.end,selected.n,shown.length]),[31303,8,true,30344,30349,94,99])
 assert.deepEqual(await get(()=>facets().map(([a,b,f])=>db.result.list.filter(f).length)),[99,56,58,23,48])
 await p.screenshot({path:path.join(b,'review-zh.png'),fullPage:true})
 await save('#sheet','094.html');await save('#slice','slice.csv')
 await click('#out');await save('#allCsv','all.csv');await save('#report','report.html');await save('#lmr','browser.lmr');await modalClose()
 for(const name of ['094','report']){
  const t=await browser.newPage({viewport:{width:1100,height:915}})
  await t.goto(pathToFileURL(path.join(b,name+'.html')).href)
  assert.equal(await t.locator('tbody tr').count(),name==='094'?10:99)
  if(name==='094')await t.screenshot({path:path.join(b,'sheet.png'),fullPage:true})
  await t.close()
 }
 await click('[data-f="3"]');assert.equal(await get(()=>shown.length),23)
 await click('#out');await save('#filterCsv','missed.csv');await modalClose()
 await click('#toPeak');assert.equal(await get(()=>db.frames[focus].row),30340)
 await click('[data-v="xy"]');await click('#toEnd');assert.equal(await get(()=>db.frames[focus].row),30349)
 await click('[data-v="raw"]');assert.match(await p.textContent('tr.now'),/30349/)
 await click('[data-v="trace"]')
 await p.selectOption('#decision','2');await input('#note','=CMD(),"中文" <test>');await click('#apply')
 assert.notEqual(await get(()=>selected.n),94)
 await click('#out');await save('#session','review.lma')
 await click('#open');await p.setInputFiles('#file',path.join(b,'review.lma'));await p.waitForSelector('#modal',{state:'hidden'})
 assert.deepEqual(await get(()=>[db.notes.size,[...db.notes.values()][0].status,db.result.checked]),[1,2,true])
 await p.selectOption('#status','2')
 assert.equal(await get(()=>selected.n),94);assert.equal(await p.inputValue('#note'),'=CMD(),"中文" <test>')
 await click('#out');await save('#allCsv','notes.csv');await modalClose()
 assert.ok(fs.readFileSync(path.join(b,'notes.csv'),'utf8').includes('\'=CMD()'))
 await click('#config');await input('#rule2','12');await click('#applyRules')
 assert.deepEqual(await get(()=>[db.result.checked,db.notes.size,db.result.list.filter(e=>e.flags&2).length]),[false,0,0])
 await click('#config');await click('#defaults');await click('#applyRules')
 assert.equal(await get(()=>db.result.checked),true)
 await click('#audit');assert.match(await p.textContent('#modalBody'),/LMR_STALE 30347 9/);await modalClose()
 await click('#lang');await p.setViewportSize({width:1280,height:800})
 await p.screenshot({path:path.join(b,'review-en.png'),fullPage:true})
 await click('#lang')
 console.log('Default log, filters, links to raw rows, reports, notes, session, rule changes and formula handling passed.')
 const clips=Array.from({length:8},(_,i)=>'Cycle'+(i+1)+'_export_dataframe.csv')
 if(process.argv.includes('--all')){
  const expected=await get(()=>Array.from({length:8},(_,i)=>db.result.list.filter(e=>e.run===i+1).map(e=>[e.drop,e.xy,e.peak,e.flags])))
  for(let i=0;i<8;i++){
   await click('#open');await p.setInputFiles('#file',path.join(b,clips[i]));await click('#importNow')
   await p.waitForSelector('#modal',{state:'hidden'})
   const v=await get(()=>db.result.list.map(e=>[e.drop,e.xy,e.peak,e.flags]))
   assert.equal(await get(()=>db.result.checked),false)
   assert.equal(await get(()=>db.fromAalto&&db.loadKnown),true)
   assert.equal(v.length,expected[i].length,clips[i])
   for(let j=0;j<v.length;j++)assert.ok(v[j].every((a,k)=>Math.abs(a-expected[i][j][k])<1e-5),clips[i]+' event '+j)
   if(i===7){
    await click('#out');await save('#lmr','cycle8.lmr');await modalClose()
    const result=fs.readFileSync(path.join(__dirname,'Cycle8.lmq'),'utf8')
    const compare=text=>p.setInputFiles('#compareFile',{name:'test.lmq',mimeType:'text/plain',buffer:Buffer.from(text)})
    await click('#audit')
    await compare(result.replace(/LMQ1 \w+/,'LMQ1 '+'0'.repeat(64)))
    await p.waitForSelector('#err:visible');assert.match(await p.textContent('#err'),/输入指纹不同/)
    await modalClose();await click('#audit')
    await compare(result.replace('366.000000','365.000000'))
    await p.waitForSelector('#err:visible');assert.match(await p.textContent('#err'),/#013 第 6 项/)
    await modalClose();await click('#audit');await compare(result)
    await p.waitForFunction(()=>db.result.match&&!db.result.checked)
    assert.match(await p.textContent('#modalBody'),/18 × 12/)
    await modalClose()
    console.log('Verified Cycle8 receipt. Rejected wrong hash and changed segment.')
   }
   console.log(clips[i],v.length,'matched')
  }
 }
 async function paste(text,done=true){
  await click('#open');await input('#paste',text);await click('#readPaste');await click('#importNow')
  if(done)await p.waitForSelector('#modal',{state:'hidden'})
 }
 const header='时间_ms\t桥架位置_mm\t小车位置_mm\t绳长_mm\t大车摆角_deg\t小车摆角_deg\t报警\t分组'
 const row=(t,x,h,a,g='A')=>[t,x,0,h,a,0,0,g].join('\t')
 const custom=[header,row(0,0,0,3),row(250,0,0,2),row(500,0,0,1),row(750,0,0,0),row(1000,0,0,.2),row(1250,100,50,0),row(1500,100,110,1)].join('\n')
 await paste(custom);let customResult=await get(()=>[db.cfg,db.map,db.result.list.length,db.result.list[0]?.flags])
 assert.deepEqual([customResult[2],customResult[3]],[1,67],JSON.stringify(customResult))
 assert.equal(await get(()=>!!db.result.match),false)
 assert.equal(await get(()=>db.fromAalto),false)
 await click('#out');await save('#lmr','alternate.lmr');await modalClose()
 const gap='time_s,x_mm,y_mm,height_mm\n0,0,0,50\n0.25,0,0,50\n0.5,0,0,50\n2,100,0,0\n2.25,110,0,0'
 await paste(gap);assert.deepEqual(await get(()=>[db.missing,db.bad,db.result.breaks.length,db.result.list.length]),[5,5,1,0])
 await paste(gap.replace('2,100,0,0','0.50,100,0,0'),false);await p.waitForSelector('#err:visible')
 assert.match(await p.textContent('#err'),/第 5 行/);await modalClose()
 await paste(gap.replace('2,100,0,0','0.75,100,0,0'))
 assert.equal(await get(()=>db.result.list[0].flags),57)
 await paste('time_s,x_mm,y_mm,height_mm\n0,2,0,10\n0.25,,4,10',false);await p.waitForSelector('#err:visible');assert.match(await p.textContent('#err'),/第 3 行/);await modalClose()
 assert.equal(await get(()=>db.result.list.length),1)
 const invalid=JSON.parse(fs.readFileSync(path.join(b,'review.lma'),'utf8'));invalid.hash='0'
 await click('#open');await p.setInputFiles('#file',{name:'broken.lma',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(invalid))})
 await p.waitForSelector('#err:visible');await modalClose()
 console.log('Custom Chinese TSV, mm, degrees, inverted Z, gaps, blank cells, duplicate times and tampered sessions passed.')
 await p.close()
 for(const width of [390,1024]){
  const t=await open(width)
  const fits=async()=>assert.equal(await t.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true)
  await fits();await t.screenshot({path:path.join(b,'review-'+width+'.png'),fullPage:true})
  for(let v of ['xy','raw','trace']){await t.click('[data-v="'+v+'"]');await fits()}
  await t.click('#lang');await fits();await t.click('#next');await fits()
  await t.click('#open');await t.click('#close');await t.close()
 }
 assert.deepEqual(errors,[]);console.log('Mobile and desktop layout, no external requests or runtime errors.')
 }finally{await browser.close()}
}
run().catch(e=>{console.error(e);process.exitCode=1})
