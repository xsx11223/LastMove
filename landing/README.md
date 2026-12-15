# Last Move · Hoist review

Open **LastMove-Review.html** in a recent Edge or Chrome browser and select English (or append `#en`). The page works offline. It reads a log, identifies lowering segments, shows the exact source lines and exports a review sheet. No cloud service, device commands or production safety function. The original Last Move motion experiments are separate.

## A one-minute check

1. Select #094 and jump to the peak, then the start. Source line 30340 recorded 8.15° in the two-axis angle norm. One second later line 30344 measured 1.71°. By line 30349 the reported height had fallen by 51 mm and the bridge/trolley position had moved by 366 mm. Whether that movement was planned requires a job record.
2. Type a note, set the review status and export the sheet before moving on. Save a `.lma` before closing or changing rules. It contains the original log and notes. Reopen it via Import log. There is no background autosave.
3. Import `build/review/Cycle8_export_dataframe.csv` independently. Confirm metres, radians, date/time, positive Z up. The 4,162 rows give 18 segments. Select Local WASM → Compare output and choose `landing/Cycle8.lmq`. The same interval is now #013, lines 3199–3208. This is a split from the same experiment.
4. Try another log. Provide timestamp, X, Y and height or payout in contiguous chronological groups. Two angle channels, a binary alarm and group are optional. Paste cells with headers or use CSV/TSV. Inputs are limited to 32 MiB, 150,000 rows and 1,024 samples in any inclusive four-second window. Time resolution is 1 ms. An absent angle pair or alarm remains unknown. No interpolation across gaps.

## Method and limits

The last sampled maximum in a trailing 3 s window anchors a drop. The first sample at least 50 mm below it confirms a segment. Rearm after a rise by that amount or 2 s without a further 2 mm low. Changing groups or exceeding the gap limit resets the history. The suggested gap is 1.5 times the median sample interval, clamped to 5–5000 ms, 375 ms for this recording.

- Flag a maximum horizontal displacement of at least 50 mm from the anchor through confirmation.
- Compute the Euclidean norm of the two rope angles in degrees in the preceding second including the anchor. Flag a sampled peak at or above 2°. A separate flag records an anchor below the cut while the peak meets it.
- Check the alarm bit from the first lookback sample through confirmation. A bit cannot identify an alarm type. Short history, missing angles and unknown alarms are reported separately.

These are configurable search filters. Events may merge or split movements. Counts are neither labeled jobs nor incident rates. The angle norm is a feature of the logged channels and gives no load clearance guarantee. The test covers one instrumented crane. There is no live connection, actuator, independent site validation or field safety approval.

## Reproduce

Run commands from the directory containing `LastMove-Review.html`. The source bundle includes just the required public inputs in `build/review`. A fresh checkout can prepare them with `python3 landing/prepare.py --fetch` (pinned archive digest, no account). Use Python 3.11+, C++17 and Zig 0.14.1. The packaged HTML does not require these tools.

```sh
python3 landing/verify.py
python3 landing/compile.py /path/to/zig
python3 landing/build.py
g++ -std=c++17 -O2 -Wall -Wextra landing/review.cpp -o build/review/lmreview-host
build/review/lmreview-host build/review/aalto.lmr
node landing/check.cjs --all
```

The browser checks use Playwright Core and Chromium. Set LM_PLAYWRIGHT to the module path and LM_CHROME to a local Chromium executable if needed. They open a file URL without a server. An independent Python scan checks all 12 result fields in the full recording and in the standalone eighth recording. With no CSV present the verifier checks only the stored transcript and source hashes. A run with the full inputs must print both independent matches.

### QNX 8

On a licensed Linux build host with SDP 8 under `$HOME/qnx800`, mkqnximage, QEMU x86_64 and KVM, run these commands in order. Each build creates a private disk. Use a single build at a time. Review files may be sensitive and remain in the private build and capture directories.

```sh
bash landing/qnx-build.sh build/review/aalto.lmr 30347
python3 -B landing/qnx-test.py
python3 -B landing/verify.py --capture

# Repeat with the browser's export from any log and no fault probe.
bash landing/qnx-build.sh build/review/cycle8.lmr
python3 -B landing/qnx-test.py
```

Or run `q++ -Vgcc_ntox86_64 -D_QNX_SOURCE -std=c++17 -O2 landing/review.cpp -o lmreview` and deploy that binary and an exported LMR to your own QNX 8 x86_64 test guest. Execute `./lmreview recording.lmr`. Never distribute the SDP, guest image or license material with the project.

The reader child streams frames via MsgSend. The reviewer uses a dedicated channel, MsgReceive, sender/size checks, MsgReply and a CLOCK_MONOTONIC absolute TimerTimeout. A separate fault probe kills only the reader after acknowledging line 30347. The surviving process detects silence, retains the last five samples, clears the pending history and exits with code 20. This leaves 93 confirmed events. It does not infer completion of #094. The 750 ms receive timeout is wall time during file replay. The motion intervals come from source timestamps. Neither is a measured real-world stopping time.

`qnx-test.py` prints the path of `result.lmq`. Drop it on the page with the corresponding log open. The comparison checks SHA-256 of the exact browser LMR export, row/block counters and 12 fields per event. Nonintegral measurements allow 0.000001 tolerance. LMQ is an unsigned comparison file. The test probe is excluded from it. `record.json` archives the full run plus the fault test. `Cycle8.lmq` was produced by a separate QNX run on the browser export. Python's `aalto.lmr` and the browser's full export format numeric text differently, so compare a browser export with its own receipt.

**LMR1** contains drop mm, travel mm, angle degrees and gap ms. Each subsequent row holds source line, block, ms, X/Y/Z mm, bridge and trolley radians, alarm (-1 unknown) and angle-pair availability. **LMR_EVENT** lists first lookback line, start, confirmation, furthest XY line, peak-angle line, XY mm, drop mm, peak degrees, anchor degrees, flags, elapsed ms and first alarm line. Bits 1/2/4/8/16/32/64 denote travel, swing, alarm, short history, missing angles, unknown alarm and missed peak.

## Attribution

Riku Ala-Laurinaho and Tuomas Keski-Heikkilä, Aalto University (2022), [Driving Smart Crane with Various Loads](https://research.aalto.fi/en/datasets/driving-smart-crane-with-various-loads/). [Zenodo archive](https://doi.org/10.5281/zenodo.6907569) under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). [Channel definitions](https://aaltodoc.aalto.fi/bitstream/handle/123456789/109783/master_Keski-Heikkil%C3%A4_Tuomas_2021.pdf?isAllowed=y&sequence=1#page=49). Original OPC UA CSV bytes are unchanged. The seventh split file has a normalized filename. Load and anti-sway settings follow the supplied cycle notes. Source timestamps show year 2103 and do not establish the operation year. Last Move adds normalization, segments, charts and flags. The dataset license applies to the data. No SDK or guest disk is included.
