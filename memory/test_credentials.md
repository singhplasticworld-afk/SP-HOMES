# Test credentials (local preview only)

Mobile preview Admin uses the unchanged Admin credentials below. Other mobile roles are verified with generated credentials in `tests/mobile-bridge-fixture.mts` (disposable D1, never persistent). No new reusable accounts were created for the mobile foundation.

Admin login at /admin
- Username: sphomes_admin
- Password: PreviewAdmin2026!
(Local preview only, set via gitignored .dev.vars. Production uses its own admin password.)

## Isolated automated tests
`tests/dead-stock-api.mts` and `tests/primary-discounts-api.mts` create disposable in-memory D1 accounts with generated passwords per run. They do not exist in the app preview and are destroyed when the test ends; no reusable login credentials apply. The preview admin above is unchanged.

`tests/product-photos-api.mts` also creates ephemeral admin/distributor/staff/company/SFA fixture sessions only inside a disposable D1 instance. No persistent account passwords were added or changed. Photo tests use the existing preview admin above for genuine managed-upload checks and revoke their own sessions afterwards.

`tests/sku-stock-taking-api.mts` and `tests/sku-stock-taking-browser.mts` create temporary generated-password admin, Packing/Production staff and distributor fixtures only inside disposable D1. They are destroyed at teardown and are not preview accounts. Iteration12's two live read-only sessions used the unchanged admin above and both logged out; no persistent users were added or changed.

Iteration13: `tests/stock-report-api.mts` and `tests/unified-workflow-browser.mts` likewise use generated-password disposable-D1 fixture accounts only. Existing company-sales API tests create their own disposable employee fixtures. No real accounts created or reset. Two public admin sessions tested unsaved order carts and stock previews, both logged out; zero public business POSTs and unchanged state/revision verified.

Iteration14: `tests/fullpage-orders-browser.mts` generates a fresh password at runtime for disposable TEST distributor/company/secondary accounts. These accounts exist only within its isolated Miniflare D1 and are destroyed on teardown; there are no reusable credentials. Actual page-form logins and logouts are verified without exposing passwords/cookies. No public login attempted; preview credentials remain unchanged.

Iteration15: `tests/dispatch-planning-api.mts` creates generated-password Admin/Dispatch/Production/Packing accounts only inside disposable D1, tests actual department creation/login/disable/session revocation, and destroys them on teardown. Passwords are not reusable or printed. No preview accounts were created, reset or disabled; the owner can configure a Dispatch login under Department Logins. Preview admin credentials above remain unchanged.

Iteration16 Production-only rework reuses the same disposable account fixture; generated credentials are destroyed at teardown. Additional TEST products/plans/components/mappings exist only inside that temporary D1. No persistent account or password changes; preview login above remains unchanged.
