"""Sweep every source row locally, including stops, alarms and non-descent motion.
No anchor labels or future data. Rows overlap. They are not independent trials."""
from pathlib import Path
import subprocess,sys,statistics as st,json
from collections import Counter
from audit import b,here,root,nonlinear,expand,decode,sha,check
from prefix import write
src=root/'build/review/browser.lmr'
check(src.is_file(),'input missing')
inp=b/'rolling.lmt'
write(src,range(2,31305),inp)
f=inp.read_text().splitlines()
process=subprocess.run([str(Path(sys.argv[1]).resolve()),str(inp)],stdout=subprocess.PIPE,check=True)
lines=process.stdout.decode('ascii').splitlines()
check(lines.pop()=='COMPLETE 31303' and len(lines)==31303,'sweep incomplete')
counts=Counter()
pairs=[];moves=[];nums=[];jobs=[]
def fits(p):return p[2]+.010<=.30+1e-9 and p[3]+.010<=.9+1e-9
for j,line in enumerate(lines):
    opt=expand(line)
    counts[opt['code']]+=1
    if opt['code']:continue
    direct,fixed=opt['plans'][:2]
    chosen=opt['plans'][4]
    strong=min((p for p in [direct,fixed] if fits(p)),key=lambda p:p[4],default=None)
    if not chosen:
        check(not strong,'missed viable option')
        continue
    check(fits(chosen),'bad fit')
    if not strong:continue
    nums.append(j+2)
    pairs.append((strong[4]-chosen[4])*1000)
    moves.append((chosen[2]-strong[2])*1000)
    if (len(nums)-1)%10==0:
        prefix=[list(map(float,s.split())) for s in f[j*3:j*3+3]]
        jobs.append((j+2,(prefix,decode(chosen,opt['n']),[]),(prefix,decode(strong,opt['n']),[])))
write(src,[j[0] for j in jobs],b/'sample.lmt')
def stress(lengths):
    failures=[];diff=[]
    for start in range(0,len(jobs),32):
        chunk=jobs[start:start+32]
        output=nonlinear([p for r,c,d in chunk for p in [c,d]],lengths=lengths)
        for i,(row,_,_) in enumerate(chunk):
            x,y=output[2*i:2*i+2]
            if x[0]>.30 or x[1]>.90:failures.append(row)
            diff.append(1000*(y[2]-x[2]))
    return {'paired':len(diff),'gainMedianMm':round(st.median(diff),3),'lossOverHalfMm':sum(x<-.5 for x in diff),'overBudgetLines':failures}
summary={'inputSHA256':sha(src.read_bytes()),'rows':len(lines),'codes':dict(counts),'paired':len(pairs),'medianEstimatedGainMm':round(st.median(pairs),3),'medianExtraTravelMm':round(st.median(moves),3),'nonlinearEveryTenth':stress([2.7,3.,3.3]),'outsideDesignEveryTenth':stress([2.4,3.6])}
print(json.dumps(summary)[:1700])
path=here/'sweep.json'
if '--keep' in sys.argv:path.write_bytes((json.dumps(summary,indent=1)+'\n').encode())
else:check(json.loads(path.read_text())==json.loads(json.dumps(summary)),'sweep changed')
