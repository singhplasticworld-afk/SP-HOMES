# SP HOMES 360° changelog

## Existing primary discount system retired in staging (live blocked)
- Removed active legacy Discount Management menus, editor screens and offer/discount inputs on new primary sales orders. Backend rejects stale discount fields and old management APIs; new orders use current master dealer rate and existing GST-inclusive calculations. No replacement system was added.
- Added Admin-only historical discount archive and clean new-order/dispatch PDF layout while preserving historic saved prices, discounts and PDF values. Staging settings were copied to an immutable archive and disabled; no orders, product prices, stock or Tally data were rewritten.
- Staging source/D1/R2 snapshots verified; targeted Worker/D1, browser, mobile, Tally snapshot, secondary, production/packing/stock tests passed after an archive staff-visibility fix. **No production activation** without a verified live backup and confirmed production target. See `memory/DISCOUNT_RETIREMENT_REPORT.md` for counts, totals, limits and rollback.

## Sample-matched commercial PDF and quantity slabs
- Added authenticated Sales Order and confirmed Dispatch Note commercial PDFs in A4 landscape, plus a finance-free warehouse dispatch note. Saved prices, QD/FD snapshot, tax and cumulative partial allocations drive the output; no order, stock or Tally record is rewritten.
- Added Admin quantity-discount slabs by SKU and total BDL to the existing versioned Discount Master. New primary orders snapshot the winning slab; old orders retain their recorded totals. Distributor receipts, Admin order details and confirmed dispatch plans link to the relevant PDFs.
- Disposable Worker/D1 tests passed sample totals, authorization, partial dispatch, read-only behavior, 1/15/50-item pages and historical pricing. Public mobile-width QD controls pass after a 44px Remove-button fix; no live discount changes were saved. Legal master data, verification-based FD/CD, native sharing and Tally integration remain pending.

## Phase 1 mobile foundation (current increment)
- Produced a signed Android internal-test APK from the separate native app and verified its download/integrity; iPhone signing requires Apple Developer setup. The Android APK currently points to the preview backend for login testing, not a stable production origin.
- Added a dedicated iPhone TestFlight build/submit configuration. The first iOS build attempt confirmed Apple Developer signing credentials are missing; no iOS artifact or invitation has been claimed.
- Added a temporary browser-accessible preview of the React Native app and enabled cross-origin web login only for the token-authenticated `/api/mobile/*` preview paths. Existing cookie-auth origin restrictions remain unchanged; public login/dashboard/items/logout were independently verified.
- Added separate Expo SDK 54 / React Native iOS+Android project; kept existing Vinext Worker site intact.
- Added native login for Admin, three department roles, distributor, distributor salesman and company salesman using existing account/session tables and status checks; mobile tokens live in SecureStore. Existing cookie login remains unchanged.
- Added factory Home, Item Master, production Team Master, Attendance, PLC photo records/standards, and scoped sales screens. Writes use existing state/photo routes and their server validation.
- Added `/api/mobile` routes without a new database schema, documented architecture, migration gates, Tally boundaries and permissions.
- Validated isolated role flows, native/web bundles and web-rendered phone screens. Signed builds, actual device integration and production backups are outstanding.
- Follow-up: corrected user-visible refresh retry, separated record/standard drafts to avoid unit reinterpretation, added Android safe-area handling and bounded JPEG preparation, made login radio state accessible, validated malformed auth requests, enabled private process photo viewing on web, and preserved unsaved pages after partial photo saves.
- Prevented Team Master creation from converting into Edit when a typed employee ID briefly matches an existing ID; duplicate IDs now receive a clear validation error instead of renaming an employee with historical attendance.

## Prior operational milestones (preserved)
- Mould mapping/repairs, PDF and private photo storage.
- Shared searchable-list phone keyboard correction.
- Photo-first five-page PLC process records and Admin process standards.
- Linked sales-order/dispatch/production/packing and phone-friendly operational UI.