"""Prepare the public Aalto recording. Only run --fetch for a fresh build."""
from pathlib import Path
import csv,io,zipfile,sys,datetime,hashlib,urllib.request
here=Path(__file__).resolve().parent
b=here.parent/'build/review'
b.mkdir(parents=True,exist_ok=True)
source=here.parent/'build/datasets/crane.zip'
url='https://zenodo.org/records/6907569/files/crane_dataset.zip?download=1'
digest='78269ff76e330910ed1789a20874bfccfcbbe26b38aac3d4f0bad37187d88952'
def main():
    if '--fetch' in sys.argv and not source.exists():
        with urllib.request.urlopen(url,timeout=120) as stream:
            buf=stream.read(8_000_000)
        if hashlib.sha256(buf).hexdigest()!=digest:raise ValueError('Archive hash mismatch')
        source.parent.mkdir(parents=True,exist_ok=True)
        with source.open('xb') as f:f.write(buf)
    if hashlib.sha256(source.read_bytes()).hexdigest()!=digest:raise ValueError('Changed source')
    with zipfile.ZipFile(source) as z:
        raw=z.read('combined_csv.csv')
        (b/'LICENCE.txt').write_bytes(z.read('LICENCE.txt'))
        (b/'cycle_parameters.txt').write_bytes(z.read('Raw data/cycle_parameters.txt.txt'))
        # The seventh recording is the only one without the CycleN_ prefix.
        for n in range(1,9):
            name=f'Cycle{n}_export_dataframe.csv'
            member='export_dataframe.csv' if n==7 else name
            (b/name).write_bytes(z.read(f'Raw data/Cycle{n}/'+member))
    (b/'combined_csv.csv').write_bytes(raw)
    rd=csv.DictReader(io.StringIO(raw.decode('utf-8-sig')))
    series=None;run=0
    with (b/'aalto.lmr').open('w',encoding='ascii',newline='\n') as f:
        f.write('LMR1 50 50 2 375\n')
        for i,r in enumerate(rd,2):
            now=datetime.datetime.fromisoformat(r['Date'])
            if r['Cycle']!=series:
                series=r['Cycle'];run+=1;origin=now
            ms=round((now-origin).total_seconds()*1000)
            x,y,z=[float(r[n+'Position'])*1000 for n in ['Bridge','Trolley','Hoist']]
            ab,at=[r[n+'RopeAngle'] for n in ['Bridge','Trolley']]
            f.write(f"{i} {run} {ms} {x:.6f} {y:.6f} {z:.6f} {ab} {at} {r['Alarm']} 1\n")
    print('CSV sha256',hashlib.sha256(raw).hexdigest(),i-1,'records,',run,'cycles')
if __name__=='__main__':main()
