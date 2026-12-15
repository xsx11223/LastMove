"""Matched nonlinear ablation. Oracle has access to a fresh 151-shape solve."""
from study import inputs, csvread, span, job, replays, write, check, source, d, b
from pathlib import Path
import statistics, sys, subprocess, json
def main():
    with (b/'alternatives.csv').open('wb') as out:
        subprocess.run([str(Path(sys.argv[1]).resolve()),str(source.relative_to(d.parent))],cwd=d.parent,check=True,stdout=out)
    F=inputs()
    pairs={int(r['line']):r for r in csvread(d/'pairs.csv') if r['current_direct_ok']=='1' and r['fixed_decline']=='0' and r['veto']=='0'}
    rows=csvread(b/'alternatives.csv')
    check([int(r['line']) for r in rows]==list(pairs),'paired cohort')
    keys='plain clip local relay full'.split()
    jobs={}
    for r in rows:
        k=int(r['line']);pref,v,n=span(F,k)
        check(n==int(r['n']),'ramp')
        for name in keys:
            g,e=int(r[name+'_gap']),int(r[name+'_share'])
            key=(k,g,e)
            r[name]=key
            if key not in jobs:jobs[key]=job(pref,n,g,e)
    print(len(rows),'paired windows',len(jobs),'different trajectories',flush=True)
    perf=dict(zip(jobs,replays(list(jobs.values()))))
    result=[]
    for r in rows:
        k=int(r['line']);a=pairs[k];used=float(a['advance_mm'])
        obj=dict(line=k,run=int(r['run']),half_fits=int(r['half']),checks=int(r['checks']),direct=float(a['fixed_direct_sway_mm']))
        for name in keys:
            x,y,z,acc=perf[r[name]]
            obj[name]=round(z*1000,4)
            obj[name+'_travel']=round(used+x*1000,4)
            obj[name+'_over']=int(x*1000+used>300.0001 or y*1000+used>900.0001)
        check(abs(obj['relay']-float(a['fixed_sway_mm']))<.001,'sway')
        result.append(obj)
    def describe(items):
        med=lambda vals:round(statistics.median(vals),4)
        out=dict(n=len(items),half_fits=sum(i['half_fits'] for i in items))
        for name in ['direct']+keys:
            gains=[r[name]-r['relay'] for r in items]
            out[name]=dict(median_sway_mm=med(r[name] for r in items),median_gain_vs_control_mm=med(gains),
                better=sum(x>.50001 for x in gains),worse=sum(x<-.50001 for x in gains),within=sum(abs(x)<=.50001 for x in gains))
            if name!='direct':out[name].update(over=sum(r[name+'_over'] for r in items),median_travel_mm=med(r[name+'_travel'] for r in items))
        return out
    summary={'all':describe(result),'tonne':describe([i for i in result if i['run'] in (7,8)])}
    write(result,b/'controls.csv')
    (b/'controls.json').write_text(json.dumps(summary,indent=2)+'\n')
    print(summary,flush=True)
    if (d/'controls.json').exists():check(json.loads((d/'controls.json').read_text())==summary,'control results changed')
if __name__=='__main__':main()
