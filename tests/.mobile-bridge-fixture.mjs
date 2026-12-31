// tests/mobile-bridge-fixture.mts
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { pbkdf2Sync, randomBytes } from "node:crypto";
import { Miniflare } from "miniflare";

// lib/process-parameters.ts
var cell = (key, choices) => ({ key, choices });
var row = (label, ...cells) => ({ label, cells });
var block = (title, columns, rows) => ({ title, columns, rows });
var onoff = ["ON", "OFF"];
var single = (title, rows) => block(title, ["Set value"], rows);
var processGroups = [
  { title: "INJ / REFILL", blocks: [
    single("Cooling & injection", [row("Cooling time (s)", cell("coolingSec")), row("Hydraulic melt pressure (bar)", cell("hydraulicPressure")), row("Injection", cell("injectionOn", onoff)), row("Fill time limit (s)", cell("fillTimeLimit")), row("Transfer position (mm)", cell("transferPos")), row("Fill profile", cell("fillProfile")), row("Injection transfer option", cell("transferOption"))]),
    block("Fill / Injection", ["Stage 3", "Stage 2", "Stage 1"], [row("Position (mm)", cell("injPos3"), cell("injPos2"), cell("injPos1")), row("Speed (mm/s)", cell("injSpeed3"), cell("injSpeed2"), cell("injSpeed1")), row("Pressure (bar)", cell("injPressure3"), cell("injPressure2"), cell("injPressure1"))]),
    single("Pack / hold", [row("Pack / hold speed (mm/s)", cell("holdSpeed")), row("Profile", cell("holdProfile")), row("Time (s)", cell("holdingSec")), row("Pressure (bar)", cell("holdPressure"))]),
    single("Refill / suck back", [row("Suck back (before refill, mm)", cell("preSuckBack")), row("Refill speed (rpm)", cell("refillSpeed")), row("Back pressure (bar)", cell("refillBackPressure")), row("Manual back pressure (bar)", cell("manualBackPressure")), row("Suck back profile", cell("suckBackProfile")), row("Shot size (mm)", cell("shotSize")), row("Suck back (after refill, mm)", cell("postSuckBack"))])
  ] },
  { title: "TEMP", blocks: [
    block("Barrel, nozzle, feed & oil", ["NOZ", "Zone 1", "Zone 2", "Zone 3", "Zone 4", "Zone 5", "Feed", "Oil"], ["Set (\xB0C)", "Tol+ (\xB0C)", "Tol\u2212 (\xB0C)"].map((l, i) => row(l, ...["Noz", "Z1", "Z2", "Z3", "Z4", "Z5", "Feed", "Oil"].map((z) => cell(["temp", "tolPlus", "tolMinus"][i] + z))))),
    single("Heating / soft start", [row("Copy tolerance (\xB0C)", cell("copyTol")), row("Copy tolerance enable", cell("copyTolOn", onoff)), row("Soak time (min)", cell("soakTime")), row("Soft start", cell("softStart", onoff)), row("Temperature limit (\xB0C)", cell("softTempLimit")), row("Output (%)", cell("softOutput")), row("Machine stop tolerance (\xB0C)", cell("machineStopTol"))]),
    single("Auto startup / standby", [row("Auto startup", cell("autoStartup", onoff)), row("Startup day (Sun = 1)", cell("startupDay")), row("Startup hour", cell("startupHour")), row("Startup minute", cell("startupMinute")), row("Startup nozzle (\xB0C)", cell("startupNozzle")), row("Startup barrel (\xB0C)", cell("startupBarrel")), row("Auto standby", cell("autoStandby", onoff)), row("Standby mode", cell("standbyMode")), row("Standby delay (min)", cell("standbyDelay")), row("Standby nozzle (\xB0C)", cell("standbyNozzle")), row("Standby barrel (\xB0C)", cell("standbyBarrel"))])
  ] },
  { title: "CLAMP", blocks: [
    single("Close", [row("Close profile", cell("closeProfile"))]),
    block("Close / mould safety / tonnage", ["Close 1", "Close 2", "Safety 1", "Safety 2", "Tonnage"], [row("Position (mm)", cell("closePos1"), cell("closePos2"), cell("safetyPos1"), cell("safetyPos2"), cell("tonnagePos")), row("Speed (mm/s)", cell("closeSpeed1"), cell("closeSpeed2"), cell("safetySpeed"), null, null), row("Pressure (bar) / force (ton)", cell("closePressure1"), null, cell("safetyPressure1"), cell("safetyPressure2"), cell("clampTonnage")), row("Time limit (s)", null, null, cell("safetyTime"), null, null)]),
    single("Open", [row("Open profile", cell("openProfile"))]),
    block("Open", ["Open limit", "Slow open", "Stage 2", "Stage 1", "Break away"], [row("Position (mm)", cell("openLimit"), cell("slowOpenPos"), cell("openPos2"), cell("openPos1"), null), row("Speed (mm/s)", null, cell("slowOpenSpeed"), cell("openSpeed2"), cell("openSpeed1"), cell("breakAwaySpeed")), row("Pressure (bar)", null, null, null, cell("openPressure"), null)])
  ] },
  { title: "EJECT / AIR", blocks: [
    single("Features", [row("Pulses", cell("ejectPulses")), row("Stay forward", cell("stayForward", onoff))]),
    block("Hydraulic eject - forward", ["Left column", "Stage 1", "Limit"], [row("Position (mm)", null, cell("ejectFwdPos"), cell("ejectFwdLimit")), row("Speed (mm/s)", cell("ejectFwdLeftSpeed"), cell("ejectFwdSpeed"), null), row("Pressure (bar)", cell("ejectFwdLeftPressure"), cell("ejectFwdPressure"), null)]),
    block("Hydraulic eject - retract", ["Limit", "Stage 1", "Pulse limit"], [row("Position (mm)", cell("ejectRetLimit"), cell("ejectRetPos"), cell("ejectPulseLimit")), row("Speed (mm/s)", cell("ejectRetLimitSpeed"), cell("ejectRetSpeed"), null), row("Pressure (bar)", cell("ejectRetLimitPressure"), cell("ejectRetPressure"), null)]),
    block("Air ejection", ["Air 1", "Air 2"], [row("Air", cell("air1", onoff), cell("air2", onoff)), row("Start position (mm)", cell("airStart1"), cell("airStart2")), row("Delay time (s)", cell("airDelay1"), cell("airDelay2")), row("On time (s)", cell("airTime1"), cell("airTime2"))])
  ] }
];
var parameterList = processGroups.flatMap((g) => g.blocks.flatMap((b) => b.rows.flatMap((r) => r.cells.flatMap((c, i) => c ? [{ ...c, label: g.title + " \xB7 " + b.title + " \xB7 " + r.label + (b.columns.length > 1 ? " \xB7 " + b.columns[i] : "") }] : []))));

// lib/catalog.ts
var raw = `C310|Champion Mug 1000ml|Mug|288
C307|Champion Mug 650ml|Mug|495
C313|Champion Mug 1300ml|Mug|252
ST01|Soap Tray|Household|420
ST03|3-in-1 Soap Case|Household|336
R001|Roti Tray|Household|100
POT01|Matka Stand Small|Household|100
D014|14" Camel Ghamela|Ghamela|40
C014|14" Calf Ghamela|Ghamela|70
C015|15" Construction Ghamela|Ghamela|80
C016|16" Construction Ghamela|Ghamela|70
M015|15.5" Multi Ghamela|Ghamela|70
PO16|16" Power Ghamela|Ghamela|60
PO18|18" Power Ghamela|Ghamela|40
P020|20" Power Ghamela|Ghamela|40
P022|22" Power Ghamela|Ghamela|30
C017|17" Shakti Ghamela|Ghamela|50
C019|19" Shakti Ghamela|Ghamela|40
C020|20" Shakti Ghamela|Ghamela|40
C022|22" Shakti Ghamela|Ghamela|25
C024|24" Shakti Ghamela|Ghamela|25
I016|16" Iron Man Ghamela|Ghamela|40
I017|17" Iron Man Ghamela|Ghamela|50
K017|17" Kisaan Ghamela|Ghamela|60
K018|18" Kisaan Ghamela|Ghamela|40
K023|23" Kisaan Ghamela|Ghamela|30
M021|21" Murugan Ghamela with Rope|Ghamela|30
P007|Panda Tub 7"|Tub|200
B010|Bear Tub 10"|Tub|200
PL007|Panda Tub with Lid|Tub|150
BL010|Bear Tub with Lid|Tub|150
T211|11" Tiger Tub 6.5 LTR|Tub|80
L215|15" Lion Tub|Tub|50
B220|20 LTR Badshah Tub|Tub|25
V225|25 LTR Veer Tub|Tub|25
B235|35 LTR Bahubali Tub|Tub|25
A255|55 LTR Airlift Tub|Tub|20
B223|23 LTR Balaji Tub|Tub|30
S262|62 LTR Shiv Tub|Tub|15
S275|75 LTR Shershaah without Handle|Tub|10
SH275|75 LTR Shershaah with Handle|Tub|10
AS2110|110 LTR Airlift without Handle|Tub|10
A2110|110 LTR Airlift with Handle|Tub|10
G504|4" Gajraj Patla|Stool|60
T507|7" Tiger Patla|Stool|45
G509|9" Airavat Patla|Stool|30
G513|13" Airavat Patla|Stool|20
G518|18.5" Everest Stool|Stool|20
G511|11" Giraffe 5 Leg Patla|Stool|24
R506|Rhino 5 Leg Patla|Stool|36
BC700|Moon Baby Chair|Chair|25
R103|3.5 LTR Rangoli Bucket|Bucket|120
R105|5 LTR Rangoli Bucket|Bucket|100
R107|7 LTR Rangoli Bucket|Bucket|50
R110|10 LTR Rangoli Bucket|Bucket|40
R113|13 LTR Rangoli Bucket|Bucket|40
R116|16 LTR Rangoli Bucket|Bucket|40
R120|20 LTR Rangoli Bucket|Bucket|30
R127|27 LTR Rangoli Bucket|Bucket|30
RL105|5 LTR Bucket with Lid|Bucket|100
RL107|7 LTR Bucket with Lid|Bucket|50
L105|5 LTR Rangoli Lid|Lid|100
L107|7 LTR Rangoli Lid|Lid|50
DS411|11 LTR Swing Dustbin Set|Dustbin|30
DSF414|14 LTR Swing Dustbin Set|Dustbin|30
DL10|11 LTR Dustbin with Lid|Dustbin|30
DL13|14 LTR Dustbin with Lid|Dustbin|30
DB11|11 LTR Dustbin Body|Dustbin|30
DB14|14 LTR Dustbin Body|Dustbin|30
PB07|7 LTR Pedal Dustbin|Dustbin|27
PB012|12 LTR Pedal Dustbin|Dustbin|21
PUK108|12 LTR Pedal Dustbin PUK108|Dustbin|21
PB015|15 LTR Pedal Dustbin|Dustbin|18
B440|40 LTR Dustbin Body|Dustbin|20
B460|60 LTR Dustbin Body|Dustbin|10
B480|80 LTR Dustbin Body|Dustbin|10
S40|40 LTR Dustbin Swing|Dustbin Parts|20
S60|60 LTR Dustbin Swing|Dustbin Parts|10
S80|80 LTR Dustbin Swing|Dustbin Parts|10
L40|40 LTR Dustbin Lid|Dustbin Parts|20
L60|60 LTR Dustbin Lid|Dustbin Parts|10
L80|80 LTR Dustbin Lid|Dustbin Parts|10
DSF441|40 LTR Dustbin Set|Dustbin|15
DSF461|60 LTR Dustbin Set|Dustbin|10
DSF481|80 LTR Dustbin Set|Dustbin|10
SW4M|Medium Swatch Dustpan|Dustpan|252
SW5L|Large Swatch Dustpan|Dustpan|180
SW7B|Big Swatch Dustpan|Dustpan|120
KC015|Small Kitchen Crate|Crate|60
KC018|Medium Kitchen Crate|Crate|50
KC022|Large Kitchen Crate|Crate|30
B767|Supda / Chhaj|Household|60
MJ20|Multipurpose Jali 20"|Household|30
FBN500|Fruit Crate B 535x350x286|Crate|12
FSN536|Fruit Crate S Net 535x350x286|Crate|12
S535|Multi Solid Crate 535x350x286|Crate|12
RT01|Royal Tray 25x18 cm|Tray|210
RT02|Royal Tray 30x22 cm|Tray|171
RT03|Royal Tray 34x24 cm|Tray|105
RT04|Royal Tray 39x27 cm|Tray|102
RT05|Royal Tray 45x32 cm|Tray|60
G006|Grovo 06 Flower Pot|Flower Pot|336
G008|Grovo 08 Flower Pot|Flower Pot|164
G010|Grovo 10 Flower Pot|Flower Pot|90
G012|Grovo 12 Flower Pot|Flower Pot|70
G014|Grovo 14 Flower Pot|Flower Pot|50
G016|Grovo 16 Flower Pot|Flower Pot|30`;
var colors = ["Blue", "Orange", "Green", "Pink", "Silver", "Marble B", "Black", "White", "Red", "Yellow", "Mixed Color"];
var products = raw.split("\n").map((line) => {
  const [code, name, category, pack] = line.split("|");
  return { code, name, category, pack: +pack, min: 0, colors: [...code === "G513" ? colors.slice(0, 7) : code === "S262" ? colors.slice(0, 3) : code === "SH275" ? ["Blue", "Pink"] : ["Blue", "Orange", "Green"], "Mixed Color"], verified: ["G513", "S262"].includes(code) };
});

// lib/operations.ts
var initial = () => ({ products: structuredClone(products), colors: [...colors], racks: ["A-01", "A-02", "A-03", "B-01", "B-02", "B-03", "C-01", "C-02"], loose: [], stock: [], orders: [], logs: [], dispatch: [], materials: [], materialPlan: {} });

// tests/mobile-bridge-fixture.mts
var base = "https://mobile.test.invalid";
var root = path.resolve("dist/server");
var files = ["index.js", ...fs.readdirSync(root, { recursive: true, encoding: "utf8" }).filter((f) => f !== "index.js" && /\.(m?js)$/.test(f))];
var salt = randomBytes(32).toString("hex");
var password = "TestMobile_" + randomBytes(12).toString("hex");
var digest = pbkdf2Sync(password, salt, 1e5, 32, "sha256").toString("hex");
var mf = new Miniflare({ modules: files.map((f) => ({ type: "ESModule", path: path.join(root, f) })), modulesRoot: root, compatibilityDate: "2026-05-15", compatibilityFlags: ["nodejs_compat"], d1Databases: ["DB"], r2Buckets: ["BUCKET"], bindings: { ADMIN_INITIAL_PASSWORD_HASH: salt + ":" + digest } });
var call = (route, options = {}) => mf.dispatchFetch(base + "/api/" + route, options);
var json = (body) => ({ method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
var authorized = (realm, token) => ({ Authorization: "Bearer " + token, "X-SP-Mobile-Realm": realm });
try {
  const db = await mf.getD1Database("DB");
  for (const f of fs.readdirSync("drizzle").filter((f2) => f2.endsWith(".sql")).sort()) for (const sql of fs.readFileSync("drizzle/" + f, "utf8").split("--> statement-breakpoint")) if (sql.trim()) await db.prepare(sql).run();
  const state = initial();
  state.attendanceEmployees = [{ id: "TEST001", name: "Test Operator", team: "Production", active: true }];
  await db.prepare("INSERT INTO operations_state VALUES(1,1,?)").bind(JSON.stringify(state)).run();
  for (const role of ["Production", "Packing", "Dispatch"]) await db.prepare("INSERT INTO staff_accounts VALUES(?,?,?,?,?,?)").bind(role, "test_" + role.toLowerCase(), salt, digest, "active", Date.now()).run();
  await db.prepare("INSERT INTO distributors VALUES(?,?,?,?,?,?,?,?,?)").bind("TEST_D1", "test_distributor", "Test Distributor", "0000000000", "Test City", salt, digest, "active", Date.now()).run();
  await db.prepare("INSERT INTO sfa_salesmen VALUES(?,?,?,?,?,?,?,?,?,?)").bind("TEST_S1", "TEST_D1", "test_field", "Field Seller", "0000000000", "Test Region", salt, digest, "active", Date.now()).run();
  await db.prepare("INSERT INTO company_salesmen VALUES(?,?,?,?,?,?,?,?,?,?,?)").bind("TEST_C1", "test_company", "Company Seller", "0000000000", "Test Region", salt, digest, "active", "[]", JSON.stringify({ salary: 0, perKm: 0, localDaily: 0, outDaily: 0, localFood: 0, outFood: 0, target: 0, incentive: 0, maxDiscount: 0, basis: "booked" }), Date.now()).run();
  const users = [["admin", "sphomes_admin"], ["staff", "test_production"], ["staff", "test_packing"], ["staff", "test_dispatch"], ["distributor", "test_distributor"], ["salesman", "test_field"], ["company-sales", "test_company"]];
  const sessions = [];
  for (const [realm, username] of users) {
    const result = await call("mobile/auth", json({ action: "login", realm, username, password }));
    const text = await result.text();
    assert.equal(result.status, 200, `${realm}/${username} login failed: ${text}`);
    assert.equal(result.headers.get("set-cookie"), null, "mobile must never set a browser cookie");
    const data = JSON.parse(text);
    assert.match(data.token, /^[a-f0-9]{64}$/);
    assert.equal(data.account.username, username);
    sessions.push({ realm, username, token: data.token });
    assert.equal((await call("mobile/auth", { headers: authorized(realm, data.token) })).status, 200);
  }
  const [admin, production, packing, dispatch, distributor, salesman, company] = sessions;
  const read = (route, session) => call("mobile/" + route, { headers: authorized(session.realm, session.token) });
  const write = (route, session, body) => call("mobile/" + route, { ...json(body), headers: { ...json(body).headers, ...authorized(session.realm, session.token) } });
  for (const session of [admin, production, packing, dispatch]) assert.equal((await read("state", session)).status, 200);
  for (const session of [distributor, salesman, company]) {
    assert.equal((await read("state", session)).status, 403);
    assert.equal((await read("sales", session)).status, 200);
  }
  assert.equal((await read("sales", production)).status, 403);
  assert.equal((await call("mobile/state", { headers: { ...authorized("admin", production.token), "oai-authenticated-user-email": "owner@example.com" } })).status, 401, "forged role or owner header must not elevate staff");
  assert.equal((await read("plc-records?kind=record", production)).status, 200);
  assert.equal((await read("plc-records?kind=standard", production)).status, 403);
  assert.equal((await read("plc-records?kind=record", packing)).status, 403);
  assert.equal((await read("plc-records/00000000-0000-4000-8000-000000000000/photo/0", admin)).status, 404);
  assert.equal((await read("plc-records/00000000-0000-4000-8000-000000000000/photo/0", packing)).status, 403);
  assert.equal((await read("product-photos/00000000-0000-4000-8000-000000000000", admin)).status, 404);
  assert.equal((await write("state", packing, { type: "attendanceSave", revision: 1, date: "2026-12-01", recorder: "Test", lines: [] })).status, 403);
  const current = await (await read("state", production)).json();
  const attendance = await write("state", production, { type: "attendanceSave", revision: current.revision, date: "2026-12-01", recorder: "Test", lines: [{ employeeId: "TEST001", shift: "Day", status: "Present", inTime: "09:00", outTime: "18:00" }] });
  assert.equal(attendance.status, 200, `native attendance action rejected: ${await attendance.text()}`);
  assert.equal((await (await read("state", production)).json()).state.attendanceRecords.length, 1);
  const afterAttendance = await (await read("state", admin)).json();
  assert.equal((await write("state", production, { type: "attendanceEmployee", revision: afterAttendance.revision, id: "TEST002", name: "Not Allowed", team: "Production" })).status, 403);
  assert.equal((await write("state", admin, { type: "attendanceEmployee", revision: afterAttendance.revision, id: "TEST002", name: "Second Operator", team: "Production" })).status, 200);
  const beforeItem = await (await read("state", admin)).json();
  const newItem = await write("state", admin, { type: "product", revision: beforeItem.revision, editing: false, code: "TEST_MOBILE_ITEM", name: "Test Mobile Item", category: "TEST", pack: 12, minBdl: 3, dealerRate: "118", stdWeightG: "72", colors: [beforeItem.state.colors[0]], colorApplicabilityConfirmed: true });
  assert.equal(newItem.status, 200, `mobile Item Master save rejected: ${await newItem.text()}`);
  const savedItem = await (await read("state", admin)).json();
  assert.equal(savedItem.state.products.find((p) => p.code === "TEST_MOBILE_ITEM")?.dealerRate, 118);
  const savedTeam = await (await read("state", admin)).json();
  assert.equal(savedTeam.state.attendanceEmployees.find((e) => e.id === "TEST002")?.name, "Second Operator");
  assert.equal(savedTeam.state.attendanceRecords.find((e) => e.employeeId === "TEST001")?.status, "Present");
  for (const route of ["state", "plc-records", "sales"]) {
    const denied = await call("mobile/" + route, { headers: { Cookie: "sp_admin=" + admin.token, Origin: base, "oai-authenticated-user-email": "owner@example.com" } });
    assert.equal(denied.status, 401);
    assert.match((await denied.json()).error, /login/i);
  }
  for (const candidate of sessions) for (const realm of ["admin", "staff", "distributor", "salesman", "company-sales"]) if (realm !== candidate.realm) {
    const mismatch = await call("mobile/auth", { headers: authorized(realm, candidate.token) });
    assert.equal(mismatch.status, 401, "cross-realm bearer must not authenticate");
  }
  const forged = await call("mobile/state", { headers: { ...authorized(packing.realm, packing.token), Origin: "https://foreign.invalid", "x-sp-portal": "admin", "oai-authenticated-user-id": "owner" } });
  assert.equal(forged.status, 200);
  const packingView = await forged.json();
  assert.equal(packingView.state.attendanceEmployees.length, 0);
  assert.equal(packingView.state.attendanceRecords.length, 0);
  assert.ok(packingView.state.products.every((p) => p.dealerRate === void 0));
  await db.prepare("INSERT INTO distributors VALUES(?,?,?,?,?,?,?,?,?)").bind("TEST_D2", "test_other_distributor", "TEST Other Distributor", "0000000000", "TEST City", salt, digest, "active", Date.now()).run();
  for (const [id, dist, seller] of [["TEST_VISIT_OWN", "TEST_D1", "TEST_S1"], ["TEST_VISIT_OTHER_SELLER", "TEST_D1", "TEST_S2"], ["TEST_VISIT_OTHER_DIST", "TEST_D2", "TEST_S2"]]) {
    const payload = { id, distributorId: dist, salesmanId: seller, kind: "visit", date: "2026-12-01", at: Date.now(), shiftId: "TEST_SHIFT", retailerId: "TEST_SHOP", start: { lat: 0, lon: 0, accuracy: 1 } };
    await db.prepare("INSERT INTO sfa_records(id,distributor_id,kind,payload) VALUES(?,?,?,?)").bind(id, dist, "visit", JSON.stringify(payload)).run();
  }
  const sellerView = await (await read("sales?distributorId=all", salesman)).json();
  assert.deepEqual(sellerView.records.map((r) => r.id), ["TEST_VISIT_OWN"]);
  for (const [id, seller] of [["TEST_COMPANY_OWN", "TEST_C1"], ["TEST_COMPANY_OTHER", "TEST_C2"]]) {
    const payload = { id, distributorId: "TEST_D1", salesmanId: seller, kind: "visit", date: "2026-12-01", at: Date.now(), dutyId: "TEST_DUTY", retailerId: "TEST_SHOP", start: { lat: 0, lon: 0, accuracy: 1 } };
    await db.prepare("INSERT INTO company_sales_records(id,kind,salesman_id,distributor_id,date,payload) VALUES(?,?,?,?,?,?)").bind(id, "visit", seller, "TEST_D1", "2026-12-01", JSON.stringify(payload)).run();
  }
  const companyView = await (await read("sales", company)).json();
  assert.deepEqual(companyView.records.map((r) => r.id), ["TEST_COMPANY_OWN"]);
  for (const payload of ["null", "{"]) {
    const malformed = await call("mobile/auth", { method: "POST", headers: { "Content-Type": "application/json" }, body: payload });
    console.log("OBSERVED malformed mobile auth status " + malformed.status);
  }
  const upload = async (bytes, mime) => {
    const form = new FormData();
    form.append("file", new Blob([new Uint8Array(bytes).buffer], { type: mime }), "TEST_mobile.jpg");
    const encoded = new Request(base, { method: "POST", body: form });
    return call("mobile/product-photos", { method: "POST", headers: { ...authorized(admin.realm, admin.token), "Content-Type": encoded.headers.get("content-type") }, body: await encoded.arrayBuffer() });
  };
  assert.equal((await upload(new TextEncoder().encode("not a jpeg"), "image/jpeg")).status, 415);
  const valid = fs.readFileSync("public/products/ST01.jpeg");
  const unavailable = await upload(new Uint8Array(valid), "image/jpeg");
  assert.equal(unavailable.status, 503, "valid image reached existing storage adapter; no storage key in disposable fixture");
  const preflight = await call("mobile/state", { method: "OPTIONS", headers: { Origin: "http://localhost:8082", "Access-Control-Request-Method": "POST", "Access-Control-Request-Headers": "Authorization,Content-Type,X-SP-Mobile-Realm" } });
  assert.equal(preflight.status, 204);
  assert.equal(preflight.headers.get("access-control-allow-origin"), "*");
  await db.prepare("UPDATE staff_accounts SET status='disabled' WHERE role='Packing'").run();
  assert.equal((await read("state", packing)).status, 401);
  await db.prepare("UPDATE company_salesmen SET status='disabled' WHERE id='TEST_C1'").run();
  assert.equal((await read("sales", company)).status, 401);
  await db.prepare("UPDATE staff_sessions SET expires_at=0 WHERE role='Dispatch'").run();
  assert.equal((await read("state", dispatch)).status, 401);
  await db.prepare("UPDATE distributors SET status='disabled' WHERE id='TEST_D1'").run();
  assert.equal((await read("sales", distributor)).status, 401);
  assert.equal((await read("sales", salesman)).status, 401, "disabled distributor revokes field access");
  assert.equal((await write("auth", admin, { action: "logout" })).status, 200);
  assert.equal((await read("state", admin)).status, 401);
  const web = await call("admin-auth", { method: "POST", headers: { Origin: base, "Content-Type": "application/json" }, body: JSON.stringify({ action: "login", username: "sphomes_admin", password }) });
  assert.equal(web.status, 200);
  assert.match(web.headers.get("set-cookie") || "", /HttpOnly/);
  const browserCookie = web.headers.get("set-cookie").split(";")[0];
  const browserHeaders = { Cookie: browserCookie, Origin: base };
  assert.equal((await (await call("admin-auth", { headers: browserHeaders })).json()).authenticated, true);
  const browserState = await call("state", { headers: browserHeaders });
  assert.equal(browserState.status, 200);
  assert.ok((await browserState.json()).state.products.some((p) => p.code === "TEST_MOBILE_ITEM"));
  assert.equal((await call("admin-auth", { ...json({ action: "logout" }), headers: { ...json({}).headers, ...browserHeaders } })).status, 200);
  assert.equal((await (await call("admin-auth", { headers: browserHeaders })).json()).authenticated, false);
  assert.equal((await call("state", { headers: browserHeaders })).status, 403);
  console.log("PASS original browser cookie login, authenticated GET persistence and logout revocation.");
  console.log("PASS seven existing login identities, scoped data, attendance/team actions, multipart validation, revocation and browser compatibility in disposable D1.");
} finally {
  await mf.dispose();
}
