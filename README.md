# Last Move

**When a crane's planner stops replying, can the trolley afford to wait one more sample?**

An overhead crane can carry a tonne across a busy factory floor. More of that motion now comes from complex planners, some of them AI, and a planner can stall, crash or answer late. The controller underneath has milliseconds to choose: wait for the next answer, or start the last stop that still fits. Waiting one sample too long can be the difference between stopping inside a limit and crossing it.

Last Move makes that moment testable. It replays real crane recordings, freezes or kills the planner process on QNX 8, and shows whether the executor acted while it still could. It is an offline review and fault-injection tool for controls engineers. A virtual drive returns the position and speed it simulated. There is no equipment interface.

**Where this fits.** A controls engineer reviewing a crane's motion planner before a commissioning test has recordings of what happened while planning was available. They cannot show what the machine would have done if the planner had stopped replying at a particular sample. Last Move isolates that sample, reproduces the process failure on QNX, and compares two costs: running out of stopping room, and interrupting motion unnecessarily. Cases that still fail can be exported as four-reading regression tests for the next review.

The stakes are real. The U.S. Bureau of Labor Statistics counted 297 crane-related workplace deaths from 2011 to 2017, an average of 42 a year ([BLS, 2019](https://www.bls.gov/iif/factsheets/fatal-occupational-injuries-cranes-2011-17.htm)). Learned methods are already reaching the braking path: a 2026 paper combines deep reinforcement learning (TD3) with model predictive control for the emergency braking of overhead cranes ([Actuators, 2026](https://doi.org/10.3390/act15060334)). QNX offers safety-certified products for industrial applications up to IEC 61508 SIL 3 ([QNX industrial automation](https://qnx.software/en/industries/industrial-automation)). Last Move tests what the real-time layer does when the planner above it stops answering.

[Open the offline lab](LastMove-Relay.html) · [QNX codelab](relay/LAB.md) · [Quick start / 中文](relay/QUICKSTART.md) · [Raw QNX terminal recording](assets/qnx-terminal.mp4) · [Serial capture](relay/audit.txt) · [Serial panel recording](assets/qnx-session.mp4)

## For judges: a five-minute tour

| Question | Where to look |
| --- | --- |
| Does it really run on QNX 8.0? | Video 01:25–01:36 is a real-time terminal recording of the QNX 8.0.0 x86_64 guest booting under QEMU/KVM and running case 2698 with four separate PIDs ([raw file](assets/qnx-terminal.mp4)). The serial capture of all trials ends with `LM_RESULT 179 of 179` ([audit.txt L618](relay/audit.txt#L618)). |
| How is it built? | Native QNX IPC in [qnx.hpp](relay/qnx.hpp): one absolute `TimerTimeout` around the SEND and REPLY phases of `MsgSend` (L52–56), a `_NTO_CHF_FIXED_PRIORITY` planner channel (L65) and a private pulse clock (L32–50). Four processes are started in [live.cpp L18–25](relay/live.cpp#L18-L25). The virtual drive with its 75 ms brake latch is [plant.hpp](relay/plant.hpp). `python3 -B relay/verify.py` re-checks 31,303 rows, 179 trials, a separate 3-run replay and 5 negative tests without needing QNX. |
| Is it a product or a demo? | One loop from a recording to a QNX verdict and back. Open `LastMove-Relay.html`, pick a line, compare waiting with an earlier stop, export the four readings behind the decision, replay them in your own guest ([LAB.md](relay/LAB.md)) and load the receipt back. An edited radius or a different file fails the match. |
| Why does it matter? | Planners are becoming larger, harder to certify and sometimes learned. The layer underneath must decide within one 50 ms control period whether waiting still fits. Last Move lets a controls engineer test that decision against real recordings before trying it on machinery. In 58 regression windows, selected because reusing an earlier schedule had violated a space bound, guest limit excesses at a fixed boundary fell from 31 to 0 when an earlier intervention was allowed. |
| What is new here? | The planner is treated as an untrusted QNX process that may freeze or die in the middle of a request, whether it is a search, as here, or a learned model. The executor keeps a deterministic fallback with a bounded wait. The bug that started the project, a limit that silently moved with each new sensor reading, is exactly the kind of failure the tool exposes. |

![Four QNX processes: planner, executor, virtual drive and fault injector, with SCHED_FIFO priorities 10, 16, 17 and 15](assets/architecture.png)

![Two braking decisions from the same four readings](assets/handoff.png)

## Why QNX

The fallback is only as good as the operating system underneath it. A planner that hangs must not hold the executor, a planner that crashes must not take the approved stop with it, and a busy planner must not run at the executor's priority. Each row below is code that ran in the QNX 8.0.0 guest.

| Requirement | QNX mechanism used | Code |
| --- | --- | --- |
| A hung planner cannot block the executor | One absolute deadline covers both the send and the reply phase of a synchronous `MsgSend`: `TimerTimeout(CLOCK_MONOTONIC, _NTO_TIMEOUT_SEND \| _NTO_TIMEOUT_REPLY \| TIMER_ABSTIME, …)`. In the archived suite, all 70 requests to a suspended planner returned `ETIMEDOUT` and all 58 requests to a killed planner returned `ESRCH`. | [qnx.hpp L52–56](relay/qnx.hpp#L52-L56) |
| A crashed planner cannot take the fallback with it | Planner, executor, fault injector and virtual drive are four processes. The approved proposal lives only in the executor's address space. | [live.cpp L18–25](relay/live.cpp#L18-L25) |
| A busy planner cannot borrow the executor's priority | `SCHED_FIFO` priorities: planner 10, injector 15, executor 16, drive 17. The planner's channel is created with `_NTO_CHF_FIXED_PRIORITY`, so receiving a request from the executor does not raise the planner to 16. | [qnx.hpp L65](relay/qnx.hpp#L65) · [L92](relay/qnx.hpp#L92) |
| The control clock does not depend on the planner | An absolute `timer_create` pulse on a private channel (`_NTO_CHF_PRIVATE`) wakes the executor. `MsgReceivePulse` is itself guarded by a receive timeout. | [qnx.hpp L32–50](relay/qnx.hpp#L32-L50) |
| The drive protects itself if the executor goes quiet | The virtual drive acknowledges each update with `MsgReply` and latches a brake when no update arrives within 75 ms. | [plant.hpp L37–39](relay/plant.hpp#L37-L39) · [L66](relay/plant.hpp#L66) |

In trial 2 the frozen planner produced return code 260 and the executor completed its decision at 35.955 ms; the blocking deadline and the moment the executor finishes are distinct. Across all 179 archived trials the longest decision took 36.341 ms, inside one 50 ms control period. These are guest measurements from one VM run. The [codelab](relay/LAB.md) walks through one case on your own guest.

## Try to break it

Download the repository and open `LastMove-Relay.html` locally in Edge or Chrome. Git hosting sites normally display the HTML source. No server, login or SDK is needed for this step.

1. **Line 2698** in the combined CSV is an unloaded case. The last 250 ms of travel consumed 152 mm of a hypothetical 300 mm radius. Recenter on the new sample and the drive appears to fit. Keep the original center and total travel reaches 413.977 mm in the guest. The earlier wait test uses only lines 2695–2697 and selects a stop at 279.325 mm. The ideal browser calculation displays 425.6 and 283.5 mm. Open **QNX 8** for the independently timed results.
2. **Line 604** has time for a new reading. The planner dies during a request. An old pulse train would use 399.6 mm in the nominal model. The executor checks 11 candidates and retimes the stop to 273.8 mm. Guest run 4 recorded 270.971 mm.
3. **Line 1310** defeats the forecast. The estimated speed rises from 0.260 to 0.524 m/s. The new plan is refused. The virtual brake still takes the total to 329.308 mm. Try changing the assumed acceleration. This sensitivity is part of the result.
4. **Cycle 8 replay** opens the separate one-tonne file. Scan the entire log and open line 710, the largest flagged excess. The trolley stays inside the limit but the conservative point-load bound reaches 1,274.45 mm against 900 mm. Three separate QNX runs refused the proposal. The exported four readings and [unsigned receipt](relay/example/receipt.json) are included. This is a split of the same dataset.

## What runs where

- **QNX 8.0.0 x86_64 on QEMU/KVM**, built with QNX SDP 8, `q++ -Vgcc_ntox86_64` and C++17. [The executor](relay/live.cpp) separates planning, injection, checking and [virtual drive feedback](relay/plant.hpp) into four processes. [Native IPC](relay/qnx.hpp) uses fixed-priority channels, an absolute send and reply deadline, and a private pulse clock. Initial cache setup must succeed. A second request can fail without taking the previous proposal out of the executor's memory. FIFO settings are checked in the guest.
- **Browser and host.** [The same decision code](relay/relay.hpp) is compiled to WebAssembly and native C++. The browser compares alternatives under ideal 50 ms timing. Scan entire log returns CSV including unknowns. A single case JSON preserves the mapped inputs. The independent [Python audit](relay/study.py) uses nonlinear motion. [Hoist review](landing/README.md) is a separate retrospective tool for finding and documenting descents.
- **A new recording.** Map the columns, run the scanner and inspect the lines that declined. Use `Export case` and the [three-run recipe](relay/LAB.md) to submit just four normalized readings to your own offline guest. Load the receipt back with `Check receipt`. An edited radius or different file must fail the match.

## Evidence at a glance

**What was measured.** The eight original OPC UA recordings cover one overhead crane at 0, 120, 500 and 1,000 kg with sway control on and off. They provide positions, rope angles and alarms. The trial limits, planner faults and alternative stops are experimental. None were recorded accidents.

| Fixed original center | Wait for the next reading | Allow an earlier intervention |
| --- | ---: | ---: |
| 58 deliberately selected windows, QNX drive exceeded a radius | 31 | 0 |
| Same 58, separate nonlinear envelope exceeded a radius | 34 | 0 |
| All 5,945 comparable windows, nonlinear envelope exceeded a radius | 1,284 | 17 |
| All 5,945, no candidate after waiting | 1,320 | 20 |

The veto acts early in 47 of the 58 cases. The other 11 cross a sample boundary. Across the full recording it acts 2,532 times, including **1,232** windows in which a late candidate would have fit. The remaining 17 modeled excesses occur after declines. A decline sends the virtual drive to a fallback brake, so the analysis includes its consequences. These counts describe overlapping windows on one machine. They cannot estimate a field failure rate.

**Where the 58 came from.** The earlier single-state study took every tenth of 9,376 comparisons, yielding 938 positions. Of these, 601 had a usable new measurement and 578 also had a feasible fresh solution. In 58, reusing the earlier pulse schedule violated a space bound even with a reset origin. All 58 became regression cases. The broader four-row scan considered 31,300 windows. It excluded 21,924 without a usable previous plan and 3,431 without a usable next state. There are no independent labels for counterfactual stops. [Selection](relay/age.csv) · [All paired windows](relay/pairs.csv) · [By cycle and assumed acceleration](relay/summary.json)

**Why two answers for the same line?** The guest starts an isolated drive at the handoff using one higher-speed estimate, nominal length, measured angle convention and actual guest intervals. It limits acceleration and reports peak excursion through the stop. The independent audit uses a nominal command clock, three cable lengths, two velocity estimates and four sign combinations. It includes a bound on continued swing after the trolley stops. These are distinct experiments. A bound above the threshold does not establish contact.

### Why keep the previous proposal?

Among the 3,393 windows that passed the wait test and fit a direct stop, compare the terminal swing amplitude bound under identical input and geometry. The executor evaluates at most 12 candidates after a fault, counting the stale assessment. The full planner ranks 151 shapes. A win or loss requires a difference greater than 0.5 mm.

| Control | Median paired reduction with handoff | Handoff wins | Within 0.5 mm | Handoff losses |
| --- | ---: | ---: | ---: | ---: |
| Direct deceleration | 46.266 mm | 3,391 | 2 | 0 |
| Half-period split, else direct | 1.312 mm | 2,622 | 752 | 19 |
| Clipped half-period or direct | 0.767 mm | 2,055 | 1,319 | 19 |
| Local search without cached preferences | 0.617 mm | 1,855 | 1,444 | 94 |
| Fresh full search | 0.000 mm | 3 | 3,170 | 220 |

A direct stop saves a median 114.58 mm of travel. The gain over a simple local search is small. The more useful result is retaining close agreement with the full search for 3,170 of 3,393 windows under a bounded candidate count. Candidate count does not measure CPU time. The full search chooses in a linear model with a tolerance for quicker stops, so it can lose in the separate nonlinear score. [Implementation](relay/controls.cpp) · [Rows](relay/controls.csv) · [Totals and one-tonne subset](relay/controls.json)

## Reproduce

Run from the repository root. The first command uses Python 3.11 or later and the standard library. It checks the original data, captured trials, matched controls, the separate receipt and negative tests. The second command builds and runs the full timed guest suite on Linux with an activated QNX SDP 8 installation, QEMU and KVM. See the [codelab](relay/LAB.md) for a shorter route and how to interpret failures.

```sh
python3 -B relay/verify.py
bash relay/qnx.sh && python3 -B relay/boot.py
python3 -B relay/proof.py --capture
```

The archived [179 trials](relay/trials.csv) passed their expected protocol checks, including intentionally adverse outcomes. Of these, 132 requested a renewal and 130 rechecked the cache. There were 70 suspensions, 58 terminations, one stale reply, one malformed reply, one healthy control and one dropped drive update. The other 47 trials acted before a renewal. The maximum observed decision time was 36.341 ms, and the largest recorded tick lateness was 5.069 ms. This is one run on a VM. No hardware deadline or OS comparison follows from it. The separate three-run Cycle 8 receipt is outside this total.

## Scope and data

This is a research and diagnostic prototype. It cannot certify a stop, release a payload or drive a machine. The model uses a point load, horizontal motion, fixed effective length and independent axes. It has no payload geometry, variable hoist dynamics, motor identification, sensor latency calibration or measured post-fault ground truth. Load mass labels identify source runs. The ideal pendulum does not model mass-dependent drive dynamics. The wait forecast tests trolley space alone. Its acceleration assumption can be wrong. The selected thresholds are experiment settings. Testing on a second crane and a hardware-in-the-loop drive remains open.

Riku Ala-Laurinaho and Tuomas Keski-Heikkilä, Aalto University, supervised by Kari Tammi (2022). [Driving Smart Crane with Various Loads](https://doi.org/10.5281/zenodo.6907569), [dataset description](https://research.aalto.fi/en/datasets/driving-smart-crane-with-various-loads/), [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). See [dataset license](build/review/LICENCE.txt). Original CSV bytes are preserved. The source clock's year 2103 is retained, and elapsed time is measured within each run. Last Move converts units, selects windows, injects process faults and models alternate trajectories. The dataset license applies to the data.

AI tools assisted development, critical review, experiments, writing and film production. Motion decisions are numerical. No model service, SDK image or guest credentials are distributed.

## License

Code and documentation: [MIT](LICENSE). Crane recordings under `build/review/`: CC BY 4.0, see [dataset license](build/review/LICENCE.txt).
