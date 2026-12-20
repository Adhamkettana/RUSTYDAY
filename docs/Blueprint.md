# Adaptive personal planner

Product and engineering specification · 20 December 2026 · Complete first release

# Product requirements
## One complete first release

The planner answers a practical question each time you open it. **What should I do next, and can I still meet my deadlines?** A flexible checklist and a suggested timeline share the same tasks. If you start something out of order or add a commitment, the planner shows what moved, what stayed fixed and what needs your decision.

| Release commitment | Definition of done |
|---|---|
| One release across both devices | The Windows app and the Galaxy S25 FE app work together under one account. Internal test builds may be incomplete. The first usable release covers every agreed in-scope area. |
| All 20 lifestyle modules | Each can be enabled independently. A working module has useful records, planning behavior, controls, progress views and tests. A switch or placeholder alone does not qualify. |
| All 18 integration groups | Track each named connector separately. Verify its supported behavior on real systems. Record unavailable capabilities as blockers and seek a scope decision before claiming completion. |
| User control | The planner can move flexible work within agreed bounds. It asks before changing deadlines, sacrificing protected minimums or taking sensitive actions. |
| Explicit exceptions | Study-content AI remains a design-only extension. External calendar connections, direct cloud AI adapters, other desktop operating systems, self-hosting and commercial features are future work. |

## A day in use

The following times illustrate the rules. They are not an actual study plan.

| Local time | What happens |
|---|---|
| 12:20 | Phone use begins. A brief unlock alone does not start the day. |
| 12:30 | Ten consecutive active minutes qualify. The day starts and a provisional plan is ready. |
| 12:32 | The assistant asks once about changes. The user can ignore it. |
| 13:30 | The initial 60-minute preparation window ends. The first suggested focus block begins. |
| 14:20 | Offer a 10-minute break or a bounded extension if there is room. |
| 15:05 | The user adds a 6–10 PM outing. Recheck travel, meals, protected daily study and upcoming exams. |
| 00:40 next date | Work counts toward the same productivity day if the user is still awake. Calendar deadlines remain unchanged. |
| After main sleep | Close the previous day once. Retain unfinished items, record the reason if known and recalculate without duplicating work. |

**Example in-app exchange**

> أنا خارج النهارده من ٦ لـ١٠، ومحتاج نص ساعة في الطريق لكل اتجاه.

> حجزتلك من ٥ ونص لـ١٠ ونص للمشوار. نقلت JavaScript لبعد الغدا، ولسه عندك وقت للحد الأدنى بتاع CPTS. تقدر تراجع التغييرات أو ترجع للجدول السابق.

This reply is valid only after the change succeeds. When travel time or a date is ambiguous enough to affect a deadline, ask one focused question. Show a pending state if the action has not been committed.

## Inputs still needed during setup

Do not import illustrative numbers from the design conversation as personal facts. Seed the names CPTS and JavaScript as optional drafts. Confirm the intended February date and year, whether CPTS means the learning path or also certification, the remaining curriculum, daily minimums and exam timetable before making a forecast. Ask for actual availability and fixed commitments. Suggest the device time zone and allow changes.

An effective onboarding flow asks for one detail at a time. Offer manual entry at each step. Device access, cloud file uploads and AI processing each have separate consent. The app stays useful when a permission is refused.

# Scheduling and learning
## Deterministic planning rules

1. Normalize deadlines into actual instants with their time zones. Associate work with a separate productivity-day ID. An exam at 09:00 stays at 09:00 even when the productivity day crosses midnight.
2. Reserve fixed events, travel, preparation, accepted breaks and protected rest. If a fixed event falls inside morning preparation, show it immediately. Never move the event silently.
3. Turn each goal into milestones, completion criteria and units. Validate the dependency graph before saving. Unlock percentage-based successors only when the underlying criteria are met. Count shared effort once while updating each applicable goal.
4. For each remaining unit use a manual estimate first, then comparable recent active durations, then an editable initial estimate. Keep wall time, focus time and content duration distinct. Include genuine note-taking and practice. Exclude confirmed distractions and pauses.
5. Reserve approved daily minimums for active external courses during exams. Allocate remaining capacity to work with the least slack, upcoming assessments and high user priority. Prefer suitable energy windows and avoid needless topic switches.
6. Place 50/10 blocks, respect prerequisites and allow partial blocks at natural boundaries. Recompute the uncompleted portion when tasks run long, a nap ends or a commitment changes. Freeze completed history.
7. Validate the candidate plan, show conflicts and commit against the version that was read. Store the prior state for undo. When a later edit conflicts with undo, preview a compensating change instead of overwriting it.

## Feasibility and forecast

Use **slack = available focus minutes before a deadline − required focus minutes due by then**. Deduct protected time once. Check each deadline and dependency path, then try actual placement. Positive aggregate slack does not guarantee contiguous slots. A negative result requires a decision.

For example, if 300 focus minutes remain and 340 are needed, show a 40-minute shortfall. Compare an intensive plan using extra available time, a balanced extension and an exam-first option. Display what would slip, projected dates and daily effort for each. Never mark a conflict solved by silently dropping a minimum or shifting a deadline.

Estimate a completion range from observed variation. Label forecasts tentative until enough relevant history exists. A predicted finish is separate from the target. The user can correct any estimate and see the effect before saving.

## Learning boundaries

- Start the day after ten continuous minutes of permitted active-use evidence. If continuous detection is unavailable, expose a one-tap start and identify the missing permission. Keep the automatic requirement open for validation.
- Inactivity alone is weak evidence. Combine permitted phone movement, charging, device activity and past patterns. Treat uncertain sleep as provisional. Preserve the original day after naps, reverse false starts and let corrections guide later classification.
- Reset the distraction counter when focus resumes. Suppress it during intentional breaks and exclude unknown activity from automatic penalties. Deliver each of the 5, 15 and 30-minute interventions at most once per episode.
- Keep the baseline visible. Bound experiments by user-set limits and retain the reason, comparison window, outcome and rollback. Until limits are configured, suggest changes. Ask before changing the baseline.
- Use self-ratings, manually entered results, topic difficulty and time since review for revision. Distinguish an estimated mastery level from verified completion. A video playing in a tab is insufficient proof.
- The predicted end of day triggers a short review. Report completed effort, remaining work, causes and tomorrow's provisional plan. Missed reviews remain editable.

# System architecture
## Runtime responsibilities

| Component | Responsibilities |
|---|---|
| Windows | Tauri shell, React, TypeScript and Tailwind. One Rust background runtime owns the tray, desktop events, timers, plugin lifecycle and local AI worker. Release unused webviews. |
| Android | Kotlin and Jetpack Compose on Galaxy S25 FE. Device signals, responsive checklist, local timer, widgets, notifications, voice and deterministic planning when the PC is unavailable. |
| Shared planning logic | Prefer a portable Rust calculation library with a narrow Kotlin binding. Verify both platforms against identical scenarios. Keep device APIs outside the planner. |
| Supabase | Authoritative shared records, authentication, selected private files, plan versions, job queue and cross-device updates. Use server operations for coordinated changes. |
| Provider layer | One adapter per installed CLI. Query capabilities, dispatch authorized requests, normalize results and release idle processes. Keep later API transport separate. |
| Platform adapters | Isolate notifications, biometric unlock, file access, browser events and desktop actions behind explicit capabilities. Windows is the first desktop target. |

## How a change travels

**Phone or desktop → typed intent → permission checks → planner → versioned commit → device updates.** A conversational request also goes through the AI worker if language interpretation is needed. Its result is a proposed structured change. The planner owns times, conflicts and validation.

- **PC asleep, phone online.** Save manual tasks and run routine planning on Android. Place complex requests in the cloud queue. Label them pending. An explicit time entered in a form can be scheduled immediately.
- **Phone without a connection.** Keep an active timer and last permitted view available. Mark unsent edits locally with an operation ID. Never present them as synchronized. Full offline replication is outside the chosen cloud-first model.
- **Reconnection.** Fetch the latest version, deduplicate operation IDs, recheck deadlines, flags and approvals, then apply valid changes once. Ask about incompatible edits. Revoked permissions invalidate pending actions.
- **Two devices.** A change carries owner, origin, operation ID and base revision. Commit related records atomically. Use realtime messages as refresh hints and reconcile after gaps. A notification action on one device closes its counterpart.

## Module and plugin contracts

Every module declares a stable key, version, settings schema, dependencies, allowed data categories, action types and resource budget. It supports load, configure, start, suspend, stop, export and migrate. Isolate a failed connector so tasks and timers still work.

The effective switch is the intersection of release availability, parent flags, device choice, user consent and observed capability. Enabling a switch cannot grant operating-system or account permissions. A disabled parent stops child work, cancels queued jobs and notifications, detaches listeners, removes widgets and excludes its records from AI context. Preserve stored data and preferences. Re-enabling does not replay stale actions. If a device is unreachable, show revocation pending until it acknowledges the change.

Disable the internal calendar module to hide its timeline and stop its event handling. The task engine and existing deadline constraints still function. Disabling the assistant leaves manual planning available. Required integrity checks are outside optional flags.

## Deferred content interface

The resource manager holds opaque resource IDs, safe user-supplied labels, links, file attributes, task associations and availability. Provide explicit open and user-selected sync actions. Use metadata for possible duplicates and ask before merging. Do not read lesson bodies, capture their screens, transcribe audio, embed text or send materials to a provider. Apply the same boundary to voice, memory, browser and desktop context.

A separately packaged future workspace may request a scoped resource grant, run a content operation and return a result with source references. Register contract names only. Ship no content worker, active reader, indexing job or provider route. A flag alone must not activate it. Course intake may accept an explicitly identified schedule or curriculum list with a metadata preview. If it cannot be separated from lesson content, use manual entry.

# Assistant and privacy
## Provider orchestration

Codex, Antigravity and OpenCode are requested desktop adapters. No provider has been verified in this design exercise. Before enabling one, check its installed version, supported noninteractive invocation, cancellation, structured responses, actual data destination and resource cost. If a supported interface is missing, show unavailable and keep that integration open in the release checklist. Do not silently substitute a cloud API.

1. Classify the request and permitted context. Remove excluded data before constructing a prompt. Local CLI execution does not establish local inference. Disclose the actual destination before enabling a provider.
2. Filter by user-approved providers, task capability, data permissions and availability. Honor manual pins. Otherwise use priorities, recent success, latency and available usage signals. Unknown limits stay unknown.
3. Run one provider by default. Optional collaboration can compare independent proposals only when the user enables it and allows each recipient. Recheck every fallback. Never broaden a grant to make a request succeed.
4. Validate a typed proposal against schedule constraints and the action policy. Keep observations, planning, permission checks and execution separate. Treat provider output as a suggestion, never as executable instructions.
5. Save the decision, relevant status, provider and elapsed time. Do not log private payloads by default. Finish, cancel or expire each job. Release resources once idle.

## Memory and consent

The assistant speaks concise, professional Egyptian Arabic. The proposed UI and reports default to English. Conversation, notification, voice, report and UI languages are independent. Allow push-to-talk, opt-in wake word, interruptible speech, separate local and cloud speech provider grants, and quiet modes.

A memory has a type, provenance, creation date, confidence, permitted uses, review date and optional pin. Separate explicit facts, observations, inferences and forecasts. A user correction takes precedence. Forgetting must exclude the item and its derived summaries from future context. Support inspect, edit, pin, revoke, export and delete. Keep provider histories distinct from app-managed memory.

| Data class | Proposed starting location | Control |
|---|---|---|
| Tasks, schedules, goals, settings and aggregate insights | Supabase | Owner scope, export and deletion |
| Conversations and learned memories | Supabase when enabled | Separate retention and provider allowlists |
| Detailed app activity and browsing | Local device | Private mode, exclusions and pause |
| Screen observations | Optional ephemeral local processing | Exclude private and study surfaces before acquisition. Discard immediately. Disable when exclusions cannot be guaranteed. |
| Voice audio | Temporary processing | Visible microphone state and explicit remote processing opt-in |
| Study files | Local by default | Per-file sync and no AI access |
| Credentials and local unlock keys | Operating system credential facilities | Never include in sync, messages or provider context |

## Action policy

Set permissions per action and device. Offer deny, ask and allow within a named scope. Suggested initial choices are automatic flexible scheduling, explicit grants for opening approved apps and files, confirmation for file changes, closing apps or external communication, and denial for unconfigured operations. Protect significant and irreversible changes even when routine replanning is enabled. Undo applies to application schedule changes. It cannot retract an external message.

Use Windows Hello and Android biometrics with PIN fallback for local unlock. Account authentication is separate. Emergency stop cancels active automation, rejects queue claims and pauses monitoring. Show any operation that already completed. Resume explicitly. Maintain a minimal action history with revisions and outcomes.

# Screen specifications
## Desktop and mobile

| Surface | Windows | Galaxy S25 FE |
|---|---|---|
| Onboarding | Confirm device, language, account, provider capabilities, initial goals and per-module permissions | Link account, set local unlock, select widgets and request signals only when relevant |
| Today | Collapsible navigation, timeline next to checklist, progress, current focus and persistent assistant bar | Next action first, checklist and timeline switch, thumb-accessible capture and voice |
| Goal detail | Editable roadmap, dependencies, estimated finish, workload and scenario comparison | Milestones, unit completion, deadline warnings and a compact comparison |
| Plan review | Side-by-side old and proposed blocks, reason, protected items and approval | Ordered change list with accept, adjust and undo |
| Focus | Quiet timer, optional floating widget, extension controls, resource links | Timer, pause, complete, break and private notification actions |
| Module workspace | Enabled modules get records, history, progress and relevant settings | Quick entry, status and drill-down per module |
| Library | Metadata filters, linked tasks, local availability, open and selective sync | Shared links, device availability and explicit download or open |
| Assistant | Conversation, provider, pending approvals, context sources and emergency stop | Voice, text, pending PC indicator, approval and cancellation |
| Review and analytics | Planned versus actual, deadlines, habits, pace and productivity-day or calendar view | Evening summary, nap correction, missed items and daily trends |
| Controls | Flags, integrations, devices, storage, performance, memory, provider routing and audit trail | Per-device overrides, privacy pause, permissions, language and notification controls |

## Interaction details

Use separate named layouts per device with resizable widgets, density and accent choices. Support keyboard navigation, accessible labels, visible focus, reduced motion, light and dark themes, RTL and mixed-script text. Never rely on color alone for urgency. Every screen must handle empty data, stale data, revoked permissions and pending synchronization.

The Windows tray exposes quick capture, current timer, a configurable launcher and stop. Test shortcut conflicts, multiple monitors and fullscreen hiding. Android provides interactive widgets, quick settings, share targets, shortcuts and a persistent active timer where supported. Hide private details on locked devices.

Route a reminder to the active eligible device and deduplicate by event and occurrence. Dismissal and completion synchronize. Escalate only unanswered important reminders allowed by the user. Respect sleep, meetings, gaming and focus. Bundle low-priority notices. Make both spoken alerts and sounds optional.

# Release and verification
## Coordinated work for one release

These are internal engineering workstreams. The delivery decision is one complete release. A team can integrate and test partial builds without presenting one as the requested application.

| Workstream | Output | Acceptance evidence |
|---|---|---|
| Compatibility | Provider, browser, Samsung and platform capability matrix | Test each requested interface with explicit consent. Identify restricted or unsupported features early. |
| Core and data | Contracts, migrations, owner isolation, flags, configuration, sync and app updates | Two accounts, two devices, denied-access tests, migration recovery and switch-off tests |
| Planning | Goal graph, forecasts, day boundaries, timers, adaptive learning and revision | Deterministic fixtures agree on both clients. No silent deadline changes. |
| Windows and Android | Full screens, widgets, voice, alerts and low-memory operation | Physical device runs, accessibility, permission denial and battery measurements |
| Assistant | Provider routing, shared memory, approvals, action history and emergency stop | Cancel, expire, retry and fallback without duplicate actions or broader data access |
| Modules and integrations | Every registered release module and connector | Per-feature working demonstration, permission checks, resource release and no hidden monitoring |
| Release | Signed installation, updates, rollback, export, documentation and support diagnostics | Complete release checklist, regression results and owner review of unresolved constraints |

## Performance budget

Targets below came from planning and have not been benchmarked. Measure the whole application process tree, including its webview and helpers, using a consistent memory metric. Record individual AI processes separately and report the combined total experienced by the user. Never hide provider cost in a separate total.

| State | Proposed target |
|---|---|
| Rust background core alone | 20–50 MB |
| Tray plus basic monitoring | 30–80 MB total |
| Floating widget | 60–120 MB total |
| Full dashboard | 150–300 MB total |
| Idle CPU | Below 1% on the agreed test machine |

Test a cold start, 15 minutes idle, repeated dashboard open and close cycles, an hour of focus tracking, a provider job and an overnight run. Record median, peak and memory after cleanup, together with device, build and enabled features. Check Android battery drain separately. Use lazy listeners, bounded queues, shared resources, unloadable views and no continuously running model by default.

## Release checks

| ID | Scenario | Expected result |
|---|---|---|
| T01 | Interrupted phone use, then 10 continuous minutes | No early trigger. One wake event and one 60-minute preparation window. |
| T02 | False wake, nap, midnight study and next-day exam | No duplicate day, no lost work and no shifted exam. Correcting sleep recalculates the report. |
| T03 | Outing added during exams | Include travel, preserve minimums and show changes. Undo safely after a second-device edit. |
| T04 | Goals exceed capacity | Show at least three feasible trade-offs or explain why none fits. No deadline changes without acceptance. |
| T05 | PC offline and a pending request expires | Android timer and routine scheduling continue. No stale execution or repeated side effect on reconnection. |
| T06 | Disable a module during a session | No further monitoring, scheduling, alerts or provider context for that module. Settings survive. |
| T07 | Material opened during desktop tracking | No lesson text, frames, audio or file contents reach AI, logs or memory. File sync requires a separate user action. |
| T08 | Distraction, break and an extended focus block | Three reminders at most per episode, none during a break. No automatic blocking or overlap with a fixed event. |
| T09 | Provider unavailable or permission revoked | Fail closed, disclose status and use only an already authorized fallback. |
| T10 | Both devices act on one reminder | One completion and one synchronized dismissal. |
| T11 | Language switch and mixed Arabic speech | Independent settings persist. Dates, code terms and reading direction stay clear. |
| T12 | Two accounts and private records | No cross-owner rows, file links, queued jobs, provider history or mixed configuration. Test access and deletion. |
| T13 | Whole release inventory | Demonstrate all modules and requested integrations. Log any missing capability as unresolved. A disabled placeholder is insufficient. |
| T14 | Resource measurements | Attach measurements for all specified states and record deviations before release. |
| T15 | Low confidence or restricted phone signals | Explain uncertainty, offer manual correction and report unsupported automatic behavior accurately. |

## Decisions left for implementation

Confirm provider support, Android signal availability, browser and learning-platform interfaces, permitted notification behavior and real resource budgets on the target devices. The feature register describes intended behavior. It is not evidence that a third-party service grants access. Record capability, observed result, device, version and date for each verification.

Select actual device permissions, language defaults, routine-action grants, data retention and the app's name during setup or design review. The user's choice of a complete release does not enable deferred content analysis, external calendars or commercial features.

# Data model
## What gets stored

The companion file **Planner-schema.sql** defines 26 proposed tables for PostgreSQL with Supabase account references. It is a review artifact. The schema has not been applied to a live service.

| Area | Tables | Relationship |
|---|---|---|
| Identity and configuration | profiles, devices, switches, access_rules, data_rules | Each owner has a profile and devices. A null device means an account-wide rule. Narrower device settings can restrict it. |
| Module data | module_records | Versioned typed fields per module. Validate against the module contract before accepting a record. Only sync approved fields. |
| Learning goals | goals, criteria, dependencies, tasks, task_credits | A goal has multiple criteria and conditional prerequisites. One task may contribute to several criteria. |
| Timeline | days, intervals, commitments, plans, blocks | Actual intervals remain separate from proposed blocks. A day can have several revisions and at most one active plan. |
| Revision and library | topics, reviews, resources, resource_links | Ratings inform revision. Resources link to tasks by opaque ID. Store local paths only in a device mapping. |
| Assistant | messages, memories, requests, action_history | Retained context follows data rules. Jobs reference origin, worker and plan. Keep minimal outcomes separate from conversation data. |
| Delivery and sync | notifications, operations | A unique occurrence key coordinates devices. A unique operation ID makes retries identifiable. |

## Implementation contracts

- Scope each key and link to the owner. Require a valid account for shared writes. Version-check updates and reject stale proposals. Keep privileged server credentials off both clients.
- **Commit a plan** in one operation. Check the expected version, validate constraints and cycles, mark the old plan superseded, store the new blocks and record the operation ID. Return the existing result on replay.
- **Claim a queued job** with a bounded lease. Require an eligible non-revoked worker, a pending unexpired request, current flags and valid grants. On completion verify the state again. Never automatically retry a non-repeatable action with an uncertain outcome.
- **Acknowledge a notification** by owner and occurrence. When one client completes the task, atomically close the reminder and cancel escalation.
- **Forget or export data** by category, including derived records and local caches. Show pending work when a device cannot be reached. Keep retention and deletion rules explicit.
- **Validate before deployment.** Define narrow operations, grants, device enrollment, file policies, subscriptions, per-module field contracts, deletion ordering and migration recovery. The SQL sketch alone does not implement synchronization or authorization workflows.

## Local validation scope

The schema loads in an isolated PostgreSQL-compatible PGlite database with stand-ins for the account table and ID function. Tests check duplicate account-wide switches, cross-owner references, self-dependencies, invalid day windows and revision increments. They do not exercise live Supabase identity, storage, realtime, row policy enforcement or device permissions.

## Feature registry

See the [feature requirements](Feature-registry.csv) and the [implementation matrix](Implementation.csv).
