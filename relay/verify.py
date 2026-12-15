"""Fast checks without a compiler, a guest, third-party packages or a network."""
import datetime, csv, sys, math, json, hashlib, copy, subprocess, statistics as st
from pathlib import Path
import replay
from proof import table,root,d,b,check
src=root/'build/review'
def audit():
    for task in ['landing/verify.py','relay/proof.py']:
        subprocess.run([sys.executable,'-B',task],cwd=root,check=True)
    snapshots=(src/'browser.lmr').read_text().splitlines()
    check(snapshots.pop(0)=='LMR1 50 50 2 375','header')
    check(len(snapshots)==31303,'recording size')
    with (src/'combined_csv.csv').open(encoding='utf-8-sig',newline='') as f:
        group=None
        for i,row in enumerate(csv.DictReader(f),2):
            t=datetime.datetime.fromisoformat(row['Date'])
            if group!=row['Cycle']:group=row['Cycle'];first=t
            raw=[i,int(group),round((t-first).total_seconds()*1000),
                 *[round(float(row[k+'Position'])*1000,6) for k in ['Bridge','Trolley','Hoist']],
                 *[float(row[k+'RopeAngle']) for k in ['Bridge','Trolley']],int(row['Alarm']),1]
            norm=list(map(float,snapshots[i-2].split()))
            check(len(norm)==10 and all(abs(x-y)<1e-7 for x,y in zip(norm,raw)),f'source line {i}')
        check(i==31304,'CSV length')
    D=json.loads((d/'summary.json').read_text())
    check(hashlib.sha256((src/'browser.lmr').read_bytes()).hexdigest()==D['source'],'normalized SHA-256')
    pairs=table(d/'pairs.csv')
    lines=[int(r['line']) for r in pairs]
    check(len(set(lines))==len(lines)==5945 and lines==sorted(lines),'cohort')
    for group,report in [(pairs,D['all']),([r for r in pairs if int(r['regression'])],D['regression'])]+[([r for r in pairs if int(r['cycle'])==j],v) for j,v in enumerate(D['byCycle'],1)]:
        check(report['n']==len(group),'denominator')
        for k in ['stale_over','reset_decline','reset_over','fixed_decline','fixed_over','veto','guard_decline','guard_over']:
            check(sum(int(r[k]) for r in group)==report[k],k)
        check(sum(int(r['veto']) and not int(r['fixed_decline']) for r in group)==report['extra'],'unnecessary')
    check(not any(int(r['guard_over']) and not int(r['guard_decline']) for r in pairs),'accepted breach')
    controls=table(d/'controls.csv')
    check([r['line'] for r in controls]==[r['line'] for r in pairs if r['current_direct_ok']=='1' and r['fixed_decline']=='0' and r['veto']=='0'],'controls')
    report=json.loads((d/'controls.json').read_text())['all']
    for name in ['direct','plain','clip','local','relay','full']:
        gain=[float(r[name])-float(r['relay']) for r in controls]
        check(abs(st.median(gain)-report[name]['median_gain_vs_control_mm'])<.00011,name+' median')
        check(sum(abs(v)<=.50001 for v in gain)==report[name]['within'],name+' within')
    example=replay.read(d/'example/Cycle8-710.json')
    proof=replay.read(d/'example/receipt.json')
    check(hashlib.sha256((src/'Cycle8_export_dataframe.csv').read_bytes()).hexdigest()==example['sha256'],'cycle digest')
    standalone=(src/'cycle8.lmr').read_text().splitlines()
    for row in proof['rows']:
        check(list(map(float,standalone[row[0]-1].split()))==row,'cycle 8 line '+str(row[0]))
    replay.verify(example,proof)
    for error in ('config','serial','source','drive','angle'):
        x,y=copy.deepcopy(example),copy.deepcopy(proof)
        if error=='config':x['config']['rail']=350
        if error=='serial':y['serial']=y['serial'].replace('LM_RESULT 3 of 3','LM_RESULT 2 of 3')
        if error=='source':y['sha256']='f'*64
        if error=='drive':y['serial']=y['serial'].replace('FB 1 -2 ','FB 1 -1 ')
        if error=='angle':x['samples'][0]['angles']=0
        try:replay.verify(x,y)
        except ValueError:continue
        raise ValueError('accepted modified record '+error)
    print('31,303 normalized rows, 179 trials, 5,945 windows, 3,393 controls, separate 3-run replay and 5 negative tests passed.')
if __name__=='__main__':audit()
