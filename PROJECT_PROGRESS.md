# SP HOMES 360° — project progress

## Completed in this increment
- **Installable Android test build:** EAS internal-distribution APK build `fb1c9864-e712-4829-b5cf-d88d0ac4e0ba` finished; its downloaded 60,849,567-byte artifact passed ZIP/manifest integrity checks, and the mobile JS bundle contains the configured current preview backend origin. This is a preview-linked test build, not a stable production installation. No physical phone sign-in has been verified yet.
- Audited repository baseline, SQL schema, state API, five existing login families, attendance and photo routes. GitHub `main` and local HEAD matched at `5af89599cea4a33b71051b1859a889e04264b5c1` at inspection time.
- Created a separate Expo SDK 54 React Native app in `/mobile`, preserving the existing `/app` Vinext/Cloudflare Worker website and its database. Home, Item Master, Production Team, Attendance, Process Photos/Standards and account-scoped Sales screens are implemented.
- Introduced additive `/api/mobile` route adapters. They reuse the current accounts/session tables and existing server-side business checks; no migration or replacement auth service. Native session token is stored in secure device storage and revoked via the existing logout path. Existing web cookie endpoints are unchanged.
- Verified the mobile bundle for web, Android and iOS (native bundle export on this ARM64 environment uses `--no-bytecode` only for verification). Independent review surfaced refresh, draft-units, config, safe-area, accessibility and invalid-JSON issues; these were corrected and retained browser/backend tests now pass. Full signed installs and physical device checks remain outstanding.
- A second isolated reviewer found that typing a new employee ID through an existing ID prefix could silently edit that old employee. Creation/edit identity is now explicit, duplicate new IDs are rejected before a write, and an isolated real D1/browser save confirms the old employee and attendance remain unchanged.
- Prepared an iPhone **TestFlight** build/submission profile using the existing mobile login code and preview backend configuration. EAS stopped the iOS build before submission because no Apple distribution certificate/provisioning credentials are connected. No invitation has been sent. Current App Store Expo Go cannot run this older SDK 54 app on iPhone, so it is not a valid substitute for the requested TestFlight install.
- User confirmed they do **not** currently have an Apple Developer team. Apple Developer Program enrollment is the external prerequisite for any TestFlight invitation; do not request Apple passwords in chat or claim an iPhone install is ready.
- On request, exposed the **real Expo React Native app** as a temporary public web preview for login walkthrough. The preview-only proxy now allows foreign browser Origins through `/api/mobile/*` while leaving existing cookie-auth web routes guarded. Verified public Admin login, live dashboard and Item Master, and logout through the tunnel; this does **not** provide a signed iPhone app. The tunnel URL is temporary and requires its Metro process to remain running.

## P0 — before calling Phase 1 an installable release
- Acquire authorized production D1 and private-object backups; verify counts, integrity and restoration in an isolated staging project. Arrange a staging GitHub branch using the repository owner's workflow. Do not touch live accounting for verification.
- Android APK is built but still needs an on-device login/camera/storage smoke test and a stable backend origin before broader use. iPhone signing is blocked because the managed build project lacks Apple Developer credentials and a registered test-device or TestFlight setup; no installable iPhone build exists yet.
- Complete transactional native order/dispatch/field-sales screens if they are required in the first **operational** native release; the present Sales screen is account-scoped read-only. Existing web ERP remains the full-featured operational surface.
- Perform a full role/record-field access review and evaluate state-size/concurrency limits before wide multi-user rollout.

## P1 / P2
- P1: connected native production, packing, dispatch, stock taking and warehouse scanning; reliable offline queues with idempotency and conflict handling.
- P1: Windows Tally read-only connector, company verification, mapping review, safe sync monitoring and financial reconciliation.
- P2: authorized Tally posting, broader analytics, notifications, documents, QR/WhatsApp sharing and field location with consent.

## Important limits
No production backup, separate GitHub branch, Tally live session, physical Android/iOS install, or signed iPhone artifact has been verified by this workspace. The Android APK is signed and downloadable but uses a changeable preview server address. The native code is not a WebView; the existing web app was not replaced. See `TEST_RESULTS.md` for verified evidence and unverified device behaviors.