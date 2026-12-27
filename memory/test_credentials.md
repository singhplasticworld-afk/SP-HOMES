# Test credentials (local preview only)

Admin login at /admin
- Username: sphomes_admin
- Password: PreviewAdmin2026!
(Local preview only, set via gitignored .dev.vars. Production uses its own admin password.)

## Isolated automated tests
`tests/dead-stock-api.mts` and `tests/primary-discounts-api.mts` create disposable in-memory D1 accounts with generated passwords per run. They do not exist in the app preview and are destroyed when the test ends; no reusable login credentials apply. The preview admin above is unchanged.
