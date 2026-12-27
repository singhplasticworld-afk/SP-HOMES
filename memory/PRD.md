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

## Backlog
- P1: Share dispatch / delivery note on WhatsApp
- P2: Order status reminders to distributors
- P2: Search across all pages from header
