const {chromium}=require(process.env.LM_PLAYWRIGHT||'playwright-core')
const path=require('path'),fs=require('fs'),{pathToFileURL}=require('url')
const root=path.resolve(__dirname,'..')
async function main(){
 const browser=await chromium.launch({headless:true,executablePath:process.env.LM_CHROME||undefined})
 try{
  const p=await browser.newPage({offline:true,acceptDownloads:true})
  await p.goto(pathToFileURL(path.join(root,'LastMove-Relay.html')).href)
  await p.waitForSelector('#car50')
  await p.click('#open');await p.setInputFiles('#file',path.join(root,'build/review/Cycle8_export_dataframe.csv'))
  await p.click('#importNow');await p.waitForSelector('#modal',{state:'hidden'})
  await p.click('#batch5');await p.waitForSelector('#csv5')
  await p.locator('#modalBody tbody button').first().click()
  if(await p.inputValue('#rline')!=='710')throw Error('Unexpected highest ranked line')
  const [file]=await Promise.all([p.waitForEvent('download'),p.click('#export5')])
  const out=path.join(root,'build/relay/Cycle8-710.json')
  await file.saveAs(out)
  console.log(out,JSON.parse(fs.readFileSync(out)).model.action)
 }finally{await browser.close()}
}
main().catch(e=>{console.error(e);process.exitCode=1})
