# RUSTYDAY 0.11 · Release readiness

**95% estimated readiness** across the original 15 checks. The score is 57 of 60, up from 56 of 60 in 0.9. The new point is for an uninterrupted live provider fallback. The remaining three points cover release inventory and resource measurements. This score tracks acceptance evidence. It does not measure the fraction of development hours left.

Each [acceptance check](Blueprint.md) scores zero for absent functionality, one for implementation, two for isolated tests, three for an integrated demonstration and four for the full scenario on its intended platforms. Simulations alone cannot close a physical device or live service check.

The score includes evidence from the earlier releases and 0.10–0.11 tests. Speech tests used a generated sentence. Notification timing was simulated, with delivery checked separately on the phone. Repeated tests with test-only fixtures did not add records to the personal account.

| Check | 0.7 | 0.11 | Strongest evidence so far |
|---|---:|---:|---|
| T01 · Ten-minute wake | 3 | 4 | The Samsung test used actual unlock and activity timestamps with a synthetic planner. An interrupted interval stayed below threshold, 9:59.999 gave no day, and ten minutes created one 60-minute preparation period with no duplicate. The measured time is a proxy for use. Android may delay delivery. |
| T02 · Sleep day | 4 | 4 | Windows and Android corrected a false wake, retained a 30-minute nap in one day, counted a midnight session across two dates, preserved the original records and exam, and rejected a duplicate closure. Emulator UI confirmed correction and nap totals. |
| T03 · Replan | 4 | 4 | Both native planners previewed the outing, added travel on both sides and preserved the minimum and exam. A separate two-client PostgreSQL test edited the desktop outing on the phone and verified that desktop Undo refused to overwrite it. Undo after a live conflict is a separate test. |
| T04 · Workload | 4 | 4 | Each platform ran the packaged planning rules with two targets and a 14-day reservation. All three alternatives identified both missed targets and explained the conflict. The comparison returned no write. Browser UI tests also exercise the comparison dialog. |
| T05 · Offline | 4 | 4 | The Samsung pulled a Windows plan, completed work and started a timer without network calls during those actions. Windows read the result on reconnect. The live claim function refused expired and cancelled work. The two-client editor test also removed expired requests. |
| T06 · Feature controls | 4 | 4 | Switching off Courses during a test session ended focus and activity sampling. Both authorized simulated providers excluded the saved course memory. The packaged planning logic under both platform settings removed work, reminders and alarms and rejected stale actions after reload. Turning off Activity awareness while a sample was pending stopped callbacks and preserved child preferences. |
| T07 · Material privacy | 3 | 4 | Synthetic foreground and provider tests excluded private lessons, notes and restricted pins. Live disposable storage tests confirmed separate file approval, rollback of a revoked new upload and cancellation of a download. Regression tests cover revocation. No study material was read. |
| T08 · Focus | 3 | 4 | A simulated 42-minute episode with a break and extension respected the three-alert cap and fixed events. Physical S25 FE notification tests delivered three labeled reminders and rejected duplicates. There was no automatic blocking. |
| T09 · Provider policy | 3 | 4 | The Windows provider path returned an expired-session error for OpenCode, then an authorized Codex call answered a synthetic request in Arabic in one live run. Separate regressions cover revocation and discarded replies. OpenCode still needs a renewed login for successful primary use. |
| T10 · Duplicate actions | 4 | 4 | Both native clients checked the same task from separate copies. One course credit survived in Supabase. The phone dismissal reached Windows, stale replay failed to reopen the reminder, and only one concurrent claim succeeded. |
| T11 · Language | 3 | 4 | Independent UI and report settings persisted. Mixed Arabic-English planning and RTL displays were tested. A generated Egyptian Arabic sentence with JavaScript and a time range was transcribed locally on both target devices. Mock UI events and a generated signal exercised draft review and cancellation. Testing identified word substitutions in Egyptian speech. A wider decoding window was checked against public clips. The new default still needs personal confirmation. |
| T12 · Accounts | 4 | 4 | Live tests verified two users, separate Windows and Samsung sessions, token renewal, Realtime, row isolation, rejected cross-owner updates and deletes, private file access, signed link denial and cleanup. A linked profile also rejects a second owner in the editor. |
| T13 · Release inventory | 2 | 2 | Both devices have local dictation and reviewed imports. New [connections](Connections.md) have fixture coverage. Android release signing passed with a temporary key. Full live connector demonstrations, localization, signing identities and distribution remain open. |
| T14 · Resources | 3 | 3 | [Memory results](Memory.md) include repeated Windows launches, an installed phone sample, a 15-minute Windows idle check on 0.10, mixed workloads and decoder comparisons. An uninterrupted idle run on the final build, an hour of active focus tracking, overnight use and attributed battery costs remain open. |
| T15 · Restricted signals | 4 | 4 | In the original restricted-access test, the S25 FE reported no Usage Access. The user later opted in and the upgrade retained that grant. The instrumented planner showed the access explanation, made no automatic day and accepted manual wake entry. Separate UI and low-confidence tests exercise fallback. |
| **Total** | **52** | **57** | **60 possible** |

## Remaining checks

- Verify long-term background delivery across sleep, restart, and power restrictions with explicit Android permissions.
- Check personal microphone accuracy and notification scheduling under changing power conditions.
- Verify OpenCode with renewed credentials, exercise cancellation against a live provider, and measure full app plus provider costs over longer sessions.
- Complete the remaining [release inventory](Release-checks.md), service connections, production signing and update distribution.
