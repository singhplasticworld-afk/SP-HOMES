# Existing persistence — audited source-level map

## Cloudflare D1 (SQLite)
`db/schema.ts` and `drizzle/0000…0011` define the migrated tables. The factory aggregate is **`operations_state(id, revision, payload)`**, a JSON payload containing products, colours, racks, stock, loose, orders, production/packing/dispatch logs and plans, manufacturing mapping/repair data, stock takes, attendance employees/records and more. Writes use revision comparison (`lib/state-server.ts`); a mobile client must handle 409 conflicts by reloading before retrying.

| Area | Tables |
| --- | --- |
| Admin | `admin_accounts`, `admin_sessions` |
| Department | `staff_accounts`, `staff_sessions` |
| Distributor | `distributors`, `distributor_sessions`, `distributor_limits` |
| Distributor field sales | `sfa_salesmen`, `sfa_sessions`, `sfa_records`, `sfa_revisions` |
| Company field sales | `company_salesmen`, `company_sales_sessions`, `company_sales_records`, `company_sales_revision`, `company_sales_phase1`, `company_sales_phase2` |
| Historical/mapping | `bizom_history`, `bizom_mapping` |
| Tally read/import | `tally_debtor_master`, `tally_debtor_links`, `tally_invoice_connector`, `tally_invoice_snapshots` |

Additional tables created by existing server helpers when needed: `product_photos`, `mould_repair_photos`, `plc_photo_records`, `plc_photo_shares`, `order_status_links`. Photo tables store private storage paths and metadata, **not** image data or public asset URLs. The existing company sales duty/shop photos also use the Worker R2 `BUCKET` binding; do not assume every old photo is in managed object storage.

## Identity and relationships
Sessions contain hashed random tokens and expiry; mobile returns an existing session token to its authenticated client and checks it through the original joined account/status lookups. `distributor_sessions` → `distributors.id`; `staff_sessions` → `staff_accounts.role`; `sfa_sessions` → `sfa_salesmen.id` → `distributors.id`; `company_sales_sessions` → `company_salesmen.id`; `tally_debtor_links` links a Tally debtor ID to a distributor ID. The central factory JSON payload is not relationally foreign-keyed to these tables; application validation and revisioning protect it.

## Migration policy
This mobile foundation adds **no new table or backfill**. Before later migrations: obtain authorized consistent D1 export and object manifests, validate SQLite integrity plus counts/IDs/checksums, rehearse additive changes and rollback on staging, reconcile live source and target, then perform a separately authorized deployment. The 616 KB `.wrangler/state` folder visible in the workspace is **local preview state, not a verified production backup**.