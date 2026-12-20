# RUSTYDAY 0.11 · Memory and voice latency

## 0.11 voice update

The new **Accuracy first** setting is the default for local Egyptian Arabic input on both platforms. **Faster draft** uses the previous decoder settings. On the S25 FE the wider window passed both mixed-language tests. The seven-second test took 13.39 seconds with 277.7 MiB maximum sampled worker PSS. The silence and 15-second test together took 16.72 seconds. The worker exited after use. These phone samples included memory pressure and are individual observations.

The isolated Windows helper took 4.76, 4.69 and 4.71 seconds, with peak working set of 257.3 MiB and peak commit of 573.4 MiB. The separate Rust test with integrity verification took 12.86 seconds during concurrent builds and benchmarking. That loaded run is not directly comparable to the isolated helper. Use the [speech guide](../speech/README.md) for context and test scope.

## 0.10 comparison

Measured on 20 December 2026. See the [sample data](Measurements.json). Windows working set and Android proportional set size (PSS) use different accounting. Compare each platform with its prior build. Peaks are the largest readings observed. Short sampling can miss brief spikes.

## Local Egyptian Arabic recognition

Both devices use the same 574,041,195-byte Egyptian Arabic Whisper model. The test used a generated 7.025-second sentence containing JavaScript and a time range. Audio was provided directly to the local decoder. No personal audio was recorded by the test.

| Device and scope | 0.9 time | 0.10 time | 0.9 memory | 0.10 memory |
|---|---:|---:|---:|---:|
| Windows x64 helper only | 7.86 s | 4.23 s | 673.7 MiB | 250.9 MiB working set |
| Galaxy S25 FE voice test | 33.27 s | 4.97 s | 681.5 MiB | 270.6 MiB decoder PSS |

The Windows helper runs took 4.23, 4.18 and 4.36 seconds. The table uses the median time and largest working set. Peak commit fell from 1,225.8 to 566.9 MiB. The full Rust fixture, including model verification, took 5.18 seconds. The Samsung timing is the instrumented test duration, including service setup and model verification. The old test verified the model twice. Version 0.10 removed the redundant test check and retained verification in the worker. The worker was absent after two seconds. These figures exclude recording time, UI and the planner's own memory.

A maximum-length clip containing two sentences reached 291 MiB working set on Windows. Both sentences and the last time survived the 15-second test on both devices. The Android silence and full-length test together took 9.46 seconds. The previous Android transport exceeded the Binder message limit for that input. The new path sends a read-only shared-memory descriptor. A deliberately clipped Windows phrase no longer produced a long repeat loop, although its last word was inaccurate. Review drafts before applying any dates or times.

## Windows desktop

The upgraded linked client used **24.5 MiB median** working set over twelve five-second samples, ranging from 24.4 to 24.7 MiB with no child process. The test below used separate synthetic profiles. The tray test had no monitoring.

| Scenario | Processes | Working set MiB |
|---|---:|---:|
| Native dashboard, three launches | 1 | 17.7, 17.7, 17.7 |
| Native dashboard with 1,500 tasks | 1 | 18.2 |
| Tray core, timer, hidden widget | 1 | 14.4, 14.4, 14.5 |
| Hidden Today mini | 1 | 14.8 |
| Full editor with 1,500 tasks | 6 | 261.5 |
| Full editor, three launches | 6 | 355.1, 263.2, 264.2 |
| Timer after these four closures | 1 | 30.4, 30.5, 30.3, 30.5 |

One full-editor reading exceeded the proposed 300 MB ceiling. In a separate editor-to-Today transition, the process tree fell from 257.5 MiB to 30.7 MiB and stayed there for three samples. The previous build measured 24.3 MiB for the installed desktop and 17.7 MiB for the isolated native dashboard. No clear dashboard savings were measured in this upgrade.

## Samsung Galaxy S25 FE

The main app process used **68.6 MiB median PSS**, ranging from 61.3 to 74.2 MiB across twelve samples spaced about five seconds apart after starting the installed app. Every sample had zero WebViews. The screen and foreground state were not inspected. The 0.9 measurement of 176.7 MiB came from a foreground Assistant with a WebView and cannot establish a reduction for Today.

## Long-running checks

A 900.5-second trace recorded 60 samples while building, testing and upgrading. The phone's whole-device battery indicator moved from 55% to 52%. Wireless debugging, installation, other device activity and synthetic decoding overlap this trace. It cannot establish RUSTYDAY's battery drain. Multiple Windows builds ran concurrently for part of the trace.

A separate Windows-only idle check ran for 900.1 seconds on the installed 0.10 client before its voice-only upgrade. The 61 samples showed one process throughout. Working set was 24.05 MiB median, 25.18 MiB maximum and 23.89 MiB at the end. CPU readings rounded to zero at this sampling resolution. Other builds and separate command-line tests ran on the computer during the trace.

The included desktop/smoke/Observe.ps1 logs process counts, sampled memory, CPU, optional Android PSS and battery level without reading titles or planner content. Use a new CSV path per scenario. Only sample one client version at a time for a clean comparison.

~~~powershell
.\desktop\smoke\Observe.ps1 -DurationSeconds 900 -Scenario idle -Report idle.csv
.\desktop\smoke\Observe.ps1 -DurationSeconds 3600 -Scenario focus -Report focus.csv
.\desktop\smoke\Observe.ps1 -DurationSeconds 28800 -Scenario overnight -Report overnight.csv
~~~

These commands measure the current workload. They never start a timer, call a provider or change device power settings. Add AndroidSerial only for an authorized test device. An idle repeat after the upgrade, a real hour of focus, simultaneous provider accounting, overnight delivery and app-specific battery measurements remain open.

## Earlier 0.7 reference measurements

## Installed Windows app

With a remembered Supabase account, the visible Today dashboard used **24.4 MiB median working set**, ranging from 23.2 to 25.4 MiB. Ten five-second samples showed one process and 3.6–4.0 MiB private memory. The next two samples contained a WebView child and are excluded from the native figures. A separate six-process editor reading after startup was 147.6 MiB with 101.7 MiB private. The whole process tree matters when the editor or AI is open.

## Isolated Windows benchmarks

| State | Processes | Working set MiB | Private MiB |
|---|---:|---|---|
| Local dashboard | 1 | 17.6, 17.6, 17.6 | 3.1, 3.1, 3.0 |
| Local, 1,500 tasks | 1 | 18.1 | 3.6 |
| Core with tray | 1 | 14.4 | 2.5 |
| Timer | 1 | 14.4 | 2.6 |
| Widget (hidden) | 1 | 14.5 | 2.6 |
| Today mini (hidden) | 1 | 14.8 | 2.6 |
| Standard editor, 1,500 tasks | 6 | 258.2 | 107.7 |
| Standard editor, 1,500 tasks · timer after close | 1 | 28.8 | 6.6 |
| Standard editor | 6 | 354.1, 260.8, 260.6 | 104.4, 104.1, 103.4 |
| Standard editor · timer after close | 1 | 28.3, 28.3, 28.4 | 5.9, 5.7, 6.6 |

The 0.6 local Today result was 17.4 MiB. The 0.7 result increased 0.2 MiB. The full standard editor median stayed at 260.8 MiB, with one high reading of 354.1 MiB. The 1,500-task editor increased from 256.5 to 258.2 MiB. These small changes are within the variability of the short tests. The main improvement is that connected Today can now run without a web renderer. The isolated editor and native views have different features and workload. The tray measurement excludes monitoring.

Ten timer changes on the isolated 1,500-task dashboard took 199–279 ms each. Working set remained within 18.1–18.2 MiB and private memory stayed within 3.5–3.6 MiB. This short run cannot rule out a longer-term leak.

## Samsung Galaxy S25 FE

The original 0.6 standard dashboard measured 176.8 MiB at launch and 165.2 MiB after settling on this phone. The connected native dashboard measured **121.0 MiB median** app PSS across 8 foreground samples with approximately four seconds between samples, plus time for diagnostics. Readings were 122.5, 122.3, 122.4, 122.4, 119.7, 118.8, 118.1, 117.1 MiB. This is about 27% below the earlier standard dashboard reading on this device. The screens have different capabilities and the baseline has a single settled sample.

On the same 0.7 installation, Today with the editor loaded measured **217.0 MiB** median over four samples (220.2, 213.8, 232.7, 192.5 MiB). After restarting RUSTYDAY, the native Today screen showed Synced. All eight samples reported zero WebViews and the median was 44% lower. The standard editor supports additional screens. Returning to Today can keep that editor in memory until the activity restarts.

Android numbers are from dumpsys meminfo for the app process only. A separate WebView renderer can add cost. Do not compare Android PSS directly to the Windows working set. The 0.6 API 37 emulator measured 68.3 MiB for local Today and 130.3 MiB for the advanced checklist. These are separate reference measurements.

## External CLI costs

Each provider received one synthetic prompt in its own empty directory. The CLI process tree was sampled approximately once every two seconds. Figures are the largest observed samples and can miss peaks. For a rough combined budget, the last column adds the 260.8 MiB standard editor median to the CLI sample. Those totals are estimates, not simultaneous observations.

| Provider | Result | Seconds | CLI tree MiB | Estimated with editor MiB |
|---|---|---:|---:|---:|
| Codex | Egyptian Arabic reply | 8.8 | 190.4 | 451.2 |
| Antigravity | Egyptian Arabic reply | 10.7 | 360.8 | 621.6 |
| OpenCode | Expiry error | 6.4 | 966.8 | 1,227.6 |

Use one provider at a time. The planner does not require a resident AI process. No study material or personal plan was included in a test prompt.

## Reproduce

Use desktop/smoke/Memory.ps1 with the Windows release for isolated hidden profiles. For ordinary usage, sample the installed Windows tree or the phone process with desktop/smoke/LiveMemory.ps1. Use the same screen and task count before drawing comparisons.

~~~powershell
.\desktop\smoke\LiveMemory.ps1 -Samples 60 -IntervalSeconds 5
.\desktop\smoke\LiveMemory.ps1 -AndroidSerial DEVICE_SERIAL -Samples 60 -IntervalSeconds 5
~~~

Long sessions with active monitoring, hardware notifications, multiple simultaneous services, full Android renderer accounting and battery drain are still open.
