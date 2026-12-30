# Verification evidence — mobile foundation

| Check | Result | Limits |
| --- | --- | --- |
| Existing Vinext TypeScript + production build | PASS; new `/api/mobile` routes appear in build | Does not prove native device behavior |
| `backend/tests/test_mobile_bridge_review.py` | PASS 2/2 after follow-up; seven identities across five login families, existing browser cookie, role denial, status revocation, malformed JSON 400, attendance/team write and upload validation in disposable D1 | Disposable data only; no public business write |
| Expo `tsc`, doctor | PASS, doctor 18/18 | Static checks |
| Expo web export | PASS | Web version of React Native, not WebView |
| Android/iOS Metro export | PASS with `--no-bytecode` verification on ARM64 host | Host cannot execute bundled x86_64 Hermes compiler; actual signed native build and device runtime not verified |
| Web-preview mobile UI 390×844 and 320×667 | PASS 52/52 follow-up checks: login/accessibility, invalid password, live Admin counts, unsaved editors, isolated Process drafts, failed-refresh feedback, role navigation and revoked sign-out; exact public business state/revision unchanged | Actual phone camera/gallery, SecureStore persistence and private photo upload not verified |
| Disposable D1 + browser follow-up (`test_mobile_followup_browser.py`) | PASS 53/53 checks including an actual employee-ID collision rejection and separate saved employee with original attendance preserved | Photo upload/conflict/partial-save **MOCKED** responses tested recovery UI only; successful storage remains unverified. |
| Local preview D1 checkpoint | PASS SQLite `.backup` integrity `ok`, and source/backup row counts match for factory state, accounts, distributors and staff. Temporary checkpoint: `/tmp/sp-homes-preview-d1-backup.sqlite`. | **Not** a production backup or object-store manifest. Temporary file can be deleted by environment restart. |

Final focused foreground run: `backend/tests/test_mobile_bridge_review.py backend/tests/test_mobile_followup_browser.py` **3 passed** in isolated Worker/D1; mobile Expo doctor **18/18**; root/mobile TypeScript, web/Android/iOS JavaScript exports pass. Original web cookie login/logout remains covered. The follow-up browser suite passed **53/53** checks. Its photo upload200/conflict409/partial207 response injections were **MOCKED** UI-recovery tests only, not proof of a successful managed object upload. A broader repository-wide backend test run was attempted but exceeded the 290-second job limit at approximately 80% without reporting a failure; **do not call it a completed full-suite pass**. Separate selected existing product/pricing regression suites passed **16/16**.

Testing must never seed the public production database. This run used ephemeral in-memory Miniflare users for writes. A separate read-only Admin preview session displayed actual product data and signed out. Rapid preview reloads may trigger infrastructure-side rate limiting independently of the mobile bridge.

## Release-blocking unverified items
Verified production backup/restore, staging branch/environment, signed APK/IPA, device camera upload, physical keyboard, offline queue, push, scanning, native sharing and Tally Windows connector. Do not mark these complete from a browser screenshot or JS bundle export.