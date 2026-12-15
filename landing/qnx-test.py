"""Boot our isolated throwaway disk and read only the guest's framed serial output."""
from pathlib import Path
from receipt import receipt
import subprocess
import hashlib
import sys
import time

ROOT = Path(__file__).resolve().parents[1]
BUILD = ROOT / 'build' / 'review'
kind = 'audit'
VM = Path((BUILD / 'dir').read_text().strip()).resolve()
if VM.parent != Path.home() or not VM.name.startswith("lastmove-audit."):
    raise SystemExit("Expected a private audit directory")
DISK = VM / 'output/disk-qemu.vmdk'
def collect(dest):
    raw = dest/'serial.log'
    cmd = ['qemu-system-x86_64', '-accel','kvm', '-cpu','host','-smp','2','-m','1024',
           '-display','none','-monitor','none','-nic','none','-no-reboot',
           '-serial','file:'+str(raw),'-snapshot','-drive','file='+str(DISK)+',format=vmdk,if=ide',
           '-object','rng-random,filename=/dev/urandom,id=rng0','-device','virtio-rng-pci,rng=rng0']
    print('Booting isolated QNX guest. No network interface.', flush=True)
    with subprocess.Popen(cmd, cwd=VM, stdin=subprocess.DEVNULL) as guest:
        deadline = time.monotonic()+220
        try:
            with raw.open('ab'):
                pass
            with raw.open('rb') as f:
                buf=b''
                while guest.poll() is None and time.monotonic() < deadline:
                    chunk=f.read(131072)
                    if not chunk:
                        time.sleep(.05)
                        continue
                    buf+=chunk
                    while b'\n' in buf:
                        line,buf=buf.split(b'\n',1)
                        line=line.strip()
                        if line.startswith((b'LM_',b'LMR_QNX',b'LMR_DONE',b'LMR_STALE',b'QNX ')):
                            print(line[:140].decode('ascii','replace'),flush=True)
                        if line==b'LM_FINISHED':
                            return
                        if line==b'LM_FAILED':
                            raise SystemExit('Guest reported failure. Review serial.log')
            raise SystemExit('Guest timed out or stopped before LM_FINISHED')
        finally:
            if guest.poll() is None:
                guest.terminate()
                guest.wait(timeout=15)


if __name__=='__main__':
    import datetime
    dest=BUILD/('qnx-'+datetime.datetime.now().strftime('%Y%m%d-%H%M%S-%f'))
    dest.mkdir()
    (dest/'hashes.txt').write_bytes((VM/'hashes.txt').read_bytes())
    for line in (dest/'hashes.txt').read_text().splitlines():
        digest,path=line.split()
        if hashlib.sha256(((ROOT if '/' in path else VM)/path).read_bytes()).hexdigest()!=digest:
            raise SystemExit('Rebuild the image. Changed input '+path)
    collect(dest)
    txt=(dest/'serial.log').read_bytes().decode('ascii','replace').replace('\r','')
    trace=txt.split('LMR_BEGIN\n',1)[1].split('LM_FINISHED',1)[0]
    if trace.count('LMR_DONE ')!=1 or 'LMR_ERROR' in trace:raise SystemExit('Incomplete')
    (dest/'audit.txt').write_bytes(trace.encode('ascii'))
    print('Compare in the offline review tool:',receipt(dest).relative_to(ROOT))
    (BUILD/'current').write_text(dest.name)
    print('Audit under',dest.relative_to(ROOT))
