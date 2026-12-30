# TallyPrime integration context — no live connection yet

## Already present
`/api/tally-debtors` previews/imports ledger master rows and links approved ledgers to distributor logins. `/api/tally-invoice-sync` accepts authenticated, size-limited invoice snapshots; `/api/tally-invoices` displays read-only reconciliations. `tally_invoice_connector` holds a token hash and chosen company, not a live Windows service. These routes are **not** a production-ready TallyPrime connector or bidirectional financial sync.

## Connector requirements
1. Run a Windows background service inside the office network. It contacts TallyPrime XML/HTTP/TDL locally; never publish the Tally HTTP port.
2. Explicitly choose and verify the authorized company ID, books period, version and connectivity before importing. Reject company mismatch and stale company selection.
3. Start read-only: ledgers, stock items and approved invoice/stock snapshots. Normalize names/IDs, map SKUs and parties without altering original SP HOMES records. Stage unmatched/ambiguous rows for human review.
4. Outbound HTTPS from Windows to authenticated app endpoints, retry queue with idempotency IDs, bounded batches, status, checkpoints, error quarantine and audit. No unauthenticated inbound listener or hidden accounting writes.
5. Reconcile record counts, voucher totals, taxes and month boundaries against TallyPrime; prove replay safe on a **copy** of the company before any posting phase. Only approved transactions should cross into live Tally, with an explicit reversible posting procedure.

## Required owner inputs later
Authorized Windows environment and non-production Tally company/data copy; chosen live company and sync direction; secure connector provisioning. No credentials or live Tally writes are requested for the current mobile foundation.