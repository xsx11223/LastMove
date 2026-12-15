"""Validate an unsigned capture against source, replay manifest and a host sweep.
With --capture, inspect a new boot locally. --publish-record writes only the framed
text and build hashes into the local release folder. No network operations.
"""
import json,sys,csv,hashlib,math,statistics
from pathlib import Path
from collections import Counter
d=Path(__file__).resolve().parent
root=d.parent
b=root/'build/relay'
def check(ok,msg):
    if not ok:raise ValueError(msg)
def digest(file):return hashlib.sha256(file.read_bytes().replace(b'\r\n',b'\n')).hexdigest()
def table(f):
    with f.open(encoding='utf-8-sig') as h:return list(csv.DictReader(h))
keys='id line policy fault executor planner drive observer prev cur early rc stopped signal cache action checks n gap share latch commit interval ask reply decision worst used speed planned bound x peak end ticks feedback ok'.split()
real=set('used speed planned bound x peak end'.split())
def verify(path):
    files={'capture.lmr':root/'build/review/browser.lmr','trials':d/'trials.txt'}
    checks=(path/'hashes.txt').read_text().splitlines()
    check(len(checks)==14,'manifest')
    for line in checks:
        h,file=line.split()
        if file in ('scan','handoff'):continue
        check(file in files or file.split('/')[0] in ('landing','relay','takeover'),'path')
        check(h==digest(files.get(file,root/file)),file+' changed')
    raw=(path/'audit.txt').read_text().splitlines()
    check(raw[0]=='QNX 8.0.0 x86pc','guest')
    test=[list(map(int,l.split())) for l in (d/'trials.txt').read_text().splitlines()]
    report=json.loads(((d if (d/'summary.json').exists() else b)/'summary.json').read_text())
    check(raw[-3:]==report['scan'] and raw[-4]==f'LM_RESULT {len(test)} of {len(test)}','scan or verdict')
    source=(b/'sweep.csv') if (b/'sweep.csv').exists() else d/'selected.csv'
    rows={(int(r['line']),int(r['fixed'])):r for r in table(source)}
    vals=[];fb={}
    for msg in raw[1:-4]:
        if msg.startswith('LM_'):continue
        a=msg.split()
        if a[0]=='RUN':
            check(len(a)==len(keys)+1,'record width')
            vals.append({k:(float(v) if k in real else int(v)) for k,v in zip(keys,a[1:])})
        else:
            check(a[0]=='FB' and len(a)==10,'unknown record')
            fb.setdefault(int(a[1]),[]).append([float(x) for x in a[2:]])
    check(len(vals)==len(test),'manifest count')
    ids=[r['planner'] for r in vals]
    check(len(set(ids))==len(ids),'duplicate PID')
    for idx,(v,(line,policy,fault,show)) in enumerate(zip(vals,test),1):
        check([v[x] for x in ('id','line','policy','fault','prev')]==[idx,line,policy,fault,line-1],'wrong test')
        check(len({v[k] for k in ('executor','planner','drive','observer')})==4,'process separation')
        row=rows[line,int(policy>0)]
        early=policy==2 and int(row['veto'])
        check(v['early']==early and v['cur']==line-int(early),'stale row')
        check(v['ok'] and 0<v['commit']<35e6 and 0<=v['ask']<=v['reply']<=v['decision']<50e6,'timing')
        check(v['end']==0 and 0<=v['worst']<50e6 and 0<v['checks']<=12,'clock or standstill')
        check(abs(v['used']-(0 if early else float(row['used'])))<1e-7,'boundary')
        if early:
            check(v['interval']==0 and not v['cache'] and abs(v['planned']-float(row['prior_x']))<1e-7,'prior command')
        else:
            check(250e6<=v['interval']<300e6 and v['cache']==int(1<=fault<=4),'handoff')
            if fault==1:check(v['stopped']>0 and v['rc']==260 and v['reply']>=35e6,'freeze')
            elif fault==2:check(v['signal']==9 and v['rc'] in (3,9),'exit')
            else:check(not v['rc'] and not v['signal'],'reply')
            if fault==5:check(v['latch']==2,'watchdog did not expire')
            if v['cache']:
                check([v[k] for k in ('action','gap','share','checks')]==[int(row[k]) for k in ('action','gap','share','checks')],'cache result mismatch')
                check(abs(v['planned']-float(row['x']))<1e-7,'travel mismatch')
        if v['action']==2:check(v['latch']!=0,'no escalation')
        frames=fb.get(idx,[])
        check(len(frames)==(v['ticks'] if show else 0),'feedback length')
        if frames:
            check(all(t[1]>=s[1] and t[3]>=s[3]-1e-8 and t[2]<=s[2]+1e-8 and t[2]>=0 for s,t in zip(frames,frames[1:])),'telemetry ordering')
            check(frames[0][0]==-1 and frames[-1][0]==-2 and frames[-1][2]==0 and abs(frames[-1][3]-v['x'])<1e-8,'last ACK')
        v['total_mm']=round((v['used']+v['x'])*1000,3)
        v['over']=int(v['used']+v['x']>.30000001 or v['used']+v['peak']>.90000001)
    cases=[int(r['current_line']) for r in table(d/'age.csv') if int(r['fresh_available']) and int(r['reused_over_space'])]
    check(len(cases)==58,'counterexamples')
    summary={}
    for pol,name in enumerate(['reset','fixed','veto']):
        group=[next(v for v in vals if v['line']==k and v['policy']==pol and (v['early'] or v['fault'] in (1,2))) for k in cases]
        summary[name]=dict(n=len(group),over=sum(v['over'] for v in group),early=sum(v['early'] for v in group),escalated=sum(v['action']==2 for v in group))
    summary.update(trials=len(vals),cross=sum(not v['early'] for v in vals),rechecked=sum(v['cache'] for v in vals),
        maxDecisionMs=max(v['decision'] for v in vals)/1e6,maxWakeMs=max(v['worst'] for v in vals)/1e6,
        latches=Counter(v['latch'] for v in vals),modes=Counter(v['fault'] for v in vals if not v['early']))
    print(json.dumps(summary))
    return vals,summary,rows
if __name__=='__main__':
    capture='--capture' in sys.argv
    folder=b/(b/'current').read_text().strip() if capture else d
    vals,summary,rows=verify(folder)
    if capture and '--publish-record' in sys.argv:
        for name in ('audit.txt','hashes.txt'):(d/name).write_bytes((folder/name).read_bytes())
        with (d/'selected.csv').open('w',newline='') as f:
            short=[v for k,v in rows.items() if k[0] in {r['line'] for r in vals}]
            w=csv.DictWriter(f,list(short[0]),lineterminator='\n');w.writeheader();w.writerows(short)
    dest=d if '--publish-record' in sys.argv and capture else b
    dest.mkdir(exist_ok=True,parents=True)
    with (dest/'trials.csv').open('w',newline='') as f:
        w=csv.DictWriter(f,list(vals[0]),lineterminator='\n');w.writeheader();w.writerows(vals)
    (dest/'guest.json').write_text(json.dumps(summary,indent=2)+'\n')
    if not capture:
        check(table(b/'trials.csv')==table(d/'trials.csv'),'published rows')
        check(json.loads((b/'guest.json').read_text())==json.loads((d/'guest.json').read_text()),'published totals')
