# Connections in 0.10

Under **Settings → Connections**, choose a source and turn it on. Sync and aggregate AI context each have a separate switch. Leave both off to keep imports on this device. The task, course, fitness and knowledge destinations also have their own controls. Opening a link or sending a draft requires a separate action.

## Courses on either device

Choose Udemy, HTB Academy or YouTube. Enable **Courses → Outline import** and **Import course totals**. Paste one line for each course. The fields are the title, total lessons and completed lessons.

~~~text
JavaScript | 40 | 7
Revision | ١٢ | ٣
~~~

Enter the deadline and time per lesson. Review the remaining lessons and save. The first course has 33 left. Starting progress is stored once. Duplicate names, completed counts above the total, dates in the past and invalid rows prevent the entire batch from saving. One batch shares one deadline. A course with all lessons complete is saved as finished. The feature does not visit lessons or download course files.

## Windows previews

Enable the Windows and Tasks areas and allow one-time previews for the selected service. Paste a credential in the password field only in the app. The planner clears the field when making a request and does not save it. The built-in connectors do not poll. Inspect the results, select individual rows and save. The client discards stale results if an item changed during review. Previews read up to 50 entries per request.

| Service | What to supply | What can be saved |
|---|---|---|
| YouTube | A public playlist ID and YouTube API key | Titles and HTTPS references as tasks |
| Notion | A data source ID and an integration token with read access to the chosen source | Task title, link and a Done checkbox if returned. A second review can apply changes to simple, unlinked tasks. Nothing is written back. |
| Telegram | Private numeric chat ID and a dedicated bot token | Only a private message from the same sender starting with `/rustyday ` can become a proposed task. Other bot updates can be received in the response and are discarded. Use a dedicated bot with no personal traffic. No acknowledgements, replies or command execution. |
| Spotify | A playback session in the desktop app | Previous, play, pause and next. Nothing is imported. |
| Discord | Foreground tracking permission and its time estimate | Quiet reminders while Discord is in front. It cannot determine whether you are in a call. |

The built-in network connectors and playback controls were exercised with fixtures. Check sharing settings and account permissions before relying on a service. No personal credentials were used to test these connections.

## Samsung Health on Android 14 and later

Enable Android system, Fitness and Samsung Health. Choose steps today or sleep during the preceding 24 hours. Android requests the corresponding read permission. Tap the metric again after granting access. Saving is optional. The latest aggregate for each metric is kept in a separate encrypted phone vault entry. These totals stay outside sync, AI context and ordinary planner export. Use **Delete saved totals** to remove them. Revoking a permission prevents new reads. No health permission was granted in device testing.

## Custom metadata extensions on both devices

Choose **Custom integrations → Load example → Review permissions**. Register the extension, then switch it on. Registrations are local. The example permits up to five task proposals. Choose **Import from Study list** and paste a packet like this.

~~~json
{"from":"study","version":1,"rows":[{"type":"task","id":"one","title":"Review this week"}]}
~~~

Review before saving. A version 1 manifest declares an ID, name, version, permissions and a maximum of 1–50 rows. The supported permissions are `tasks` and `links`. Link rows need `type` set to `link` and an HTTPS `url`. Use lowercase IDs beginning with a letter, 2–32 characters long, with optional digits, hyphens and underscores. Each registration can be turned off or removed without deleting approved items. An import never runs scripts or grants access to planner data. Only user-pasted metadata is accepted. This is a limited extension format, with no third-party code execution.
