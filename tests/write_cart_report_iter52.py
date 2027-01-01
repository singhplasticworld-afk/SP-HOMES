"""Summarize executed disposable cart checks; does not access any application database."""
import json
from pathlib import Path

root = Path('/app')
reports = root / 'test_reports'
ui = json.loads((reports / 'cart_browser_iter52.json').read_text())
api = json.loads((reports / 'cart_api_iter52.json').read_text())
passed = sum(r['passed'] for r in ui['results'])
total = len(ui['results'])
pdf = (reports / 'TEST_cart_browser_preview_iter52.txt').read_text()
pdf_checks = {key: value in pdf for key, value in {
    'draft_label': 'DRAFT - NOT SUBMITTED', 'lot_1': 'TEST_LOT_1',
    'lot_2': 'TEST_LOT_2', 'payable_matches_ui_7029': '7,029.00',
    'taxable_5956_88': '5,956.88', 'gst_1072_23': '1,072.23',
}.items()}
assert all(pdf_checks.values())
report = {
    'summary': f'Completed missing browser suite against actual bundled PrimarySalesClient and real built Worker/ephemeral D1. API {sum(r["passed"] for r in api)}/{len(api)}; browser {passed}/{total}; retained pytest regression wrapper 6/6. Browser exits nonzero intentionally for three unresolved findings. No application source changes, deployment, public requests or live Tally.',
    'backend_issues': {'critical': [], 'minor': []},
    'frontend_issues': {
        'ui_bugs': [
            {'component': 'BookingForm.loadDraft', 'issue': 'HIGH: Save multi-SKU Admin draft, reload, choose it under Continue an Admin draft. Shows "Draft lines were not found. Reload Orders." Cart remains empty, so saved draft cannot reopen/revise through this control. booking-form.tsx:37 compares saved.key to id:<orderId>; order-groups.ts:3 and API use order:<orderId>. Draft remains persisted; same-session revision works.', 'testID': 'booking-reopen-draft', 'priority': 'HIGH'},
            {'component': 'BookingForm repricing dialog', 'issue': 'HIGH: Save draft, change quantity, modify Item Master rate in disposable fixture, click Save draft. PATCH correctly rejects STALE_PRICING and UI opens confirmation. Confirm revised total then PATCHes and submits final: persisted SO7 status becomes Submitted, although action was Save draft. booking-form.tsx:16/42 do not retain requested final=false; line51 unconditionally calls save(true,...). Also affects stale new-cart Save draft by the same handler. Executed reproduction is existing-draft PATCH.', 'testID': 'booking-dialog-confirm', 'priority': 'HIGH'},
        ],
        'integration_issues': [
            {'flow': 'Persisted Admin draft -> reload -> reopen', 'issue': 'UI key mismatch prevents loading valid persisted lines. Backend GET/PATCH and same-session save/revise pass.', 'affected_testIDs': ['booking-reopen-draft', 'summary-skus']},
            {'flow': 'Save draft -> STALE_PRICING -> accept revised price', 'issue': 'Intent changes from draft save to final submission. Worker executes valid PATCH then submitOrder, so preserve action intent in the dialog instead of weakening backend guards.', 'affected_testIDs': ['booking-save-draft', 'booking-confirm-dialog', 'booking-dialog-confirm']},
        ],
        'design_issues': [
            {'screen': 'Live cart Edit controls', 'issues': ['Both SKU Edit buttons measured 40.671875 x 44px at 390px; minimum width should be 44px. booking-cart.module.css sets minimum height but no minimum width.']},
            {'screen': 'Repricing modal (visual/source review)', 'issues': ['Keep current / Confirm revised total render as small browser-default buttons, visibly unlike main 44px cart controls. .dialogButtons supplies flex/gap only; shared button dimensions target .card and .stickyActions, not this modal. Modal touch dimensions were not separately measured.']},
        ],
        'react_native_issues': [],
    },
    'test_report_links': [
        '/app/tests/e2e_cart_iter52.py', '/app/tests/cart-review-iter52.mts',
        '/app/backend/tests/test_cart_review_iter52.py',
        '/app/test_reports/cart_browser_iter52.json', '/app/test_reports/cart_api_iter52.json',
        '/app/test_reports/cart_browser_run_iter52.log', '/app/test_reports/cart_pytest_iter52.log',
        '/app/test_reports/pytest/cart_review_iter52.xml',
        '/app/test_reports/TEST_cart_browser_preview_iter52.pdf',
        '/app/test_reports/TEST_cart_browser_preview_iter52.txt',
    ] + ui['screenshots'],
    'action_items': [
        'Use the canonical order key when resolving draft lines, then rerun save/reload/reopen/revise checks.',
        'Carry original save-vs-final intent through every stale-pricing dialog and honor it on confirm; test both create and PATCH draft paths.',
        'Set minimum 44px width/height on cart Edit and confirmation dialog buttons; verify mobile sizing.',
        'Rerun CART_BROWSER=1 npx tsx tests/cart-review-iter52.mts; failing assertions intentionally remain. Do not modify business data or weaken assertions.',
    ],
    'critical_code_review_comments': [
        'Actual stack is React DOM/Vinext Worker/D1, not the generic Expo/FastAPI scaffold. All business calls dispatch to disposable Miniflare Worker; generated loopback servers never proxy public APIs.',
        'Source reviewed: booking form/account/product/variants/offers/cart/summary/request/types, cart API, distributor-order API, primary-sales-cart, discount-v2-pricing, commercial-pdf-so4, workflow submit guard and canonical order keys.',
        'Executed real UI: distributor-specific DD10 vs standardDD5, account/state, search, Blue/Red, two genuine Blue Packing lots, whole BDL validation/autoPCS, add, QD4% crossing/falling/removal, multi-SKU/edit/remove, calculation drawer, conditional FD7%, saved/sticky/cart payable parity, PDF preview, draft creation/same-session PATCH, stale confirmation/cancel, rapid double-click confirm creates one SO, physical stock unchanged, no runtime errors.',
        '320/390/768/1920px page scrollWidth equals viewport width. Tables deliberately use contained horizontal scrolling; this is not page overflow. Screenshots captured for all four sizes.',
        'Saved/preview payable 7,029.00 matches taxable5,956.88 + GST1,072.23 - rounding0.11; PDF includes both batch refs and DRAFT label. FD remains a separate conditional estimate and is not deducted from saved SO.',
        'Initial Playwright Response.body() reported an empty PDF despite successful browser fetch. Test now observes the actual Blob passed to URL.createObjectURL (7,700 bytes) and checks parsed PDF text; no API/response replacement. This was test instrumentation, NOT a PDF defect.',
        'Stale unchanged-draft final attempt returned409 due global revision guard. This proves revision conflict safety only, not a separate successful current-master validation test.',
        'No backend500 or unexpected integration error occurred. Expected input400/auth403/revision409 responses are covered. Existing11 API scenarios and six retained actual Worker regression scripts pass.',
        'Fixture-only controls increment TEST_SKU master price in ephemeral D1 to exercise real stale-price handling. APIs are NOT MOCKED. TEST distributor/Tally mapping data are SYNTHETIC; no live Tally, production numbering/accounting compatibility, physical device or production permissions certification is claimed.',
        'Browser confirmation double-click emitted no duplicate persisted SO. Runner now asserts browser exit code so future automation cannot silently pass despite UI failures.',
        'Build/TypeScript/lint successes from the main-agent handoff were not rerun here; used the supplied built Worker and freshly bundled actual client. Regression wrapper rerun here passes6/6.',
    ],
    'updated_files': [
        '/app/tests/e2e_cart_iter52.py',
        '/app/tests/cart-review-iter52.mts (test-only loopback master mutation server; browser exit propagation)',
        '/app/tests/write_cart_report_iter52.py',
        '/app/test_reports/iteration_52.json',
        'Iteration52 JSON/log/JUnit/screenshots/PDF/text artifacts; retained wrapper also regenerates its existing iter50/51 test artifacts. No application source modified.',
    ],
    'success_rate': {'backend': '100% (cart API11/11; retained pytest wrapper6/6)', 'frontend': f'{passed/total:.1%} ({passed}/{total}; 3 failing executed checks)'},
    'seed_data_creation': 'Generated TEST accounts, synthetic masters, Packing logs, orders and sessions only in disposable D1. D1 disposed in runner finally. No public/persistent records, resets, seed scripts or real account modifications.',
    'retest_needed': True,
    'should_main_agent_self_test': False,
    'context_for_next_testing_agent': 'Read memory/test_credentials.md privately; no reusable credentials needed. Runner creates Admin cookie and supplies CART_FIXTURE_ADMIN. Run from /app using CART_BROWSER=1 npx tsx tests/cart-review-iter52.mts. preview_endpoint is required as Miniflare dispatch origin, not a public HTTP target. Generated CART_FIXTURE_CONTROL is authenticated loopback test-only state setup. Three known failures remain, plus modal button styling source-review finding. No source fixes were attempted.',
    'rca_of_issue': 'Reopen: booking-form.tsx37 uses obsolete id: prefix instead of order:. Stale draft: dialog union lacks intended final flag and confirm at line51 always calls save(true). Edit target: CSS constrains height only. Modal: shared button styling does not include .dialogButtons. Reproductions and response bodies in cart_browser_iter52.json/log.',
    'test_credentials': 'Read /app/memory/test_credentials.md. Used runtime-generated disposable Admin session only; no public login or persistent credentials used.',
    'pdf_checks': pdf_checks,
    'flaky_tests': [],
    'coverage_limits': ['No public preview testing during this continuation; prior read-only check belongs to main-agent handoff.', 'Reopen/revise-after-reload remains blocked by reproduced bug.', 'No fresh build, production deployment, live Tally or real-world master pricing verification.'],
}
(reports / 'iteration_52.json').write_text(json.dumps(report, indent=2))
print(report['summary'])
print(json.dumps(report['success_rate']))