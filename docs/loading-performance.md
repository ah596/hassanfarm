# Login and data loading

> Historical findings: the subsequent application fixes and current behavior are documented in [performance-fixes.md](performance-fixes.md).

## All-module startup (latest change)

After Firebase authentication, `/api/bootstrap` prepares the Farm dashboard, saved crop seasons and Dairy supplier summaries in one authenticated response. The existing data loaders run nine owner-scoped Firestore reads in parallel. The login button says **Preparing modules...** until all three datasets are installed in the current session. Restored sessions use the same preparation and show a retry/sign-out screen if it fails. Login and the auth observer share a single startup promise, including in React StrictMode.

Each module initializes its first render directly from that prepared snapshot. Within the freshness window it sends no additional data request. Later visits can display the previous snapshot while refreshing in the background; saving expires cached reads while retaining the visible snapshot. Dairy also applies the confirmed mutation directly to its screen and cache, avoiding a follow-up read. Account changes and sign-out discard snapshots and prevent old startup responses from populating another session.

Read-only startup measurements against the configured Firestore database (6 animals, 1 crop season, 3 suppliers): **3.492 s cold**, **0.657 s / 0.573 s warm**, **6,008 response bytes**. This time is visible during login preparation; it has not disappeared or been counted as sub-second authentication.

Fresh browser sessions tested each module as the first destination, using the real read-only startup payload and mocked Firebase sign-in/API delivery. First click-to-render timings were **Farm 156 ms, Crops 110 ms, Dairy 130 ms**. Across all nine entries the range was **59–176 ms**, with one startup request per session and zero extra module requests. These are local rendering measurements after preparation, not production end-to-end login measurements.

The local backend on port 5000 was still running old code and returned 404 for `/api/bootstrap`. It was identified and restarted. `npm run dev` now uses `node --watch` so backend edits reload automatically. Production needs a combined frontend/backend deployment; existing deployments do not get local source edits.

## Findings and changes

- Login previously posted `/auth/login` from both `login()` and the Firebase auth observer. Navigation waited for one request and the Farm loader tracked both. The observer now syncs profile metadata once per sign-in, in the background, without the page loader. Firebase authentication and API token verification remain required.
- Firestore now uses the Admin SDK REST transport for request/response operations. `FIRESTORE_PREFER_REST=false` restores the previous transport if required. This application does not use Firestore snapshot listeners.
- Dashboard and financial reports select only the animal fields needed for calculations. Dashboard responses omit internal per-animal calculation records, which previously included embedded photos.
- Animal details include the existing financial summary in the same response. Edit no longer sends a second request that repeats the same five database reads. The standalone summary endpoint remains available.
- Dairy supplier lists and crop reports each use three parallel, owner-scoped queries and group results in memory. Previously each supplier/season triggered two additional queries.
- Reports fetch the selected tab instead of eagerly fetching all four reports.
- The browser reuses concurrent GET requests and keeps recent responses fresh in memory for 30 seconds (up to 20 responses; ordinary fetched responses above 1 million characters are not retained). The three complete startup snapshots are primed directly. Responses are scoped to the authenticated session, discarded on account changes/logout, and invalidated before and after each data mutation. Reads during a write are not cached; old in-flight responses cannot restore invalidated cache entries. Abortable requests, non-JSON response types, auth endpoints, and requests with `cache: false` bypass reuse. Read responses are not persisted to browser storage. Dairy retains only a pending payment request fingerprint and request ID in session storage to make retries safe. Edits from another device can take up to the reuse window to appear on a subsequent page visit; expired module snapshots refresh in the background.
- Authentication prepares all three module entry datasets before the module chooser becomes available. A refresh or new session starts with an empty cache and performs fresh preparation.
- Financial calculations now join animals to sales through an indexed map, avoiding repeated scans as record counts grow. This is an application-side join: the configured database is Firestore **Standard**, while [server-side subquery joins require Enterprise](https://firebase.google.com/docs/firestore/pipelines/perform-joins-with-sub-pipelines).
- Database metadata confirms Firestore is in `asia-south1` (Mumbai). `vercel.json` now pins the API to `bom1` (Mumbai) for the next deployment. The previously deployed region has not been verified; the repository had no region override. See [Vercel region configuration](https://vercel.com/docs/functions/configuring-functions/region).

## Measurements

Read-only measurements against the configured Firestore database on 2026-10-27:

| Check | Before | After |
| --- | --- | --- |
| First Firestore read in a fresh process | 13.09 s, gRPC | 3.58 s, REST |
| Animal records read for dashboard (6 animals) | 578,032 bytes | 945 bytes |
| Warm projected dashboard query batch | — | 0.57 s (another run: 0.69 s) |
| Actual dashboard controller, repeated reads | — | 0.59–2.91 s; response 617 bytes |
| Dairy list with 8 suppliers | 17 queries | 3 queries |
| Crop report with 8 seasons | 17 queries | 3 queries |
| Animal details + summary | 10 queries | 5 queries |
| Report types fetched on initial mount | 4 | 1 |

The transport comparison uses separate processes; the full-field and projected batches within each process run sequentially. Connection warm-up and network variability affect those timings, so the timing difference is not attributable solely to field projection. The byte reduction and query counts are deterministic for the measured fixture/data.

Browser regression checks with mocked Firebase authentication/API responses confirmed that a deliberately stalled profile sync does not delay navigation or cover a ready dashboard, only one sync is sent, and hidden report tabs are not fetched. Navigation measured approximately 0.33–0.35 s in that mock test; it is **not** a production authentication latency measurement.

The follow-up browser check measured 0.25 s to revisit a cached dashboard with no new dashboard request. It also verified one shared dashboard request across prefetch/mount/StrictMode, one animal request for simultaneous and recent reads, and a new dashboard request after a mocked edit. This is cached browser rendering, not a fresh database round trip.

The one-second target is reached in some warm runs, but is not consistently met. Repeated controller reads ranged from 0.59 to 2.91 seconds. [Firestore Query Explain](https://firebase.google.com/docs/firestore/query-explain) confirmed that each underlying query used the `(userId ASC, __name__ ASC)` index, scanned only the matching records (6 animals and 0 records in the other four collections), and spent approximately 2–14 ms in database execution. The much larger wall time is outside query execution; connection, client and network overhead remain relevant. No additional index is justified by these results.

Live timing also includes Firebase authentication, API hosting cold starts, network distance and browser downloads. Deploy the frontend and backend together with the Mumbai region setting, then measure a fresh login on the deployed host as well as subsequent loads. A one-second end-to-end deployed login has not been verified.

## Verification

```powershell
npm --prefix backend test
npm --prefix frontend test
npm --prefix frontend run build
git diff --check
```

On environments that disallow test runner child processes, use:

```powershell
node --test --test-isolation=none backend/test/loading-performance.test.js
node --test --test-isolation=none frontend/test/readCache.test.js
node --test --test-isolation=none frontend/test/moduleStartup.test.js
```

The regression suites check financial totals, bounded response sizes, projected fields, constant query counts, owner isolation, equivalence of the bundled animal summary, request reuse, expiration, failed-request retries, cache limits, overlapping writes, stale-response/account-switch races, all-module readiness, partial-response rejection, and startup retries.
