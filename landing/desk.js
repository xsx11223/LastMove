let db=null,selected=null,view='trace',page=0,focus=0,filter=0,shown=[],wasEdited=false,timer=0
const nPage=12
const number=v=>Number(v).toLocaleString('en-US'),dec=(n,d=1)=>Number(n.toFixed(d)).toString(),deg=a=>a<0||a==null?'—':a.toFixed(2)+'°',mm=n=>dec(n)+' mm',sec=d=>dec(d/1000,3)+' s'
const id=e=>'#'+String(e.n).padStart(3,'0'),tag=e=>e.row+'-'+e.end,choose=i=>db.result.list[i-1],hit=e=>e.flags&7,done=e=>db.notes.get(tag(e))?.status||0
const statusNames=()=>[T('未复核','Open'),T('已核对','Reviewed'),T('需跟进','Follow up'),T('已排除','Dismissed')]
const esc=s=>String(s).replace(/[&<>"']/g,v=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[v]))
const html=(k,s)=>$(k).innerHTML=s,txt=(k,s)=>$(k).textContent=s
const options=(k,pairs,value)=>{$(k).replaceChildren(...pairs.map(([a,b])=>new Option(b,String(a))));if(value!==undefined)$(k).value=String(value)}
const act=(k,fn)=>$(k).onclick=fn
function toast(s){clearTimeout(timer);txt('toast',s);$('toast').hidden=false;timer=setTimeout(()=>$('toast').hidden=true,4200)}
function modal(title,body){txt('modalTitle',title);html('modalBody',body);$('err').hidden=true;if(!$('modal').open)$('modal').showModal();$('modal').scrollTop=0}
function closeModal(){$('modal').close()}
function failure(e){
 const msg=e.message||String(e)
 if($('modal').open){txt('err',msg);$('err').hidden=false}
 else modal(T('无法处理','Cannot process'),'<p>'+esc(msg)+'</p>')
}
async function guard(fn){try{await fn()}catch(e){failure(e)}}
function langLabels(){
 document.documentElement.lang=zh?'zh-CN':'en';document.title=T('Last Move · 落钩复核台','Last Move · Hoist review')
 document.querySelectorAll('[data-l]').forEach(el=>el.textContent=el.dataset.l.split('|')[zh?0:1])
 txt('lang',T('English','中文'));txt('drop',T('松开以导入日志或复核工作文件','Drop a log or saved review here'))
 txt('notice',T('仅在本机读取文件 · 筛选条件用于回查，不是安全标准 · 没有连接或控制设备','Files stay local. Review criteria are not safety limits. No equipment control.'))
 $('search').placeholder=T('编号 / 原始行','ID / source line')
 for(const [k,v] of [['cycle',T('选择分组','Select group')],['sort',T('排序','Sort order')],['status',T('复核状态','Disposition')],['search',$('search').placeholder]])$(k).setAttribute('aria-label',v)
}
function labelOf(e){
 return T('第 ','Group ')+e.series+T(' 组','')+(db.loadKnown?' · '+[0,120,500,1000][Math.floor((+e.series-1)/2)]+' kg · '+((+e.series)%2?T('防摇开','Sway control on'):T('防摇关','Sway control off')):'')
}
function desc(e,full=false){
 let a=[],c=e.flags
 if(c&1)a.push(T('横移','Travel'))
 if(c&64)a.push(T('瞬时漏看','Peak missed'))
 else if(c&2)a.push(T('摆角','Swing'))
 if(c&4)a.push(T('报警位','Alarm'))
 if(full&&c&8)a.push(T('前史不足','Short history'))
 if(full&&c&16)a.push(T('缺摆角','Missing angles'))
 if(full&&c&32)a.push(T('报警未知','Alarm unknown'))
 return a.length?a:[T('未命中规则','No flag')]
}
function sentence(e){
 const pre=T('起点前 1 秒内','In the second up to the start')
 const m=T(sec(e.dt)+' 内下降 '+mm(e.drop)+'，水平最大偏移 '+mm(e.xy)+'。','A '+mm(e.drop)+' drop in '+sec(e.dt)+' coincided with up to '+mm(e.xy)+' of horizontal displacement. ')
 if(e.peak<0)return m+T('该段缺少摆角记录。','No angle data in this window.')
 return m+(e.initial<0?'':T('起点摆角 '+deg(e.initial)+'，','Start '+deg(e.initial)+'. '))+pre+T('的采样峰值为 '+deg(e.peak)+'。',', sampled peak '+deg(e.peak)+'.')
}
function confirmChange(){
 return !(wasEdited)||window.confirm(T('尚有未导出的复核意见。继续将丢失这些本地修改。仍要继续吗？','This will discard unsaved reviews. Continue?'))
}
function buildDB(source,map,cfg){
 const data=normalize(source,map)
 
 // For re-opened files compare fields, independent of JSON key order.
 const ref=mapping(source.cols,source.rows)
 const sameMap=Object.keys(ref).every(k=>JSON.stringify(map[k])===JSON.stringify(ref[k]))
 const certified=source.hash===archive.csv&&sameMap
 const fromAalto=source.hash===archive.csv||publicRuns.includes(source.hash)
 const value={...source,...data,map,cfg,certified,fromAalto,loadKnown:fromAalto&&sameMap,notes:new Map()}
 value.result=analyze(value,cfg)
 return value
}
async function sourceFile(bytes,name){
 const source=splitCSV(bytes);source.bytes=bytes;source.name=name;source.hash=await sha(bytes)
 return source
}
function setDB(value,preferred=null){
 db=value;selected=null;view='trace';filter=0;page=0;focus=0;wasEdited=false
 langLabels();$('workspace').hidden=false;$('boot').hidden=true
 $('search').value='';setFilters(false);head();listViews(preferred,true);closeModal()
}
async function publicLog(){
 const file=await sourceFile(await referenceBytes(),'combined_csv.csv')
 invariant(file.hash===archive.csv,'原记录哈希不符。','Source hash mismatch.')
 const map=mapping(file.cols,file.rows)
 setDB(buildDB(file,map,defaults.slice()))
}
function setFilters(keep){
 let c=$('cycle').value,s=$('sort').value,w=$('status').value
 const values=new Map(db.frames.map(f=>[f.run,f.label]))
 options('cycle',[[0,T('全部分组','All groups')],...Array.from(values,([r,v])=>[r,T('组 ','Group ')+v+(db.loadKnown?' · '+[0,120,500,1000][Math.floor((+v-1)/2)]+' kg':'')])],keep?c:0)
 options('sort',[['hidden',T('漏看峰值优先','Missed peaks')],['order',T('时间顺序','Timeline')],['xy',T('横移最大','Travel ↓')],['peak',T('峰值最大','Swing ↓')]],keep?s:'hidden')
 options('status',[[-1,T('全部状态','All states')],...statusNames().map((n,i)=>[i,n])],keep?w:-1)
}
const facets=()=>[
 [T('全部片段','Segments'),T('下降 ≥ ','Drop ≥ ')+mm(db.cfg[0]),()=>true],
 [T('下放伴横移','Travel'),T('偏移 ≥ ','Offset ≥ ')+mm(db.cfg[1]),e=>e.flags&1],
 [T('摆角峰值','Swing'),T('前 1 秒 ≥ ','1 s peak ≥ ')+dec(db.cfg[2],2)+'°',e=>e.flags&2],
 [T('瞬时漏看','Missed peak'),T('起点低于阈值','Start below limit'),e=>e.flags&64],
 [T('报警记录','Alarms'),T('窗口内有报警位','Within window'),e=>e.flags&4]]
function head(){
 txt('fileName',db.certified?T('Aalto 工业吊车作业记录','Aalto overhead crane recording'):db.name)
 txt('subtitle',(db.fromAalto?T('公开实测 · ','Public log · '):'')+number(db.frames.length)+T(' 条记录 · ',' rows · ')+number(db.groups)+T(' 组 · 典型间隔 ',' groups · Typical interval ')+db.typical+' ms'+(db.fromAalto?' · '+T('时间戳保留原值（年份 2103）','Source clock preserved'):''))
 txt('audit',db.result.checked?T('QNX 8 · 逐条一致','Matched QNX 8'):db.result.match?T('与结果文件一致','Result file matched'):T('本机复算 · WASM','Local WASM'))
 txt('about',T('数据出处与方法 ↗','Data & methods ↗'))
 const issues=[]
 if(db.missing)issues.push(number(db.missing)+T(' 行缺摆角',' rows without both angles'))
 if(db.bad)issues.push(number(db.bad)+T(' 行报警未知',' unknown alarm values'))
 if(db.result.breaks.length)issues.push(number(db.result.breaks.length)+T(' 处断流已分段',' gap boundaries'))
 if(db.typical>1000)issues.push(T('采样间隔较大，前一秒可能只有一个样本','Sparse history may have only one reading per second'))
 $('quality').hidden=!issues.length
 if(issues.length){html('quality',esc(issues.join(' · '))+'　<button id="whyQuality">'+T('查看详情','Details')+'</button>');act('whyQuality',about)}
 html('stats',facets().map(([s,t,fn],i)=>'<button class="stat" data-f="'+i+'" data-active="'+(filter===i)+'" aria-pressed="'+(filter===i)+'"><div>'+s+'<small>'+t+'</small></div><strong>'+number(db.result.list.filter(fn).length)+'</strong></button>').join(''))
 $('stats').querySelectorAll('button').forEach(el=>el.onclick=()=>{
  filter=Number(el.dataset.f);$('search').value='';$('status').value='-1';$('cycle').value='0';head();listViews(null,true)
 })
}
function listViews(prefer=null,first=false){
 const f=facets()[filter][2],state=+$('status').value,run=+$('cycle').value
 const order=$('sort').value,term=$('search').value.trim().replace(/^#/,'')
 const diff=e=>e.flags&64?e.peak+100:e.peak
 const compare={order:(a,b)=>a.n-b.n,xy:(a,b)=>b.xy-a.xy,peak:(a,b)=>b.peak-a.peak,hidden:(a,b)=>diff(b)-diff(a)}
 shown=db.result.list.filter(e=>f(e)&&(!run||e.run===run)&&(state===-1||done(e)===state)&&(!term||id(e).includes(term)||(+term>=e.first&&+term<=e.end))).sort(compare[order])
 let pick=prefer||(!first&&selected?tag(selected):null)
 selected=shown.find(e=>tag(e)===pick)||shown[0]||null
 page=selected?Math.floor(shown.indexOf(selected)/nPage):0
 results();detail(true)
}
function tags(e){
 const a=desc(e)
 return a.map(s=>'<span class="chip '+(s===T('瞬时漏看','Peak missed')||s===T('摆角','Swing')?'a':s===T('横移','Travel')?'g':s===T('报警位','Alarm')?'r':'')+'">'+s+'</span>').join('')
}
function results(){
 const max=Math.max(1,Math.ceil(shown.length/nPage));page=Math.min(max-1,Math.max(0,page))
 txt('total',number(shown.length)+' / '+number(db.result.list.length))
 html('records',shown.slice(page*nPage,(page+1)*nPage).map(e=>{
  const d=done(e)
  return '<button class="item" aria-current="'+(e===selected)+'" data-id="'+e.n+'"><div class="segmentline"><span class="mono">'+id(e)+'</span><span class="small">'+T('组 ','Run ')+esc(e.series.slice(0,10))+'</span><time>'+e.row+' – '+e.end+'</time></div><div class="desc">'+tags(e)+'<span class="done">'+(d?'✓ '+statusNames()[d]:deg(e.peak))+'</span></div></button>'
 }).join('')||'<div class="empty">'+T('没有匹配片段','No matches')+'</div>')
 $('records').querySelectorAll('button').forEach(b=>b.onclick=()=>{selectOne(choose(+b.dataset.id));if(innerWidth<=890)$('detail').scrollIntoView({block:'start'})})
 html('pager','<button id="backPage">‹ '+T('上页','Prev')+'</button><span>'+(page+1)+' / '+max+'</span><button id="nextPage">'+T('下页','Next')+' ›</button>')
 for(let [k,n] of [['backPage',-1],['nextPage',1]]){
  $(k).disabled=page+n<0||page+n>=max
  act(k,()=>{page+=n;results();$('records').scrollTop=0})
 }
 const b=$('records').querySelector('[aria-current=true]');if(b){const box=$('records'),dy=b.getBoundingClientRect().top-box.getBoundingClientRect().top;if(dy<0||dy+b.offsetHeight>box.clientHeight)box.scrollTop+=dy}
}
function selectOne(e){
 if(!e)return
 selected=e;page=Math.floor(shown.indexOf(e)/nPage);results();detail(true)
}
function detail(reset=false){
 const e=selected
 if(!e){
  html('detail','<div class="empty"><h2>'+T('没有符合条件的片段','No matching segments')+'</h2><p>'+(db.result.list.length?T('尝试清除状态、分组和行号筛选。','Clear the group, status or line filter.'):T('检查高度方向与单位、时间间隔和最小下降量。没有片段不代表没有问题。','Check Z direction, units, gap limit and minimum drop. No segments is not an all-clear.'))+'</p><button class="primary" id="clear">'+(db.result.list.length?T('清除筛选','Reset filters'):T('复核条件','Review rules'))+'</button></div>')
  act('clear',()=>{if(db.result.list.length){filter=0;setFilters(false);$('search').value='';head();listViews()}else rules()});return
 }
 if(reset)focus=e.i
 const i=shown.indexOf(e),review=db.notes.get(tag(e))||{status:0,note:''}
 const metrics=[[T('起点摆角','Start angle'),deg(e.initial),'',''],[T('前 1 秒峰值','1 s peak'),deg(e.peak),'',e.flags&2?'orange':''],[T('水平偏移','XY shift'),dec(e.xy),'mm','green'],[T('下降量','Drop'),dec(e.drop),'mm','']]
 html('detail','<div class="title"><div><h1><span>'+id(e)+'</span>'+esc(labelOf(e))+'</h1><p>'+T('原始行 ','Source lines ')+e.first+' – '+e.end+'　·　'+T('起点 ','Start ')+e.row+'　·　'+sec(e.dt)+'</p></div><div class="actions"><button id="prev" aria-label="Previous" class="lineBtn arrow">←</button><button id="next" aria-label="Next" class="lineBtn arrow">→</button></div></div>'+
 '<div class="numbers">'+metrics.map(([n,v,u,c])=>'<div><label>'+n+'</label><strong class="'+c+'">'+v+'</strong><small>'+u+'</small></div>').join('')+'</div>'+
 '<p class="headline">'+(e.flags&64?'<b>'+T('只看起点会漏掉峰值。','Peak missed at the start. ')+'</b>':'')+sentence(e)+(e.alarm?T(' 报警位见第 ',' Alarm on line ')+e.alarm+T(' 行。','.'):'' )+(e.flags&8?' '+T('前一秒记录不完整。','Partial history.'):'')+'</p>'+
 '<div class="toolbar"><div class="tabs">'+[['trace',T('摆角与横移','Signals')],['xy',T('平面轨迹','XY path')],['raw',T('原始行','Rows')]].map(([v,l])=>'<button data-v="'+v+'" aria-pressed="'+(view===v)+'">'+l+'</button>').join('')+'</div><div class="actions"><button id="sheet" class="link">'+T('导出复核单','Review sheet')+'</button><button id="slice" class="link">'+T('片段 CSV ↓','Clip CSV ↓')+'</button></div></div>'+
 '<div id="visual"></div><div id="read"></div><div class="scrub"><button class="link" id="toPeak">'+T('定位峰值','Peak')+'</button><input id="line" type="range" aria-label="'+T('逐行回看','Scrub rows')+'"><button class="link" id="toStart">'+T('起点','Start')+'</button><button class="link" id="toEnd">'+T('确认点','End')+'</button></div>'+
 '<div class="reviewbox"><div class="band"><h3>'+T('复核意见','Disposition')+'</h3><p id="saving"></p></div><div class="row"><select id="decision" aria-label="Review status"></select><input type="text" id="note" maxlength="600" placeholder="'+T('记录原因或工单号','Add a reason or ticket number')+'"><button class="primary" id="apply">'+T('记录并下一条','Apply & next')+'</button></div></div>')
 $('prev').disabled=!i;$('next').disabled=i===shown.length-1
 act('prev',()=>selectOne(shown[i-1]));act('next',()=>selectOne(shown[i+1]))
 act('sheet',()=>download('LastMove-'+id(e).slice(1)+'-'+e.row+'.html',worksheet(e),'text/html;charset=utf-8'));act('slice',()=>saveClip(e));options('decision',statusNames().map((t,k)=>[k,t]),review.status);$('note').value=review.note
 function annotate(){
  const status=+$('decision').value,note=$('note').value
  if(status||note)db.notes.set(tag(e),{status,note})
  else db.notes.delete(tag(e))
  wasEdited=true;saveHint();results()
 }
 $('decision').onchange=annotate;$('note').oninput=annotate
 act('apply',()=>{
  if(!+$('decision').value)$('decision').value='1'
  annotate()
  const other=shown.slice(i+1).concat(shown.slice(0,i)).find(v=>!done(v))||shown[i+1]
  listViews(other?tag(other):tag(e))
  toast(T('已记录在本页。离开前请保存工作文件。','Recorded in this tab. Save the review file before leaving.'))
 })
 $('detail').querySelectorAll('[data-v]').forEach(b=>b.onclick=()=>{view=b.dataset.v;detail(false)})
 saveHint()
 const frames=db.frames
 let a=e.i,b=e.j
 while(a>frames[e.i].start&&frames[e.i].ms-frames[a-1].ms<=3500)a--
 while(b+1<frames.length&&frames[b+1].start===frames[b].start&&frames[b+1].ms-frames[e.j].ms<=2500)b++
 $('line').min=a;$('line').max=b;$('line').value=focus
 $('line').oninput=()=>move(+$('line').value)
 $('toPeak').disabled=!e.peakRow
 act('toPeak',()=>move(db.byLine.get(e.peakRow)));act('toStart',()=>move(e.i));act('toEnd',()=>move(e.j))
 paint();move(focus)
}
function saveHint(){if($('saving'))txt('saving',db.notes.size+T(' 条有记录',' annotated')+' · '+(wasEdited?T('未保存到文件','Save file before leaving'):T('仅本机处理','Local only')))}
function move(ix){
 if(!selected||!$('line'))return
 focus=ix;$('line').value=ix
 const a=db.frames[ix],base=db.frames[selected.i]
 const offset=Math.hypot(a.x-base.x,a.y-base.y)
 html('read','<b>'+T('行 ','Row ')+a.row+'</b><span>'+esc(a.stamp)+'</span><span>'+T('摆角 ','Angle ')+deg(a.swing)+'</span><span>XY '+mm(offset)+'</span><span>ΔZ '+mm(a.z-base.z)+'</span>')
 if(view==='raw'){
  const el=$('r'+ix)
  $('visual').querySelectorAll('tr.now').forEach(s=>s.classList.remove('now'))
  if(el){el.classList.add('now');let box=$('visual').firstChild;const y=el.getBoundingClientRect().top-box.getBoundingClientRect().top;if(y<32||y+el.offsetHeight>box.clientHeight)box.scrollTop+=y-box.clientHeight/2}
 }else{
  const [x,y,y2]=marks.get(ix)
  html('cross',(view==='trace'?'<path d="M'+x+' 24V218" stroke="#4b6c73" stroke-dasharray="3 3"/>':'')+(y===null?'':dot(x,y,view==='trace'?'#c7501b':'#097865',5))+(y2==null?'':dot(x,y2,'#097865',5)))
 }
}
let marks=new Map()
const dot=(x,y,col,r=3)=>'<circle cx="'+x+'" cy="'+y+'" r="'+r+'" fill="'+col+'" stroke="white" stroke-width="1.6"/>'
const textAt=(x,y,t,anc='start',cls='')=>'<text x="'+x+'" y="'+y+'" text-anchor="'+anc+'" class="'+cls+'">'+esc(t)+'</text>'
const path=(d,c,w=1.4,extra='')=>'<path d="'+d+'" stroke="'+c+'" stroke-width="'+w+'" fill="none" '+extra+'/>'
const line=(x,y,X,Y,c='#dce6e6',w=1,extra='')=>path('M'+x+' '+y+' L'+X+' '+Y,c,w,extra)
function paint(){
 const e=selected;if(!e||!$('line'))return
 const all=db.frames,a=+$('line').min,b=+$('line').max,rows=all.slice(a,b+1),base=all[e.i],box=$('visual')
 if(view==='raw'){
  const names=db.cols
  html('visual','<div class="scroll"><table><thead><tr><th>'+T('行','Line')+'</th>'+names.map(v=>'<th>'+esc(v)+'</th>').join('')+'</tr></thead><tbody>'+rows.map(v=>'<tr id="r'+v.index+'" data-index="'+v.index+'" class="'+([e.i,e.j].includes(v.index)?'focus':'')+'"><td>'+v.row+'</td>'+db.rows[v.index].values.map(q=>'<td>'+esc(q)+'</td>').join('')+'</tr>').join('')+'</tbody></table></div>')
  box.querySelectorAll('tr[data-index]').forEach(el=>el.onclick=()=>move(+el.dataset.index));return
 }
 marks.clear()
 const w=Math.max(260,box.clientWidth),h=244,l=44,r=w-13,mobile=w<510
 const color='#c45b28',gr='#087f6d',dash='stroke-dasharray="4 3"'
 let content=''
 if(view==='trace'){
  const t0=rows[0].ms,t1=rows.at(-1).ms,X=t=>l+(r-l)*(t-t0)/(t1-t0)
  const shift=v=>Math.hypot(v.x-base.x,v.y-base.y)
  const peak=Math.max(1,Math.ceil(Math.max(...rows.map(v=>v.swing??0))*1.14))
  const far=Math.max(10,Math.ceil(Math.max(...rows.map(shift))*1.12/10)*10)
  const y1=v=>99-v*70/peak,y2=v=>216-v*70/far
  const x0=X(base.ms),xEnd=X(all[e.j].ms),xBack=X(Math.max(t0,base.ms-1000))
  content+='<rect x="'+xBack+'" width="'+(x0-xBack)+'" y="24" height="76" fill="#fff1e7"/><rect x="'+x0+'" width="'+(xEnd-x0)+'" y="139" height="77" fill="#dff4ed"/>'
  content+=textAt(l,14,T('双轴摆角合成值  /  °','Rope angle magnitude  /  °'),'start','em')+textAt(l,130,T('距起点水平偏移  /  mm','XY displacement from start  /  mm'),'start','teal')
  if(!mobile)content+=textAt(r,14,T('浅橙 · 起点前 1 秒','Orange · 1 s lookback'),'end')+textAt(r,130,T('浅绿 · 下降确认区间','Mint · descent window'),'end')
  for(let i=0;i<=2;i++){
   for(let [mx,Y] of [[peak,y1],[far,y2]]){
    const y=Y(i*mx/2);content+=line(l,y,r,y)+textAt(l-7,y+4,dec(i*mx/2),'end')
   }
  }
  for(let [q,max,Y,c] of [[db.cfg[2],peak,y1,color],[db.cfg[1],far,y2,gr]])if(q<=max)content+=line(l,Y(q),r,Y(q),c,1,dash)
  content+=line(x0,20,x0,217,'#537278',1.2,dash)
  let last=-60
  for(let i=Math.ceil((t0-base.ms)/1000);i<=(t1-base.ms)/1000;i++){
   let x=X(base.ms+i*1000)
   if(x-last<(mobile?35:48)&&i!==0)continue
   if(i<0&&x0-x<35)continue
   content+=textAt(x,236,i===0?T('起点','Start'):(i>0?'+':'')+i+'s','middle');last=x
  }
  let swing='',travel='',newSeg=true
  for(const v of rows){
   const x=X(v.ms),y=v.swing==null?null:y1(v.swing),yy=y2(shift(v))
   marks.set(v.index,[x,y,yy])
   if(y!==null){swing+=(newSeg?'M':'L')+x+' '+y;newSeg=false}else newSeg=true
   travel+=(travel?'L':'M')+x+' '+yy
  }
  content+=path(swing,color,2.4)+path(travel,gr,2.4)
  if(rows.length<=55)for(const [x,y,yy] of marks.values())content+=(y===null?'':dot(x,y,color,2.6))+dot(x,yy,gr,2.6)
  if(e.peakRow){
   const p=marks.get(db.byLine.get(e.peakRow))
   content+=dot(p[0],p[1],color,4.5)+textAt(Math.min(r-22,Math.max(l+20,p[0])),Math.max(25,p[1]-9),deg(e.peak),'middle','em')
  }else content+=textAt((l+r)/2,62,T('缺少摆角通道','Missing angle data'),'middle')
  const m=marks.get(db.byLine.get(e.far));content+=dot(m[0],m[2],gr,4.5)+textAt(Math.min(r-36,m[0]),Math.max(144,m[2]-9),mm(e.xy),'middle','teal')
 }else{
  const xs=rows.map(v=>v.x),ys=rows.map(v=>v.y)
  const xLo=Math.min(...xs),xHi=Math.max(...xs),yLo=Math.min(...ys),yHi=Math.max(...ys)
  const scale=Math.max(.001,(xHi-xLo)/(r-l-16),(yHi-yLo)/161)
  const X=x=>(l+r)/2+(x-(xLo+xHi)/2)/scale,Y=y=>119-(y-(yLo+yHi)/2)/scale
  content+=textAt(3,14,T('俯视轨迹 · X 桥架 / Y 小车','XY path · X bridge / Y trolley'))+textAt(r,14,T('下放区间','Descent'),'end','teal')
  for(let i=0;i<=4;i++)content+=line(l,26+i*46,r,26+i*46)
  for(let i=0;i<=8;i++)content+=line(l+(r-l)*i/8,26,l+(r-l)*i/8,210)
  const p=rows.map(v=>[X(v.x),Y(v.y)])
  content+=path('M'+p.join(' L'),'#a2b7bb',2.3)+path('M'+p.slice(e.i-a,e.j-a+1).join(' L'),gr,3.5)
  rows.forEach((v,i)=>{marks.set(v.index,p[i]);if(rows.length<=70)content+=dot(...p[i],v.index>=e.i&&v.index<=e.j?gr:'#92a7ab',3.2)})
  content+=textAt(Math.min(r-10,X(base.x)),Y(base.y)-10,T('起点','Start'),'middle','teal')+dot(X(base.x),Y(base.y),gr,5)
  const len=Math.pow(10,Math.floor(Math.log10(scale*70)))
  content+=line(l,229,l+len/scale,229,gr,3)+textAt(l+len/scale+7,233,dec(len,4)+' mm')+textAt(r,233,T('等比例','Equal scale'),'end')
 }
 html('visual','<svg class="chart" viewBox="0 0 '+w+' '+h+'" preserveAspectRatio="none" role="img" aria-label="'+esc(sentence(e))+'">'+content+'<g id="cross"></g></svg>')
 const svg=box.firstChild
 function pointer(ev){
  const rect=svg.getBoundingClientRect(),mx=(ev.clientX-rect.left)*w/rect.width,my=(ev.clientY-rect.top)*244/rect.height
  let ix=focus,best=Infinity
  for(let [i,[x,y]] of marks){let score=(x-mx)**2+(view==='xy'?(y-my)**2:0);if(score<best){ix=i;best=score}}
  if(ix!==focus)move(ix)
 }
 svg.onpointermove=ev=>{if(ev.buttons||ev.pointerType==='mouse')pointer(ev)};svg.onpointerdown=pointer
}

function menuItem(id,title,help){return '<button id="'+id+'">'+title+'<small>'+help+'</small></button>'}
function menuLoad(){
 modal(T('打开作业记录','Open a recording'),'<div class="menu">'+
 menuItem('selectFile',T('选择本地文件','Choose a local file'),T('CSV、TSV、TXT 或已保存的 .lma 复核文件。也可直接拖入窗口。','CSV, TSV, TXT or a saved .lma review. Drag and drop also works.'))+
 menuItem('loadPublic',T('重新打开 Aalto 公开记录','Reload Aalto recording'),T('8 组工业吊车实验 · 31,303 行，内置原始 CSV。','Eight industrial test runs, 31,303 rows. Built-in original CSV.'))+
 menuItem('template',T('下载 CSV 表头','Get a blank CSV template'),T('至少提供时间、两轴水平位置和吊钩高度。摆角、报警和分组可选。','Time, two horizontal coordinates and height are required. Angles, alarm and group are optional.'))+'</div><h3>'+T('或粘贴 Excel 选区','Or paste spreadsheet cells')+'</h3><p>'+T('请带上表头，按时间顺序排列，位置方向和单位可在下一步指定。文件只在本机处理。','Include headers in time order. Map columns, direction and units next. Files stay local.')+'</p><textarea id="paste" rows="4" maxlength="5000000" aria-label="Paste CSV"></textarea><div class="row"><button id="readPaste" class="primary">'+T('识别表格','Read table')+'</button></div>')
 act('selectFile',()=>$('file').click())
 act('loadPublic',()=>{if(confirmChange())guard(publicLog)})
 act('template',()=>download('LastMove-template.csv','\uFEFFtime_s,x_mm,y_mm,height_mm,swayx_deg,swayy_deg,alarm,group\r\n','text/csv'))
 act('readPaste',()=>guard(()=>mapSource(new TextEncoder().encode($('paste').value),'pasted.csv')))
}
function selectField(id,n){return '<label>'+n+'<select id="'+id+'"></select></label>'}
function makeOptions(id,labels,val){options(id,labels.map(x=>[x,x]),val)}
async function mapSource(bytes,name){
 const source=await sourceFile(bytes,name)
 const m=mapping(source.cols,source.rows)
 modal(T('确认列和单位','Map columns and units'),'<h3>'+esc(name)+'</h3><p>'+number(source.rows.length)+T(' 行。请检查正方向、单位和分组。同一组内时间必须递增。',' rows. Confirm units, direction and grouping. Times must increase within each group.')+'</p>'+
 '<div class="form">'+names().map((n,k)=>selectField('col'+k,n+(k<4?' *':''))).join('')+'</div><div class="form">'+
 selectField('clock',T('时间格式','Time format'))+selectField('dir',T('Z 增大表示','Positive Z means'))+
 ['x','y','z'].map(k=>selectField('unit'+k,k.toUpperCase()+T(' 位置单位',' unit'))).join('')+selectField('angle',T('摆角单位','Angle unit'))+'</div>'+
 '<p>'+T('支持数字时间，或 2026-12-14 14:35:01.250 之类的日期时间。缺少任一方向摆角时，不推算该行角度。','Use numeric time or a timestamp such as 2026-12-14 14:35:01.250. Missing angle pairs remain unknown.')+'</p><div class="row"><button class="primary" id="importNow">'+T('分析整份日志','Analyze recording')+'</button><button class="lineBtn" id="redo">'+T('重新选择','Choose again')+'</button></div>')

 m.col.forEach((v,i)=>options('col'+i,[[-1,i<4?T('请选择','Choose a column'):T('无','None')],...source.cols.map((q,k)=>[k,q])],v))
 options('clock',[['date',T('日期时间 / 时分秒','Date / time')],['s',T('秒','Seconds')],['ms',T('毫秒','Milliseconds')],['us',T('微秒','Microseconds')]],m.clock)
 options('dir',[['up',T('上升（高度）','Up (height)')],['down',T('下放（放绳量）','Down (payout)')]],m.dir)
 for(let k of ['x','y','z'])makeOptions('unit'+k,['mm','cm','m'],m[k])
 makeOptions('angle',['rad','deg'],m.angle)
 act('redo',menuLoad)
 act('importNow',()=>guard(()=>{
  m.col=m.col.map((_,i)=>+$('col'+i).value)
  for(let k of ['clock','dir','angle'])m[k]=$(k).value
  for(let k of ['x','y','z'])m[k]=$('unit'+k).value
  const normalized=normalize(source,m),cfg=defaults.slice()
  cfg[3]=Math.min(5000,Math.max(5,Math.round(normalized.typical*1.5)))
  const value=buildDB(source,m,cfg)
  if(!confirmChange())return
  setDB(value)
  toast(T('已导入 · 间隔超过 '+cfg[3]+' ms 的位置分段处理','Loaded. Gaps above '+cfg[3]+' ms split the recording.'))
 }))
}
async function loadLocal(file){
 if(!file)return
 if(/\.lmq$/i.test(file.name)){evidence();return compareFile(file)}
 const session=/\.lma$/i.test(file.name)
 invariant(file.size<=(session?52*1024*1024:maxBytes),'文件过大。单份 CSV 上限为 32 MB。','File too large. CSV limit is 32 MB.')
 const data=new Uint8Array(await file.arrayBuffer())
 if(session)return restore(data)
 return mapSource(data,file.name)
}
function rules(){
 const labels=[T('下降确认量 · mm','Confirmed drop · mm'),T('水平偏移 · mm','XY shift · mm'),T('摆角合成值 · °','Angle magnitude · °'),T('最大采样间隔 · ms','Maximum gap · ms')]
 const bounds=[[5,1000],[1,10000],[.05,90],[5,5000]]
 modal(T('复核条件','Review rules'),'<p>'+T('这是可以调整的筛选条件，不是行业标准。修改后在本机重新分析整份文件。间隔超限或分组变化时清空历史。','Editable review filters, not industry limits. Changes trigger a fresh local analysis. A gap or group change clears history.')+'</p>'+
 '<div class="form">'+labels.map((s,i)=>'<label>'+s+'<input id="rule'+i+'" type="number" value="'+db.cfg[i]+'" min="'+bounds[i][0]+'" max="'+bounds[i][1]+'" step="any"><small>'+bounds[i].join(' – ')+'</small></label>').join('')+'</div>'+
 '<p>'+T('起点取最近 3 秒内最后一次最高值，首次达到下降确认量时记录。摆角查看起点及此前 1 秒，横移取起点至确认点的最大平面距离。','The last high point within three seconds anchors each confirmed drop. Swing uses the preceding second including the anchor. XY is the maximum distance from there through confirmation.')+'</p>'+
 (db.notes.size?'<p class="orange">'+T('更改规则会清空旧条件下的复核意见。请先保存工作文件。','Rule changes clear dispositions. Save a review file first.')+'</p>':'')+
 '<div class="row"><button class="primary" id="applyRules">'+T('重新分析','Recalculate')+'</button><button id="defaults" class="lineBtn">'+T('恢复默认值','Defaults')+'</button></div>')
 act('defaults',()=>defaults.forEach((x,i)=>$('rule'+i).value=x))
 act('applyRules',()=>guard(()=>{
  const cfg=labels.map((q,i)=>$('rule'+i).valueAsNumber)
  if(cfg.every((v,i)=>v===db.cfg[i])){closeModal();return}
  if(!confirmChange())return
  setDB(buildDB(db,db.map,cfg))
 }))
}
function about(){
 const {breaks}=db.result
 modal(T('来源与数据质量','Source and data quality'),'<h3>'+esc(db.name)+'</h3><p>'+number(db.frames.length)+T(' 条记录，',' rows, ')+db.groups+T(' 个分组。摆角缺失 ',' groups. Missing angle pairs ')+db.missing+T(' 行，报警未知 ','. Unknown alarm ')+db.bad+T(' 行。','.')+'</p>'+
 '<p class="mono small">SHA-256<br>'+esc(db.hash)+'</p><h3>'+T('数据间断','Gaps')+' · '+breaks.length+'</h3><p>'+T('超过 ','Intervals above ')+db.cfg[3]+T(' ms 时分段。不会跨分组计算。',' ms start a new block, as do group changes.')+'</p>'+
 (breaks.length?'<pre>'+breaks.slice(0,10).map(b=>b[0]+' → '+b[1]+'     '+b[2]+' ms').join('\n')+'</pre><button class="link" id="exportGaps">'+T('导出间断清单','Save all gaps')+'</button>':'')+
 '<h3>'+T('输入列','Mapped columns')+'</h3><p>'+db.map.col.map((k,i)=>names()[i]+' → '+(k<0?'—':esc(db.cols[k]))).join('<br>')+'</p>'+
 (db.fromAalto?credit():'')+'<div class="row"><button class="lineBtn" id="rawDownload">'+T('保存原始日志','Save original log')+'</button><button class="lineBtn" id="mapping">'+T('重新映射','Remap columns')+'</button></div>')
 if(breaks.length)act('exportGaps',()=>saveCSV('gaps',[['last_line','next_line','gap_ms'],...breaks]))
 act('rawDownload',()=>download('LastMove-source.'+(/\.tsv$/i.test(db.name)?'tsv':'csv'),db.bytes,'text/csv'))
 act('mapping',()=>guard(()=>mapSource(db.bytes,db.name)))
}
function guide(){
 modal(T('如何复核一份日志','Review a recording'),'<h3>'+T('01　导入本地记录','01　Import a local log')+'</h3><p>'+T('可直接打开 CSV、TSV 或复制 Excel 里的表格。必需列是时间、桥架位置 X、小车位置 Y 和吊钩高度 Z。核对单位和高度方向。每次只加载一个文件，不会上传。','Open CSV, TSV or paste from a spreadsheet. Map time, X, Y and hook height Z. Check units and direction. One local file at a time. No uploads.')+'</p>'+
 '<h3>'+T('02　查找要复核的片段','02　Find a segment')+'</h3><p>'+T('点顶部数字可按条件筛选（同一段可能命中多项）。起点是 3 秒内最后一个最高点。下降到设定幅度才确认，发生明显上升或两秒没有再下降 2 mm 后才重新计段。小幅点动可能被合并或遗漏。','Select a top count to filter the whole recording. Flags overlap. A drop starts from the most recent maximum within three seconds. It rearms after a rise by the drop threshold or two seconds without another 2 mm of descent. Small jogs can merge or be missed.')+'</p>'+
 '<p>'+T('“瞬时漏看”表示起点值低于筛选阈值，但此前 1 秒内有采样达到阈值。摆角合成值为两个方向角的平方和开方，不能据此换算成实际货物边界。轨迹是位置读数。没有给定工艺规程时，同步运动本身不表示异常。','A missed peak means the anchor is below the cut but at least one preceding sample within a second reached it. The angle is the norm of two angular channels, not load clearance. Motion overlap alone does not indicate an incident.')+'</p>'+
 '<h3>'+T('03　记录与交接','03　Record and hand over')+'</h3><p>'+T('拖动时间轴或切换原始行，填写复核意见。选择“保存与导出”保存 .lma 工作文件，下次直接导入即可继续。页面不会后台保存，导出的文件可能包含原始记录。','Scrub the time axis or check raw rows. Set a disposition. Save a .lma review file to resume elsewhere. Changes remain in this tab until saved. Exported files may include raw records.')+'</p>'+
 '<button class="link" id="dataLink">'+T('查看当前文件来源','View source')+' ↗</button>')
 act('dataLink',about)
}
function evidence(){
 const {checked,match,list}=db.result
 const elapsed=(Number(archive.transcript.find(s=>s.startsWith('LMR_STALE ')).split(' ')[3])/1e6).toFixed(2)
 const state=checked?T('与内置的 QNX 8.0.0 记录一致','Matches archived QNX 8.0.0'):match?T('与导入的结果文件一致','Matches imported result file'):T('当前仅在本机计算','Local computation only')
 modal(T('QNX 运行证据','QNX evidence'),'<h3>'+list.length+T(' 个片段 · ',' segments · ')+state+'</h3><p>'+T('本页在本机运行与 QNX 共用的 C++ 复核代码。可导出当前输入，让 QNX 独立复算，再导入结果文件。核对输入指纹、分段统计和每段的 12 项输出。','The browser runs the same C++ checks as QNX. Export the input, run it on QNX and compare the result file here. Checks include the input digest, block counts and all 12 values per segment.')+'</p>'+
 '<div class="row"><button class="lineBtn" id="qnxData">'+T('导出当前输入 .lmr','Export input .lmr')+'</button><button class="primary" id="compare">'+T('核对结果文件 .lmq','Compare output .lmq')+'</button><input id="compareFile" hidden type="file" accept=".lmq"></div>'+
 (match?'<h3 class="green">'+T('已核对 ','Compared ')+list.length+' × 12 · QNX '+esc(match.version)+'</h3><p class="mono small">LMR SHA-256<br>'+esc(match.hash)+'</p>':'')+
 '<p>'+T('文件比对只证明两份结果一致，不能认证文件来源。更改输入、条件或重新打开工作文件后需重新比对。','Comparing files does not authenticate the producer. Compare again after changing inputs or reopening a review.')+'</p>'+
 '<h3>'+T('内置 Aalto 记录 · 读取进程中断试验','Built-in Aalto test · reader failure')+'</h3><p>'+T('在独立的 QEMU 试验中，日志读取进程在第 30347 行后退出。QNX 在 '+elapsed+' ms 后标记断流，保留最后 1 秒的 5 行。第 94 段未完成，未计入该次试验。','A separate QEMU run killed the reader after line 30347. QNX marked the stream stale after '+elapsed+' ms and preserved five samples. Segment 94 remained unconfirmed.')+'</p><pre>'+esc(archive.transcript.filter(t=>/^(QNX|LMR_(QNX|DONE|INJECT|STALE|KEEP))/.test(t)).join('\n'))+'</pre><button class="lineBtn" id="archive">'+T('下载内置 QNX 记录','Save archived QNX record')+'</button>')
 act('compare',()=>$('compareFile').click())
 $('compareFile').onchange=e=>{const f=e.target.files[0];e.target.value='';guard(()=>compareFile(f))}
 act('archive',()=>download('LastMove-QNX-record.json',JSON.stringify(archive,null,2),'application/json'))
 act('qnxData',saveLMR)
}
async function launch(){
 langLabels()
 act('open',menuLoad);act('config',rules);act('out',exportsMenu);act('audit',evidence);act('fileName',about);act('help',guide);act('about',about);act('close',closeModal)
 act('lang',()=>{zh=!zh;langLabels();setFilters(true);head();results();detail()})
 $('file').onchange=e=>{const f=e.target.files[0];e.target.value='';guard(()=>loadLocal(f))}
 for(const k of ['status','sort','cycle'])$(k).onchange=()=>listViews(null,true)
 $('search').oninput=()=>listViews(null,true)
 let resize
 window.addEventListener('resize',()=>{clearTimeout(resize);resize=setTimeout(()=>{if(selected){paint();move(focus)}},100)})
 window.addEventListener('dragover',e=>{if(e.dataTransfer.types.includes('Files')){e.preventDefault();$('drop').hidden=false}})
 window.addEventListener('dragleave',e=>{if(!e.relatedTarget)$('drop').hidden=true})
 window.addEventListener('drop',e=>{e.preventDefault();$('drop').hidden=true;guard(()=>loadLocal(e.dataTransfer.files[0]))})
 window.addEventListener('beforeunload',e=>{if(wasEdited){e.preventDefault();e.returnValue=true}})
 window.addEventListener('keydown',e=>{if(!$('modal').open&&!/INPUT|TEXTAREA|SELECT|BUTTON/.test(e.target.tagName)&&selected&&['ArrowLeft','ArrowRight'].includes(e.key)){e.preventDefault();selectOne(shown[shown.indexOf(selected)+(e.key==='ArrowRight'?1:-1)])}})
 await publicLog()
}
launch().catch(e=>{txt('boot',T('无法载入数据。请使用新版 Edge 或 Chrome 打开。 ','Use a recent Edge or Chrome. ')+e.message);console.error(e)})
