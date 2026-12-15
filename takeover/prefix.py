"""Take only the three most recent rows through a nominated source line.
Event start labels are retrospective. They do not enter the numerical decision."""
from pathlib import Path
import csv,sys
base=Path(__file__).resolve().parent.parent
b=base/'build/takeover'
b.mkdir(parents=True,exist_ok=True)
def write(log,anchors,out):
    rows=log.read_text().splitlines()
    gap=float(rows.pop(0).split()[4])
    index={int(line.split()[0]):i for i,line in enumerate(rows)}
    traces=[]
    for anchor in anchors:
        j=index[anchor]
        seg=rows[max(0,j-2):j+1]
        ok=len(seg)==3 and all(v.split()[1]==seg[-1].split()[1] for v in seg)
        if not ok or any(float(y.split()[2])-float(x.split()[2])>gap for x,y in zip(seg,seg[1:])):
            seg=['0 0 0 0 0 0 0 0 -1 0']*2+[seg[-1]]
        traces.extend(seg)
    out.write_bytes(('\n'.join(traces)+'\n').encode())
if __name__=='__main__':
    r=base/'build/review'
    with (r/'all.csv').open(encoding='utf-8-sig') as f:
        anchors=[int(line[3]) for line in list(csv.reader(f))[1:]]
    write(r/'browser.lmr',anchors,b/'cases.lmt')
    print(len(anchors),'prefixes')
