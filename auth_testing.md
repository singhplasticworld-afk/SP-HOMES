# SP HOMES preview authentication regression

Read `/app/memory/test_credentials.md` before testing. Read credentials at runtime; never log passwords or cookies.

## Product and discount review (iteration 8)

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