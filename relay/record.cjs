// Record only the local guest console, never the user's desktop.
// Run during boot.py. Consumes only complete lines inside the application markers.
const {chromium}=require(process.env.LM_PLAYWRIGHT||'playwright-core')
const fs=require('fs'),path=require('path'),{pathToFileURL}=require('url')
const b=path.resolve(__dirname,'../build/relay')
const dir=path.join(b,fs.readFileSync(path.join(b,'active'),'utf8').trim())
const sleep=ms=>new Promise(r=>setTimeout(r,ms))
async function run(){
 const browser=await chromium.launch({headless:true,executablePath:process.env.LM_CHROME||undefined})
 try{
  const p=await browser.newPage({offline:true,viewport:{width:1600,height:900},recordVideo:{dir,size:{width:1600,height:900}}})
  const v=p.video()
  await p.goto(pathToFileURL(path.join(__dirname,'scope.html')).href)
  let previous='',timeline=[],start=Date.now(),finished=false
  const log=path.join(dir,'serial.log')
  for(let i=0;i<1600;i++){
   let orig=fs.existsSync(log)?fs.readFileSync(log,'ascii').replaceAll('\r',''):''
   const a=orig.indexOf('LM_BEGIN\n')
   if(a>=0){
    const raw=orig.slice(a,orig.lastIndexOf('\n')+1)
    if(raw!==previous&&raw.includes('QNX 8.')){
     previous=raw
     const k=(raw.match(/^RUN /gm)||[]).length
     const tag=await p.evaluate(s=>{display(s,true);return document.querySelector('#name').textContent},raw)
     const event={ms:Date.now()-start,k,tag}
     timeline.push(event)
     if(k>=12||raw.includes('LM_FINISHED')||raw.includes('LM_FAILED')){finished=true;break}
    }
   }
   await sleep(80)
  }
  await sleep(600)
  await p.context().close()
  await v.saveAs(path.join(dir,'console.webm'))
  fs.writeFileSync(path.join(dir,'console.json'),JSON.stringify(timeline,null,1))
  if(!finished)throw Error('No completed guest feed')
  console.log('Guest console saved',path.basename(dir),timeline.length,timeline.at(-1))
 }finally{await browser.close()}
}
run().catch(e=>{console.error(e);process.exitCode=1})
