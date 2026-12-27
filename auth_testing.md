# SP HOMES preview authentication regression

Read `/app/memory/test_credentials.md` before testing. Read credentials at runtime; never log passwords or cookies.

1. Use `preview_endpoint` for public access and `PREVIEW_API_URL` for the explicitly requested direct backend path.
2. Run only `backend/tests/test_preview_origin_regression.py`, not the older suite or rack-creating E2E. Cookie-free logout requests test exact preview origin, same-ID cluster alias, foreign origin, other app, lookalike and missing Origin across both paths.
3. Make one wrong-password request (401), then one real phone-size Admin Sign In form login (390x844). Do not reset credentials, create users or edit business data.
4. Wait for `quick-entry-panel`, disappearance of Loading operations data, and successful GET `/api/state`. Validate authenticated GET `/api/admin-auth` and Secure/HttpOnly cookie attributes without printing values. Record SameSite metadata separately: the preview edge may rewrite it, so do not abort the remaining checks over a Strict-versus-None mismatch.
5. Reload once and verify the dashboard and authenticated API state persist. Capture the fully loaded dashboard.
6. Logout using the authenticated browser API; verify authenticated=false and protected GET `/api/state` returns 403. Never print session tokens. No business mutations.

Narrow unit tests replace only the outgoing HTTP transport, proving the Python proxy preserves Origin and x-forwarded-proto and ignores APP_URL. Live integration tests are not mocked.