"""Package a successful serial transcript for a comparison in the offline tool."""
from pathlib import Path
import hashlib, re, math, sys

def receipt(folder):
    inputs=dict(line.split()[::-1] for line in (folder/'hashes.txt').read_text().splitlines())
    rows=(folder/'audit.txt').read_text(encoding='ascii').splitlines()
    if 'LMR_INJECT' in rows:
        rows=rows[:rows.index('LMR_INJECT')]
    if (len(rows)<3 or not re.fullmatch(r'QNX 8\.[0-9.]+ \S+',rows[0]) or
        not re.fullmatch(r'LMR_QNX 8\.[0-9.]+ \S+ \d+ \d+ 0',rows[1]) or
        rows[1].split()[3]==rows[1].split()[4] or
        not re.fullmatch(r'LMR_DONE \d+ \d+ \d+ \d+',rows[-1]) or
        int(rows[-1].split()[2])!=len(rows)-3):
        raise ValueError('Interrupted or corrupt QNX capture')
    for event in rows[2:-1]:
        vals=event.split()
        if len(vals)!=13 or vals[0]!='LMR_EVENT' or not all(math.isfinite(float(x)) for x in vals[1:]):
            raise ValueError('Corrupt event in serial output')
    header='LMQ1 '+inputs['review.lmr']+' '+hashlib.sha256((folder/'serial.log').read_bytes()).hexdigest()
    dest=folder/'result.lmq'
    dest.write_bytes(('\n'.join([header]+rows)+'\n').encode('ascii'))
    return dest

if __name__=='__main__':
    print(receipt(Path(sys.argv[1])))
