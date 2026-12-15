# Last Move · Offline handoff lab

Open **LastMove-Relay.html** locally in a recent Edge or Chrome. No install or server. The original recording and a QNX capture are built in. Change the language with 中文.

1. **Last chance · 2698.** Select Replay. Gray is motion already spent. The other colors show travel under a simulated stop. The 300 mm test limit stays fixed. Switch to Reset on arrival to expose why recentering hides the problem.
2. **Planner loss · 604.** Compare old pulses with a locally retimed plan. On the default case open QNX 8 → Compare policies. The browser uses nominal timing. The archived virtual drive uses guest time.
3. **Missed limit · 1310.** Inspect the two speed estimates. The earlier forecast missed a jump. Even the direct fallback exceeds the trolley budget.
4. Select **Cycle 8 replay** below the table. It opens the original one-tonne file, line 710 and a separate QNX capture. The trolley travels about 81 mm. A modeled load bound of 1,274 mm breaks the 900 mm budget. It is a prediction, not a measured collision. Use Save receipt or See inputs.
5. To reproduce the selection yourself, import `Cycle8_export_dataframe.csv`, accept the original column layout with metres, radians, dates, positive height up, then Scan entire log. Of 4,159 windows, 738 can be compared and four decline after waiting. Choose line 710 and Check receipt → `receipt.json`. Edits to the inputs or default limits invalidate the match. The example files also live under `build/review` and `relay/example` in the source distribution.

**Your log.** Drop a CSV or TSV or paste a table with headers. Map time, horizontal X/Y and hook height. The handoff lab also needs both angle channels and known inactive alarms. Keep times increasing within each group. Use at least four readings, 50 to 500 ms apart. Missing data stays visible. Scan the file, inspect flagged lines and export CSV or a JSON case. The case includes original sample metadata. Treat exported files as sensitive if the input was private. See Hoist review for separate descent reports and notes.

This is an engineering review tool. It cannot connect to or control machinery. Handoff results are modeled. Guest records are unsigned. The data is one crane, so adjacent windows are correlated.

## 中文速用

1. 用新版 Edge 或 Chrome 打开 **LastMove-Relay.html**，点右上角 **中文**。不用联网。选「最后一次机会」并回放，再切换「下一帧重设边界」，看已走过的 152 毫米如何影响结果。
2. 选「断联接管」看第 604 行重新安排制动。选「漏判案例」看第 1310 行为什么超限。点右上方的 QNX 试验入口可查看虚拟机内运行的实际记录和算法对照。
3. 表格下方点「复跑一吨原始文件」，查看第 710 行和三次 QNX 记录。也可自己导入 Cycle8_export_dataframe.csv，选择米、弧度、日期时间和高度向上。扫描整表，点第一个异常行 710，再点「核对 QNX 回执」并选择 receipt.json。
4. 可拖入自己的 CSV、TSV 或粘贴表格。检查时间、水平双轴位置、高度、双轴摆角、报警和组别。接管分析至少需要连续四行，组内时间递增，相邻间隔 50 至 500 毫秒。缺数据会显示原因。导出文件含原始信息，注意保管。
5. 本工具用于离线复核，不能控制设备。图中轨迹是模型推演。QNX 记录来自虚拟机，未签名。单一吊车日志中的重叠窗口不能当作独立事故。

## Data

Riku Ala-Laurinaho and Tuomas Keski-Heikkilä, Aalto University (2022), supervised by Kari Tammi. [Driving Smart Crane with Various Loads](https://doi.org/10.5281/zenodo.6907569), [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Original CSV bytes preserved. Derived unit conversions, windows, fault experiments, figures and simulated outcomes by Last Move. LICENCE.txt covers the dataset.
