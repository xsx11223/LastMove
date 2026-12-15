#!/bin/sh
set -e
cd /system/bin
echo LMR_BEGIN
uname -srm
./lmreview review.lmr
read trigger <probe.txt
if test -n "$trigger"; then
    echo LMR_INJECT
    rc=0
    ./lmreview review.lmr --probe "$trigger" || rc=$?
    test "$rc" = 20
fi
echo LM_FINISHED
# The startup console also owns ser1. Let the driver flush this last record
# before the boot script continues and writes its banner on the same port.
sleep 2
