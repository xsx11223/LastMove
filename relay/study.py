"""Evaluate the V5 policy against the entire recording and the 58 published counterexamples.
All trajectories here use ideal command timing. Real guest timing lives in proof.py.
"""
import sys,subprocess,json,csv,math,statistics,hashlib
from pathlib import Path
from collections import Counter
root=Path(__file__).resolve().parents[1]
sys.path.insert(0,str(root/'takeover'))
from audit import nonlinear,decode,check,sha
d=root/'relay';b=root/'build/relay';b.mkdir(exist_ok=True,parents=True)
source=root/'build/review/browser.lmr'
def inputs():
    return {int(t.split()[0]):list(map(float,t.split())) for t in source.read_text().splitlines()[1:]}
def csvread(p):
    with p.open(encoding='utf-8-sig') as f:return list(csv.DictReader(f))
def write(rows,path):
    with path.open('w',encoding='utf8',newline='') as f:
        w=csv.DictWriter(f,list(rows[0]),lineterminator='\n');w.writeheader();w.writerows(rows)
def span(F,k):
    pref=[F[k-2],F[k-1],F[k]]
    end=pref[-1]
    v=max(math.dist(t[3:5],end[3:5])/(end[2]-t[2]) for t in pref[:2])
    return pref,v,math.ceil(v/.04-1e-10)
def job(pref,n,g,e):return (pref,decode([g,e],n),[])
def replays(jobs):
    out=[]
    for i in range(0,len(jobs),48):
        out.extend(nonlinear(jobs[i:i+48],sub=10))
    return out
def study():
    exe=str(Path(sys.argv[1]).resolve())
    with (b/'sweep.csv').open('wb') as file:
        p=subprocess.run([exe,str(source.relative_to(root))],cwd=root,stdout=file,stderr=subprocess.PIPE,check=True)
    digest=p.stderr.decode().splitlines()
    F=inputs()
    scan=csvread(b/'sweep.csv')
    check(len(scan)==2*(len(F)-3),'incomplete sweep')
    valid={int(r['line']):{} for r in scan if int(r['action'])<=2}
    for r in scan:
        if int(r['action'])<=2:valid[int(r['line'])][int(r['fixed'])]=r
    prev={int(r['current_line']):r for r in csvread(d/'age.csv')}
    regress=[k for k,r in prev.items() if int(r['fresh_available']) and int(r['reused_over_space'])]
    check(len(regress)==58 and set(prev)<=set(valid),'regression coverage')
    # Independent rollouts for all checkable windows, reusing identical trajectories.
    jobs={}
    for k,(a,z) in ((k,(v[0],v[1])) for k,v in valid.items()):
        old,v,n=span(F,k-1);new,vc,nc=span(F,k)
        for r in (a,z):
            check(int(r['checks'])<=12,'executor work')
            h=(old[2][2]-old[1][2])*.001
            high=v+.8*h
            nd=v*h+.4*h*h+high*(.05+.025*math.ceil(high/.04-1e-10))
            check(abs(float(r['need'])-nd)<1e-8 and int(r['veto'])==(nd>.2900000001),'horizon')
            if r is z:check(abs(float(r['used'])-math.dist(F[k-1][3:5],F[k][3:5])*.001)<1e-8,'remaining')
        def ins(t,p,n,g,e):
            key=(t,n,int(g),int(e))
            if key not in jobs:jobs[key]=job(p,n,g,e)
            return key
        a['prior']=ins(k-1,old,n,a['prior_gap'],a['prior_share'])
        a['stale']=ins(k,new,n,a['prior_gap'],a['prior_share'])
        a['direct']=ins(k,new,nc,0,4)
        for r in (a,z):r['live']=ins(k,new,nc,r['gap'],r['share'])
    print(len(valid),'transitions',len(jobs),'distinct model jobs',flush=True)
    # Prior choice must match V4 reference comparisons on the original windows.
    perf=dict(zip(jobs,replays(list(jobs.values()))))
    detail=[];tp=[]
    def breach(m,u):return int(m[0]+u>.30000001 or m[1]+u>.90000001)
    def mm(v):return round(1000*v,4)
    for k,v in valid.items():
        a,z=v[0],v[1];u=float(z['used']);veto=int(z['veto'])
        old,stale,direct,reset,fixed=[perf[j] for j in (a['prior'],a['stale'],a['direct'],a['live'],z['live'])]
        if k in prev:
            check(abs(mm(stale[0])-float(prev[k]['reused_travel_mm']))<.002,'prior schedule')
            check(breach(stale,0)==int(prev[k]['reused_over_space']),'old violation mismatch')
        def decline(o):return int(o['action']=='2')
        detail.append(dict(line=k,cycle=int(a['run']),regression=int(k in regress),advance_mm=mm(u),
            stale_mm=mm(stale[0]),stale_over=breach(stale,0),reset_mm=mm(reset[0]),reset_decline=decline(a),
            reset_over=breach(reset,0),reset_accel=round(reset[3],6),direct_sway_mm=mm(direct[2]),reset_sway_mm=mm(reset[2]),
            fixed_mm=mm(fixed[0]+u),fixed_decline=decline(z),fixed_over=breach(fixed,u),
            veto=veto,prior_mm=mm(old[0]),guard_mm=mm(old[0] if veto else fixed[0]+u),
            guard_over=breach(old,0) if veto else breach(fixed,u),
            guard_decline=decline(z)*(1-veto),guard_sway_mm=mm(old[2] if veto else fixed[2]),
            fixed_sway_mm=mm(fixed[2]),fixed_direct_sway_mm=mm(direct[2]),fixed_extra_mm=mm(fixed[0]-direct[0]),
            current_direct_ok=int(float(z['direct_x'])+u<=.2900000001 and float(z['direct_y'])+u<=.8900000001)))
    for accel in [0,.25,.5,.8,1.,1.25,1.5]:
        hit=miss=extra=negative=0
        for r in detail:
            k=r['line'];pr,v,n=span(F,k-1)
            h=.25;high=v+h*accel
            need=v*h+.5*accel*h*h+high*(.05+.025*math.ceil(high/.04-1e-10))
            test=need>.2900000001
            if r['fixed_decline']:
                hit+=test;miss+=not test
            else:
                extra+=test;negative+=not test
        tp.append(dict(accel=accel,caught=hit,miss=miss,extra=extra,wait=negative))
    def describe(sub):
        counts={k:sum(r[k] for r in sub) for k in ['stale_over','reset_decline','reset_over','fixed_decline','fixed_over','veto','guard_decline','guard_over']}
        pairs=[r for r in sub if r['current_direct_ok'] and not r['fixed_decline'] and not r['veto']]
        gains=[r['fixed_direct_sway_mm']-r['fixed_sway_mm'] for r in pairs]
        return dict(n=len(sub),**counts,extra=sum(r['veto'] and not r['fixed_decline'] for r in sub),
                    reset_admitted_over=sum(r['reset_over'] and not r['reset_decline'] for r in sub),
                    guard_admitted_over=sum(r['guard_over'] and not r['guard_decline'] for r in sub),
                    paired=len(pairs),median_sway_gain=round(statistics.median(gains),3) if gains else None,
                    median_extra_travel=round(statistics.median(r['fixed_extra_mm'] for r in pairs),3) if gains else None)
    whole=describe(detail);reg=describe([r for r in detail if r['regression']])
    check(reg['stale_over']==58,'original 58')
    summary=dict(source=sha(source.read_bytes()),scan=digest,all=whole,regression=reg,byCycle=[describe([r for r in detail if r['cycle']==j]) for j in range(1,9)],sensitivity=tp)
    write(detail,b/'pairs.csv')
    print(whole,reg,flush=True)
    (b/'summary.json').write_text(json.dumps(summary,indent=2)+'\n',encoding='utf8')
    if (d/'summary.json').exists():check(json.loads((d/'summary.json').read_text())==summary,'results differ')
if __name__=='__main__':study()
