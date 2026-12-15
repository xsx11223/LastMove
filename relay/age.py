"""One-sample-old plan test, entirely offline. No change to the QNX binary.
Reproduces the original V4 regression cohort. V5 uses a separate timed handoff.
"""
from pathlib import Path
import csv,json,sys,subprocess,tempfile,math
from collections import Counter
root,exe,out=[Path(x).resolve() for x in sys.argv[1:]]
out.mkdir(exist_ok=True,parents=True)
sys.path.insert(0,str(root/'takeover'))
from audit import check,decode,expand,nonlinear
from prefix import write
log=root/'build/review/browser.lmr'
all_rows=log.read_text().splitlines()[1:]
raw=(root/'build/takeover/sample.lmt').read_text().splitlines()
sample=[int(r.split()[0]) for r in raw[2::3]]
check(len(sample)==938,'unexpected sample')
lookup={int(s.split()[0]):s for s in all_rows}
anchors=[r for r in sample if r+1 in lookup and lookup[r].split()[1]==lookup[r+1].split()[1]]
with tempfile.TemporaryDirectory() as temp:
    inp=Path(temp)/'pairs.lmt'
    write(log,[x for a in anchors for x in (a,a+1)],inp)
    inp_lines=inp.read_text().splitlines()
    lines=subprocess.check_output([str(exe),str(inp)]).decode().splitlines()
check(lines.pop()=='COMPLETE '+str(2*len(anchors)),'incomplete')
codes=Counter()
pairs=[]
for j,a in enumerate(anchors):
    old,new=[expand(x) for x in lines[2*j:2*j+2]]
    check(old['row']==a and old['plans'][4] and new['row']==a+1,'bad pair')
    codes[new['code']]+=1
    if new['code']:continue
    prefix=[list(map(float,x.split())) for x in inp_lines[6*j+3:6*j+6]]
    check(prefix[-1][2]-prefix[-2][2]==250,'frame spacing')
    # Previous fractional schedule, including the old pulse length. Same 50ms hold
    # and same remaining budgets for both alternatives, reset at the new position.
    # Both schedules use the new speed estimates. No motion before this reset counts.
    prev=(prefix,decode(old['plans'][4],old['n']),[])
    now=(prefix,decode(new['plans'][4],new['n']),[]) if new['plans'][4] else None
    pairs.append((a,prev,now))
rows=[]
for i in range(0,len(pairs),24):
    chunk=pairs[i:i+24]
    jobs=[q for a,prev,now in chunk for q in [prev,now] if q]
    output=iter(nonlinear(jobs,sub=20))
    for a,prev,now in chunk:
        result=dict(previous_line=a,current_line=a+1,cycle=int(prev[0][-1][1]),fresh_available=int(bool(now)))
        for tag,job in [('reused',prev),('fresh',now)]:
            if job is not None:
                travel,radius,sway,acc=next(output)
                # Audit travel independently as the area under the relative
                # velocity ramps. The 50 ms hold precedes the first ramp.
                window,profile,_=job
                c=window[-1]
                speed=max(math.hypot(c[3]-q[3],c[4]-q[4])/(c[2]-q[2]) for q in window[:2])
                area=.05*(1+sum((p+q)*.5 for p,q in zip([1]+profile,profile)))
                check(abs(travel-speed*area)<1e-8,'analytical travel mismatch')
                for k,v in [('travel_mm',travel*1000),('load_bound_mm',radius*1000),('residual_mm',sway*1000),('peak_m_s2',acc),
                            ('over_space',int(travel>.300000001 or radius>.900000001)),
                            ('over_nominal_accel',int(acc>.800000001))]:
                    result[tag+'_'+k]=round(v,6)
        rows.append(result)
with (out/'age.csv').open('w',newline='',encoding='utf8') as f:
    w=csv.DictWriter(f,fieldnames=list(max(rows,key=len)))
    w.writeheader()
    w.writerows(rows)
paired=[r for r in rows if r['fresh_available']]
def summarize(group):
    return dict(n=len(group),reused_over_space=sum(r['reused_over_space'] for r in group),
                reused_over_nominal_accel=sum(r['reused_over_nominal_accel'] for r in group),
                reused_over_trolley=sum(r['reused_travel_mm']>300 for r in group),
                reused_over_radius=sum(r['reused_load_bound_mm']>900 for r in group))
stats=dict(initial=len(sample),different_run_or_end=len(sample)-len(anchors),next_input_codes=dict(codes),
           usable_new_states=summarize(rows),paired=summarize(paired),
           fresh_over_space=sum(r['fresh_over_space'] for r in paired),
           fresh_over_nominal_accel=sum(r['fresh_over_nominal_accel'] for r in paired))
(out/'age.json').write_text(json.dumps(stats,indent=2)+'\n')
print(stats)
print(next((x for x in paired if x['reused_over_space']),None))
