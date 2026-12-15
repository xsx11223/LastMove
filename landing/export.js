function credit(){
 return '<h3>'+T('公开记录','Public recording')+'</h3><p>Riku Ala-Laurinaho & Tuomas Keski-Heikkilä, Aalto University (2022). <a href="https://doi.org/10.5281/zenodo.6907569" target="_blank" rel="noreferrer">Driving Smart Crane with Various Loads</a> · <a href="https://creativecommons.org/licenses/by/4.0/" target="_blank" rel="noreferrer">CC BY 4.0</a>.</p><p>'+T('原始文件来自吊车 OPC UA 记录。组别和防摇设置取自随附试验说明。保留作者文件中的时间值，2103 年不是实际作业年份的证明。下放分段、单位换算和标记由 Last Move 计算。','Original crane OPC UA recording. Load and sway settings are from the test notes. Source timestamps are preserved. The displayed year 2103 does not establish the actual year of operation. Last Move converts units, segments descents and flags intervals.')+'</p>'
}
function download(name,data,type){
 const link=document.createElement('a')
 link.href=URL.createObjectURL(new Blob([data],{type}))
 link.download=name;document.body.appendChild(link);link.click();link.remove()
 setTimeout(()=>URL.revokeObjectURL(link.href),45000)
}
function cell(v){
 if(typeof v==='number')return Number.isFinite(v)?String(v):''
 let s=String(v??'')
 if(/^[\s\uFEFF]*[=+\-@＝＋－＠]/.test(s)&&!Number.isFinite(numeric(s)))s="'"+s
 return '"'+s.replaceAll('"','""')+'"'
}
function saveCSV(name,matrix){download('LastMove-'+name+'.csv','\uFEFF'+matrix.map(a=>a.map(cell).join(',')).join('\r\n')+'\r\n','text/csv;charset=utf-8')}
function saveClip(e){
 const rows=db.rows.slice(db.byLine.get(e.first),e.j+1)
 saveCSV('rows-'+e.first+'-'+e.end,[['SourceLine',...db.cols],...rows.map(s=>[s.row,...s.values])])
}
function lmrText(){return 'LMR1 '+db.cfg.join(' ')+'\n'+db.frames.map(v=>inputs(v).join(' ')).join('\n')+'\n'}
function saveLMR(){download('LastMove-input.lmr',lmrText(),'text/plain')}
async function compareFile(file){
 if(!file)return
 const source=db
 delete source.result.match
 head()
 const invalid=()=>err('结果文件不完整或格式错误。','Incomplete or invalid result file.')
 if(file.size>32*1024*1024)invalid()
 const lines=(await file.text()).trimEnd().split(/\r?\n/)
 const header=/^LMQ1 ([0-9a-f]{64}) ([0-9a-f]{64})$/.exec(lines[0])
 const guest=/^LMR_QNX (8\.[0-9.]+) (\S+) (\d+) (\d+) 0$/.exec(lines[2])
 if(!header||!guest||guest[3]===guest[4]||lines[1]!=='QNX '+guest[1]+' '+guest[2])invalid()
 const hash=await sha(new TextEncoder().encode(lmrText()))
 if(db!==source)return
 invariant(hash===header[1],'输入指纹不同。请核对日志、单位、方向和筛选条件。','Input hash mismatch. Check the log, units, direction and rules.')
 const {list,breaks}=db.result
 const summary=['LMR_DONE',db.frames.length,list.length,db.groups+breaks.length,breaks.length].join(' ')
 invariant(lines.length===list.length+4&&lines.at(-1)===summary,'行数、片段数或分段统计不同。','Row, segment or block totals differ.')
 for(const [i,e] of list.entries()){
  const [key,...cells]=lines[i+3].split(' ')
  if(key!=='LMR_EVENT'||cells.length!==12)invalid()
  const k=cells.findIndex((v,j)=>!Number.isFinite(numeric(v))||Math.abs(Number(v)-e.cells[j])>(j>=5&&j<=8?1e-6:0))
  if(k!==-1)err('片段 '+id(e)+' 第 '+(k+1)+' 项不同。请回查原始行 '+e.row+'。','Mismatch at '+id(e)+', field '+(k+1)+'. Check source line '+e.row+'.')
 }
 db.result.match={hash,serial:header[2],version:guest[1]}
 head();evidence()
}
function saveList(list){
 const headers=zh?['片段','分组','回看首行','起点行','确认行','起点时间','确认时间','间隔_ms','下降_mm','最大水平偏移_mm','偏移峰值行','起点摆角_deg','前1秒峰值_deg','摆角峰值行','报警首行','条件','复核状态','复核意见','源文件','SHA256','确认下降_mm','偏移阈值_mm','摆角阈值_deg','分段间隔_ms']:['Segment','Group','Lookback line','Start line','End line','Start time','End time','Duration_ms','Drop_mm','MaxXY_mm','XY line','Start_deg','Peak1s_deg','Angle line','Alarm line','Findings','Disposition','Note','Source','SHA256','MinDrop_mm','MinXY_mm','MinAngle_deg','MaxGap_ms']
 saveCSV('review',[headers,...list.map(e=>[id(e),e.series,e.first,e.row,e.end,db.frames[e.i].stamp,db.frames[e.j].stamp,e.dt,fixed(e.drop,4),fixed(e.xy,4),e.far,e.initial<0?'':fixed(e.initial,6),e.peak<0?'':fixed(e.peak,6),e.peakRow||'',e.alarm||'',desc(e,true).join(' / '),statusNames()[done(e)],db.notes.get(tag(e))?.note||'',db.name,db.hash,...db.cfg])])
}
function session(){
 let base64='';for(let i=0;i<db.bytes.length;i+=24576)base64+=btoa(String.fromCharCode(...db.bytes.subarray(i,i+24576)))
 return {v:'LM-REVIEW-1',name:db.name,content:base64,hash:db.hash,map:db.map,rules:db.cfg,annotations:[...db.notes],selection:selected?tag(selected):null}
}
function saveSession(){
 download('LastMove-'+db.hash.slice(0,10)+'.lma',JSON.stringify(session()),'application/json')
 wasEdited=false;saveHint();closeModal();toast(T('已请求下载。请核对保存位置。','Download requested. Check your downloads.'))
}
async function restore(data){
 const s=JSON.parse(new TextDecoder().decode(data))
 invariant(s?.v==='LM-REVIEW-1'&&typeof s.name==='string'&&s.name.length<=280&&typeof s.content==='string'&&s.map&&Array.isArray(s.rules)&&Array.isArray(s.annotations),'工作文件格式不正确。','Invalid review file.')
 const src=await sourceFile(u8(s.content),s.name)
 invariant(src.hash===s.hash,'工作文件的原始日志已损坏。','The log hash does not match.')
 const value=buildDB(src,s.map,s.rules),tags=new Set(value.result.list.map(tag))
 for(const [k,n] of s.annotations){
  invariant(tags.has(k)&&!value.notes.has(k)&&typeof n.note==='string'&&n.note.length<=600&&[0,1,2,3].includes(n.status),'复核记录与输入不匹配。','Annotations do not match this log.')
  value.notes.set(k,{status:n.status,note:n.note})
 }
 if(confirmChange()){setDB(value,s.selection);toast(T('已恢复工作文件','Review file restored'))}
}
function report(){
 const list=db.result.list
 const d=facets().slice(0,5).map(([name,subtitle,f])=>'<div><strong>'+number(list.filter(f).length)+'</strong>'+name+'<br><small>'+subtitle+'</small></div>').join('')
 const flagged=list.filter(v=>v.flags&64).sort((a,b)=>b.peak-a.peak)
 const focus=flagged[0]||list.slice().sort((a,b)=>b.xy-a.xy)[0]
 const featured=focus?'<section><h2>'+T('重点核对','Inspect first')+'　'+id(focus)+'　'+esc(labelOf(focus))+'</h2><p>'+sentence(focus)+'</p><p>'+T('起点行 ','Start line ')+focus.row+' · '+T('确认行 ','End line ')+focus.end+' · '+T('峰值行 ','Peak line ')+(focus.peakRow||'—')+'</p></section>':''
 const heads=zh?['编号','分组','原始起止行','下降量','横移','起点 / 峰值','标记','复核状态与意见']:['ID','Group','Start – end','Drop','XY','Start / peak','Flags','Review']
 const table=list.map(e=>'<tr><td>'+id(e)+'</td><td>'+esc(e.series)+'</td><td>'+e.row+' – '+e.end+'</td><td>'+mm(e.drop)+'</td><td>'+mm(e.xy)+'</td><td>'+deg(e.initial)+' / '+deg(e.peak)+'</td><td>'+desc(e,true).join(' · ')+'</td><td>'+statusNames()[done(e)]+' '+esc(db.notes.get(tag(e))?.note||'')+'</td></tr>').join('')
 const stamp=new Date().toISOString().replace('T',' ').slice(0,19)+' UTC'
 const css='*{box-sizing:border-box}body{max-width:1150px;margin:35px auto;padding:0 2%;color:#112f34;font:14px/1.55 "Segoe UI","Microsoft YaHei",sans-serif}header{font-size:12px;letter-spacing:.06em;display:flex;justify-content:space-between;border-bottom:2px solid #217765;padding-bottom:12px}h1{font-size:25px;margin:14px 0 8px}h2,h3{font-size:16px;margin:0}section{padding:14px 18px;background:#f7f4ed;border-left:3px solid #cf6928;margin:12px 0 20px}p{margin:5px 0;overflow-wrap:anywhere}main{display:grid;grid-template-columns:repeat(5,1fr);gap:8px;padding:15px 0;border-bottom:1px solid #bdd2d0}main strong{display:block;color:#087665;font-size:26px}small,footer{color:#43585a}table{width:100%;border-collapse:collapse;font-size:12px}th,td{text-align:left;border-bottom:1px solid #dfe8e5;padding:8px 5px;overflow-wrap:anywhere;max-width:205px}tr{break-inside:avoid}th{background:#e8f4f1}a{color:#086552}footer{margin-top:16px;font-size:12px}code{overflow-wrap:anywhere}section,main,footer{break-inside:avoid}@page{size:A4 landscape;margin:12mm}@media print{body{margin:0;padding:0;font-size:12px}table{font-size:10px}td,th{padding:5px}}@media(max-width:700px){main{grid-template-columns:repeat(2,1fr)}.table{overflow:auto}}'
 return '<!doctype html><html lang="'+(zh?'zh-CN':'en')+'"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta http-equiv="Content-Security-Policy" content="default-src \'none\'; style-src \'unsafe-inline\'"><title>Last Move · '+T('作业复核报告','Review report')+'</title><style>'+css+'</style><header><b>LAST MOVE / '+T('落钩复核','HOIST REVIEW')+'</b>'+stamp+'</header><h1>'+T('吊车下放片段复核报告','Hoist descent review')+'</h1>'+
 '<p>'+esc(db.name)+' · '+number(db.frames.length)+T(' 行 · ',' rows · ')+number(db.groups)+T(' 组 · ',' groups · ')+(db.result.checked?T('已与 QNX 8 记录核对','Matched archived QNX 8 output'):db.result.match?T('与导入的结果文件一致','Matched imported file'):T('本机计算','Local computation'))+'</p><main>'+d+'</main>'+
 '<p>'+T('已核对或标记 ','Reviewed or triaged ')+list.filter(e=>done(e)>0).length+' / '+list.length+' · '+T('采样间隔超过 ','Gaps above ')+db.cfg[3]+' ms × '+db.result.breaks.length+' · '+T('缺摆角行 ','Missing angle rows ')+db.missing+' · '+T('报警未知行 ','Unknown alarm rows ')+db.bad+'</p>'+
 '<p>'+T('各类标记可重叠。以 3 秒内最后一次最高点为起点，检查前 1 秒摆角与下降至确认点的最大水平偏移。下放片段可能含点动，不等于独立吊次。阈值由用户配置，仅供回查。','Flags overlap. The last high within three seconds anchors a 1 s swing lookback and a horizontal shift check until confirmation. Segments can include jogs. User-defined rules are for review only.')+'</p>'+featured+
 '<div class="table"><table><thead><tr>'+heads.map(x=>'<th>'+x+'</th>').join('')+'</tr></thead><tbody>'+table+'</tbody></table></div><footer><code>SHA-256 '+esc(db.hash)+'</code><p>'+T('这份报告不认定事故、责任或设备安全性。','No determination of fault or equipment safety.')+'</p>'+(db.fromAalto?credit():'')+'</footer></html>'
}
function exportsMenu(){
 modal(T('保存与导出','Save & export'),'<p>'+T('工作文件包含整份日志，请按现场的数据要求保管。工具不会上传内容。','Review files include the entire log. Store them appropriately. Nothing is uploaded.')+'</p><div class="menu">'+
 menuItem('session',T('保存复核工作文件 · .lma','Save review file · .lma'),T('保留数据、映射、规则和复核意见。下次从“导入日志”打开。','Keep the recording, mapping, rules and notes. Reopen via Import log.'))+
 menuItem('allCsv',T('全部片段清单 · CSV','All segments · CSV'),number(db.result.list.length)+T(' 条，可在 Excel 查看。',' rows for spreadsheets.'))+
 menuItem('filterCsv',T('当前筛选结果 · CSV','Filtered segments · CSV'),number(shown.length)+T(' 条，保留当前排序。',' rows in the current order.'))+
 menuItem('report',T('完整复核报告 · HTML','Full report · HTML'),T('可独立打开。用浏览器打印或另存为 PDF。','Self-contained, printable or savable as PDF.'))+
 menuItem('lmr',T('供 QNX 或命令行复算 · LMR','QNX or CLI input · LMR'),T('仅含标准化后的通道数据和计算规则，不含用户备注。','Normalized channels and rules. No review notes.'))+'</div>')
 act('session',saveSession);act('allCsv',()=>saveList(db.result.list));act('filterCsv',()=>saveList(shown))
 act('report',()=>download('LastMove-report.html',report(),'text/html;charset=utf-8'))
 act('lmr',saveLMR)
}

function worksheet(e){
 const group=db.frames.slice(db.byLine.get(e.first),e.j+1)
 const fields=zh?['行号','源时间','X / mm','Y / mm','高度 / mm','摆角','偏移 / mm','报警']:['Line','Timestamp','X / mm','Y / mm','Z / mm','Angle','XY / mm','Alarm']
 const start=db.frames[e.i],note=db.notes.get(tag(e)),checked=db.result.checked
 const subject=T('下放作业复核单','Hoist review sheet')
 const reportHead='<meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta http-equiv="Content-Security-Policy" content="default-src \'none\';style-src \'unsafe-inline\'"><title>Last Move · '+subject+' '+id(e)+'</title>'
 const css='@page{size:A4 portrait;margin:13mm}*{box-sizing:border-box}body{max-width:940px;margin:30px auto;padding:0 18px;font:14px/1.6 "Segoe UI","Microsoft YaHei",sans-serif;color:#112e32}header{border-bottom:2px solid #147f6e;font-size:15px;letter-spacing:1px;padding-bottom:8px;font-weight:700}h1{font-size:23px;margin:13px 0 5px}h2,h3{font-size:15px;padding:0;margin:12px 0 4px}p{margin:4px 0;overflow-wrap:anywhere}main{display:flex;gap:9px;flex-wrap:wrap;margin:15px 0}main div{flex:1;border-top:1px solid #8ab2a9;padding-top:5px;min-width:98px}strong{font-size:24px;color:#096e60;display:block}section{border-left:3px solid #b64b1d;padding:7px 12px;margin:8px 0 12px;background:#fff6ef}table{width:100%;border-collapse:collapse;font-size:12px;white-space:nowrap}td,th{text-align:right;border-bottom:1px solid #d3e2e0;padding:5px}th{background:#f0f5f5}tr.key{font-weight:bold;color:#096a5d}tr.hot{color:#a43d0c;font-weight:bold}a{color:#096e60}article{overflow:auto}footer{margin-top:18px;border-top:1px solid #aec4bf;padding-top:9px;font-size:12px;color:#496063}code{overflow-wrap:anywhere}li{margin-bottom:5px}ul{margin:3px 0}section,footer,tr{break-inside:avoid}@media print{body{margin:0;padding:0;font-size:12px}article{overflow:visible}table{font-size:10px;white-space:normal;overflow-wrap:anywhere}td,th{padding:4px 3px}footer{font-size:10px}h1{font-size:20px}h2,h3{font-size:13px}}'
 const nums=[[T('起点双轴摆角','Start angle'),deg(e.initial)],[T('前 1 秒采样峰值','1 s peak'),deg(e.peak)],[T('最大水平偏移','Max XY shift'),mm(e.xy)],[T('确认下降量','Drop'),mm(e.drop)]]
 const checks=[]
 if(e.flags&1)checks.push(T('对照作业规程和控制指令，核对此段水平移动与下放是否属于计划中的同步动作。','Check the procedure and command log for planned overlap between travel and lowering.'))
 if(e.flags&2)checks.push(T('回看第 '+e.peakRow+' 行及相邻的双轴角度，确认传感器质量和适用的工艺要求。','Review the angle channels around line '+e.peakRow+' and verify measurement quality and process requirements.'))
 if(e.flags&4)checks.push(T('对照第 '+e.alarm+' 行的报警明细，核对报警类型和复位时间。','Look up the alarm type and reset time for line '+e.alarm+'.'))
 if(e.flags&56)checks.push(T('先补核缺失通道或历史记录，再确定结论。','Resolve missing data before drawing a conclusion.'))
 if(!checks.length)checks.push(T('请按现场要求人工复核，未命中阈值不能作为设备安全的证明。','Review against site requirements. A lack of flags does not establish safety.'))
 const table=group.map(v=>'<tr class="'+(v.row===e.peakRow?'hot':v.row===e.row||v.row===e.end?'key':'')+'">'+[v.row,v.stamp,dec(v.x,3),dec(v.y,3),dec(v.z,3),deg(v.swing),dec(Math.hypot(v.x-start.x,v.y-start.y),2),v.alarm<0?'—':v.alarm].map(s=>'<td>'+esc(s)+'</td>').join('')+'</tr>').join('')
 return '<!doctype html><html lang="'+(zh?'zh-CN':'en')+'">'+reportHead+'<style>'+css+'</style><header>LAST MOVE　/　'+subject+'　'+id(e)+'</header><h1>'+esc(labelOf(e))+'</h1><p>'+esc(db.name)+'　·　'+T('起点 ','Start ')+e.row+' → '+T('确认点 ','End ')+e.end+'　·　'+(checked?T('QNX 8 记录已核对','Matched QNX 8 output'):db.result.match?T('与导入的结果文件一致','Matched imported file'):T('本机复算','Local calculation'))+'</p>'+
 '<main>'+nums.map(([k,x])=>'<div>'+k+'<strong>'+x+'</strong></div>').join('')+'</main><section>'+sentence(e)+' '+T('复核标记','Flags')+'  '+desc(e,true).join(' / ')+'</section><h2>'+T('原始行定位 · 统一单位后显示','Source rows · normalized units')+'</h2><article><table><thead><tr>'+fields.map(q=>'<th>'+q+'</th>').join('')+'</tr></thead><tbody>'+table+'</tbody></table></article>'+
 '<h2>'+T('建议核对','Check next')+'</h2><ul>'+checks.map(q=>'<li>'+q+'</li>').join('')+'</ul><h2>'+T('复核意见','Disposition')+' · '+statusNames()[done(e)]+'</h2><p>'+esc(note?.note||T('尚未填写','No note yet'))+'</p><footer><p>'+T('本单用于日志回查。阈值不代表现场安全要求。下降、偏移、摆角、分段间隔分别为 ','For retrospective review only. Drop, offset, angle and gap settings ') +mm(db.cfg[0])+' / '+mm(db.cfg[1])+' / '+db.cfg[2]+'° / '+db.cfg[3]+' ms.</p><code>SHA-256 '+esc(db.hash)+'</code>'+(db.fromAalto?credit():'')+'</footer></html>'
}
