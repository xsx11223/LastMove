"""Repeat one browser case with the original guest sources. Input contains no commands."""
import argparse, csv, hashlib, io, json, math, re, shutil, subprocess, sys, tempfile
from pathlib import Path
from proof import check, keys, real, digest, root, d, b
columns='row run ms x y z b t alarm angles'.split()
config={'rail':300,'load':900,'L':3,'a':.8,'fixed':True}
def read(path):
    check(path.is_file() and path.stat().st_size<1500000,'case or receipt too large')
    return json.loads(path.read_text(encoding='utf-8-sig'))
def prepare(doc):
    check(doc['schema']=='LastMove/5' and doc['config']==config,'select Fixed boundary and Reset inputs')
    check(re.fullmatch('[a-f0-9]{64}',doc['sha256']),'source digest')
    data=[[rec[k] for k in columns] for rec in doc['samples']]
    check(len(data)==4,'four readings required')
    for i,r in enumerate(data):
        check(all(type(v) in [int,float] and math.isfinite(v) and abs(v)<9e15 for v in r),'invalid sample')
        check(all(type(r[k])==int for k in (0,1,8,9)) and 2<=r[0]<1e8 and 1<=r[1]<1e8 and r[8:]==[0,1],'line, group, alarm or angle flag')
        check(r[0]==data[0][0]+i and r[1]==data[0][1],'need consecutive lines of one group')
        check(all(abs(v)<=1e8 for v in r[3:6]) and all(abs(v)<=3.142 for v in r[6:8]),'range')
        if i:check(50<=r[2]-data[i-1][2]<=500,'sampling gap')
    check(data[3][2]-data[2][2]==data[2][2]-data[1][2],'live replay needs equal last two intervals')
    check(doc['model']['action'] in (0,1,2),'choose a comparable window')
    payload=('LMR1 50 50 2 375\n'+''.join(' '.join(map(str,r))+'\n' for r in data)).encode('ascii')
    # Same unguarded timeout, unguarded death, then early test with a freeze if it waits.
    line=data[-1][0]
    manifest=f'{line} 1 1 1\n{line} 1 2 1\n{line} 2 1 1\n'.encode()
    return data,payload,manifest
def hashes():
    return {p:h for h,p in (line.split() for line in (d/'hashes.txt').read_text().splitlines()) if '/' in p}
def verify(doc,record):
    data,payload,manifest=prepare(doc)
    check(record['schema']=='LastMove/receipt-1' and record['sha256']==doc['sha256'] and record['rows']==data and record['config']==config,'different source, row, mapping or setup')
    hs=record['files']
    check(all(hs[k]==digest(root/k)==v for k,v in hashes().items()),'different guest source')
    for key,part in [('trials',manifest),('capture.lmr',payload)]:
        check(hs[key]==hashlib.sha256(part).hexdigest(),'input digest')
    lines=record['serial'].splitlines()
    check(lines[0]=='QNX 8.0.0 x86pc' and lines[-4]=='LM_RESULT 3 of 3' and lines[-3:]==record['scan'],'serial result')
    runs=[s.split()[1:] for s in lines if s.startswith('RUN ')]
    check(len(runs)==3,'run count')
    model=doc['model']
    for i,tokens in enumerate(runs,1):
        check(len(tokens)==len(keys),'run width')
        r={k:float(v) if k in real else int(v) for k,v in zip(keys,tokens)}
        early=i==3 and model['veto']
        shape=model['prior' if early else 'chosen']
        check([r[k] for k in ['id','line','policy','fault','early','prev','cur']]==[i,data[3][0],2 if i==3 else 1,2 if i==2 else 1,int(early),data[2][0],data[2 if early else 3][0]],'wrong input')
        check(len({r[k] for k in ('executor','planner','drive','observer')})==4,'process IDs')
        check(r['ok']==1 and r['end']==0 and 0<r['decision']<50e6 and r['worst']<50e6,'timing or drive not stopped')
        check(r['cache']==int(not early) and r['action']==((0 if shape['gap'] else 1) if early else model['action']),'different action')
        check((r['gap'],r['share'],r['n'])==(shape['gap'],shape['share'],shape['n']),'different shape')
        check(abs(1000*r['planned']-shape['travel'])<.001 and abs(1000*r['bound']-shape['edge'])<.001 and abs(r['used']*1000-(0 if early else model['used']))<.001,'different envelope')
        if not early:
            check((r['signal']==9 and r['rc'] in [3,9]) if i==2 else (r['rc']==260 and r['stopped']>0 and r['reply']>=35e6),'injection')
        feedback=[s.split() for s in lines if s.startswith(f'FB {i} ')]
        check(len(feedback)==r['ticks'] and feedback[-1][2]=='-2' and float(feedback[-1][4])==0 and abs(float(feedback[-1][5])-r['x'])<1e-8,'drive ACK')
        print('run',i,'early',int(early),'action',r['action'],'decision_ms',round(r['decision']/1e6,3),'travel_mm',round(1000*(r['x']+r['used']),3),'last_speed',r['end'])
def execute(doc,boot):
    data,payload,manifest=prepare(doc)
    b.mkdir(parents=True,exist_ok=True)
    w=Path(tempfile.mkdtemp(prefix='replay-',dir=b))
    print('Private working copy',w.relative_to(root),flush=True)
    for p,h in hashes().items():
        check(digest(root/p)==h,'different source '+p)
        dest=w/p;dest.parent.mkdir(parents=True,exist_ok=True)
        dest.write_bytes((root/p).read_bytes().replace(b'\r\n',b'\n'))
    shutil.copyfile(d/'boot.py',w/'relay/boot.py')
    src=w/'build/review/browser.lmr';src.parent.mkdir(parents=True)
    src.write_bytes(payload);(w/'relay/trials.txt').write_bytes(manifest)
    exe=w/('local.exe' if sys.platform=='win32' else 'local')
    subprocess.run(['g++','-std=c++17','-O2','relay/sweep.cpp','-o',exe.name],check=True,cwd=w)
    scan=subprocess.run([str(exe),'build/review/browser.lmr'],capture_output=True,text=True,cwd=w,check=True)
    s=list(csv.DictReader(io.StringIO(scan.stdout)))[-1];m=doc['model']
    check(int(s['action'])==m['action'] and int(s['veto'])==m['veto'] and int(s['checks'])==m['checks'],'native decision differs')
    check(abs(float(s['x'])*1000-m['chosen']['travel'])<.001 and abs(float(s['y'])*1000-m['chosen']['edge'])<.001,'native model differs')
    print('Host scan matches',scan.stderr.strip(),flush=True)
    if not boot:return
    subprocess.run(['bash','relay/qnx.sh'],cwd=w,check=True)
    subprocess.run([sys.executable,'-B','relay/boot.py'],cwd=w,check=True)
    capture=w/'build/relay';q=capture/(capture/'current').read_text().strip()
    hs={p:h for h,p in (line.split() for line in (q/'hashes.txt').read_text().splitlines())}
    record=dict(schema='LastMove/receipt-1',sha256=doc['sha256'],rows=data,config=config,scan=scan.stderr.splitlines(),files=hs,serial=(q/'audit.txt').read_text())
    verify(doc,record)
    (w/'receipt.json').write_text(json.dumps(record,indent=2)+'\n',encoding='utf8')
    print('Receipt', (w/'receipt.json').relative_to(root))
if __name__=='__main__':
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument('case',type=Path)
    mode=p.add_mutually_exclusive_group()
    mode.add_argument('--qnx',action='store_true',help='Build and boot a private offline QNX guest on Linux with KVM')
    mode.add_argument('--verify',type=Path,help='Check an existing receipt without a boot')
    a=p.parse_args()
    doc=read(a.case)
    if a.verify:verify(doc,read(a.verify))
    else:execute(doc,a.qnx)
