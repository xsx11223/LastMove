"""Check the guest transcript against the original public CSV using standard Python.
The independent scan is deliberately phrased as an offline sliding window, not the ring buffer.
"""
from pathlib import Path
import datetime,csv,hashlib,math,sys,json
here=Path(__file__).resolve().parent
b=here.parent/'build/review'
def require(c,why):
    if not c:raise ValueError(why)
def sha(buf):return hashlib.sha256(buf).hexdigest()
def reference(csv_path):
    rows=[];offset=0
    with csv_path.open(encoding='utf-8-sig',newline='') as inp:
        for i,x in enumerate(csv.DictReader(inp),2):
            t=datetime.datetime.fromisoformat(x['Date'])
            if not rows or rows[-1][1]!=int(x['Cycle']):start=t
            xy=[float(x[s+'Position'])*1000 for s in ('Bridge','Trolley','Hoist')]
            swing=math.degrees(math.hypot(*[float(x[s+'RopeAngle']) for s in ('Bridge','Trolley')]))
            rows.append((i,int(x['Cycle']),round((t-start).total_seconds()*1000),*xy,swing,int(x['Alarm'])))
    records=[];locked=False
    for j,row in enumerate(rows):
        if j==0 or rows[j-1][1]!=row[1]:
            offset=j;locked=False
        else:require(row[2]-rows[j-1][2]==250,'expected 4 Hz')
        if locked:
            low=min(low,row[5])
            if last-low>=2:
                last=low;q=j
            if row[5]-low>=50-1e-7:offset=j
            elif j-q>=8:offset=q
            else:continue
            locked=False
        anchor=max(range(max(offset,j-12),j+1),key=lambda z:(rows[z][5],z))
        top=rows[anchor];drop=top[5]-row[5]
        if drop<50-1e-7:continue
        locked=True;last=low=row[5];q=j
        left=max(0,anchor-4)
        require(rows[left][1]==row[1],'public history too short')
        distances=[(math.hypot(v[3]-top[3],v[4]-top[4]),v[0]) for v in rows[anchor:j+1]]
        far=max(distances,key=lambda x:x[0])
        peak=max(rows[left:anchor+1],key=lambda v:v[6])
        alarm=next((v[0] for v in rows[left:j+1] if v[7]),0)
        flags=int(far[0]>=50-1e-7)+2*int(peak[6]>=2)+4*int(bool(alarm))+64*int(peak[6]>=2>top[6])
        records.append([rows[left][0],top[0],row[0],far[1],peak[0],far[0],drop,peak[6],top[6],flags,row[2]-top[2],alarm])
    return records
def main():
    if '--capture' in sys.argv:
        folder=b/(b/'current').read_text().strip()
        trace=(folder/'audit.txt').read_text()
        capture=dict(transcript=trace.splitlines(),build=(folder/'hashes.txt').read_text().splitlines(),csv=sha((b/'combined_csv.csv').read_bytes()),serial=sha((folder/'serial.log').read_bytes()))
    else:capture=json.loads((here/'record.json').read_text())
    for line in capture['build']:
        digest,p=line.split()
        if p.startswith('landing/'):
            require(sha((here.parent/p).read_bytes().replace(b'\r\n',b'\n'))==digest,'changed source '+p)
        elif p=='review.lmr' and (b/'aalto.lmr').exists():
            require(sha((b/'aalto.lmr').read_bytes())==digest,'normalised recording changed')
    lines=capture['transcript'];normal=lines[:lines.index('LMR_INJECT')];interrupt=lines[len(normal)+1:]
    require(normal[-1]=='LMR_DONE 31303 99 8 0','unexpected QNX result')
    qnx=[s.split() for s in lines if s.startswith('LMR_QNX ')]
    require(len(qnx)==2 and all(q[1].startswith('8.') and q[3]!=q[4] for q in qnx),'guest or PID')
    tag,source,sig,timeout,held=interrupt[-1].split()
    require(tag=='LMR_STALE' and sig=='9' and source=='30347' and int(timeout)>=750000000 and held=='0','watchdog')
    kept=[s.split()[1:] for s in interrupt if s.startswith('LMR_KEEP ')]
    require([int(a[0]) for a in kept]==list(range(30343,30348)),'retained frames')
    events=lambda ll:[list(map(float,s.split()[1:])) for s in ll if s.startswith('LMR_EVENT ')]
    a=events(normal)
    require(len(a)==99 and events(interrupt)==a[:93],'incomplete run must not confirm event 94')
    require(sum(bool(int(v[9])&64) for v in a)==23,'window discrepancy')
    require(sum(bool(int(v[9])&1) for v in a)==56,'lateral discrepancy')
    print('QNX 8 results verified. 99 segments, 23 lookback flags. 5 frames retained at source loss.')
    if (b/'combined_csv.csv').exists():
        require(sha((b/'combined_csv.csv').read_bytes())==capture['csv'],'input hash')
        expected=reference(b/'combined_csv.csv')
        require(len(expected)==len(a),'event counts')
        for j,(v,w) in enumerate(zip(expected,a)):
            require(len(v)==len(w) and all(abs(x-y)<.000001 for x,y in zip(v,w)),f'event {j+1}')
        print('All 12 fields in all 99 events agree with an independent scan of the 31,303-row recording.')
        split=b/'Cycle8_export_dataframe.csv'
        if split.exists():
            hashes=json.loads((here/'recordings.json').read_text())
            require(sha(split.read_bytes())==hashes[7],'cycle 8 input')
            file=(here/'Cycle8.lmq').read_text().splitlines()
            require(file[0].startswith('LMQ1 ') and file[1].startswith('QNX 8.') and
                    file[-1]=='LMR_DONE 4162 18 1 0','cycle 8 result')
            if (b/'cycle8.lmr').exists():
                require(sha((b/'cycle8.lmr').read_bytes())==file[0].split()[1],'browser export')
            observed=events(file)
            wanted=reference(split)
            require(len(observed)==len(wanted)==18,'cycle 8 event count')
            for i,(v,w) in enumerate(zip(wanted,observed),1):
                require(len(w)==12 and all(abs(x-y)<.000001 for x,y in zip(v,w)),f'cycle 8 event {i}')
            print('Cycle 8 standalone recording independently matched all 18 segments.')
        if (b/'aalto.lmr').exists():
            inp=(b/'aalto.lmr').read_text().splitlines()
            for fields in kept:
                actual=inp[int(fields[0])-1].split()
                require(len(fields)==len(actual) and all(abs(float(u)-float(v))<1e-8 for u,v in zip(fields,actual)),'last frames')
    if '--capture' in sys.argv and '--keep' in sys.argv:
        (here/'record.json').write_bytes((json.dumps(capture,indent=1)+'\n').encode())
if __name__=='__main__':main()
