const Relay=(()=>{
 const sim=new WebAssembly.Instance(new WebAssembly.Module(u8(packet.wasm)),{env:{sin:Math.sin,cos:Math.cos}}).exports
 const factory=()=>({rail:300,load:900,L:3,a:0.8,fixed:true})
 const preset=()=>db.certified&&Object.keys(cfg).every(k=>cfg[k]===factory()[k]||k==='fixed')
 let cfg=factory(),ix=0,anim,spool,frame
 const reason=n=>T(['','采样跨组或间隔异常','报警未解除','报警状态未知','摆角缺失','没有足够运动','连续位置重复','两个速度估计分歧过大','超出模型范围','没有满足双边界的形状','条件无效'][n],
 ['','Group break or time gap','Active alarm','Unknown alarm state','Missing angles','Too little motion','Repeated position','Speed estimates disagree','Outside model limits','No candidate meets both limits','Invalid setup'][n])
 const policy=c=>T(['重设','固定','固定 + 提前判断'][c],['Reset','Fixed','Fixed + veto'][c])
 const fault=c=>T(['正常','冻结','终止','过期回包','错误回包','丢首条更新'][c],['Healthy','Freeze','Kill','Stale','Malformed','Missed update'][c])
 const names=['retime','direct','decline','unknown','no_cache']
 function solve(i,opts=cfg){
   if(i<3)return {action:4,code:1}
   for(let k=0;k<4;k++)sim.feed(k,...inputs(db.frames[i-3+k]))
   const action=sim.solve(opts.rail/1000,opts.load/1000,opts.L,opts.a,+opts.fixed)
   const a=new Float64Array(sim.memory.buffer,sim.values(),40)
   const shape=k=>({travel:a[k]*1000,edge:a[k+1]*1000,sway:a[k+2]*1000,seconds:a[k+3],gap:a[k+4],share:a[k+5],n:a[k+6]})
   const r={action,code:a[0]}
   if(action<4)Object.assign(r,{expected:a[1]*1000,latest:a[2]*1000,veto:!!a[3]&&opts.fixed,need:a[4]*1000,oldSpeed:a[5],prior:shape(12)})
   if(action<3)Object.assign(r,{speed:a[6],used:a[7]*1000,staleOK:!!a[8],checks:a[9],measured:a[10]*1000,elapsed:a[11]*1000,stale:shape(19),chosen:shape(26),direct:shape(33)})
   return r
 }
 function rowTitle(n){return T('行 ','Line ')+n}
 const pick=()=>db.frames[ix]
 const samples=()=>db.frames.slice(Math.max(0,ix-3),ix+1)
 const flag=(k,b)=>$(k).setAttribute('aria-pressed',String(b))
 const limits=(p,u)=>p.travel+u+10<=cfg.rail+1e-6&&p.edge+u+10<=cfg.load+1e-6
 const header=()=>{const on=!$('relay').hidden;txt('mode',on?T('作业复核','Hoist review'):T('接管实验','Handoff lab'));$('out').hidden=on;act('help',on?explain:guide)}
 function enter(i,init=false){
   if(init)cfg=factory()
   ix=Math.max(Math.min(3,db.frames.length-1),Math.min(db.frames.length-1,i??ix))
   $('workspace').hidden=true;$('relay').hidden=false;header()
   const cases=[[2698,T('最后一次机会','Last chance')],[604,T('断联接管','Planner loss')],[28287,T('一吨吊载','One tonne')],[1310,T('漏判案例','Missed limit')]]
   html('relay',`<div class="labhead"><div><h1>${T('还能再等一帧吗？','Can we wait one more sample?')}</h1>
    <p><button class="link" id="origin5"></button>　<span id="prefix5" class="mono"></span></p></div>
    <div class="pickline"><label for="rline">${T('日志行','Source line')}</label><button id="back5" class="lineBtn" aria-label="Previous">←</button><input id="rline" type="number" min="1" step="1"><button id="fwd5" class="lineBtn" aria-label="Next">→</button><button id="go5" class="lineBtn">${T('跳转','Go')}</button></div></div>
    <div class="r5row"><div class="tabs5" id="cases5"></div><div class="tabs5"><button id="batch5">↓ ${T('扫描整份日志','Scan entire log')}</button><button id="receipt5">QNX 8　/　179 ${T('次试验 ↗','trials ↗')}</button></div></div>
    <div class="pair"><div class="display"><div class="inner"><div class="r5row"><span class="eyeline"><i class="lamp"></i>${T('模型推演　/　小车累计位移','MODEL REPLAY　/　TROLLEY TRAVEL')}</span><button class="link" id="why5">${T('如何判断？','How it works')}</button></div>
    <h2 id="result5" aria-live="polite"></h2><p id="detail5"></p></div><div id="graph"></div>
    <div class="play5"><button id="play5"></button><input id="seek5" type="range" aria-label="Elapsed model time" min="0" max="1000" value="1000"><span id="now5"></span></div></div>
    <div class="sheet">
    <div class="switcher"><button id="fix5">${T('沿用原边界','Fixed boundary')}</button><button id="fresh5">${T('下一帧重设边界','Reset on arrival')}</button></div>
    <div class="track5"><div><span>${T('最迟等待时长','Modeled wait limit')}</span><strong id="ttl5"></strong></div><div><span>${T('预计采样间隔','Expected interval')}</span><strong id="dt5"></strong></div></div>
    ${[['rail',T('小车半径','Trolley radius'),50,1200,5],['load',T('吊载点半径','Load radius'),100,2400,10],['L',T('有效绳长','Effective length'),1,5,.1],['a',T('假设加速度','Assumed acceleration'),0,2,.05]].map(([k,label,l,h,d])=>'<div class="slider"><label for="range'+k+'">'+label+'<output id="val'+k+'"></output></label><input id="range'+k+'" type="range" min="'+l+'" max="'+h+'" step="'+d+'" value="'+cfg[k]+'"></div>').join('')}
    <div class="r5row"><button id="defaults5" class="link">↺ ${T('还原条件','Reset inputs')}</button><button class="primary" id="export5">${T('导出判定','Export case')} ↓</button></div></div></div>
    <div class="strip5"><div class="r5row"><h3>${T('逐项核算','Decision breakdown')}</h3><p class="small" id="verify5"></p></div><div class="r5table" id="options5"></div></div>
    <div class="foot5"><p>${T('仅限离线复核。小车和吊载点各留 10 mm，保留原边界时两项都扣除已移动距离。提前判断只看小车，不能保证吊载净空。','Offline analysis only. Each radius reserves 10 mm. Fixed mode subtracts motion from both budgets. The wait test covers only trolley travel.')}</p>
    <div class="actions"><button id="cycle5" class="lineBtn">${T("复跑一吨原始文件","Cycle 8 replay")} ↗</button><button id="upload5" class="lineBtn">${T("核对 QNX 回执","Check receipt")}</button><button class="lineBtn" id="read5">${T('查看输入与出处','Inputs & provenance')} ↗</button></div></div>`)
   if(db.certified)for(const [n,label] of cases){
     const b=document.createElement('button');b.textContent=label+'　'+n;b.id='case'+n;b.onclick=()=>{ix=db.byLine.get(n);update()};$('cases5').append(b)
   }
   txt('origin5',db.certified?T('Aalto 桥式吊车','Aalto smart crane'):db.name);act('origin5',about);act('read5',inspect)
   act('back5',()=>{ix--;update()});act('fwd5',()=>{ix++;update()})
   const jump=()=>{const to=db.byLine.get(+$('rline').value);if(to===undefined||to<Math.min(3,db.frames.length-1)){toast(T('请从第四个数据点开始选择有效行','Select an existing line from the fourth reading onward.'));$('rline').value=pick().row;return}ix=to;update()}
   act('go5',jump);$('rline').onkeydown=e=>{if(e.key==='Enter')jump()}
   for(const key of ['rail','load','L','a'])$('range'+key).oninput=e=>{cfg[key]=+e.target.value;update()}
   act('defaults5',()=>enter(ix,true));act('fix5',()=>{cfg.fixed=true;update()});act('fresh5',()=>{cfg.fixed=false;update()})
   act('cycle5',()=>guard(openCycle));act('upload5',upload)
   act('why5',explain);act('play5',replay);$('seek5').oninput=()=>{stop();spool(+$('seek5').value/1000)}
   act('receipt5',receipt);act('batch5',batch);act('export5',save)
   update()
 }

 function table(head,rows){
   return '<table><thead><tr>'+head.map(t=>'<th>'+esc(t)+'</th>').join('')+'</tr></thead><tbody>'+rows.map(([r,c])=>'<tr class="'+(c||'')+'">'+r.map(v=>'<td>'+esc(v)+'</td>').join('')+'</tr>').join('')+'</tbody></table>'
 }
 function update(){
   stop();frame=solve(ix)
   const r=frame,f=pick(),ok=r.action<3
   $('rline').value=f.row;$('back5').disabled=ix<=3;$('fwd5').disabled=ix>=db.frames.length-1
   for(const b of $('cases5').children)flag(b.id,b.id==='case'+f.row)
   flag('fix5',cfg.fixed);flag('fresh5',!cfg.fixed)
   txt('prefix5',samples()[0].row+' → '+f.row+'　/　'+number(db.frames.length)+T(' 行',' rows'))
   for(const k of ['rail','load','L','a'])txt('val'+k,cfg[k]+({L:' m',a:' m/s²'}[k]||' mm'))
   const clock=v=>v==null?'—':(v>=999.99?'≥1000':dec(v))+' <em>ms</em>'
   html('ttl5',cfg.fixed?clock(r.latest):'—');html('dt5',clock(r.expected))
   txt('cycle5',hasCase(packet.sample)?T('查看三次复跑','See 3 guest runs'):T('复跑一吨原始文件','Cycle 8 replay')+' ↗')
   if(hasCase(packet.sample))act('cycle5',()=>guard(()=>viewReceipt(packet.sample)));else act('cycle5',()=>guard(openCycle))
   txt('result5',r.veto?T('提前一帧，执行已有方案','Use the previous stop now'):!ok?T('无法复核接管','Handoff unavailable'):r.action===2?T('等到这一帧，已无可行方案','Too late for a feasible stop'):r.action===0?T('重算脉冲间距，接管停车','Retime the cached stop'):T('直接减速','Use direct braking'))
   txt('detail5',!ok?reason(r.code):r.veto?T('只用前三行预测，等待并制停需要 ','Three readings predict a wait and stop of ')+mm(r.need)+T('，可用 ',' against ')+mm(cfg.rail-10):T('实测帧间移动 ','Recorded shift ')+mm(r.measured)+T('，余下小车预算 ','　/　Trolley budget left ')+mm(Math.max(0,cfg.rail-10-r.used)))
   txt('verify5',ok?T('接管时复核 ','Local checks at handoff　')+r.checks+' / 12　·　'+dec(r.oldSpeed,3)+' → '+dec(r.speed,3)+' m/s':reason(r.code))
   $('seek5').disabled=$('play5').disabled=!ok
   const rows=[]
   function add(label,p,u,fit,use){
     rows.push([[label,mm(u),mm(u+p.travel),mm(u+p.edge),mm(p.sway),p.gap*50+' ms',fit?T('满足','Fits'):T('拒绝','Reject')],fit?(use?'good':''):'fail'])
   }
   if(ok){
     const chosen=r.action===2?T('兜底制动','Brake on decline'):r.action===1?T('直接减速','Direct ramp'):T('重算脉冲','Retimed')
     add(T('沿用旧脉冲','Unchanged pulses'),r.stale,r.used,r.staleOK,false)
     if(r.action===0)add(T('直接减速','Direct ramp'),r.direct,r.used,limits(r.direct,r.used),false)
     add(chosen,r.chosen,r.used,r.action!==2,!r.veto)
     if(r.veto)add(T('提前一帧','One sample earlier'),r.prior,0,true,true)
     chart(r,r.veto?[[T('再等一帧','Wait one sample'),r.chosen,r.used,r.action!==2],[T('提前停车','Stop earlier'),r.prior,0,true]]:
       [[T('原样复用','Old pulses'),r.stale,r.used,r.staleOK],[chosen,r.chosen,r.used,r.action!==2]])
   }else{
     html('graph','<div class="missing">'+esc(reason(r.code))+'<br><small>'+T('请查看输入或选择其他行。','Inspect inputs or try another line.')+'</small></div>')
     txt('now5','—');if(r.veto)add(T('提前一帧','One sample earlier'),r.prior,0,true,true)
   }
   html('options5',rows.length?table(T(['方案','已用','小车合计','吊载点上界','停后摆幅上界','脉冲间距','判定'],['Candidate','Spent','Trolley total','Load bound','Sway bound','Pulse gap','Check']),rows):'')
 }
 function chart(r,tracks){
   const width=window.innerWidth<600?510:794,left=40,right=width-38
   const end=Math.max(cfg.rail,...tracks.map(([,p,u])=>u+p.travel))*1.11
   const X=v=>left+(right-left)*v/end
   const base=X(cfg.rail),mint='#8aefd0',red='#ff956d',neutral='#c4d8da'
   const text=(x,y,t,c=neutral,a='start',size=16)=>'<text x="'+x+'" y="'+y+'" text-anchor="'+a+'" fill="'+c+'" style="font:600 '+size+'px Segoe UI,Microsoft YaHei,sans-serif">'+esc(t)+'</text>'
   const startAt=tracks.map((_,i)=>i===1&&r.veto?0:r.elapsed/1000)
   const duration=Math.max(...tracks.map(([,p],i)=>p.seconds+startAt[i]))
   let svg='<svg viewBox="0 0 '+width+' 277" role="img" aria-label="Modeled travel in millimeters"><defs><pattern id="hat5" width="10" height="10" patternUnits="userSpaceOnUse" patternTransform="rotate(30)"><path d="M 0 0 V 10" stroke="#f5956d" opacity=".25" stroke-width="3"/></pattern></defs>'
   svg+='<rect x="'+base+'" y="32" width="'+(right-base)+'" height="205" fill="url(#hat5)"/><path stroke="#fd936e" stroke-width="1.6" stroke-dasharray="4 5" d="M'+base+' 26 V243"/>'
   svg+=text(Math.max(93,Math.min(width-93,base)),19,T('边界 ','LIMIT  ')+mm(cfg.rail),red,'middle',15)
   const spacing=[10,20,25,50,100,200,250,500,1000,2000,5000,10000].find(v=>end/v<(width<600?7:10))||end
   for(let x=0;x<end;x+=spacing)svg+='<path stroke="#31515a" d="M'+X(x)+' 39 V241"/>'+text(X(x),261,x,'#92b1b6','middle',14)
   svg+=text(right+2,261,'mm','#92b1b6','start',12)
   tracks.forEach(([title,p,u,fit],i)=>{
      const y=100+i*100,col=fit?mint:red,x=X(p.travel+u),px=X(u)
      svg+='<rect x="'+(left-12)+'" y="'+(y-58)+'" width="'+(right-left+24)+'" height="34" rx="4" fill="#0b222a" opacity=".94"/>'
      svg+=text(left,y-34,title,'#f5fffa','start',19)+text(right,y-34,mm(u+p.travel)+'   '+(fit?'✓':'×'),col,'end',20)
      svg+='<path stroke="#52707a" stroke-width="4" d="M'+left+' '+y+' H'+right+'"/><path stroke="#91acb4" stroke-width="8" d="M'+left+' '+y+' H'+px+'"/><path stroke="'+col+'" opacity=".25" stroke-width="8" d="M'+px+' '+y+' H'+x+'"/><path stroke="'+col+'" stroke-width="1.5" d="M'+x+' '+(y-19)+' v40"/><path id="trace5'+i+'" stroke="'+col+'" stroke-width="6"/><g id="car5'+i+'" fill="'+col+'" stroke="#0b222a" stroke-width="2"><rect x="-19" y="-15" width="38" height="15" rx="3"/><circle cx="-11" cy="0" r="5"/><circle cx="11" cy="0" r="5"/><path d="M0 3 v12 q0 8 7 3" fill="none" stroke="'+col+'" stroke-width="3"/></g>'
   })
   html('graph',svg+'</svg>')
   function integrate(p,t){
     const u=Math.max(0,t/.05-1),ramp=v=>v<=0?0:v<p.n?v*v/(2*p.n):v-p.n/2
     return Math.max(0,Math.min(1,(t/.05-(p.share*ramp(u)+(4-p.share)*ramp(u-p.gap))/4)/(1+p.n/2+(1-p.share/4)*p.gap)))
   }
   spool=frac=>{
     $('seek5').value=Math.round(frac*1000);txt('now5',(frac*duration).toFixed(2)+' / '+duration.toFixed(2)+' s')
     tracks.forEach(([,p,u],i)=>{
       const t=frac*duration-startAt[i],x=X(t<0?u*frac*duration/startAt[i]:u+p.travel*integrate(p,t)),y=100+i*100
       $('car5'+i).setAttribute('transform','translate('+x+' '+y+')')
       $('trace5'+i).setAttribute('d','M'+Math.min(X(u),x)+' '+y+' H'+x)
     })
   }
   spool(1)
 }
 function stop(){cancelAnimationFrame(anim);anim=0;if($('play5'))txt('play5',T('▶ 回放','▶ Replay'))}
 function replay(){
   if(anim){stop();return}
   const from=+$('seek5').value%1000/1000,start=performance.now()
   txt('play5',T('Ⅱ 暂停','Ⅱ Pause'))
   function tick(ts){const f=Math.max(0,Math.min(1,(ts-start)/3200+from));spool(f);if(f<1)anim=requestAnimationFrame(tick);else stop()}
   anim=requestAnimationFrame(tick)
 }


 function hasCase(record){
   return record&&record.schema==='LastMove/receipt-1'&&record.sha256===db.hash&&cfg.fixed&&
      Object.keys(factory()).every(k=>record.config?.[k]===cfg[k]&&cfg[k]===factory()[k])&&
      JSON.stringify(record.rows)===JSON.stringify(samples().map(inputs))
 }
 async function openCycle(){
   if(!confirmChange())return
   const bytes=new Uint8Array(await new Response(new Blob([u8(packet.cycle8)]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer())
   const file=await sourceFile(bytes,'Cycle8_export_dataframe.csv')
   invariant(file.hash===packet.sample.sha256,'样本指纹不符','Source mismatch')
   setDB(buildDB(file,mapping(file.cols,file.rows),defaults.slice()))
   ix=db.byLine.get(710);update()
   viewReceipt(packet.sample)
 }
 function viewReceipt(data){
   const matchesInput=hasCase(data)
   invariant(matchesInput,'请核对日志指纹、四行输入和默认固定边界条件。','Check source digest, four rows and default fixed limits.')
   const lines=data.serial.trim().split('\n')
   const rows=lines.filter(s=>s.startsWith('RUN ')).map(s=>s.split(' ').slice(1).map(Number))
   const valid=lines[0]==='QNX 8.0.0 x86pc'&&lines.at(-4)==='LM_RESULT 3 of 3'&&rows.length===3&&frame.action<3
   invariant(valid,'记录不完整。','Incomplete record.')
   const fb=[],results=[]
   rows.forEach((r,i)=>{
     const early=i===2&&frame.veto,s=early?frame.prior:frame.chosen
     const ok=r.length===37&&r.every(Number.isFinite)&&r[0]===i+1&&r[1]===pick().row&&r[2]===(i===2?2:1)&&r[3]===(i===1?2:1)&&
       r[8]===pick().row-1&&r[9]===pick().row-Number(early)&&r[10]===Number(early)&&r[14]===Number(!early)&&
       r[15]===(early?(s.gap?0:1):frame.action)&&r[17]===s.n&&r[18]===s.gap&&r[19]===s.share&&
       r[25]>0&&r[25]<5e7&&r[33]===0&&Math.abs(1000*r[29]-s.travel)<.001&&Math.abs(1000*r[30]-s.edge)<.001&&
       Math.abs(1000*r[27]-(early?0:frame.used))<.001&&r.at(-1)===1&&new Set(r.slice(4,8)).size===4
     const a=lines.filter(l=>l.startsWith('FB '+(i+1)+' ')).map(l=>l.split(' ').slice(2).map(Number))
     invariant(ok&&a.length>1&&a.every((p,k)=>p.length===8&&p.every(Number.isFinite)&&p[1]>=0&&p[2]>=0&&p[3]>=0&&(!k||p[1]>=a[k-1][1]))&&
       a.length===r[34]&&a.at(-1)[0]===-2&&a.at(-1)[2]===0&&Math.abs(a.at(-1)[3]-r[31])<1e-8,'回包与本机复算不一致。','Drive record or local decision mismatch.')
     fb.push(a)
     results.push([[i===2?policy(2):fault(r[3]),r[5],dec(r[25]/1e6,3),mm(1000*(r[31]+r[27])),r[20],r[33]]])
   })
   const a=fb[0],scale=Math.max(.01,...a.map(p=>p[2])),ms=a.at(-1)[1]/1e6
   const xy=p=>[32+p[1]/1e6/Math.max(1,ms)*510,105-80*p[2]/scale]
   const path=a.map(p=>xy(p).join(',')).join(' ')
   const svg='<svg viewBox="0 0 576 148" style="background:#0b222a;width:100%;border-radius:6px;margin-top:8px" role="img" aria-label="Speed feedback">'+
    '<path d="M32 24V105H542" stroke="#507779" fill="none"/><polyline points="'+path+'" fill="none" stroke="#8bf1cd" stroke-width="3"/>'+
    a.map(p=>'<circle cx="'+xy(p)[0]+'" cy="'+xy(p)[1]+'" r="3" fill="#cbfff0"/>').join('')+
    '<g fill="#fff" font-size="13"><text x="32" y="132">0 ms</text><text x="542" y="132" text-anchor="end">'+dec(ms)+' ms</text><text x="542" y="21" text-anchor="end">'+dec(scale,3)+' → 0 m/s</text></g></svg>'
   modal(T('QNX 单例复跑','QNX case replay')+'　/　'+rowTitle(pick().row),'<h3>'+T('输入与本机判定一致','Inputs and decisions match')+'</h3><p>'+
     esc(db.name)+'　·　'+T('四行读数 · 三次独立试验 · 未签名记录','Four rows · three trials · unsigned capture')+'</p>'+
     '<div class="r5table">'+table(T(['试验','规划 PID','判定 ms','小车合计','制动锁存','末速'],['Test','Planner PID','Decision ms','Total','Latch','End speed']),results)+'</div>'+
     '<p>'+T('首次冻结时的虚拟驱动反馈','Virtual drive speed after the first freeze')+'</p>'+svg+
     '<p>'+T('等待后吊载点上界 ','Point-load bound after waiting ')+mm(frame.used+frame.chosen.edge)+'　/　'+mm(cfg.load)+
     (frame.action===2?T('。方案被拒绝，制动后末速为零仍不能排除摆动。','. Proposal declined. Zero final speed does not rule out swing.'):'')+'</p>'+
     '<div class="row"><button id="saveReceipt" class="primary">'+T('导出复跑记录','Save receipt')+'</button><button id="reviewReceipt" class="lineBtn">'+T('查看输入','See inputs')+'</button></div>')
   act('saveReceipt',()=>download('LastMove-'+pick().row+'-receipt.json',JSON.stringify(data,null,2),'application/json'))
   act('reviewReceipt',inspect)
 }
 function upload(){
   const input=document.createElement('input');input.type='file';input.accept='.json'
   input.onchange=()=>guard(async()=>{const f=input.files[0];if(!f)return;invariant(f.size<1500000,'记录过大','Receipt too large');viewReceipt(JSON.parse(await f.text()))})
   input.click()
 }
 function inspect(){
   modal(T('轨迹输入','Input samples'),'<p>'+esc(db.name)+'</p><p class="small mono" style="overflow-wrap:anywhere">SHA-256　'+esc(db.hash)+'</p><div class="r5table">'+
     table(T(['行','组','组内 ms','X mm','Y mm','Z mm','α rad','β rad','报警'],['Line','Group','ms','X mm','Y mm','Z mm','α rad','β rad','Alarm']),
      samples().map(f=>[[f.row,f.label,dec(f.ms),f.x,f.y,f.z,f.angles?dec(f.b,5):'—',f.angles?dec(f.t,5):'—',f.alarm]]))+'</div>'+
     '<p>'+T('前三行决定能不能等。第四行只用于回看后果。报警 −1 表示未知。','The wait decision sees the first three rows only. Row four reveals the consequence. Alarm −1 means unknown.')+'</p>'+
     (db.fromAalto?credit():'')+'<button id="originMore" class="lineBtn">'+T('映射和数据质量','Mapping & quality')+'</button>');act('originMore',about)
 }
 function explain(){
   modal(T('读懂这次接管','Reading the handoff'),'<h3>'+T('01　能否等下一帧','01　Can the next reading wait?')+'</h3><p>'+
   T('用此前采样间隔预测下一次更新，取两种速度估计中较大的值，按指定加速度前进，再算出直接减速所需距离。小车预算不足则用前一帧已校核的方案。只预测小车，可能漏判。','Use the last interval and the larger of two speed estimates. Project motion at the chosen acceleration, then budget for a direct stop. If trolley room runs out, use the previous checked stop. A passing forecast can still miss.')+'</p><h3>'+
   T('02　规划器失联','02　Lose the planner')+'</h3><p>'+T('等待后，把实测位移从两个半径中扣除。沿用旧脉冲可能违反减速或空间条件。按当前速度重新计算长度和间距，最多校核 12 个候选项。拒绝后仍模拟驱动制动。','On arrival subtract motion from both radii. An unchanged schedule may exceed deceleration or space limits. Recompute width and spacing at the new speed with up to 12 checks. A decline still shows the modeled drive brake.')+'</p><h3>'+
   T('03　对照与局限','03　Controls & limits')+'</h3><p>'+T('重设模式把下一帧当新原点，停用提前判断。灰色表示采样间位移，按直线插值。图表展示理想 50 ms 节拍，QNX 按实际时钟运行。离线小角度点载荷模型，三种绳长，两个速度估计，四种方向组合。不代表真实设备可安全停车。','Reset recenters on arrival and disables the veto. Gray shows linearly interpolated recorded displacement. The chart uses ideal 50 ms ticks. The QNX drive uses actual elapsed time. Small-angle point load, three lengths, two speeds, four sign pairs. No physical safety claim.')+'</p>')
 }
 function matches(){return preset()?packet.runs.filter(x=>x.line===pick().row&&(cfg.fixed?x.policy>0:x.policy===0)):[]}
 function receipt(){
   const g=packet.guest,m=matches()
   modal(T('运行证据','Run evidence')+'　/　QNX 8.0.0　·　QEMU',
    '<h3>'+T('同一批 58 个已知反例','Same 58 selected regression cases')+'</h3><div class="r5table">'+
    table(T(['边界','提前','拒绝','驱动超限'],['Boundary','Early','Declined','Drive over']),['reset','fixed','veto'].map((k,i)=>[[policy(i),g[k].early,g[k].escalated,g[k].over],i===2?'good':'']))+'</div><p>'+
    T('179 次含 5 个补充用例。下列数据来自留存的 QNX 进程日志，运动由独立虚拟驱动模拟。','179 trials include five controls. Archived QNX process records with an independent virtual drive.')+'</p><h3>'+
    esc(rowTitle(pick().row))+'　·　'+(m.length?T('相符运行','Matched runs'):T('无相符记录','No matching capture'))+'</h3>'+
    (m.length?'<div class="guest5">'+m.map(x=>esc('#'+x.id+'　'+policy(x.policy)+'　'+(x.early?T('提前','Early'):fault(x.fault))+'　'+x.prev+' → '+x.cur+'　'+x.total_mm+' mm　'+(x.over?T('超限','OVER'):T('未超限','Within'))+'\nPID '+x.planner+' → '+x.executor+' → '+x.drive+'　/　'+(x.decision/1e6).toFixed(3)+' ms')).join('\n\n')+'</div>':'')+
    '<p>'+T('独立复算全部 5,945 个可比窗口，提前判断后仍有 17 个模型超限。详见源码中的报告。','A separate nonlinear audit of all 5,945 comparable windows still found 17 modeled overruns with the veto.')+'</p><button id="raw5" class="primary">'+T('保存原始串口记录','Save serial record')+' ↓</button>')
   act('raw5',()=>download('LastMove-QNX-audit.txt',packet.audit,'text/plain'))
   const more=document.createElement('button');more.className='lineBtn';more.style.margin='8px';more.id='bench5';more.textContent=T('与其他策略比较','Compare policies');$('modalBody').append(more);more.onclick=bench
   const extra=document.createElement('button');extra.className='link';extra.textContent=T('一吨文件复跑 ↗','Cycle 8 replay ↗');$('modalBody').append(extra);extra.onclick=()=>guard(openCycle)
 }
 function bench(){
    const b=packet.controls.all,keys=['direct','plain','clip','local','relay','full']
    const names=T(['直接减速','半周期或直接减速','限幅半周期','仅本地搜索','断联重算','完整重算'],['Direct ramp','Half period or direct','Clipped half period','Local search','Handoff','Full replan'])
    modal(T('非线性对照实验','Nonlinear comparison')+'　/　Aalto',
     '<h3>'+number(b.n)+T(' 个配对窗口，默认条件',' paired windows at default settings')+'</h3><p>'+
     T('只统计未提前介入且直接制动和接管方案都能通过的窗口。各列为接管比对照减少的停后摆幅上界中位数，以及改善或变差超过 0.5 mm 的窗口数。','Windows where both direct braking and handoff fit after waiting. Gain is the median paired reduction in the terminal swing bound with handoff. Win and loss counts use a 0.5 mm threshold.')+'</p><div class="r5table">'+
     table(T(['对照','接管改善 mm','更好','相近','更差'],['Control','Gain (mm)','Wins','Close','Losses']),keys.map((k,i)=>[[names[i],b[k].median_gain_vs_control_mm.toFixed(3),b[k].better,b[k].within,b[k].worse],k==='relay'?'good':'']))+'</div><p>'+
     T('相对于直接制动，小车额外行程中位数为 114.58 mm。仅本地搜索不读缓存，改善幅度明显缩小。模型中各策略采用同一组边界和留量。','Compared with direct braking the median added travel is 114.58 mm. The gain over local search without a cache is small. All strategies use the same limits and reserves.')+'</p>'+
     '<button id="see5" class="lineBtn">'+T('返回 QNX 记录','Back to QNX runs')+'</button>')
    act('see5',receipt)
 }
 function save(){
   download('LastMove-line-'+pick().row+'.json',JSON.stringify({schema:'LastMove/5',scope:'Model only. No control output.',name:db.name,sha256:db.hash,columns:db.map,samples:samples(),config:cfg,units:'mm, ms, rad. L in m, a in m/s2, speeds in m/s. Gap in 50 ms ticks. Positions from the local origin. Add used to late scores.',codes:names,model:frame,qnxVirtualDrive:matches()},null,2),'application/json')
 }
 async function batch(){
   const source=db,options={...cfg},rows=[['line','prev_line','run','fixed','rail_mm','load_mm','length_m','accel_m_s2','early','late_action','reason_code','expected_ms','wait_limit_ms','wait_need_mm','spent_mm','old_ok','late_trolley_total_mm','late_load_total_mm','late_sway_mm','prior_trolley_mm','prior_load_mm','checks']]
   let early=0,decline=0,valid=0
   const risks=[]
   modal(T('批量复核','Batch review'),'<p id="count5"></p><progress style="width:100%" id="progress5" max="'+db.frames.length+'"></progress>')
   for(let i=3;i<source.frames.length;i++){
     if(i%256===3){if(!$('modal').open||!$('progress5')||source!==db)return
       $('progress5').value=i;txt('count5',number(i)+' / '+number(source.frames.length));await new Promise(f=>setTimeout(f,0))}
     const r=solve(i,options),f=source.frames[i],ok=r.action<3
     if(ok){valid++;if(r.veto)early++;else if(r.action===2)decline++}
     if(ok&&!r.veto&&r.action===2)risks.push({i,row:f.row,x:r.used+r.chosen.travel,y:r.used+r.chosen.edge,excess:Math.max(r.used+r.chosen.travel-options.rail,r.used+r.chosen.edge-options.load)})
     rows.push([f.row,source.frames[i-1].row,f.run,+options.fixed,options.rail,options.load,options.L,options.a,r.prior?+r.veto:'',names[r.action],r.code,r.expected,r.latest,r.need,r.used,ok?+r.staleOK:'',ok?r.used+r.chosen.travel:'',ok?r.used+r.chosen.edge:'',r.chosen?.sway,r.prior?.travel,r.prior?.edge,r.checks].map(x=>typeof x==='number'?+x.toFixed(6):x??''))
   }
   if(!$('modal').open||!$('progress5')||source!==db)return
   modal(T('批量复核','Batch review'),'<h3>'+number(valid)+' / '+number(rows.length-1)+T(' 个可比窗口',' comparable windows')+'</h3><p>'+number(early)+T(' 次提前，',' early interventions, ')+number(decline)+T(' 次等到新帧后拒绝。',' declines after waiting.')+'</p><p>'+T('包括无可用方案和输入缺失的行。结果为线性模型判定，不含动力学复验。','Exports include unavailable and unknown states. These are linear policy decisions. Nonlinear validation is separate.')+'</p><button id="csv5" class="primary">↓ CSV</button>')
   if(risks.length){
     risks.sort((a,b)=>b.excess-a.excess)
     const group=document.createElement('div');group.className='r5table';group.style.marginTop='16px'
     group.innerHTML='<h3>'+T('优先查看 · 剩余空间不足','Review first · declined stops')+'</h3><p>'+T('前 10 个，按超出半径最大值排序。负值表示占用了留量。点击行号复核。','Top ten by excess over either radius. Negative values consume reserve. Select a line to inspect.')+'</p>'+
      table(T(['行号','小车','吊载点上界','最大超出'],['Line','Trolley','Load bound','Excess']),risks.slice(0,10).map(r=>[[r.row,mm(r.x),mm(r.y),mm(r.excess)]]))
     $('modalBody').append(group)
     group.querySelectorAll('tbody tr').forEach((row,j)=>{
       const btn=document.createElement('button');btn.className='link';btn.textContent=risks[j].row+' ↗'
       btn.onclick=()=>{closeModal();ix=risks[j].i;update()};row.cells[0].replaceChildren(btn)
     })
   }
   act('csv5',()=>saveCSV('scan-'+source.hash.slice(0,8),rows))
 }
 const language=()=>{if(!$('relay').hidden)enter(ix);else header()}
 act('mode',()=>{if($('relay').hidden)enter(focus!==undefined&&selected?focus:ix);else{stop();$('relay').hidden=true;$('workspace').hidden=false;header()}})
 window.addEventListener('resize',()=>{if(!$('relay').hidden&&frame)update()})
 return {enter,language,solve}
})()
