# Dairy review — 2026-10-28

Fixed and verified:

- Supplier details reuse the current month's startup snapshot immediately, while refreshing in the background. Both screens reuse the same statement ledger; the directory also identifies the all-time account balance separately.
- Supplier ownership, milk history and payments are read concurrently. History/payment queries include the authenticated owner. An ownership failure still rejects the response.
- Saving a daily milk record searches by owner, supplier and date instead of downloading all of that supplier's history.
- Editing an existing record preserves its saved rate unless a rate is explicitly supplied.
- Calendar iteration and month boundaries use UTC date arithmetic. The previous local-midnight conversion excluded the final day of a month in Pakistan and shifted calendar dates. Distinct collection dates determine received-day counts.
- Invalid month values and impossible calendar dates are rejected.
- A late detail response cannot overwrite the newly selected month. Initial failures expose Retry; refresh failures retain the existing screen with an error.
- Existing entry dates remain fixed during inline editing to prevent accidentally creating another record. Empty inline quantities are rejected. Payment submission is disabled while pending.

Validation:

- 26 backend/frontend tests pass, including four Dairy regression cases demonstrated failing before the fixes.
- Production frontend build passes (existing bundle-size warning remains).
- Mobile Chrome test with mocked authentication/API: supplier detail rendered from startup data in 59 ms while its network response was deliberately held. Month-switch race, milk edit, payment submission and failed-load retry passed without page errors.
- Read-only queries against the configured Firestore database verified the new compound lookup works without an additional index. Warm supplier-detail read: 547 ms. First measured read: 3,039 ms. These network measurements vary and do not establish a universal one-second cold-load guarantee.
- No real milk entries, payments or supplier records were changed during verification. Changes have not been deployed to production.

Run regression checks:

```powershell
node --test --test-isolation=none backend/test/*.test.js frontend/test/*.test.js
npm --prefix frontend run build
```


## Accounting audit

The implemented default is to carry unpaid balances and advances forward. Each statement follows:

`closing balance = opening balance + this month's milk amount - payments allocated to this month`

A positive result is remaining payable; a negative result is advance. Payments retain their actual paid date and the statement month they were allocated to. Paying an older statement later updates that statement and its subsequent opening balances; it does not count the payment twice. All-time account totals are shown separately from a historical statement.

- Milk line amounts use quantity (up to three decimals) times the recorded/effective rate (two decimals), rounded once to two decimals. Totals sum integer minor units.
- New backdated collections use the rate history. Existing entries retain their recorded rate. A supplier rate change does not reprice saved milk.
- A zero-quantity entry is Naga, not Received. Received days count unique dates with positive milk; the average divides by received days. Today's missing entry is Pending. Calendar days begin at the supplier's start/registration date. Dates use Asia/Karachi consistently on client and server.
- Daily saves replace that day's total. Stable document IDs prevent new concurrent daily saves creating duplicate records. Existing legacy duplicate days are rejected for editing rather than silently merged.
- Current UI payment submissions include a request ID retained across retries and reloads with unchanged details. The backend atomically creates the payment once and rejects reusing a request ID with different details. Legacy API callers without a request ID remain supported and do not receive this retry guarantee.
- Zero/negative payments, blank/non-finite numeric inputs, impossible dates, future actual collections/payments, and future statement payments are rejected.
- Directory totals keep each supplier's dues and advances separate; one supplier's credit does not offset another supplier's dues. Inactive suppliers remain visible for settlement and are included in totals.
- Editing/deleting a milk record recomputes its statement and later carry-forward balances without modifying saved payments.

Validation after the accounting changes:

- 45 automated checks passed, including five additional failures reproduced before their fixes: zero milk counted as received, new backdated entries using the current rate, unrounded amounts, empty/zero payment inputs, and Naga before registration.
- Production frontend build passed.
- Mobile Chrome exercised the actual controller logic using isolated in-memory records: opening balance, inactive dues, zero-milk edits, partial payments, lost-response payment retries, overpayment/advance, historical month switching, and deletion recalculation all passed with no page errors.
- Read-only audit of the configured farm owner: 3 suppliers, 13 milk entries, 5 payments. No duplicate daily groups, mismatched line amounts, future milk, invalid/negative amounts, non-positive payments, or orphan entries/payments found. Ledger identities reconciled.
- Real database writes: zero. No production deployment performed.


## Supplier/payment management and save responsiveness

- Supplier cards now expose Edit supplier and Delete supplier. The same form handles creation and editing with prefilled values, including rate and active status.
- Payment history exposes mobile-visible Edit payment and Delete payment actions. Amount/date corrections and removals update paid totals, remaining dues and advance immediately after server confirmation.
- Deletes require confirmation in the UI. Suppliers and payments are marked deleted on the server and excluded from normal reads and totals; historical records remain stored. Deleted payment request IDs remain reserved so delayed create retries cannot restore a removed payment. Owner and supplier ownership checks apply to all mutations.
- Dairy creation, edits and deletion apply the confirmed response to the current screen and directory cache. They do not wait for another list/detail GET. The client and server share statement calculation code, and cache-update tests compare the result with a fresh ledger calculation.
- The shared API cache expires reads on writes while retaining the last visible snapshot. Replacing cache entries still prevents old pending responses from restoring stale data; account changes/logout clear everything. Normal writes and background refreshes do not trigger the global blocking loader. Explicit foreground loading remains available.
- Mobile Chrome with isolated controller-backed records verified supplier create/edit/delete, payment create/edit/delete, milk edit/delete, and navigating back to updated directory totals. Extra reads after each mutation: zero. Blocking loader: none. Failed payments still do not update UI balances before confirmation.
- No real database records were modified during these tests; production deployment remains pending.

Final verification for management controls: 51 automated tests passed, production build passed, and both mobile accounting/CRUD flows passed with zero real database writes.
