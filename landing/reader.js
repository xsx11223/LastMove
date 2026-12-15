// Source parsing and unit normalization. No network, no persistence.
const refs=archive.transcript.filter(t=>t.startsWith("LMR_EVENT ")).slice(0,99).map(t=>t.split(" ").slice(1).map(Number))
const u8=s=>Uint8Array.from(atob(s),c=>c.charCodeAt(0))
const wasm=new WebAssembly.Instance(new WebAssembly.Module(u8(wasm64)),{}).exports
const defaults=[50,50,2,375],maxBytes=32*1024*1024,maxRows=150000
const T=(c,e)=>zh?c:e
const $=k=>document.getElementById(k)
function err(c,e){throw new Error(T(c,e))}
function invariant(test,c,e){if(!test)err(c,e)}
async function sha(a){
 const h=await crypto.subtle.digest('SHA-256',a)
 return [...new Uint8Array(h)].map(v=>v.toString(16).padStart(2,'0')).join('')
}
async function referenceBytes(){
 return new Uint8Array(await new Response(new Blob([u8(csv64)]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer())
}
const keys=['time','x','y','z','bridge','trolley','alarm','run']
const names=()=>[T('时间','Timestamp'),T('桥架位置 X','Bridge position X'),T('小车位置 Y','Trolley position Y'),T('吊钩高度 Z','Hook height Z'),T('桥架方向摆角','Bridge angle'),T('小车方向摆角','Trolley angle'),T('报警位','Alarm bit'),T('分组或班次','Group or shift')]
const aliases=[
 ['date','timestamp','time','ts','sourcetimestamp','t','时间','时间戳','采集时间','日期时间','相对时间','日期'],
 ['x','bridge','bridgeposition','bridgex','positionx','大车位置','桥架位置','横移x','x位置','大车行程'],
 ['y','trolley','trolleyposition','trolleyy','positiony','小车位置','横移y','y位置','小车行程'],
 ['z','hoist','hoistposition','height','hookheight','hookz','positionz','lift','吊钩位置','吊钩高度','起升高度','起升位置','高度','下放长度','绳长'],
 ['bridgeropeangle','bridgeangle','anglex','swayx','ax','大车摆角','桥架摆角','x摆角','摆角x','横摆角'],
 ['trolleyropeangle','trolleyangle','angley','swayy','ay','小车摆角','y摆角','摆角y','纵摆角'],
 ['alarm','alarmactive','alarmbit','报警','报警位','告警','报警状态'],
 ['run','idcycle','session','cycle','batch','shift','group','任务号','批次','周期','班次','组别','分组']
]
function decode(data){
 invariant(data.length>0&&data.length<=maxBytes,'需要 1 字节至 32 MB 的文本日志。','Choose a nonempty text log up to 32 MB.')
 const opt={fatal:true}
 if(data[0]===255&&data[1]===254)return new TextDecoder('utf-16le',opt).decode(data)
 if(data[0]===254&&data[1]===255)return new TextDecoder('utf-16be',opt).decode(data)
 if(data[0]===80&&data[1]===75)err('Excel 文件请先另存为 CSV，或复制表格到粘贴框。','Save the workbook as CSV or paste the cells directly.')
 try{return new TextDecoder('utf-8',opt).decode(data)}catch{return new TextDecoder('gb18030',opt).decode(data)}
}
function splitRecord(s,sep,n){
 const a=[];let q=false,v='',closed=false
 for(let j=0;j<s.length;j++){
  const c=s[j]
  if(q){
   if(c==='"'){if(s[j+1]==='"'){v+='"';j++}else{q=false;closed=true}}
   else v+=c
  }else if(c===sep){a.push(v.trim());v='';closed=false}
  else if(c==='"'&&!v&&!closed)q=true
  else if(c==='"'||(closed&&c.trim()))err('第 '+n+' 行引号格式有误。','Unexpected quoting at line '+n+'.')
  else v+=c
 }
 invariant(!q,'第 '+n+' 行引号没有结束。请删除单元格内的换行。','Unclosed quote on line '+n+'. Multiline cells are unsupported.')
 a.push(v.trim())
 return a
}
function splitCSV(bytes){
 const text=decode(bytes)
 invariant(!text.includes('\0'),'日志中含有二进制数据。','Binary data in log.')
 const lines=text.split(/\r\n?|\n/);let i=lines.findIndex(s=>s.trim())
 invariant(i>=0&&lines.length<=maxRows+5,'最多支持 15 万条数据，且不能为空。','Expected up to 150,000 rows.')
 let delim
 if(/^sep=[\t,;]$/i.test(lines[i])){delim=lines[i].slice(-1);i++}
 invariant(lines[i]&&lines[i].length<12000,'请检查首行表头。','Check the header row.')
 if(!delim){
  let best=0
  for(const s of [',','\t',';']){try{let n=splitRecord(lines[i],s,i+1).length;if(n>best){best=n;delim=s}}catch{}}
 }
 invariant(delim,'无法识别 CSV 分隔符。','Missing CSV delimiter.')
 const cols=splitRecord(lines[i],delim,i+1)
 invariant(cols.length>=4&&cols.length<=120&&new Set(cols).size===cols.length&&cols.every(c=>c&&c.length<=160),'表头应有 4 到 120 个不重复的非空字段。','Use 4 to 120 unique nonempty column names.')
 const rows=[]
 for(i++;i<lines.length;i++){
  if(!lines[i].trim())continue
  invariant(lines[i].length<64000,'第 '+(i+1)+' 行过长。','Line '+(i+1)+' is too long.')
  const values=splitRecord(lines[i],delim,i+1)
  invariant(values.length===cols.length,'第 '+(i+1)+' 行的列数与表头不符。','Column count mismatch on line '+(i+1)+'.')
  rows.push({row:i+1,values})
 }
 invariant(rows.length>=2&&rows.length<=maxRows,'至少需要两行记录，最多 15 万行。','Use 2 to 150,000 rows.')
 return {cols,rows}
}
function mapping(cols,rows){
 const clean=cols.map(c=>c.trim().toLowerCase().replace(/[（(\[].*$/,'').replace(/[_ -](mm|cm|m|rad|deg|ms|s|us|°)$/,'').replace(/[ _.°-]/g,''))
 const col=aliases.map(al=>clean.findIndex(k=>al.includes(k)))
 const field=k=>(cols[col[k]]||'').toLowerCase()
 const num=+rows[0].values[col[0]]
 const unit=k=>/(mm|毫米)/.test(field(k))?'mm':/(cm|厘米)/.test(field(k))?'cm':'m'
 let clock='date'
 if(Number.isFinite(num))clock=/us|微秒/.test(field(0))?'us':/ms|毫秒/.test(field(0))||num>1e11?'ms':'s'
 return {col,clock,x:unit(1),y:unit(2),z:unit(3),dir:/绳长|下放长度/.test(field(3))?'down':'up',angle:/deg|°|度/.test(field(4)+field(5))?'deg':'rad'}
}
function timestamp(str,unit){
 if(unit!=='date')return numeric(str)*({s:1000,ms:1,us:.001})[unit]
 const m=/^(?:(\d{4})[-/](\d{1,2})[-/](\d{1,2})[ T])?(\d{1,2}):(\d\d):(\d\d)(?:\.(\d{1,9}))?(Z|[+-]\d\d:?\d\d)?$/.exec(str)
 if(!m)return NaN
 const year=+(m[1]||2000),mon=+(m[2]||1),day=+(m[3]||1)
 const date=Date.UTC(year,mon-1,day,+m[4],+m[5],+m[6],+((m[7]||'')+'000').slice(0,3))
 const d=new Date(date)
 if(d.getUTCFullYear()!==year||d.getUTCMonth()!==mon-1||d.getUTCDate()!==day||+m[4]>23||+m[5]>59||+m[6]>59)return NaN
 const zone=(m[8]||'').replace(':','')
 if(zone.length===5){
  if(+zone.slice(1,3)>23||+zone.slice(3)>59)return NaN
  return date-(zone[0]=='-'?-1:1)*(+zone.slice(1,3)*60+Number(zone.slice(3)))*60000
 }
 return date
}
function numeric(s){return /^[+-]?(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?$/.test(s)?Number(s):NaN}
function alarmValue(s){
 if(!s)return -1
 if(/^(?:1|true|on|active|是|报警)$/i.test(s))return 1
 if(/^(?:0|false|off|normal|否|无|正常)$/i.test(s))return 0
 return NaN
}
const fixed=(v,n)=>Number(v.toFixed(n))
function normalize(source,map){
 const {col,clock,angle,dir}=map
 invariant(Array.isArray(col)&&col.length===keys.length&&col.every((v,i)=>Number.isInteger(v)&&v>= (i<4?0:-1)&&v<source.cols.length),'先选好时间、X、Y 和高度列。','Map time, X, Y and height first.')
 const use=col.filter(i=>i>=0)
 invariant(use.length===new Set(use).size,'一个字段不能重复使用。','A column was assigned twice.')
 invariant((col[4]<0)===(col[5]<0),'需要同时提供两个方向的摆角，或都选「无」。','Use both angle channels or neither.')
 invariant(['date','us','ms','s'].includes(clock)&&['rad','deg'].includes(angle)&&['up','down'].includes(dir)&&[map.x,map.y,map.z].every(v=>['mm','cm','m'].includes(v)),'单位选择无效。','Invalid units.')
 const mult=[map.x,map.y,map.z].map(k=>({mm:1,cm:10,m:1000})[k])
 let id=0,prev=null,zero=0,prior=-1,idx=0,frames=[],bad=0,missing=0
 const byLine=new Map(),deltas=[]
 for(let {row,values} of source.rows){
  const v=i=>col[i]===-1?'':values[col[i]],label=col[7]===-1?'1':v(7)
  const check=(cond,i)=>{if(!cond)err('第 '+row+' 行「'+source.cols[col[i]]+'」为空、超出范围或格式错误。请检查单位和列。','Invalid or missing '+source.cols[col[i]]+' on line '+row+'. Check units and mapping.')}
  check(label.length>0&&label.length<120,7)
  let stamp=timestamp(v(0),clock)
  check(Number.isFinite(stamp)&&Math.abs(stamp)<8.64e15,0)
  if(prev!==label){id++;zero=stamp;prior=-1;prev=label}
  let ms=Math.round(stamp-zero)
  invariant(ms>=0&&ms>prior,'第 '+row+' 行时间未递增。请检查分组、时间单位或重复记录。','Time did not increase at line '+row+'. Check grouping, units or duplicates.')
  if(prior>=0)deltas.push(ms-prior)
  prior=ms
  const xyz=mult.map((m,k)=>{
   let q=numeric(v(k+1))*m
   check(Math.abs(q)<=1e8,k+1)
   return fixed(q,6)
  })
  const anglePair=!!(v(4)&&v(5))
  if(!anglePair)missing++
  const ab=[4,5].map(i=>{
   if(!v(i))return 0
   let q=numeric(v(i))*(angle==='deg'?Math.PI/180:1)
   check(Math.abs(q)<=3.142,i);return fixed(q,12)
  })
  let alarm=alarmValue(v(6));check(Number.isFinite(alarm),6);if(alarm<0)bad++
  const frame={row,run:id,ms,x:xyz[0],y:xyz[1],z:xyz[2]*(dir==='down'?-1:1),b:ab[0],t:ab[1],alarm,angles:+anglePair,label,stamp:v(0),index:idx,swing:anglePair?Math.hypot(...ab)*180/Math.PI:null}
  frames.push(frame);byLine.set(row,idx++)
 }
 invariant(deltas.length>0,'每个分组都只有一条数据。请检查分组字段。','No consecutive rows. Check the grouping column.')
 deltas.sort((a,b)=>a-b)
 return {frames,byLine,groups:id,typical:deltas[Math.floor(deltas.length/2)],bad,missing}
}
function inputs(f){return [f.row,f.run,f.ms,f.x,f.y,f.z,f.b,f.t,f.alarm,f.angles]}
function analyze(data,cfg){
 invariant(cfg.length===4&&cfg.every(Number.isFinite)&&wasm.begin_review(...cfg),'复核条件超出范围。','Review setting outside its bounds.')
 const list=[],breaks=[]
 let start=0
 for(const f of data.frames){
  const status=wasm.sample(...inputs(f))
  if(status<0)err('第 '+f.row+' 行超出范围，或四秒内超过 1,024 条记录。','Invalid values or more than 1,024 samples in four seconds at line '+f.row+'.')
  const prev=data.frames[f.index-1]
  if(!prev||f.run!==prev.run||f.ms-prev.ms>cfg[3]){
   if(prev&&f.run===prev.run)breaks.push([prev.row,f.row,f.ms-prev.ms])
   start=f.index
  }
  f.start=start
  if(status===1){
   let cells=Array.from(new Float64Array(wasm.memory.buffer,wasm.result(),12))
   const [first,row,end,far,peakRow,xy,drop,peak,initial,flags,dt,alarm]=cells
   list.push({n:list.length+1,first,row,end,far,peakRow,xy,drop,peak,initial,flags,dt,alarm,series:f.label,run:f.run,i:data.byLine.get(row),j:f.index,cells})
  }
 }
 invariant(wasm.breaks()===breaks.length,'内部断流统计不一致。','Gap counter mismatch.')
 const same=data.certified&&cfg.every((v,i)=>v===defaults[i])
 const checked=same&&list.length===refs.length&&list.every((e,j)=>e.cells.every((v,k)=>Math.abs(v-refs[j][k])<1e-6))
 invariant(!same||checked,'试算与保存的 QNX 记录不一致。','Local output disagrees with the captured QNX record.')
 return {list,breaks,checked}
}
