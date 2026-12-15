"""Verify the QNX capture and replay selected velocity references in another model."""
from pathlib import Path
import sys, json, hashlib, math, itertools, statistics as stats
from collections import Counter
here=Path(__file__).resolve().parent
root=here.parent
b=root/'build/takeover'
def check(condition,label):
    if not condition:raise ValueError(label)
def sha(data):return hashlib.sha256(data).hexdigest()
def read(capture):
    if capture:
        where=b/(b/'current').read_text().strip()
        raw=(where/'audit.txt').read_text().splitlines()
        build=(where/'hashes.txt').read_text().splitlines()
        serial=sha((where/'serial.log').read_bytes())
    else:
        r=json.loads((here/'qnx.json').read_text())
        raw,build,serial=r['raw'],r['build'],r['serial']
    for entry in build:
        digest,name=entry.split()
        if '/' in name or name=='cases.lmt':
            data=((root if '/' in name else b)/name).read_bytes().replace(b'\r\n',b'\n')
            check(digest==sha(data),'mismatch '+name)
    check(raw[0].startswith('QNX 8.') and raw[100]=='COMPLETE 99' and raw[-1]=='TRIALS 8 8' and len(raw)==110,'incomplete QNX trace')
    if (b/'batch.txt').exists():check(raw[1:101]==(b/'batch.txt').read_text().splitlines(),'host mismatch')
    return dict(raw=raw,build=build,serial=serial)
def expand(line):
    t=line.split()
    check(t[0]=='TEST' and len(t)==(6 if int(t[3]) else 12),'bad QNX batch')
    row=dict(zip(('id','row','code','n','count'),map(int,t[1:6])))
    row['plans']=[None if x=='-' else list(map(float,x.split(','))) for x in t[6:]]
    return row
def prefixes():
    f=(b/'cases.lmt').read_text().splitlines()
    check(len(f)==297,'prefixes')
    return [[list(map(float,t.split())) for t in f[i:i+3]] for i in range(0,len(f),3)]
def snapshot(r):
    z=r[-1]
    v=[];rates=[]
    for i in (1,0):
        dt=z[2]-r[i][2]
        v.append([(z[k]-r[i][k])/dt for k in (3,4)])
        rates.append([1000*(z[k]-r[i][k])/dt for k in (6,7)])
    return v,rates,z[6:8]
def decode(a,n):
    delta,early=map(int,a[:2])
    return [1-(early*min(n,i+1)+(4-early)*max(0,min(n,i+1-delta)))/(4*n) for i in range(n+delta)]
def nonlinear(jobs,lengths=(2.7,3.,3.3),sub=10):
    # Independent velocity-Verlet integration of two nonlinear planar pendulums.
    # Exact ramp displacement. Hold old speed until each actual dispatch, then
    # reach its requested velocity at the next nominal boundary. Never clip.
    import numpy as np
    st=[snapshot(z[0]) for z in jobs]
    axes=list(itertools.product(lengths,(0,1),(-1,1),(-1,1)))
    L,estimate,sx,sy=np.array(axes).T
    estimate=estimate.astype(int)
    L=L[None,:,None];sign=np.array([sx,sy]).T[None,:,:]
    v0=np.array([x[0] for x in st])[:,estimate,:]
    q=np.array([x[2] for x in st])[:,None,:]*sign
    w=np.array([x[1] for x in st])[:,estimate,:]*sign
    v=v0.copy();x=np.zeros_like(v)
    shape=(len(jobs),1,1)
    zero=np.zeros_like(v)
    def mag(p):return np.sqrt((p*p).sum(axis=2))
    far=mag(L*np.sin(q))
    peakA=np.zeros(len(jobs))
    def push(a,dt,steps):
        nonlocal q,w,x,v,far
        h=dt/steps
        for _ in range(steps):
            w-=.5*h*(9.80665*np.sin(q)+a*np.cos(q))/L
            q+=h*w
            w-=.5*h*(9.80665*np.sin(q)+a*np.cos(q))/L
            x+=h*(v+.5*h*a)
            v+=h*a
            far=np.maximum(far,mag(x+L*np.sin(q)))
    push(zero,.05,sub)
    for k in range(max(len(j[1]) for j in jobs)):
        frac=np.array([j[1][k] if k<len(j[1]) else 0. for j in jobs]).reshape(shape)
        delay=np.array([j[2][k]/1e9 if k<len(j[2]) else 0. for j in jobs]).reshape(shape)
        check(np.all((delay>=0)&(delay<.05)),'missed deadline')
        active=np.array([k<len(j[1]) for j in jobs]).reshape(shape)
        push(zero,delay,sub if delay.max()>.005 else 1)
        acc=(v0*frac-v)/(.05-delay)
        peakA=np.maximum(peakA,mag(acc).max(axis=1))
        push(acc,(.05-delay)*active,sub)
    check(mag(v).max()<1e-8,'terminal speed')
    # Maximum possible radial residual from separate conserved energies.
    energy=1-np.cos(q)+L*w*w/(2*9.80665)
    check(energy.max()<1,'nonlinear envelope invalid')
    amp=mag(L*np.sqrt(np.clip(energy*(2-energy),0,1)))
    upper=np.maximum(far,mag(x)+amp)
    return np.stack([mag(x).max(axis=1),upper.max(axis=1),amp.max(axis=1),peakA],axis=1).tolist()
def run():
    rec=read('--capture' in sys.argv)
    batch=[expand(x) for x in rec['raw'][1:100]]
    live=[json.loads(t[5:]) for t in rec['raw'][101:109] if t.startswith('LIVE ')]
    pref=prefixes()
    check(len(live)==8 and len(set(z['planner'] for z in live))==8,'process isolation')
    rooms=[.05,.15,.30,.60]
    def fits(p,d):return p and p[2]+.010<=d+1e-9 and p[3]+.010<=.90+1e-9
    jobs=[];tags=[]
    for j,r in enumerate(batch):
        check(r['row']==pref[j][-1][0] and r['id']==j+1,'source line')
        if r['code']:continue
        direct,fixed,*plans=r['plans']
        for room,selected in zip(rooms,plans):
            strong=min((z for z in (direct,fixed) if fits(z,room)),key=lambda z:z[4],default=None)
            if not selected:
                check(strong is None,'discarded viable baseline')
                continue
            check(fits(selected,room),'violated search budget')
            check(strong is None or selected[4]<=strong[4]+.000501,'worse than tie rule')
            tags.append((j,room,selected,strong))
            for candidate in (selected,strong or direct,direct,fixed):
                jobs.append((pref[j],decode(candidate,r['n']),[]))
    probes=[]
    conf=[(0,.30,.90),(1,.60,.90),(2,.30,.90),(1,.15,.90),(2,.05,.90),(1,.6,.70),(3,.3,.9),(4,.3,.9)]
    for z,(mode,d,cap) in zip(live,conf):
        check((z['mode'],z['rail'],z['load'],z['L'],z['row'])==(mode,d,cap,3,30344),'wrong scenario')
        check(z['ok']==1 and z['exec']!=z['planner'] and z['cache']==int(mode!=0),'commit')
        check(0<z['commit']<20e6<=z['request']<35e6 and z['request']<=z['reply']<=z['decision']<50e6,'times')
        if mode==2:check(z['rc']==260 and z['stopped']>0 and z['reply']>=35e6,'stop')
        elif mode==1:check(z['rc'] in (3,9) and z['sig']==9,'kill')
        else:check(z['rc']==0 and z['sig']==0,'reply')
        model=batch[93];p=model['plans'][2+rooms.index(d)] if cap==.90 else None
        check(z['bank']==model['count'] and (z['pick']>=0)==bool(p),'choice')
        refs=z['speedFraction']
        check(len(z['lag'])==len(refs) and all(0<=v<50e6 for v in z['lag']),'lag')
        if not p:check(not refs,'action after refusal');continue
        expected=decode(p,model['n'])
        check([z['gap'],z['early']]==p[:2] and len(refs)==len(expected) and max(abs(x-y) for x,y in zip(refs,expected))<1e-8,'dispatched reference')
        probes.append((pref[93],refs,z['lag']))
    print('QNX batch',dict(Counter(z['code'] for z in batch)),'live',len(live),'emitted',sum(len(z['lag']) for z in live))
    if '--quick' in sys.argv:return
    replay=nonlinear(probes,sub=20)
    for r,z in zip(replay,[v for v in live if v['lag']]):
        check(r[0]<=z['rail'] and r[1]<=z['load'],'nonlinear replay crossed a budget')
    compare=nonlinear(jobs)
    summary=[]
    for d in rooms:
        tests=[(tag,compare[4*i:4*i+4]) for i,tag in enumerate(tags) if tag[1]==d]
        paired=[(tag,c) for tag,c in tests if tag[3]]
        diff=[(c[1][2]-c[0][2])*1000 for tag,c in paired]
        summary.append(dict(rail=d,accepted=len(tests),paired=len(paired),improved=sum(x>.5 for x in diff),
            worse=sum(x<-.5 for x in diff),medianGainMm=round(stats.median(diff),3),
            outside=[tag[0]+1 for tag,c in tests if c[0][0]>d or c[0][1]>.90]))
    print(summary)
    print('Live replays [travel, load bound, residual, max acceleration]',replay)
    i=next(i for i,a in enumerate(tags) if a[0]==93 and a[1]==.3)
    print('094 / selected, best fitting baseline, direct, ZV',compare[i*4:i*4+4])
    rec.update(summary=summary,replay=replay,case94=compare[i*4:i*4+4])
    if '--capture' in sys.argv and '--keep' in sys.argv:
        (here/'qnx.json').write_bytes((json.dumps(rec,indent=1)+'\n').encode())
    elif '--capture' not in sys.argv:
        old=json.loads((here/'qnx.json').read_text())
        check(summary==old['summary'],'summary changed')
        for name in ['replay','case94']:
            check(len(old[name])==len(rec[name]) and all(abs(a-b)<1e-7 for x,y in zip(old[name],rec[name]) for a,b in zip(x,y)),'record changed')
if __name__=='__main__':run()
