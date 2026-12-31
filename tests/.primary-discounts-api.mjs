// tests/primary-discounts-api.mts
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { randomBytes, pbkdf2Sync, randomUUID } from "node:crypto";
import { execFileSync } from "node:child_process";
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

// tests/primary-discounts-api.mts
var salt = randomBytes(32).toString("hex");
var password = "QA-" + randomBytes(12).toString("hex");
var hash = pbkdf2Sync(password, salt, 1e5, 32, "sha256").toString("hex");
var root = path.resolve("dist/server");
var moduleFiles = ["index.js", ...fs.readdirSync(root, { recursive: true, encoding: "utf8" }).filter((f) => f !== "index.js" && /\.(m?js)$/.test(f))];
var mf = new Miniflare({ modules: moduleFiles.map((f) => ({ type: "ESModule", path: path.join(root, f) })), modulesRoot: root, compatibilityDate: "2026-05-15", compatibilityFlags: ["nodejs_compat"], d1Databases: ["DB"], r2Buckets: ["BUCKET"], bindings: { ADMIN_INITIAL_PASSWORD_HASH: salt + ":" + hash } });
try {
  const db = await mf.getD1Database("DB");
  for (const f of fs.readdirSync("drizzle").filter((f2) => f2.endsWith(".sql")).sort()) for (const sql of fs.readFileSync("drizzle/" + f, "utf8").split("--> statement-breakpoint")) if (sql.trim()) await db.prepare(sql).run();
  await db.prepare("INSERT INTO operations_state VALUES(1,42,?)").bind(JSON.stringify(initial())).run();
  for (const [id, firm, status] of [["B", "Beta", "active"], ["A", "Alpha", "active"], ["P", "Pending", "pending"], ["D", "Disabled", "disabled"]]) await db.prepare("INSERT INTO distributors VALUES(?,?,?,?,?,?,?,?,?)").bind(id, "qa_" + id.toLowerCase(), firm, "9876543210", "Halol", salt, hash, status, Date.now()).run();
  const base = "http://localhost", api = async (p2, body, cookie = "", expected = 200) => {
    const r = await mf.dispatchFetch(base + p2, { headers: { Origin: base, ...cookie ? { Cookie: cookie } : {}, ...body !== void 0 ? { "Content-Type": "application/json" } : {} }, ...body !== void 0 ? { method: "POST", body: JSON.stringify(body) } : {} });
    const d = await r.json();
    assert.equal(r.status, expected, JSON.stringify(d).slice(0, 500));
    return { d, cookie: r.headers.get("set-cookie")?.split(";")[0] || "" };
  };
  const admin = (await api("/api/admin-auth", { action: "login", username: "sphomes_admin", password })).cookie;
  const dist = (await api("/api/distributor-auth", { action: "login", username: "qa_a", password })).cookie;
  assert.ok(admin && dist);
  await api("/api/primary-discounts", void 0, "", 403);
  await api("/api/primary-discounts", void 0, dist, 403);
  const master = (await api("/api/primary-discounts", void 0, admin)).d;
  assert.equal(master.settings.enabled, false);
  const initialState = (await api("/api/state", void 0, admin)).d;
  const p = initialState.state.products.find((p2) => p2.dealerRate > 0 && p2.colors.length >= 2);
  assert.ok(p);
  const lines = p.colors.slice(0, 2).map((color) => ({ code: p.code, color, qty: 1, pack: p.pack, dealerRate: p.dealerRate }));
  const payload = { requestId: randomUUID(), lines, party: "Alpha", contact: "9876543210", city: "Halol" };
  const original = (await api("/api/distributor-order", payload, dist)).d;
  const originalGross = original.lines.reduce((sum, l) => sum + l.grossPaise, 0);
  const before = (await api("/api/state", void 0, admin)).d.state, accountsBefore = (await db.prepare("SELECT * FROM distributors ORDER BY id").all()).results;
  const config = { ...master.settings, enabled: true, distributorPercent: 15, freightPercent: 7, cashPercent: 3, items: { [p.code]: { minPcs: 2 * p.pack, percent: 5 } }, overrides: { B: 10 } };
  await api("/api/primary-discounts", { version: 0, settings: config }, dist, 403);
  const saved = (await api("/api/primary-discounts", { version: 0, settings: config }, admin)).d.settings;
  assert.equal(saved.version, 1);
  await api("/api/primary-discounts", { version: 0, settings: config }, admin, 409);
  const after = (await api("/api/state", void 0, admin)).d.state;
  const { primaryDiscounts, ...rest } = after;
  assert.deepEqual(rest, before);
  assert.deepEqual((await db.prepare("SELECT * FROM distributors ORDER BY id").all()).results, accountsBefore);
  const policy = (await api("/api/distributor-order", void 0, dist)).d.discountPolicy;
  assert.equal(policy.distributorPercent, 15);
  assert.equal(policy.overrides, void 0);
  const book = { ...payload, requestId: randomUUID(), discountVersion: 1, discountChoices: { destinationState: "", directTruck: false, advancePayment: false } };
  await api("/api/distributor-order", { ...book, discountVersion: 0 }, dist, 400);
  await api("/api/distributor-order", { ...book, discountChoices: { destinationState: "Gujarat", directTruck: true, advancePayment: false } }, dist, 400);
  const order = (await api("/api/distributor-order", book, dist)).d;
  assert.equal(order.lines.reduce((sum, l) => sum + l.grossPaise, 0), 2 * Math.round(originalGross / 2 * 0.85 * 0.95));
  assert.ok(order.lines.every((l) => l.discount.skuPcs === 2 * p.pack && l.discount.itemPercent === 5));
  const retry = (await api("/api/distributor-order", { ...book, discountVersion: 0 }, dist)).d;
  assert.equal(retry.ref, order.ref);
  assert.equal(retry.lines.reduce((sum, l) => sum + l.grossPaise, 0), order.lines.reduce((sum, l) => sum + l.grossPaise, 0));
  let state = (await api("/api/state", void 0, admin)).d;
  const adminOrder = (await api("/api/state", { type: "orderBatch", date: "2026-12-27", party: "Beta", distributorId: "B", lines, revision: state.revision, discountVersion: 1, discountChoices: { destinationState: "Maharashtra", directTruck: true, advancePayment: true } }, admin)).d;
  assert.equal(adminOrder.state.orders[0].discount.distributorPercent, 10);
  assert.equal(adminOrder.state.orders[0].discount.freightPercent, 7);
  assert.equal(adminOrder.state.orders[0].discount.cashPercent, 3);
  assert.equal(adminOrder.state.orders.find((o) => o.ref === original.ref).discount, void 0);
  assert.deepEqual((await db.prepare("SELECT * FROM distributors ORDER BY id").all()).results, accountsBefore);
  const qdConfig = { ...saved, quantityRules: [{ code: p.code, minBdl: 1, percent: 3 }, { code: p.code, minBdl: 2, percent: 5 }] };
  await api("/api/primary-discounts", { version: 1, settings: { ...qdConfig, quantityRules: [...qdConfig.quantityRules, qdConfig.quantityRules[0]] } }, admin, 400);
  const qdSaved = (await api("/api/primary-discounts", { version: 1, settings: qdConfig }, admin)).d.settings;
  assert.equal(qdSaved.version, 2);
  assert.equal(qdSaved.quantityRules.length, 2);
  const fresh = (await api("/api/distributor-order", { ...book, requestId: randomUUID(), discountVersion: 2 }, dist)).d;
  assert.ok(fresh.lines.every((l) => l.discount.quantityPercent === 5 && l.discount.quantityDiscountPaise > 0));
  for (let i = 0; i < fresh.lines.length; i++) assert.equal(fresh.lines[i].grossPaise, Math.round(order.lines[i].grossPaise * 0.95));
  const pdf = await mf.dispatchFetch(base + "/api/commercial-pdf?kind=order&ref=" + encodeURIComponent(fresh.ref), { headers: { Cookie: dist } });
  assert.equal(pdf.status, 200);
  const printable = execFileSync("pdftotext", ["-layout", "-", "-"], { input: Buffer.from(await pdf.arrayBuffer()), encoding: "utf8" });
  assert.match(printable, /QD 5%/);
  assert.match(printable, /Less: QD DISCOUNT/);
  const qdState = (await api("/api/state", void 0, admin)).d;
  const qdAdmin = (await api("/api/state", { type: "orderBatch", date: "2026-12-27", party: "Beta", distributorId: "B", lines, revision: qdState.revision, discountVersion: 2, discountChoices: { destinationState: "Maharashtra", directTruck: true, advancePayment: true } }, admin)).d;
  assert.equal(qdAdmin.state.orders[0].discount.quantityPercent, 5);
  assert.ok(qdAdmin.state.orders[0].discount.quantityDiscountPaise > 0);
  const savedOrders = structuredClone(qdAdmin.state.orders);
  await api("/api/primary-discounts", { version: 1, settings: qdConfig }, admin, 409);
  const revised = (await api("/api/primary-discounts", { version: 2, settings: { ...qdSaved, quantityRules: [{ code: p.code, minBdl: 1, percent: 9 }] } }, admin)).d.settings;
  assert.equal(revised.version, 3);
  assert.deepEqual((await api("/api/state", void 0, admin)).d.state.orders, savedOrders);
  const oldPdf = await mf.dispatchFetch(base + "/api/commercial-pdf?kind=order&ref=" + encodeURIComponent(fresh.ref), { headers: { Cookie: dist } });
  assert.equal(oldPdf.status, 200);
  assert.equal(execFileSync("pdftotext", ["-layout", "-", "-"], { input: Buffer.from(await oldPdf.arrayBuffer()), encoding: "utf8" }), printable);
  assert.equal((await api("/api/distributor-order", { ...book, discountVersion: 0 }, dist)).d.ref, order.ref);
  console.log("Isolated primary discount API tests passed: old orders unchanged, Admin CAS, no unrelated data mutation, QD winning BDL slab, PDF snapshot and distributor/Admin pricing.");
} finally {
  await mf.dispose();
}
