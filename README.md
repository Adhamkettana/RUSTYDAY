# RUSTYDAY

A local-first study planner for Windows and Android. Plan backward from exam dates, track course progress, schedule focus sessions, and rearrange the day when plans change. The desktop client uses Rust and Tauri. Android uses Kotlin. Both clients share a TypeScript planner and can run Egyptian Arabic Whisper dictation offline.

**Version 0.11.0** is a development build. See [build instructions](#build-from-source), [features and limitations](docs/Release-checks.md), [design system](brand/Guide.md) and [speech setup](speech/README.md).

<p align="center">
  <img src="docs/Mobile-Today.png" width="235" alt="Today on Android">
  <img src="docs/Mobile-Assistant.png" width="235" alt="Assistant on Android">
  <img src="docs/Mobile-RTL.png" width="235" alt="Right to left layout">
</p>

## Changes in this build

- **Local dictation** now favors accuracy for Egyptian Arabic. In Assistant → Dictate → Egyptian Arabic · Offline, select **Accuracy first** or **Faster draft**. Both use the same local model. Longer audio windows improved recognition in a small speech comparison but can slow down dictation. Check the [measurements](docs/Memory.md) and [speech setup](speech/README.md).
- **Connections** now offer course totals, declarative metadata extensions, optional Samsung Health totals, Windows Spotify controls and reviewed previews from YouTube, Notion and Telegram. [Review permissions and setup](docs/Connections.md) before using a live service. Settings labels have additional Egyptian Arabic translations.
- **Release preparation** has a [separate signing workflow](docs/Signing.md). Keep the personal signing identity for in-place Samsung upgrades.

## Daily use

- **Connected Today** runs the native dashboard with a remembered Supabase session. Link devices by signing in to the same account. The app handles routine planning without starting WebView, renews the session when needed and checks for changes roughly every 25 seconds while visible. It also schedules sync after edits.
- **Offline work** stays in the protected device vault. Look for Synced or Retrying. Avoid editing the same entry on both devices until changes arrive. The latest revision wins. A simultaneous check on both clients produced one course credit.
- **Mobile navigation** puts Today, Schedule, Goals, Assistant and More within thumb reach. Now opens the compact controls at the top. See the [Today preview](docs/Mobile-Today.png), [Arabic layout](docs/Mobile-RTL.png) and [Assistant](docs/Mobile-Assistant.png). The previews use synthetic records.
- **Local Egyptian Arabic dictation** uses the same Whisper model on Windows and Android. In Assistant, choose Dictate, Egyptian Arabic · Offline and Start recording. Press Done to get a draft. Keep the screen open while it runs. For setup, testing and performance details see the [speech guide](speech/README.md) and [memory report](docs/Memory.md).
- **Physical device tests** verified the local decoder, ten-minute wake timing and planner scenarios on a Galaxy S25 FE. These permissions are optional.

### Daily tools

- **Wake and day review**. Native Android Today uses the ten-minute signal when the relevant controls and Android Usage Access are enabled. Android scheduling can delay detection. Unlocked time with an activity signal can include idle time. Uncertain cases open the standard review flow. You can always start manually.
- **Correct a day**. On both native dashboards choose Review day to correct your wake time, record a nap or close the day with a reason. Use This week for study days or calendar dates. Study days can continue after midnight. Finishing the active timer first protects its record.
- **Travel and replanning**. Try “Outing 18:00-20:00 travel 20 min” or “محاضرة بكرة من ٨ لحد ٩ الصبح مواصلات ٢٠ دقيقة”. Native Today previews travel each way and shows the first affected block if a scheduled study session moves. Approval expires in 15 minutes and preserves the reviewed date across midnight. A newly added unchanged entry can be undone for 15 minutes when undo is enabled.
- **Focus**. Add five minutes up to three times. A fixed appointment or travel can block the extension. An extension no longer restarts the desktop distraction episode.
- **Memory**. Daily actions now cover more of the day before the advanced editor is needed. Android draws the dashboard and navigation with platform views. The Now panel also uses native views. The web form code is loaded when an editor is opened.

## Using the local dashboard

- **Local daily dashboard** runs without a browser on eligible profiles. Under **Settings → Display**, check **Start with the native Windows dashboard** or **Use native Android Today**. Quit and reopen the app after saving. On Windows you can also open **Today dashboard** from the tray after closing the editor. The separate Today mini still shows a snapshot.
- **Daily actions** include reviewing a task or time range, checking tasks, crediting goals, starting the day, pausing and resuming focus, saving active minutes, and taking a break. Compare workload options to see which goals miss their deadline and why. The comparison leaves your dates unchanged.
- **Advanced screens** such as the assistant, settings, full schedule and detailed editing open the regular editor. Choosing Today can release the editor when no unsaved work, pending action or active service needs it. Temporary sessions, locks, private mode and active monitoring can also require the regular editor. Keep those features enabled if you need them. The native Windows layout has fewer customization and keyboard options than the standard editor.
- **Assistant privacy** now checks permission for the source of each pinned memory. Restricted next-task names stay out of the optional briefing. No study file was read during testing.

## Previous improvements

- **Windows dashboard** now requests lower WebView2 memory use after initial layout, suspends the minimized local renderer when possible and renders large task lists in pages. Search the full checklist or filter the focus picker. No records are removed by pagination.
- **Android Today** uses a native screen by default. Change it under Settings → Display. It supports wake and day review, a live timer, task completion, goal progress, reminders, upcoming blocks and quick capture. Existing layouts remain available.
- **Weekly review** compares wake-based days with calendar dates, splits new sessions across midnight and excludes pauses. You can correct a closed day. After repeated reports of overload, the app can suggest a smaller daily capacity for your approval.
- **Mixed Egyptian Arabic input** understands expressions such as “JavaScript بكرة من ٦ ونص لحد ٨ بالليل”. Check the parsed time before saving. Report language and briefing language are independent.
- **Service time** adds optional Windows focus-session estimates and reviewed Android app-time imports. Windows uses the active application's executable name and skips idle periods. Android requires Usage Access. These estimates measure application use only.
- **Synchronization** skips disabled categories before downloading payloads, drops expired queued jobs on reconnect, and uses stable session IDs. The fourth migration protects dismissed reminders and completed or canceled requests against stale replays.

## Existing features

- Under **Settings → Display**, turn on **Save a protected summary for quick viewing** to enable **Today mini**. On Windows close the dashboard, then choose Today mini from the tray. You can also choose it as the startup view. On Android long-press the launcher icon and choose Today mini. This native view uses your latest local snapshot for up to 24 hours. Opening the planner refreshes the data. The mini view requires app lock and private mode to be off.
- **Goals** now simulates up to 120 days of available time around commitments, travel, breaks, task load and prerequisite thresholds. Compare balanced, exam-first and intensive scenarios. Multiple prerequisites support any or all, with an override. Link a task to additional goals to share completion credit.
- Under **Schedule**, review estimated phone wake times, manually correct early starts or treat a gap as a nap. The app checks for recorded work before suggesting an overnight boundary. **Insights** reports focused time and task counts across midnight.
- Enable **Offline reminders** in Display on Android with notification permission and Alerts sync off. The next 64 task or departure times within seven days can trigger a generic reminder approximately ten minutes early. Opening the app refreshes the list. Delivery depends on Android. No calendar is required.
- Windows and Android migrate the local planner into device-protected storage. Sync compares a compact list of revisions and fetches changed records. A new server migration coordinates shared reminders and PC requests.

**For lower RAM while studying**, start a timer and close the local Windows dashboard with the tray enabled. The Rust timer keeps running. To release a connected dashboard, enable **Release the dashboard on close and sync when reopened** and remember your sign-in. This pauses live sync while closed. An active provider, observation or quiet-hour timer can still retain the dashboard. On Android a cold launch of Today mini avoids loading WebView. Opening mini over an already running dashboard may leave the dashboard in memory.

![RUSTYDAY Today dashboard](docs/Dashboard.png)

## Install and try a day

- Build the apps from source using the steps below. This repository includes no private installer, signing identity or speech model. For Android development use a disposable emulator or your own debug key.
- **Start locally** — Neither a cloud account nor an AI service is required. Select **I’m awake** and confirm your start and preparation time. In Settings → Preferences, check the default six-hour work budget, 60-minute preparation period and 50/10 focus cycle. These are adjustable starting values.
- **Plan your studies** — Choose JavaScript, CPTS or University finals. Enter the real remaining units and deadline. Select a per-day minimum and an estimate, then add any prerequisite. Use separate goals for different exams. Enter lesson titles manually if useful. The app does not read course materials.
- **Change your day** — Add fixed commitments and travel buffers. Use Search or Ctrl+K to capture a change such as “Dinner 18:00-19:00”. Review the parsed entry before saving. The next 24 hours are recalculated around commitments. Review overload warnings and suggested alternatives when time runs short.
- **Record progress** — Complete checklist entries or record timed units. Review daily progress separately from total course progress. Estimates adapt to recorded sessions. Android's Now panel controls the timer and checklist. Background alerts may be delayed by the operating system.

## Controls and privacy

Settings → Features shows the agreed registry. The [implementation list](docs/Implementation.csv) maps each original requirement to its control in this build. The initial, release and behavior columns describe the intended specification. The build_status column describes what can be switched today.

| Build status | Entries | Meaning |
|---|---:|---|
| Area control | 20 | Top-level area switches. Some workflows use shared editors and charts. |
| Control present | 211 | Available control. Scope and verification vary. This includes 40 per-source sync and context controls. |
| Device time + metadata | 8 | Selected local signals and user-entered labels. |
| Additional source controls | 10 | [Service previews, media controls, course totals and extensions](docs/Connections.md). Coverage varies by source. |
| Review handoff | 2 | Email drafts and browser checkout review. The user finishes any external action. |
| Planned | 1 | Local screen analysis remains unavailable. |
| Deferred | 16 | Outside this release, including study-content AI, external calendars and direct AI APIs. |

The desktop planner uses Windows DPAPI for the current user. Android uses a Keystore key with AES-GCM. Migration checks a new protected copy before removing the old local storage key. This does not guarantee secure erasure of remnants. Device settings, widget text, alert times and exported JSON can remain unencrypted. Device protection does not provide end-to-end encryption for cloud data. Use non-sensitive test data. The optional device lock guards access to the interface. Backups exclude pending AI requests and running timers. Keep exports private. Pausing AI and tracking leaves sync under its own settings.

**Wake detection** is optional. Enable Sleep → Wake detection and Android system under Features, then grant Usage Access through Preferences. Android can collect an estimate through a periodic job and when the app opens. A ten-minute unlocked interval needs at least one activity signal. The estimate can be corrected. This cannot prove continuous interaction or wakefulness. Battery restrictions may delay it. The day boundary and task plan are applied when the app runs. No physical phone was accessed.

**PC assistance** uses optional CLI adapters for Codex, OpenCode and Antigravity. Install and sign in to the desired CLI on Windows, enable it under Settings → Features → PC providers, then review the request in Assistant. The local briefing uses Egyptian Arabic. CLI responses depend on provider configuration. Selected context may leave your PC through the provider. Phone requests need AI queue sync on both devices and desktop review. Codex and Antigravity replied to synthetic prompts in Egyptian Arabic. OpenCode returned an expiry error. An approved live fallback to Codex succeeded. OpenCode itself needs sign-in renewal. General autonomous computer actions are still pending.

## Supabase sync

The checked-in desktop/src/project.json intentionally contains blank defaults. Local use needs no account. To enable synchronization, enter your project URL and publishable key under Settings → Sync. Keep service-role credentials, account credentials and deployment configuration private. Never commit a populated project file.

For a new Supabase project, run [001](supabase/001_sync.sql), [002](supabase/002_library.sql), [003](supabase/003_coordination.sql), [004](supabase/004_terminal.sql), [005](supabase/005_library_scope.sql) and [006](supabase/006_dashboard.sql) in order. Use a confirmed account, the project URL and a publishable key. Export local records before changing accounts. Private file sync also requires explicit selection and Library and selective sync controls. The bucket limit is 25 MiB.

The full editor subscribes to Realtime and checks once a minute while visible. Native Today sends a revision index and handles up to 100 changed rows each way per pass. Offline changes retry on the next pass. Simultaneous edits to the same field can overwrite one another. Equal revisions with different change IDs favor the server. Complete or dismissed reminders resist stale resends. Changes made just before closing may wait until reopening. A lock, paused profile or unsupported state can require the full editor. Profiles above the native size limit open there as well.

## Build from source

Windows uses Rust with Tauri 2 and WebView2. Android uses Kotlin platform views for navigation and Today, Now and quick views. Most planning screens run the same bundled React, TypeScript and Tailwind interface in Android WebView. This is a hybrid implementation. The full editor still uses WebView.

Use a recent Node.js 22 LTS with npm, stable Rust with a Windows linker and native C compiler, WebView2, JDK 17 or newer, and Android SDK platform 37 with ANDROID_HOME configured. This build used x86_64-pc-windows-gnu with MinGW-w64. The standard MSVC Rust target uses the Windows SDK and Visual Studio C++ build tools. Running the installer requires no compiler. Build the native decoder before packaging. Generated libraries, installers and model weights are excluded. Install Python 3, CMake and Ninja, put the MinGW-w64 compiler on PATH for Windows, and set ANDROID_NDK_HOME to the Android NDK directory for Android. This build used NDK 28.2.13676358. From the repository root run the following in PowerShell.

~~~powershell
.\speech\Build.ps1 -Ndk $env:ANDROID_NDK_HOME
.\Build.ps1
~~~

For Windows alone run the speech build with `-Targets windows` and then run the root script with `-SkipAndroid`. For Android alone pass `-Targets @("arm64-v8a","arm64-fast","x86_64")` to the speech build with the NDK path.

Use -SkipWindows or -SkipAndroid for a single platform. Both builds require desktop/dist, which the script generates. Build products normally land under desktop/src-tauri/target/release/bundle/nsis and android/app/build/outputs/apk/debug. Gradle uses the local debug signing identity. No private signing key is distributed.

### Checks run on the internal builds

- All 86 desktop and shared tests passed. Run npm test in desktop. This includes the browser receipt test with a mocked tab. All nine Android tests passed with gradlew.bat testDebugUnitTest in android.
- Thirteen local Rust tests cover encrypted storage, the local planner, connection filtering, speech validation and the per-action Windows heap. After building desktop/dist, run cargo test --release --features custom-protocol in desktop/src-tauri. Four planner scenarios and a restricted-access test ran on a physical Samsung. Separate live fixtures tested sync and linking. From android, use gradlew.bat connectedDebugAndroidTest on a disposable emulator.
- The Windows-only desktop/smoke/DashboardActions.ps1 exercises timer controls on a hidden synthetic profile with 1,500 tasks. desktop/smoke/ProviderOptions.ps1 checks local CLI option names with help commands only. It cannot verify authorization or model behavior.
- The native daily views load the same TypeScript planner in short-lived QuickJS runtimes. See [runtime licenses](docs/Runtime-licenses.txt).
- Edge exercised goals, comparisons, quick capture, an event, task persistence, the timer, layout controls, source permissions, a budget and a restricted memory. With Edge and playwright-core installed, run node desktop/smoke/qa.cjs after building the frontend. This test uses a local server and a simulated Android bridge.
- The 0.6 emulator upgrade checked native Today, warm and cold launches, task capture and timer controls. Browser tests used intercepted local transport and simulated adapters. With playwright-core, Edge and @electric-sql/pglite available, use the additional scripts desktop/smoke/devices.cjs, desktop/smoke/providers.cjs, desktop/smoke/focus.cjs and desktop/smoke/large.cjs --verify. The new desktop/smoke/connectors.cjs exercises reviewed connections on simulated desktop and phone bridges.
- The v0.3 emulator upgrade preserved Reading and a paused 39:29 timer. A test event appeared in native Today mini and registered a PlannerAlarm in Android. The Edge smoke also checks denied phone access, manual wake entry, a simulated wake and reload with one preparation interval. Two Rust vault tests passed.
- In earlier tests, installing over the prior Android build on an API 37 emulator preserved its paused timer. Resume, pause, cold restart, shared-text capture, editor Back handling and native checklist completion were exercised. APK v2 signature verification passed. The APK has a debug signature.
- With @electric-sql/pglite installed, node supabase/sqlcheck.mjs exercises all six migrations with simulated auth and storage tables. A separate live test used temporary accounts in the configured project.

### Memory and benchmark method

Compare the local daily dashboard with the standard web editor separately. See [memory results](docs/Memory.md) for Windows process-tree and Android app-process measurements. Run desktop/smoke/Memory.ps1 after building the release executable. Close other RUSTYDAY instances before running the probes.

## Release readiness

See [the release checklist](docs/Release-checks.md), [the feature register](docs/Implementation.csv), [the design guide](brand/Guide.md) and [the goal roadmap preview](docs/Roadmap.png). The first full release is still pending.
