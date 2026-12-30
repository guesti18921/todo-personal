# Mobile saving, recovery and offline launch

## What the user sees

The header's saving status opens a dedicated Saving screen. It shows active tasks, completed tasks and notes, the last successful device save and the last confirmed account synchronization. When data is saved locally, the offline status appears once in the header or in the mobile editor notice if the header is hidden. Conflicts and failures of local storage retain their separate warnings. Settings show whether offline startup is ready. Manual sync retries upload and then checks the cloud; success is never inferred merely from the browser's online flag.

Device snapshots remain account-scoped and retain pending edits, conflict state and the last confirmed synchronization time across restart. A browser with a cached account and notebook can open its own saved records while an expired token refresh waits for connectivity; signing out clears access to that cached account. Existing Android offline behavior is retained.

Network requests through Supabase have a 15-second abort timeout and preserve caller cancellation. A first notebook download interrupted by a network or server error retries after about two seconds, doubling to a one-minute base delay with up to 20% jitter. A reconnect or a return to the foreground can resume the download immediately. The current account generation protects against stale responses. Invalid local data, authorization errors and rate limits do not trigger this first-load loop.

Before any notebook request, the client asks Supabase for a session for the current notebook owner. Failed refreshes caused by connectivity, server errors or rate limits keep the corresponding retry state. The client never falls back to the public key for notebook access. An authorization rejection permits one replay of the same request with the current or refreshed user token. Concurrent requests share a refresh and forced refreshes are limited to one every 30 seconds per open notebook. An explicit permission denial (403) is not retried as a token error.

Background writes back off between attempts. A network change can expedite pending work after connectivity failures. New edits stay local during the wait. An HTTP 429 pauses automatic notebook requests for a minute unless a newer server response supersedes it. The user can retry manually. Browser network type changes are used where supported. Android also uses the native network listener. No authorization decision depends on the IP address. Tests simulate failed/restored connections and stalled requests; VPN providers, routing and Supabase reachability still require the owner's phone test.

## Conflicts

Uploads use conditional cloud revisions. When a conditional update matches no row, the client reads the remote state. It accepts only the immediately following revision with an exact copy of the attempted snapshot or a previous unconfirmed snapshot held in memory. It then sends any newer local changes against that revision. Other differences require comparison. After restart the older unconfirmed in-memory snapshot is unavailable, so a newer local edit can still require manual comparison. An unresolved conflict survives restart and suspends automatic uploads. Compare retrieves both copies and lists changed, missing and differently typed records. It does not change either copy.

Keep both combines their records. Unchanged IDs are deduplicated; different versions with the same ID retain the cloud version plus a new local-copy ID and label. Additional copies have reminders disabled to avoid duplicate notifications. Records missing from one side are retained, including deletions made on only one device; the UI states this before the choice.

Use cloud is a secondary expanded action. Both options first re-fetch and check the cloud revision/content and current local content, write an account-scoped recovery snapshot of both originals, and persist the selected notebook before changing the active state. If a read, backup, persistence or stale-preview check fails, the current notebook stays intact. A later concurrent cloud update is caught by the normal conditional upload.

Up to three recovery snapshots are retained under separate account-scoped local keys. The Saving screen lists them and offers export and confirmed deletion. Old copies are not silently overwritten: if the limit is reached, save the copies you need to files and remove an unwanted copy before retrying.

Deadlines and custom reminder dates must be real calendar dates with a year from 1000 to 9999. The editor checks them before saving. Normal export and import use the same range. Recovery snapshots remain downloadable even if an old record needs repair.

Both the browser and Android export the current notebook or a selected recovery copy as JSON. Android uses the system document picker. Import reads only the selected file, checks its size (up to 8 MiB), format and any declared owner, then shows a preview. Legacy files without an owner are allowed only when the user recognizes the file as their own. Confirmation merges entries without deleting existing records and disables reminders on newly imported records. A stale preview or failed recovery/local write stops the operation. Exported files are not encrypted and contain no Auth passwords or tokens. Device storage can still be cleared by the user or OS; an exported file is a separate copy.

## Browser offline shell

The scoped service worker caches the public HTML, JS and CSS shell after the first successful online visit. Supabase and account requests are never cached by the worker; account records stay in the existing account-scoped local snapshots. Preview navigation falls back to the cached HTML after failure or a four-second timeout. The in-app reminder banner requires an open page. Optional Web Push can deliver with a closed tab when supported, enabled and configured; it needs internet and permitted browser background operation. See `web-push.md`.

`scripts/version-offline.cjs` hashes the shipped HTML/JS/mobile CSS after webpack to version the worker cache automatically. Update asset URLs in `dist/index.html` and `dist/sw.js` together when changing filenames or query versions. Worker activation cleans only caches for its own path. Registering the shell requires a normal browser with service-worker support; embedded browsers may restrict it. The UI reports readiness only after worker activation.

## Validation

Automated storage tests cover recovery, stale previews, local changes during a delayed replacement request, offline conflict restart and restored connectivity. Compiled UI tests cover translated offline status, compare/keep-both, export and browser startup with an expired session and failed network. Worker-runtime tests cover public shell caching, offline navigation and exclusions; fetch tests cover timeout and caller cancellation. These mocks do not substitute for a real browser offline reload or physical VPN switching test. The owner tests those on their phone after publication. Current Android baseline: 0.5.4. A source change does not update installed APKs automatically; see `android-testing.md` for release checks.

