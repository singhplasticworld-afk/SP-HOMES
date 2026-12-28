# SP HOMES Operations – PRD

## Original request
"now I want this app to be user friendly, organised"

## Stack
Next.js (vinext) web app on Cloudflare Workers + D1 (drizzle). Not Expo. Main admin UI: app/operations-client.tsx, styles: app/globals.css.

## User choices (Dec 2026)
- Fix: long side menu, dashboard, entry forms, big tables/too many buttons, phone use
- Menu: folding department sections + department tabs with sub-page chips
- Language: English only
- Device: mostly phones
- Scope: layout + simplify forms; features/calculations unchanged

## Implemented (27 Dec 2026)
- Sidebar grouped into 6 folding departments (Overview, Sales, Production, Packing, Godown, Masters); current group auto-open
- Phone: department tab row under header + sub-page chip row on every multi-page department
- All Hindi text removed / translated to English across app
- Dashboard reordered: Quick Entry → stats → Low Stock → Stock Status → Recent Activity
- Shared tables become labelled cards on phones; Product Masters rows: Edit + "More" menu
- Forms full-screen on phone with sticky title and Save/Cancel; optional fields (remarks, delivery note/vehicle, packing material) collapsed; read-only Order Number field removed; errors scroll into view
- Header: "Viewing as" role selector + account menu (change password, sign out)

## Implemented (27 Dec 2026, iteration 2)
- Phone cards everywhere: app/phone-cards.ts labels every .tablewrap table (Stock Taking, Attendance, reports, outstanding, contractor, dispatch)
- Production & Packing Entry: guided 3-step flow (Product → Machine/Rack → Quantity) with Next/Back, per-step validation, summary
- WhatsApp order share: "Share on WhatsApp" in order details (lib/order-share.ts), opens distributor chat if a 10-digit contact is saved

## Implemented (27 Dec 2026, iteration 3)
- Dispatch WhatsApp share: "Dispatch saved" sheet after dispatch + "Share last dispatch" in order details (delivery note, vehicle, items, pending, tracking link)
- Global header search: products, orders, distributors (phone: search icon)
- Low stock "Share list" on dashboard: WhatsApp list of colours below minimum with BDL to make
- Public order status page /order-status/<token> (unguessable per-order link stored in D1 table order_status_links, created lazily); dispatched / packed-ready / in-production progress; "Copy status link" + link included in WhatsApp messages

## Backlog
- P0: None outstanding for unified sales entry, multi-SKU stock reports, product photos or discount controls.
- P0: Connected dispatch approval and simplified production planning implemented and verified; iteration15 findings fixed.
- P1: Allocate ready stock across orders by date on status page
- P2: Order status reminders to distributors
- P2: Search across all pages from header

## Production-only rework (completed, iteration 16)
- Latest feedback: user preferred the previous Production page. After clarifying scope, explicitly selected **Keep dispatch; rework Production only**. No checkpoint rollback or code reset was performed. This forward UI rework supersedes only the Production layout described in iteration15 below.
- Production Planning opens on the saved Plans/register view. Real sales-order demand suggestions remain available in a separate **Sales-order shortages** tab; choosing a suggestion opens a linked draft in Plans.
- Direct colour-wise entry shows every applicable individual colour with Single BDL and calculated target PCS together. No add-one-colour step or stock graph. Blank/zero means no single-colour target. Mixed BDL, manual per-colour mix and fixed inner recipes use the unchanged backend calculations.
- Current stock and previous production history, machine/mould readiness and assembly requirements are visible without expanding hidden sections. Saved manual/linked/mixed-only drafts remain editable. Component shortages allow draft saves but still block release. Explicit manual switching preserves the existing source-removal rules.
- Unsaved drafts are protected on page/tab/SKU/View Plan/cancel changes. Production tab buttons now have a scoped minimum44px touch target; no shared Dispatch/global styling changed.
- Only existing application files edited: `app/production-planning.tsx`, `app/production-plan-draft.tsx`. New Production-only modules: `app/production-colour-targets.tsx`, `app/production-plan-preview.tsx`, `app/production-entry.module.css`. Dispatch UI/model/actions, operations state/backend routes, authentication/permissions, pricing, stock-taking, original orders and saved records are unchanged.
- Verification: all26 prior regression suites and15 real Worker/D1 API groups passed; final complete replay passes72/72 browser assertions at320/390/1920px, no overflow/duplicate IDs/short sampled targets/runtime errors. Includes dispatch lifecycle/permissions/stock/finance preservation, direct entry and zero omission, invalid quantities, guard dismissal/confirmation, shortage links/manual switching, save/reload/edit of manual/combined/mixed-only/fixed-inner plans, accurate targets and assembly gating. Build, TypeScript and focused4-file ESLint pass.
- Testing used disposable D1 and generated ephemeral accounts only, real endpoints/save callbacks, with no public business writes. Public preview anonymous staff login check passed. No real credentials or accounts changed. Remaining optional coverage: actual mixed-packing review navigation, Production-staff browser workflow (API authorization covered), and simultaneous writes beyond stale-version/CAS tests.
- Initial iteration16 report recorded one39px-tab sizing issue. Fixed and replayed in foreground; current `test_reports/dispatch_planning_browser_iter16.json` has72/72 passes. Final artifacts: `test_reports/iteration_16_final.json`, `test_reports/pytest/production_rework_final.xml`. Original tester report retained as pre-fix history. Earlier26-suite results in `pytest/baseline_iter16.xml` and `pytest/unified_iter16.xml`.

## Connected sales, dispatch and production (completed, iteration 15)
- Request: simplify production planning, connect dispatch plans to sales orders, let dispatch staff change quantities/colours/add/remove items and notes, and suggest production when ordered stock is unavailable. User explicitly chose **keep the sales order unchanged** and **admin approval required**.
- Architecture preserved: existing Vinext/React + Cloudflare Worker/D1, `/api/state`, cookie sessions and revision/CAS checks. No second backend or authentication system.
- Separate `state.dispatchPlans` stores stable order reference, editable BDL/PCS lines, automatic/specific racks, date, vehicle, delivery reference, internal notes, version and full revision audit snapshots. One active plan per sales order; completed/cancelled history retained. Draft → Submitted → Approved/Rejected → Dispatched; edits reset approval. Approval/rejection enforced server-side; actor/role comes only from authenticated session. Rejection needs a reason.
- Actual dispatch uses stored approved lines, revalidates order fulfilment signature/product pack/racks, checks all stock before mutation, allocates across racks, and prevents duplicate confirmation. Only actual matching SKU/colour shipments reduce `remaining`; original ordered quantities, colours and all recorded prices/discounts remain unchanged. Excess/new SKU/new colour shipments are separate extra/substitution records linked to the original order; changing colour never silently fulfils another original colour. Drafts and approvals do not reserve or deduct stock.
- New Dispatch department uses existing Staff Login and Department Logins management. It can draft/submit/cancel and confirm approved plans, not approve/reject or invoke legacy direct dispatch/order/product actions. Explicit server projection excludes prices, discounts, salaries and manufacturing private fields. Existing Production/Packing projections omit dispatch notes/customer details. Admin configures the real Dispatch account under Masters → Department Logins; no persistent accounts were created or reset during development.
- Sales Order → View Order → Dispatch Order opens the linked planner. Order details show connected dispatch/production statuses and related shortages. Confirmed dispatch still supports delivery-note/vehicle WhatsApp sharing; internal notes are not shared. Authenticated staff share delivery text without generating public tracking tokens.
- Production now has search/select SKU → add colour + BDL → editable colour cards → save draft, with real colour-wise stock bars, previous-stock/plan details, optional mixed packing and machine/mould sections. Existing component checks, admin release, production and assembly rules remain intact.
- Demand suggestions aggregate original pending orders plus valid approved dispatch extras, subtract finished stock + unpacked ready pieces + remaining Draft/Released production, and round shortages up to full BDL. No double counting of already-assembled output. Source references persist on plans; safe `line:<id>` aliases avoid exposing private legacy order keys to factory staff. Linked saves recheck shortages; an explicit switch to manual allows deliberate extra production. Mixed Color shortages route to packing/recipe review rather than guessing colours.
- Main files: `lib/{dispatch-plans,dispatch-plan-actions,production-demand}.ts`; `app/{dispatch-planning,dispatch-plan-editor,dispatch-plan-detail,production-plan-draft,production-demand-panel,planning-sku-picker,order-workflow-links}.tsx`; `app/erp-planning.css`. Extensions in operations/state route, staff permissions/accounts, production planning and operations shell.
- Verification: all **26 existing regression suites** pass again after fixes (`pytest/erp_final_baseline.xml`); **15 new real Worker/D1 API groups** and **33/33 browser assertions** pass. Real operations/staff components and real routes tested using disposable D1, no new app API mocks and no public business writes. Build, TypeScript and focused 12-file ESLint pass with no findings. Public `/staff` loads at390px. Screens tested at320/390/1920px with no overflow, duplicate IDs, short targets in sampled planning controls or uncaught runtime errors.
- Iteration15 fixes: View Plan now confirms before discarding unsaved production changes, SKU changes confirm before clearing colours, staff header wraps without clipping Sign out, new explicit-any/unused-destructuring lint findings removed, mixed-only edit does not introduce zero-valued single-colour required fields. Final replay `DISPATCH_BROWSER=1 ... pytest backend/tests/test_dispatch_planning_regression.py` passes; see `test_reports/iteration_15_final.json`, current dispatch API/browser JSON and `pytest/dispatch_retest.xml`. Initial `iteration_15.json` describes pre-fix findings and is superseded by final replay.
- Remaining optional deeper tests: truly simultaneous competing writes beyond stale-version/CAS rejection; dedicated browser new-SKU substitution; shortage-linked BOM completion in one combined new E2E; browser account creation/disable and manual-mode switching. Underlying API permissions/manual switching and existing manufacturing/BOM/mixed regressions pass. Historical repository-wide lint debt remains outside this change.
- Optional next improvement: approval notifications for the dispatch team. Not implemented or enabled.

## Preview setup (27 Dec 2026)
- Preview-only launchers so supervisor runs the web app: frontend/package.json ("expo" script -> scripts/preview-server.mjs: vite on 127.0.0.1:5173 + proxy on 3000) and backend/server.py (proxy for /api on 8001). Not used in production.
- Local preview admin: sphomes_admin / PreviewAdmin2026! (gitignored .dev.vars)

## Preview login repair (27 Dec 2026)
- Fixed a fork-specific preview address mismatch: the API service was validating the old APP_URL while the page service used the current EXPO_PACKAGER_PROXY_URL.
- API requests now pass through the page proxy's exact per-app origin handling, so login and other protected actions use the same preview address. Foreign origins remain rejected; existing credentials and production authentication are unchanged.
- Verified: real phone-browser login fully loads the dashboard; authenticated APIs and session persistence pass after reload; logout revokes the session and blocks protected state. 19 API/proxy regression cases passed across testing runs; foreign/other-app/missing origins remain rejected. See iteration_6.json and admin_ui_iter6.json.

## Login clarity (completed)
- Clear normal admin login, Show/Hide password, separate portal links and collapsed owner recovery. Existing methods preserved; 20 frontend checks passed (iteration_7.json). External owner ChatGPT recovery not verified without the owner's account.

## Product management and dead-stock offers (completed)
- User wants one-product-at-a-time entry and admin control of products, prices, colours and discounts for slow/dead stock.
- User explicitly chose **extra discount**, not a replacement: distributor → SKU item → matching SKU/colour extra discount → freight → cash → GST. Percentages reduce the remaining balance sequentially.
- Reuse existing Cloudflare D1 state backend and admin cookie permissions. Admin dashboard shortcuts open Add product, Product Masters and Discount Management; no parallel backend or new login.
- Product form supports code, name, category, packing, dealer price, applicable colours, optional weight/minimum stock. Duplicate creation is rejected instead of overwriting; edits must explicitly identify existing records. Codes/history remain linked.
- Discount settings add optional backward-compatible `deadStock` rules `{code,color,percent,enabled}`; admin can add, edit, pause, remove and save offers. Colours validated against the chosen SKU. New offers apply only to new primary orders for registered distributors when the existing scheme is enabled, never manual parties/secondary sales or historical orders. No automatic stock-age or expiry inference; admin pauses offers when finished.
- Live quote, receipt, order detail and discount totals show extra-colour savings. Existing rate master and stock quantities are not modified. Colour master renames move the rule and bump version; removal of a colour with an offer is blocked until the offer is removed.
- Verification: production build and TypeScript checks pass; 6/6 regression suites pass (existing pricing/operations plus new product, offer, real isolated-D1 permission/pricing/persistence and React tests); 43/43 live phone checks pass at 320/390px. Live product/order/discount records were not changed during tests. Live UI save mutations were deliberately avoided; persistence/order submissions verified via real routes in disposable D1.
- Fixed test findings: narrow admin header no longer overflows, gold shortcut subtitle is readable, idempotent distributor receipts preserve original line order and recorded prices.
- Reports: test_reports/iteration_8.json, product_ui_iter8.json and pytest/dead_stock_iter8_final.xml. Historical operations-client JSX-key lint debt is unchanged; no new lint errors in added modules.

## Multi-colour and whole-item discounts (completed, iteration 9)
- User chose the same percentage for multiple colours and also requested a whole-item offer.
- Selected-colours checkboxes, Select all/Clear, or Whole item covering every currently configured colour. Later-added colours require their own offer; no wildcard/future-price inference.
- Batch creates/updates one rule per colour atomically in the draft. Replacing existing offers requires explicit confirmation; selected paused offers become active, unrelated rules stay unchanged. Save Discount Master commits using existing version checks.
- Verified 67/67 live phone checks and 7/7 regression suites; no live business records changed. See iteration_9.json.

## One main product photo (completed, iterations 10–11)
- User explicitly chose one main photo per product. Add Product and Edit now have upload, preview, replace and remove at the top, with Save Product disabled while an upload is running.
- Accept JPG/PNG/WebP originals up to 10 MB. Browser decodes/re-encodes JPEG with white background and max1600px without cropping; server caps actual request/file size (5 MB), validates format/structure and <=40MP. Structural checks are not a full pixel decoder. No new image dependency was added.
- Managed object storage is initialized. `/api/product-photos` is admin-only and same-origin checked; opaque IDs and D1 `product_photos` metadata control access. Images stream via `/api/product-photos/[id]`; admins may view pending uploads, authenticated catalogue roles may view only attached images, anonymous access denied. No key or storage path reaches the client.
- `photoId` is persisted explicitly on product create/edit. Omission preserves existing photo; null removes custom/default display. Uploaded photo overrides legacy static catalogue images without changing the legacy map. Distributor, admin order, company-field-sales and SFA product sources use shared resolution.
- Local Worker dev bindings receive only named managed storage settings from server process environment in vite.config.ts for `command === serve`; no secret values written in code/config files and no keys in client build. Production build config omits these dev bindings; runtime secret bindings must be available to the actual Worker.
- Validation: real managed upload/preview/replacement and draft removal on phone pass (28 live assertions); build/typecheck and all9 suites pass, including actual disposable-D1 create/edit/reload/null/preserve/CAS and all catalogue-role projections. Critical discarded-photoId issue found in iteration10 fixed and independently verified in iteration11.
- Live product Save was deliberately not exercised to preserve user data; saved-product flows tested through actual isolated D1 APIs, not mocks. External owner recovery, browser cancellation/delayed failures and PNG/WebP client resizing boundaries remain optional unverified cases. Existing broad lint debt remains; focused new photo implementation lint has no errors.
- Preview edge can enforce no-store instead of private caching, which is stricter and not a public-cache leak. Non-JSON ingress413 returns actionable smaller-image advice. A few real TEST_ uploads remain private/unattached; no live business records or credentials were changed.
- Reports: test_reports/iteration_11.json, product_photo_ui_iter11.json, pytest/photos_iter11.xml. Main feature files: app/product-photo-field.tsx, lib/product-photo-{storage,server,validation,source}.ts, lib/photo-image.ts, src/utils/{upload,product-photo}.ts.

## Simplified stock taking (completed, iteration 12)
- User wants selected SKU, physical-count date, colour-wise closing stock, physical counts and colour-wise variance. Confirmed BDL + loose PCS and current stock frozen when count starts, NOT historical date reconstruction.
- New default stock-taking view groups finished stock across all racks by colour; unpacked production excluded explicitly in UI. Includes every applicable colour even with zero system stock, plus stocked legacy colours. Count date labels physical count; system capture timestamp displayed separately.
- New `mode: sku-colour` sessions reuse existing stockTake actions/permissions. Captured quantities and packing remain fixed; one open count per SKU. Live packing/dispatch, pack changes or new colours do not silently alter the comparison. No stock, loose, orders or movements are adjusted.
- Blank is not zero. Input BDL and loose PCS separately, instant variance (physical total PCS minus captured closing PCS), shortage/excess totals, partial save, atomic Save+Complete when all colours counted, completed read-only history and CSV export. Unsaved-count confirmation guards SKU/history/page/role navigation and browser unload.
- Previous rack-based counts remain intact under a collapsed legacy section; can finish existing open legacy sessions but no new legacy start button in simplified page.
- Files: app/stock-taking-simple.tsx, app/stock-taking-colour-row.tsx, app/stock-taking-simple.module.css, lib/sku-stock-taking.ts; backward-compatible extensions in lib/stock-taking.ts.
- Verified: build/typecheck/focused lint pass; all 12 regression suites pass after fixing positive-year date validation (reject year0000). Actual disposable-D1 routes verify frozen closing quantities and packing, saved/reloaded -3/+4/0 variances, staff permissions, atomic completion, CAS and unchanged stock/loose/orders/logs. Original9 product/photo/discount/legacy-operation suites remain green.
- Browser verification: 50 integrated editable-flow checks using the real component and real Worker/D1 routes in a test host, plus35 public-preview read-only checks at320/390/1920px. No app APIs mocked; no live counts/business records changed. Full live Save deliberately skipped; actual persisted editable flows verified against disposable D1. Full operations-shell dirty navigation concurrency remains optional deeper coverage; component event guard/unload verified.
- Reports: test_reports/iteration_12.json, sku_stock_browser_iter12.json, sku_stock_live_iter12.json and pytest/stock_taking_final.xml. Date fix rerun in foreground passed all suites; no retest needed.

## Unified sales entry and multi-SKU stock reports (completed, iterations 13–14)
- User wants order entry everywhere to match distributor login, explicitly retaining each channel's pricing rules. Main Sales Orders and Quick Entry now use the same product-entry/cart component as distributor login. Company and distributor field sales share that component too, preserving company PCS + discount caps and distributor-salesman BDL + agreed retailer rates. Customer selection, GPS/visit requirements, order numbers, backend pricing and permissions remain unchanged.
- Shared pattern: choose SKU, enter its colours, Add Product to Order, select next; saved item cards support edit/remove, catalogue browsing and final submit guards against an unfinished current item. New shared module app/sales-order-items.tsx with channel-specific wrappers.
- User additionally wants stock taking to add each completed SKU to one report, then select another SKU. New default stock-report page uses the same entry + added-items pattern. Each SKU captures its own current closing-stock snapshot before counting; all colours require explicit BDL and loose PCS (zeros included). Add SKU persists it into the shared draft report, edit retains captured stock/pack, complete locks all included SKUs; combined CSV lists SKU/colour/closing/physical/variance.
- Reuses existing D1 state stockTakes with new mode sku-report, sku snapshot metadata and rows. New stockTakeRemove action is allowed only for existing Admin/Packing roles; removes only from open new-mode reports after UI confirmation. Removing last SKU cancels the empty draft without changing stock. One open new-mode report; pending SKU must be added/cancelled before another capture.
- Previous single-SKU/rack counts remain available and resumable under Older counts, without new legacy-count starts in that view. No stock adjustments or historical repricing.
- Verification completed in iteration14: all25 original suites plus new actual full-page saved-order suite pass (26/26); production build/typecheck pass; focused lint0 errors/2 existing image warnings. Positive report remove/restage/staged and last-empty cancellation/CSV/completion/history checks pass with unchanged inventory/business state;108/108 component-browser checks. Actual distributor/company/secondary/operations pages save through real disposable Worker/D1 routes (26/26 checks), preserving primary discounts, company PCS/caps/repeat reset, secondary agreed rates and checkout/logout draft clearing. No application code changed during verification; no public business writes or public login attempts. Existing wrapper submit callback remains MOCKED/CAPTURE-ONLY and separate from real full-page coverage. New files: lib/stock-taking-report.ts, lib/secondary-order-draft.ts; app/{sales-order-items,secondary-order-products,stock-report-items,stock-taking-report}.tsx. See test_reports/iteration_14.json.
