# Project performance audit — 2026-10-28

> Historical findings: the subsequent application fixes and current behavior are documented in [performance-fixes.md](performance-fixes.md).

## Conclusion

The remaining delay has multiple causes: cold connection/client overhead, serial database round trips, large inline images, full refreshes after mutations, and broad cache expiration. The sampled database queries use indexes and execute much faster than their observed wall time. A missing join or index is not established as the main cause.

This audit changes no application behavior and writes no business records. Existing performance and Dairy changes remain in the working tree; their deployment was not verified. The reported 10–25 second live delay was not reproduced in this audit. The exact live URL and an authenticated browser/network trace are still needed to attribute that delay.

## Fresh measurements

Read-only controller calls from the development computer to the configured Firestore database, with the current working-tree code. These exclude browser download/rendering, Firebase login/token verification, HTTP routing, and deployed-function startup. They are small samples, not production percentiles or load tests.

Startup was measured in a fresh child process, followed by two repeats:

| Operation | First process call | Repeat calls | Response bytes |
| --- | ---: | ---: | ---: |
| All-module bootstrap | 3,566 ms | 638 / 594 ms | 8,735 |

The endpoint sweep used one process after an initial owner lookup. Its first measurements are **not** individually cold starts. Query counts count SDK get calls, not billed document reads. Sample owner: 6 animals, 1 crop season, 4 visible Dairy suppliers. The sampled Farm expense/feed/medicine/sale collections were empty; these timings do not establish performance with large ledgers.

| Controller | First / second call | Database get calls | JSON bytes |
| --- | ---: | ---: | ---: |
| Farm dashboard | 3,322 / 592 ms | 5 | 617 |
| Animal list | 2,964 / 3,010 ms | 1 | 578,351 |
| Animal details | 3,629 / 1,111 ms | 5 | 797 |
| Expenses | 565 / 532 ms | 1 | 15 |
| Feed | 534 / 518 ms | 1 | 11 |
| Medicine | 621 / 534 ms | 1 | 15 |
| Sales | 573 / 558 ms | 1 | 12 |
| Profit report | 3,136 / 546 ms | 5 | 1,124 |
| Sales report | 589 / 600 ms | 5 | 11 |
| Expense report | 1,056 / 574 ms | 2 | 11 |
| Monthly profit report | 634 / 569 ms | 5 | 282 |
| Crop seasons | 567 / 541 ms | 1 | 336 |
| Crop operations dashboard | 1,118 / 1,234 ms | 4 | 5,033 |
| Crop reports | 705 / 672 ms | 3 | 146 |
| Dairy suppliers | 1,495 / 631 ms | 3 | 7,750 |
| Dairy supplier details | 587 / 583 ms | 3 | 1,315 |

The sampled animal detail record has no image; it is not representative of image-heavy details. The animal list contains 573,383 bytes of inline image data: **99.1% of its JSON response**. This proves payload bloat; the measurements do not isolate what fraction of its three-second read is caused by transfer versus connection overhead.

Firestore Query Explain was run three times on owner-filtered, projected queries for animals, expenses, feed, medicine, and sales. All used `(userId ASC, __name__ ASC)`. They scanned 6 matching animal documents and zero documents in the four empty collections. Server execution was 2.5–84.2 ms, while wall time was 533–3,167 ms. Warm runs executed in 2.5–9.1 ms with 533–603 ms wall time. Most observed time in this sample is outside database execution; it cannot be attributed to a specific network/authentication component from these measurements alone.

## Confirmed code paths causing waits

1. **Login blocks on all three modules.** `frontend/src/context/AuthContext.jsx:24` and `frontend/src/lib/moduleStartup.js:7` wait for `/bootstrap` before releasing protected routes. `backend/src/controllers/bootstrapController.js:6` loads Farm, Crop, and Dairy concurrently, with nine database queries in total. The slowest module holds the session. This makes subsequent entry screens quicker but moves the wait to login. Only `/dashboard`, `/crops`, and `/dairy/suppliers` are primed; animal lists and operation/detail pages still need reads.

2. **Updates perform serial database work and then refresh again.** `backend/src/controllers/cropController.js:129` reads an activity, writes it, then rereads it. `frontend/src/pages/CropDashboard.jsx:62` waits for that save and then reloads the dashboard, whose backend first reads the season and then three related collections (`cropController.js:227`). Thus an activity edit followed by refresh traverses five serial database phases, even though three of the final reads are parallel. Animal editing similarly rereads after writing (`animalController.js:322`) and the frontend awaits `load()` (`AnimalDetails.jsx:81`). Expense/feed/medicine/sale updates also use read-write-read. Actual write latency was not measured because this audit does not modify live records.

3. **Several flows fetch more than the changed record.** Pregnancy refreshes full animal details after breeding changes (`Pregnancy.jsx:56`), including four financial queries. Animal deletion calls the full list and then a filtered list (`Animals.jsx:104`); filtered URLs are separate cache keys. Farm finance pages reload lists after create/delete. Dairy now applies confirmed mutation responses to its current view/cache without this follow-up GET (`DairySupplier.jsx:65`); that improvement has not been applied throughout Farm and Crops. Dairy writes still need their database ownership/validation checks.

4. **Images are embedded in records and JSON.** Animal uploads create data URLs (`AddAnimal.jsx:109`) and `listAnimals` returns full records (`animalController.js:40`). Even selectors such as Profit Calculator fetch this full list. Spray/Pesticide accept files up to 700 KB and embed them in activity details (`SprayActivity.jsx:28`, `PesticideActivity.jsx:25`). Crop dashboards fetch every activity, including these images, regardless of the selected stage. No receipt images were present in the sampled crop payload, so this is a growth risk rather than a measured cause there.

5. **Every mutation expires all cached modules.** `frontend/src/lib/readCache.js:8` expires every response before and after writes, including unrelated modules. It preserves snapshots, but future reads need the network again. Freshness is 30 seconds; large ordinary responses above one million characters are not retained. `api.js:46` uses a blocking request loader for uncached reads, making each miss more visible. No general backend result cache was found.

6. **Lists and totals read unbounded history.** Animal/finance lists download all owner records and filter/sort in JavaScript. Dashboard/report totals read history on every request. Dairy directory uses three parallel queries, which fixes per-supplier query multiplication, but still reads all owner entries/payments to calculate balances (`dairyController.js:21`). Growing data will increase transfer and calculation costs unless summaries/pagination are added without losing opening balances.

7. **Initial frontend code is bundled together.** `frontend/src/App.jsx:4` statically imports the module pages. The existing local build contains one 633,203-byte JavaScript asset (uncompressed). This adds initial transfer/parse work on mobile; it does not explain every later update delay. Build size is from the existing artifact, not a new build during this audit.

8. **Some creates have additional sequential steps.** `saleController.js:21` looks up the animal and existing sale, allocates an ID through a counter transaction, writes the sale, and updates the animal in sequence. `services/idGenerator.js` uses shared counters. These add round trips; counter contention under load is a risk, not a demonstrated current bottleneck.

## Recommended implementation order

1. Apply confirmed-response updates to Farm/Crop forms and lists, preserving server-authoritative financial calculations and handling concurrent edits. Remove avoidable post-write rereads while retaining authorization, validation, and transaction safety. Keep the current view visible during background reconciliation.
2. Move photos/receipts to object storage; return thumbnail/attachment URLs. Introduce lightweight animal selector/list responses and fetch full attachments only when needed. Plan migration of existing inline images; do not discard them.
3. Scope cache invalidation to affected entities and dependent totals. Prioritize the selected module at login and prefetch other entry data in the background, rather than requiring every module before navigation.
4. Introduce paginated lists and maintained monthly/account aggregates, including correct carry-forward balances. Keep aggregate updates atomic/idempotent and verify against the ledger before relying on them.
5. Split module bundles. Verify that the deployed API actually uses the intended Mumbai region in `vercel.json`; a local configuration change is not proof of deployment.
6. Record end-to-end cold/warm login, list, detail, and save timings on the actual deployment and target mobile network. Separate authentication, API queue/startup, database operations, response bytes, and browser rendering; report p50/p95 with realistic datasets.

The one-second goal is already reached for some warm reads in this small sample. It is not yet consistently achieved for first loads, animal lists, operation pages, or verified end-to-end writes. A loader adjustment or an additional join alone cannot establish that target.
