#!/usr/bin/env bash
# Linux host. The exported review input is data only. Each image uses a private directory.
set -eo pipefail
test "$#" -ge 1 || { echo 'usage: bash landing/qnx-build.sh path/to/recording.lmr [probe_line]'; exit 2; }
input=$(realpath -- "$1")
test -f "$input" && test -s "$input" || exit 3
probe=$2
if test -n "$probe"; then [[ "$probe" =~ ^[1-9][0-9]{0,7}$ ]] || exit 4; fi
cd "$(dirname "$0")/.."
source "$HOME/qnx800/qnxsdp-env.sh"
set -u
umask 077
mkdir -p build/review
q++ -Vgcc_ntox86_64 -D_QNX_SOURCE -std=c++17 -O2 -Wall -Wextra -o build/review/lmreview landing/review.cpp
vm=$(mktemp -d "$HOME/lastmove-audit.XXXXXX")
echo "$vm" >build/review/dir
cp -- "$input" "$vm/review.lmr"
cp build/review/lmreview landing/guest.sh "$vm/"
printf '%s\n' "$probe" >"$vm/probe.txt"
sha256sum landing/{review.cpp,review.hpp,qnx-build.sh,guest.sh} >"$vm/hashes.txt"
cd "$vm"
sha256sum lmreview review.lmr probe.txt >>hashes.txt
mkdir -p local/snippets
cat >local/snippets/system_files.audit <<'FILES'
[perms=0555] bin/lmreview=lmreview
[perms=0444] bin/review.lmr=review.lmr
[perms=0444] bin/probe.txt=probe.txt
[perms=0555] bin/guest.sh=guest.sh
FILES
cat >local/snippets/post_start.audit <<'START'
/bin/sh /system/bin/guest.sh >/dev/ser1 2>&1 || echo LM_FAILED >/dev/ser1
START
mkqnximage --type=qemu --arch=x86_64 --cpu=2 --ram=1024M --ssh-ident=none --ip=192.0.2.10 --repos="$vm:$QNX_TARGET"
test -s output/disk-qemu.vmdk
