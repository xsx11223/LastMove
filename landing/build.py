"""Assemble the offline lab from the audited CSV, WASM, original assets and transcript."""
from pathlib import Path
import base64,gzip,hashlib,json
here=Path(__file__).resolve().parent
b=here.parent/'build/review'
proof=json.loads((here/'record.json').read_text())
runs=json.loads((here/'recordings.json').read_text())
for i,digest in enumerate(runs,1):
    if hashlib.sha256((b/f'Cycle{i}_export_dataframe.csv').read_bytes()).hexdigest()!=digest:
        raise ValueError('Public recording mismatch for cycle '+str(i))
raw=(b/'combined_csv.csv').read_bytes()
if hashlib.sha256(raw).hexdigest()!=proof['csv']:raise ValueError('Public CSV mismatch')
def enc(blob):return base64.b64encode(blob).decode('ascii')
text=(here/'index.html').read_text(encoding='utf8')
text=text.replace('@@RUNS@@',json.dumps(runs))
for tag,name in [('CSS','desk.css'),('MODEL','reader.js'),('APP','desk.js'),('EXPORT','export.js')]:
    text=text.replace('@@'+tag+'@@',(here/name).read_text(encoding='utf8'))
text=text.replace('@@WASM@@',enc((b/'review.wasm').read_bytes())).replace('@@DATA@@',enc(gzip.compress(raw,compresslevel=7,mtime=0))).replace('@@RECORD@@',json.dumps(proof,separators=(',',':')))
if '@@' in text:raise ValueError('Missing template block')
dest=here.parent/'LastMove-Review.html'
dest.write_bytes(text.encode('utf8'))
print(dest.name,dest.stat().st_size,hashlib.sha256(dest.read_bytes()).hexdigest())
