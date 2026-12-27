# SP HOMES preview authentication regression

## Dispatch / production planning review (iteration 15)

Final replay after fixes: all15 API groups and33/33 browser assertions pass; no failures, runtime errors, duplicate test IDs or measured layout overflows. Dirty View Plan dismissal retains notes. Staff approved-detail views pass320/390/1920px. Final26 original suites also pass (`test_reports/pytest/erp_final_baseline.xml`). Build/typecheck/focused12-file ESLint pass with0 findings. See `test_reports/iteration_15_final.json` and `test_reports/pytest/dispatch_retest.xml`; these supersede the initial failure summary below. Account generation remains disposable only; test_credentials.md updated accordingly.

Read `/app/memory/test_credentials.md`. New `tests/dispatch-planning-api.mts` generates ephemeral admin/Dispatch/Production/Packing credentials in disposable D1; no public accounts are created or reset and no credentials/cookies are logged. After `yarn -s build`, replay with `DISPATCH_BROWSER=1 /root/.venv/bin/python -m pytest backend/tests/test_dispatch_planning_regression.py -p no:cacheprovider -n0 -v -s --junitxml=test_reports/pytest/dispatch_retest.xml` (`preview_endpoint` required). Omit DISPATCH_BROWSER for API-only coverage. The actual staff page login/logout and operations shell use real Worker routes; no save/API mocks.

Iteration15: all26 existing suites and15 new API groups pass. Browser30/33 assertions pass; failures are authenticated staff header overflow at320/390px and silent dirty production-draft loss through table View Plan. Tests intentionally retain failures. Build/final typecheck pass; focused lint has1 explicit-any error in production-plan-draft.tsx. Public checking was anonymous `/staff` load only, no public business POSTs. See `/app/test_reports/iteration_15.json` and final dispatch JSON/logs for RCA and exact coverage gaps. Earlier new-test input/scroll timing failures were corrected in tests only; stale early failure screenshots are superseded.


## Unified workflow critical-fix verification (iteration 14, supersedes iteration 13 failures)

Read `/app/memory/test_credentials.md`. All original25 suites now pass; the additional full-page saved-order suite also passes (26/26 total). Build/typecheck and focused10-file ESLint pass with0 errors/2 existing native-image warnings. Restore-positive report browser assertions cover remove/restage/staged cancel/last-empty cancellation, combined CSV, completion/history and completed mutation refusal;108/108 component-browser checks pass.

`tests/fullpage-orders-browser.mts` bundles the ACTUAL `/sales-order`, `/company-field-sales`, `/field-sales` and operations page components. All API requests proxy to the actual built Worker and disposable D1, preserving browser Origin/Host/Cookie and response Set-Cookie. Generated disposable accounts only; no order-save callbacks or API responses are mocked. Browser GPS is simulated. Company duty/visit prerequisites are created through real APIs; secondary duty/check-in/check-out/end-duty are exercised through UI.26/26 checks verify real saved multi-SKU orders, exact existing pricing, distributor reload/history/logout clearing, company PCS/caps/repeat, secondary agreed rates and checkout/logout draft clearing, admin registered-distributor save and reload. No public business writes or public login attempts in iteration14; only anonymous public distributor-login load checked. Existing wrapper order-submit fixture remains MOCKED/CAPTURE-ONLY and is not counted as saved-order coverage.

Replay after `yarn -s build`: run the12 baseline suites in the existing three pytest files, then `backend/tests/test_unified_workflow_regression.py` (now14 suites), foreground and `-n0`, with JUnit paths under `test_reports/pytest`. See iteration_14.json for artifacts. The stock/report scripts retain iter13 output filenames; iteration14 copies are preserved separately. New full-page suite outputs `fullpage_orders_iter14.json`. No application code changed during this verification.

## Unified sales order / multi-SKU stock report review (iteration 13)

Read `/app/memory/test_credentials.md`. Run `yarn -s build` before real-worker tests. `backend/tests/test_unified_workflow_regression.py` runs pure/shared-editor, actual disposable-D1 report, isolated React browser and existing company/SFA/order-number suites. No live business changes. All generated-password fixture accounts are discarded with their D1 instance. Report saves use actual worker routes; order-wrapper browser forms only inspect callback payloads (TEST CALLBACK, not saved orders); pricing/API persistence is covered separately by existing isolated suites.

Live replay: `/usr/local/bin/python3 tests/e2e_unified_readonly_iter13.py` using `preview_endpoint`. One admin login read from credentials; main Sales Orders and Quick Entry create unsaved carts only; stock report preview only. No Capture/Add SKU/Save Complete Order on the public app. Compare `/api/state` and revision before/after, then revoke that session using logout. Source regression currently detects missing stockTakeRemove routing in lib/operations.ts: remove/cancel cannot succeed. See iteration_13.json and JUnit artifacts. Do not weaken this assertion.

## Simplified stock taking review (iteration 12)

Read `/app/memory/test_credentials.md` first. Build with `yarn -s build`, then run `/root/.venv/bin/python -m pytest backend/tests/test_sku_stock_taking_regression.py -p no:cacheprovider -n0 -v -s --junitxml=/app/test_reports/pytest/sku_stock_iter12.xml`. The new suite covers pure/actions, actual worker routes in disposable D1, and the actual React component integrated with those routes through an ephemeral local test host. No app API/database/auth is mocked. Browser host uses the component CSS and a small test shell, not the full operations navigation.

Current result: pure and integrated-browser suites pass; API suite deliberately fails its year-zero test because `date: "0000-01-01"` is accepted with HTTP200. Other eleven API groups pass. Original nine suites still pass (pytest/stock_baseline_iter12.xml). Build/typecheck/focused new-feature lint pass.

Live read-only replay: `/usr/local/bin/python3 tests/e2e_sku_stock_readonly_iter12.py` using `preview_endpoint`. It reads existing credentials at runtime, makes one login, navigates Godown > Stock Taking, compares real C310 closing stock, checks 390/320/1920 layouts/targets and role views, proves business state/revision unchanged, then logs out. Do not click Start/Save on the public preview. Iteration12 used two live sessions, both logged out: the first run stopped at a test selector targeting the intentionally hidden mobile department bar at desktop width; the corrected replay passes35 checks. No live business writes occurred. All editable workflow testing was disposable D1; no full live save was performed.

Remaining narrower gaps: full operations-shell navigation/role switches while an editable count is dirty (the component's cancellable event handler and real browser unload were tested), simultaneous competing HTTP starts, and a positive stored non-applicable shade through the API route (covered by pure helper). See iteration_12.json.

## Product photo critical-fix verification (iteration 11, supersedes iteration 10)

Persistence now passes disposable actual-D1 create/GET, edit/GET, replacement-ID, omission, explicit null create/removal, distributor/company/SFA catalogue propagation and authorized private conditional304 checks. Structural parser tests use genuine 3x2 JPEG/PNG/WebP fixtures; JPEG-shaped corruption and truncated PNG/WebP reject with415. The parser is bounded structural validation, not a full pixel decoder.

Replay the nine suites with `/root/.venv/bin/python -m pytest backend/tests/test_dead_stock_regression.py backend/tests/test_product_photos_regression.py -p no:cacheprovider -n0 -v -s --junitxml=/app/test_reports/pytest/photos_iter11.xml` after build. Generated test fixtures are committed under `tests/fixtures/product-photos`; regenerating them optionally requires the already-installed Pillow in `/root/.venv`.

One settled live login was used in iteration11, then logged out. Two genuine managed uploads rendered and authenticated reads/304 passed with private OR the preview edge's stricter no-store. Draft replacement, failed decode preserving preview, removal, disabled Save during upload and 390/320 layout checks passed. No product Save clicked; business state and discount snapshots unchanged. Results copied to `test_reports/product_photo_ui_iter11.json` and `.log`; reusing the existing iter10 script also overwrote its named JSON/screenshot artifacts. Current private unattached upload IDs are recorded in iteration11. No delete API exists; do not delete arbitrary storage objects. Do not repeat live logins unnecessarily.

No live saved-product image reload/catalogue E2E was performed. Actual worker metadata fixtures do not represent managed uploads. No storage transport/database API was mocked and no key was read or printed.

## Product photo review (iteration 10)

Read the credential file below; never log passwords/cookies or inspect managed storage keys. Two successful live logins were used in iteration 10 (one settled browser login, one targeted API login); both logged out their own sessions. No live product/business writes were made. Two real uploaded TEST_ photos remain private and unattached; IDs are recorded in `test_reports/product_photo_ui_iter10.json`.

Replay: `yarn -s build && yarn -s tsc --noEmit`, then `/root/.venv/bin/python -m pytest backend/tests/test_dead_stock_regression.py backend/tests/test_product_photos_regression.py -p no:cacheprovider -n0 -v -s --junitxml=/app/test_reports/pytest/photos_retest.xml`. All seven older suites pass. Photo pure suite passes; actual isolated-D1 route suite intentionally fails on product photo persistence (lib/operations.ts validates but never assigns photoId, including null). Its metadata fixtures are isolated and explicitly NOT successful storage uploads; storage transport is not mocked.

Live UI replay (creates two real managed uploads, no business writes): `/usr/local/bin/python3 tests/e2e_product_photos_iter10.py`. It uses preview_endpoint, hydration gating and the existing credentials. Upload/replace/preview, failed replacement preservation, save blocking, remove draft, 390/320 layout and anonymous denial pass. Strict private-cache assertion fails on preview: actual header is `no-store, no-cache, must-revalidate`; MIME/nosniff/ETag and authorized 304 work. `tests/live_photo_headers_iter10.py` provides targeted header/validation checks with one additional API login. `tests/check_photo_ingress_iter10.py` checks oversized multipart without authentication; public ingress returns plain-text 413 before app auth/JSON. Do not overwrite TEST_P1 or real products to test persistence; use disposable D1.

Read `/app/memory/test_credentials.md` before testing. Read credentials at runtime; never log passwords or cookies.

## Product and discount review (iteration 8)

Iteration 9 maintains the same `tests/e2e_product_discounts_iter8.py` filename but supersedes its obsolete single-colour dropdown/duplicate rejection steps with multi-checkbox, whole-item and explicit replacement consent checks. Results now write to `test_reports/product_ui_iter9.json`. Run it once only; no live Save clicks. It checks unchanged state/settings and logs out its own session. Batch validation is in `tests/dead-stock-batch.test.ts`; the existing pytest wrapper now runs seven suites. Rebuild first and use `--junitxml=/app/test_reports/pytest/dead_stock_iter9.xml`. External owner recovery remains untested.

Run `/usr/local/bin/python3 tests/e2e_product_discounts_iter8.py` with `preview_endpoint` set. It waits for login hydration, reads the credentials above, signs in once, checks product and dead-stock controls at 390/320px with unsaved changes only, compares authenticated state/settings before and after, and logs out its own session. Do not add live orders or save offers against real products. This run used two successful admin logins; avoid repeating within the shared login budget. Save/reload mutations, staff/distributor denial and pricing use the disposable in-memory D1 worker regression, not live data: `python -m pytest backend/tests/test_dead_stock_regression.py -v -s --junitxml=/app/test_reports/pytest/dead_stock_iter8.xml` after `yarn -s build`.

## Login clarity check (iteration 7)

Run `tests/e2e_admin_clarity_iter7.py` against the environment's `preview_endpoint` for the narrow login update. It reads the credential file at runtime, checks Show/Hide and native validation without submitting, recovery expand/collapse and preserved href, 320/390px overflow and 44px targets, and the three portal destinations. It then makes exactly one wrong-password attempt and one real form login, verifies fully loaded Quick Entry and one-reload session persistence, and logs out only its own browser session. Do not combine this with another login suite in the same run. Never follow the external ChatGPT link without an authorised owner account. No business records or credentials are changed.

## Broader origin regression (only when requested)

1. Use `preview_endpoint` for public access and `PREVIEW_API_URL` for the explicitly requested direct backend path.
2. Run only `backend/tests/test_preview_origin_regression.py`, not the older suite or rack-creating E2E. Cookie-free logout requests test exact preview origin, same-ID cluster alias, foreign origin, other app, lookalike and missing Origin across both paths.
3. Make one wrong-password request (401), then one real phone-size Admin Sign In form login (390x844). Do not reset credentials, create users or edit business data.
4. Wait for `quick-entry-panel`, disappearance of Loading operations data, and successful GET `/api/state`. Validate authenticated GET `/api/admin-auth` and Secure/HttpOnly cookie attributes without printing values. Record SameSite metadata separately: the preview edge may rewrite it, so do not abort the remaining checks over a Strict-versus-None mismatch.
5. Reload once and verify the dashboard and authenticated API state persist. Capture the fully loaded dashboard.
6. Logout using the authenticated browser API; verify authenticated=false and protected GET `/api/state` returns 403. Never print session tokens. No business mutations.

Narrow unit tests replace only the outgoing HTTP transport, proving the Python proxy preserves Origin and x-forwarded-proto and ignores APP_URL. Live integration tests are not mocked.