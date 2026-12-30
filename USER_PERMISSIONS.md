# Existing roles and mobile access

This is the present backend behavior, **not** a promise that a full enterprise permission matrix has been completed. See `lib/staff-permissions.ts` and the underlying API routes for authoritative checks.

| Existing login | Mobile first-pass screens | Server-side authority reused |
| --- | --- | --- |
| Admin | Home, Item Master, Production Team, Attendance, Process Records and Standards | Owner/admin state access, product/employee actions, photo standards |
| Production department | Home, product lookup, Attendance, Process Records | `departmentState` projection; `allowedStaffAction`; PLC role check; no Item/Team/Standard edits |
| Packing department | Home, product lookup | Packing projection and server action allow-list; no attendance/PLC/owner state |
| Dispatch department | Home, product lookup | Dispatch projection and server action allow-list; no attendance/PLC/owner state |
| Distributor | Home, account-scoped Sales/products/history | Existing distributor session, status and scoped order route |
| Distributor salesman | Home, scoped field-sales records | Existing SFA session plus active parent distributor check |
| Company salesman | Home, scoped company-sales records | Existing employee session/assignment check |

Mobile bearer tokens are *existing* opaque session values, issued only after the respective password check, sent via Authorization and retained in device secure storage; the server checks expiry and current status. The browser's HttpOnly-cookie flows continue independently. The mobile adapter strips all caller-supplied cookies, `x-sp-*` portal switches and owner identity headers before constructing the internal request. Existing role and object checks run on each delegated action. `GET /api/mobile/auth` is the session validation endpoint.

**Not yet complete:** a route-by-route field and record visibility matrix for every enterprise module, audited role grant workflows, offline authorization/revocation semantics, plus a production security review. The current staff department projection should be separately audited for all business-sensitive fields before expanded distribution.