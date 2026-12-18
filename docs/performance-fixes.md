# Performance changes - 2026-10-28

Implemented the application-level fixes from the performance audit while preserving the existing page styles and layout.

## Changes

- Authentication releases navigation immediately after sign-in. Farm, Crops and Dairy entry data prepare independently in the background through the normal scoped cache. A slow Dairy response no longer blocks login or Crop navigation. The legacy bootstrap endpoint remains available, but the frontend no longer waits for it.
- Animal list queries project out inline photos while retaining identification, pregnancy, purchase and parent fields. Photos load separately through an authenticated owner-checked endpoint into the existing image positions. Concurrent desktop/mobile photo reads share the request. Existing stored photos remain untouched; this is not a storage migration.
- Animal category/search/status filters operate on the already fetched list. Category clicks require no additional request.
- Writes expire cache entries for the affected module and its totals, preserving unrelated module data and pending reads. Session isolation and stale-response protection remain in place.
- Crop activity/harvest/sale changes update current records, totals and timeline from confirmed server responses. Both server and client use the same dashboard calculation. Create/edit/delete no longer refetch the entire dashboard.
- Animal profile and pregnancy changes consume the confirmed record/breeding response. Ordinary profile edits omit unchanged photo uploads. Financial summary calculation is shared with the server. Mother details and computed pregnancy status remain available.
- Farm expense/feed/medicine/sale lists apply confirmed creates/deletes immediately, preserving date sorting even for backdated entries.
- Animal, Crop and ordinary Farm finance updates no longer reread a document just after writing it. Ownership reads, validation and successful-write acknowledgement remain required. Crop nested-map responses retain Firestore merge semantics.
- Heavy route components load separately, reducing the initial JS bundle. No CSS or font changes were made.

## Measurements and limits

For the same six-animal sample, the main animal-list JSON shrank from **578,351 to 4,692 bytes**, a **99.2% reduction**. Photos are fetched separately; this does not claim a 99.2% reduction in total bytes once every photo has loaded.

Two read-only post-change list measurements were **594 ms and 2,248 ms**, compared with **2,964 and 3,010 ms** before. These are development-machine controller timings, exclude browser/authentication/hosting, and are too few samples to establish production latency percentiles. Network/connection variability remains; a universal one-second cold load is not verified.

The production build now has a **465.33 KB** initial JavaScript asset (144.34 KB gzip), compared with the earlier single 633.20 KB asset (182.43 KB gzip). Other route chunks download as needed. CSS remains the same **111,099-byte `index-CRikcRLY.css`** artifact.

This change does not deploy the application, migrate attachments, add database aggregate documents, or paginate historical ledgers. Those larger-data improvements remain relevant as usage grows. Live latency and actual deployed region still require verification on the client's exact URL.

## Verification

- `node --test --test-isolation=none backend/test/*.test.js frontend/test/*.test.js`: **68 passing tests**. Covers ownership, photo projection, parent fields, cache races/scope, independent startup, update read counts, crop/animal calculations, date ordering, pregnancy status, and existing Dairy accounting/CRUD.
- `npm --prefix frontend run build`: passed with split route chunks.
- Browser verification uses isolated in-memory records with real controllers and mocked authentication/API transport. No live business records are changed. Checks cover login while a module is deliberately held, Crop create/edit/delete without extra reads, text appearing before delayed photos, shared photo requests, category filtering without a request, animal and pregnancy edits without follow-up reads, and mobile/desktop overflow.
- Existing Dairy browser regression passed supplier/payment CRUD, milk edits/deletes, zero extra mutation reads, no blocking save loader, and no JavaScript errors.

The browser checks establish behavior and layout stability; their mocked timings are not production speed measurements.
