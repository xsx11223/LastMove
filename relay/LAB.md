# Freeze a QNX 8 planner without losing the last checked stop

Learn to bound a synchronous call, deliver a clock pulse to an executor and verify a separate drive's response. Finish with a record that the browser can check against its original inputs. All runs target a disposable QEMU guest. There is no physical device path.

**QNX 8.0 APIs you will use:** `ChannelCreate` (with `_NTO_CHF_FIXED_PRIORITY` and `_NTO_CHF_PRIVATE`), `MsgSend` / `MsgReceive` / `MsgReply`, `TimerTimeout` with `_NTO_TIMEOUT_SEND | _NTO_TIMEOUT_REPLY | TIMER_ABSTIME`, `SIGEV_PULSE_INIT` with `timer_create`, `MsgReceivePulse`, and `SCHED_FIFO` priorities.

**You need:** Python 3.11+ and a Chromium browser for section 1. For sections 2 to 5, a Linux host with KVM, QEMU x86_64 and a QNX SDP 8.0 installation (free through QNX Everywhere for non-commercial use).

## 1. Inspect the evidence without installing anything

Run commands from the repository root. Use Python 3.11+ and a modern Chromium browser.

```sh
python3 -B relay/verify.py
python3 -B relay/replay.py relay/example/Cycle8-710.json --verify relay/example/receipt.json
```

The first command checks 31,303 source rows, 179 protocol outcomes and the separate case. The second prints three decisions at line 710. Expect action 2 and an end speed of zero in all three. Their modeled load bound failed despite the small trolley displacement. A refusal is useful information.

Open `LastMove-Relay.html`. Select **Cycle 8 replay** below the table. The browser compares the file hash, four normalized samples, default settings, response sequence, plan parameters and drive end state. Try a different line and load the same JSON via **Check receipt**. The mismatch should be explicit. These checks find accidental mismatches. They cannot authenticate an unsigned trace.

## 2. Run one case on QNX

The reference host was Linux under WSL2 with KVM available, QEMU x86_64, GCC, Bash, Python 3 and a licensed QNX SDP 8.0 installation including `mkqnximage`. The guest reports `QNX 8.0.0 x86pc`. Use your existing SDK installation. Set `QNX_ENV` to its environment script if it is outside `$HOME/qnx800`. Build in a working copy with LF endings. A private image is generated in a new `$HOME/lm5.*` directory and run in snapshot mode with networking disabled. Keep that directory and the local replay workspace private.

```sh
test -r /dev/kvm && test -w /dev/kvm
command -v qemu-system-x86_64
python3 -B relay/replay.py relay/example/Cycle8-710.json
python3 -B relay/replay.py relay/example/Cycle8-710.json --qnx
```

The first replay command compiles a host scanner and checks the exported calculation. The second makes an isolated working copy, writes only the four numeric rows to the guest input, compiles the same sources with `q++ -Vgcc_ntox86_64 -std=c++17`, and boots. The source recording, notes and contact details are not fed to the guest. Look for `LM_RESULT 3 of 3` and a new path ending in `receipt.json`. Open the matching file and line in the lab and select **Check receipt**. The receipt contains numeric samples and a file digest. Protect it as you would your recording.

For your own CSV, choose **Reset inputs**, keep **Fixed boundary**, scan and export a comparable case. Supply its JSON path in place of the example. The timed runner requires four consecutive line numbers in one group, both angles, alarms clear and the final two intervals equal. Browser comparisons allow variable intervals and edited settings. The timed runner refuses unsupported cases. A guest timing failure is a failed run, even when the same input worked earlier.

## 3. Read a blocked request

Follow [qnx.hpp](qnx.hpp), [live.cpp](live.cpp) and [plant.hpp](plant.hpp). The planner, injector, executor and virtual drive run at FIFO priorities 10, 15, 16 and 17 respectively. Each trial forks its own planner, injector and drive. The executor stores a 32-byte reply in its own address space. It verifies session, sequence, row and shape bounds, then recomputes the primary score. The protocol transmits timing choices and tags. A sender cannot assign itself a passing score.

The renewal deadline is measured from the new observation. The following excerpt shows the essential call sequence. The actual helper also handles errors.

```cpp
NS limit = epoch + 35 * ms;
TimerTimeout(CLOCK_MONOTONIC,
    _NTO_TIMEOUT_SEND | _NTO_TIMEOUT_REPLY | TIMER_ABSTIME,
    nullptr, &limit, nullptr);
int rc = MsgSend(co, &q, sizeof q, &out, sizeof out);
```

A send may block before the server receives it. A reply wait can continue after receipt. Both states use the same absolute limit. The injector observes receipt via a separate pipe, then suspends or terminates that planner during the renewal. This harness exercises reply blocking. It does not claim a separate send-blocking experiment. [QNX TimerTimeout documentation](https://www.qnx.com/developers/docs/8.0/com.qnx.doc.neutrino.lib_ref/topic/t/timertimeout.html)

Find `RUN 2 2698` in [audit.txt](audit.txt). The planner was suspended. The guest returned code 260 and the decision completed at 35.955 ms. A 35 ms blocking deadline is distinct from the time the executor runs again. Run 4 terminates a planner instead. Its cached proposal came from line 603 and its new measurement from 604. Signal 9 alone is insufficient evidence of a fault because a suspended or unused child is also reaped during cleanup. Check fault, stop observation, rc, cache and row together.

## 4. See the drive move

A private channel receives a `SIGEV_PULSE` event for successive absolute 50 ms ticks. The executor requests a non-increasing speed fraction. The drive integrates elapsed guest time in steps of at most 2.5 ms. Every reply returns a timestamp, speed, position, peak radius and angles. If an update goes missing for 75 ms, the drive latches a brake. Inspect run 8. The first tracking update is intentionally skipped. Expect latch 2. Latch 1 marks an explicit brake and 3 marks an invalid reference. An instantaneous trolley stopping-distance check can also request braking.

The virtual drive starts at the selected handoff. Before that point the motion comes from the recorded samples. The experiment exercises one renewal per trial, without automatic planner restart. It requires a valid initial cache. It does not provide a fallback for every possible process failure. A guest run with a broken drive or overdue initial proposal can fail the harness.

## 5. Repeat the full suite

```sh
bash relay/qnx.sh
python3 -B relay/boot.py
python3 -B relay/proof.py --capture
```

The 179 cases take several minutes. Expect `LM_RESULT 179 of 179` followed by two scan summaries and `DIGEST 9fdd773e6b8658c6`. That digest covers quantized decisions. It is a regression check, not a cryptographic signature. If it changes, compare the same log on the host before interpreting timing. `boot.py` keeps a separate directory on each run. `proof.py --capture` writes derived tables under `build/relay` and preserves the published reference. Guest PIDs and timing will vary. If KVM is unavailable, use the supplied transcript and host route. Do not relabel host timings as guest measurements.

Read the CSV header in [trials.csv](trials.csv) for the positional RUN fields. Policies 0, 1 and 2 are reset, fixed and fixed with a wait veto. Faults 0–5 are healthy, freeze, kill, stale row, malformed spacing and a missed drive update. Early intervention bypasses renewal and therefore fault injection. Times from commit through worst are nanoseconds. Distances use metres except total_mm. The first 12 trials include detailed feedback. Each FB row contains trial ID, command index, elapsed nanoseconds, speed, displacement, running peak load radius, two angles and latch. Index −1 arms the drive and −2 closes it.

Open [scope.html](scope.html) and select [audit.txt](audit.txt) for a console view. The optional `node relay/record.cjs` watches the new serial file while `boot.py` is running. It records only the first 12 trials in a headless browser. It requires Playwright with Chromium and its video encoder.

## 6. Audit the physics separately

Use a C++17 compiler, Python and NumPy. These commands generate the full host CSV, repeat the nonlinear integration and reconstruct the stronger controls. The original data is already included.

```sh
mkdir -p build/relay
g++ -O2 -std=c++17 relay/sweep.cpp -o build/relay/sweep
g++ -O2 -std=c++17 relay/controls.cpp -o build/relay/controls
python3 -B relay/study.py build/relay/sweep
python3 -B relay/controls.py build/relay/controls
python3 -B relay/verify.py
```

To regenerate the older selection, build `takeover/batch.cpp` with the same flags and pass that executable to `python3 -B takeover/stress.py build/relay/batch`. Then run `python3 -B relay/age.py . build/relay/batch build/relay/old` and compare the resulting CSV with [age.csv](age.csv).

**Forecast.** Let v be the larger norm of the last-interval and two-interval velocities. The previous interval h predicts the next one. With assumed growth a, u = v + ah and n = ceil(u / 0.04). Waiting plus a direct ramp needs

```text
v h + 0.5 a h² + 0.05 u (1 + n/2) metres
```

The final term includes one 50 ms hold. The 0.04 m/s decrement is 0.8 m/s² times 0.05 s. If this estimate plus 10 mm exceeds the rail radius, execute the previous checked choice. The wait-limit display uses bisection capped at one second. No later measurement enters this test. A pass covers only the forecasted trolley displacement.

**Handoff.** At the new reading, subtract the measured horizontal displacement from both radii. This radial debit is conservative for direction. It does not reconstruct the path between samples. The planner ranks a direct ramp and 50 spacings for each of three splits. The executor derives the current width, clips previous preferred spacings to available trolley room and tests shorter spacings together with direct braking. The ranker minimizes the worst terminal swing bound, preferring shorter stops within 0.5 mm. See [relay.hpp](relay.hpp) and [branch.hpp](../takeover/branch.hpp).

**Model.** The decision code evaluates the small-angle solution on the tick grid, holds the nominal cable length constant per trajectory and tests 90%, 100% and 110% lengths. It evaluates two velocity and rate estimates and four angle sign choices. It reserves 10 mm in each radius. The independent Python reconstruction uses two nonlinear planar pendulums, velocity Verlet with 5 ms substeps and an energy bound for remaining swing. It is an implementation cross-check on shared assumptions, without independent hardware ground truth.

**CSV conventions.** Action 0 retimes, 1 uses a direct ramp, 2 declines and models fallback braking, 3 means the next state is unavailable and 4 means no prior plan. Reasons 0–10 are OK, history, alarm, unknown alarm, missing angles, near still, repeated position, unstable estimate, model range, space and invalid setup. For an early decision the fourth observation in a browser export is a retrospective comparison. Only the first three rows drove the veto.

## 7. Rebuild the offline page

Use Zig 0.14.1, Python, Node and Playwright Chromium. The scripts accept an explicit path to Zig. Set `LM_PLAYWRIGHT` or `LM_CHROME` if using a local Playwright module or browser path outside the defaults.

```sh
python3 -B landing/compile.py
python3 -B landing/build.py
python3 -B relay/compile.py
python3 -B relay/build.py
node relay/check.cjs
node relay/export-example.cjs
```

The checks run offline, compare 118 native rows, load a separate Cycle 8 file, scan the full log, exercise English and Chinese, reject edited receipts and invalid observations, and check desktop and mobile layouts. The browser calculates its own alternatives. Only explicitly labeled QNX results come from the guest.
