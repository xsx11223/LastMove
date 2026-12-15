"""Bundle the log reader and offline cross-sample lab. No CDN, install or upload."""
from pathlib import Path
import base64,csv,json,hashlib
here=Path(__file__).resolve().parent
root=here.parent
def text(path):return path.read_text(encoding='utf8')
html=text(root/'LastMove-Review.html')
def replace(a,b):
    global html
    if html.count(a)!=1:raise ValueError('Review template changed '+a)
    html=html.replace(a,b)
for line in text(here/'hashes.txt').splitlines():
    digest,p=line.split()
    if '/' in p and hashlib.sha256((root/p).read_bytes().replace(b'\r\n',b'\n')).hexdigest()!=digest:raise ValueError('Capture source changed '+p)
data=dict(guest=json.loads(text(here/'guest.json')),study=json.loads(text(here/'summary.json')),audit=text(here/'audit.txt'),
          runs=[{k:float(v) for k,v in row.items()} for row in csv.DictReader(text(here/'trials.csv').splitlines())])
import gzip
data['controls']=json.loads(text(here/'controls.json'))
data['sample']=json.loads(text(here/'example/receipt.json'))
data['cycle8']=base64.b64encode(gzip.compress((root/'build/review/Cycle8_export_dataframe.csv').read_bytes(),mtime=0)).decode()
data['wasm']=base64.b64encode((root/'build/relay/relay.wasm').read_bytes()).decode()
replace('</style></head>',text(here/'panel.css')+'\n</style></head>')
replace('<button id="help"', '<button id="mode" class="solid"></button><button id="help"')
replace('<div class="wrap" id="workspace"', '<section id="relay" hidden class="wrap"></section><div class="wrap" id="workspace"')
replace("listViews(preferred,true);closeModal()","listViews(preferred,true);closeModal();Relay.enter(db.certified?db.byLine.get(2698):Math.min(3,db.frames.length-1),true)")
replace("act('lang',()=>{zh=!zh;langLabels();setFilters(true);head();results();detail()})","act('lang',()=>{zh=!zh;langLabels();setFilters(true);head();results();detail();Relay.language()})")
replace("if(!$('modal').open&&!/INPUT","if($('relay').hidden&&!$('modal').open&&!/INPUT")
replace("let zh=location.hash!=='#en'","let zh=location.hash==='#zh'")
replace("launch().catch", "const packet="+json.dumps(data,separators=(',',':')).replace('<',r'\u003c')+'\n'+text(here/'lab.js')+'\nlaunch().catch')
replace("document.title=T('Last Move · 落钩复核台','Last Move · Hoist review')","document.title=T('Last Move · 接管实验室','Last Move · Handoff lab')")
replace('落钩复核台|Hoist review','接管实验室|Handoff lab')
out=root/'LastMove-Relay.html'
out.write_bytes(html.encode('utf8'))
print(out.name, out.stat().st_size,hashlib.sha256(out.read_bytes()).hexdigest())
