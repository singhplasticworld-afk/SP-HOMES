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
- P0: None outstanding for product controls and extra SKU/colour discounts.
- P1: Allocate ready stock across orders by date on status page
- P2: Order status reminders to distributors
- P2: Search across all pages from header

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
