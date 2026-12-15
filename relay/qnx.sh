#!/usr/bin/env bash
# Build an isolated guest with only the approved replay records.
set -eo pipefail
cd "$(dirname "$0")/.."
source "${QNX_ENV:-$HOME/qnx800/qnxsdp-env.sh}"
set -u
umask 077
b=build/relay
mkdir -p "$b"
for f in live sweep; do
  q++ -Vgcc_ntox86_64 -std=c++17 -O2 -D_QNX_SOURCE -Wall -Wextra "relay/$f.cpp" -o "$b/$f"
done
vm=$(mktemp -d "$HOME/lm5.XXXXXX")
echo "$vm" >"$b/dir"
cp "$b/live" "$vm/handoff"
cp "$b/sweep" "$vm/scan"
cp build/review/browser.lmr "$vm/capture.lmr"
cp "${1:-relay/trials.txt}" "$vm/trials"
cp relay/guest.sh "$vm/"
sha256sum landing/review.hpp takeover/branch.hpp relay/{relay.hpp,scan.hpp,live.cpp,plant.hpp,qnx.hpp,sweep.cpp,guest.sh,qnx.sh} >"$vm/hashes.txt"
cd "$vm"
sha256sum handoff scan capture.lmr trials >>hashes.txt
mkdir -p local/snippets
cat >local/snippets/system_files.renew <<'FILES'
[perms=0555] bin/handoff=handoff
[perms=0555] bin/scan=scan
[perms=0444] bin/capture.lmr=capture.lmr
[perms=0444] bin/trials=trials
[perms=0555] bin/guest.sh=guest.sh
FILES
cat >local/snippets/post_start.renew <<'START'
/bin/sh /system/bin/guest.sh >/dev/ser1 2>&1 || echo LM_FAILED >/dev/ser1
START
mkqnximage --type=qemu --arch=x86_64 --cpu=2 --ram=1024M --ssh-ident=none --ip=192.0.2.10 --repos="$vm:$QNX_TARGET"
test -s output/disk-qemu.vmdk
