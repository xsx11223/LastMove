#!/bin/sh
set -e
cd /system/bin
echo LM_BEGIN
uname -srm
./handoff capture.lmr trials
./scan capture.lmr --summary
echo LM_FINISHED
sleep 2
