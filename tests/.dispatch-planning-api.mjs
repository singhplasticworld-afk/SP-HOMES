// tests/dispatch-planning-api.mts
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { randomBytes, pbkdf2Sync } from "node:crypto";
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

// lib/order-groups.ts
function orderKey(x) {
  if (x.orderId) return "order:" + x.orderId;
  if (x.requestId) return "request:" + JSON.stringify([x.submitter || "", x.requestId]);
  return "legacy:" + JSON.stringify([x.ref, x.party, x.date]);
}

// lib/dispatch-plans.ts
var orderItems = (state, key) => state.orders.filter((o) => orderKey(o) === key);
function orderSignature(state, key) {
  return JSON.stringify(orderItems(state, key).map((o) => [o.id, o.code, o.color, o.pcs, o.remaining, o.packedAt]).sort((a, b) => String(a[0]).localeCompare(String(b[0]))));
}
function dispatchReadiness(state, plan) {
  const items = orderItems(state, plan.orderKey), changed = plan.status === "Approved" && plan.orderSignature !== orderSignature(state, plan.orderKey);
  const lines = plan.lines.map((line) => {
    const product = state.products.find((p) => p.code === line.code), available = state.stock.filter((s) => s.code === line.code && s.color === line.color && (!line.rack || s.rack === line.rack)).reduce((n, s) => n + Math.max(0, s.pcs), 0), pending = items.filter((o) => o.code === line.code && o.color === line.color).reduce((n, o) => n + o.remaining, 0);
    const partial = !Number.isSafeInteger(line.pack) || line.pack < 1 || line.pcs % line.pack !== 0;
    return { ...line, available, pending, short: Math.max(0, line.pcs - available), extra: Math.max(0, line.pcs - pending), partial, invalid: partial || !product || !product.colors.includes(line.color) || product.pack !== line.pack || !!line.rack && !state.racks.includes(line.rack) };
  });
  return { lines, changed, ready: !changed && lines.length > 0 && lines.every((l) => !l.short && !l.invalid), originalPending: items.reduce((n, o) => n + o.remaining, 0) };
}

// lib/production-demand.ts
function productionSuggestions(state, excludePlanId) {
  const sourceKeys = /* @__PURE__ */ new Map();
  for (const o of [...state.orders].sort((a, b) => String(a.id).localeCompare(String(b.id)))) if (!sourceKeys.has(orderKey(o))) sourceKeys.set(orderKey(o), "line:" + o.id);
  const map = /* @__PURE__ */ new Map();
  const demand = (code, color, pcs, key, ref, planId) => {
    if (!(pcs > 0)) return;
    const id = JSON.stringify([code, color]), row2 = map.get(id) || { code, color, pcs: 0, keys: /* @__PURE__ */ new Set(), refs: /* @__PURE__ */ new Set(), plans: /* @__PURE__ */ new Set() };
    row2.pcs += pcs;
    row2.keys.add(key);
    row2.refs.add(ref);
    if (planId) row2.plans.add(planId);
    map.set(id, row2);
  };
  for (const order of state.orders) demand(order.code, order.color, order.remaining, sourceKeys.get(orderKey(order)), order.ref);
  for (const plan of state.dispatchPlans || []) {
    if (plan.status !== "Approved") continue;
    const ready = dispatchReadiness(state, plan);
    if (ready.changed || ready.lines.some((l) => l.invalid)) continue;
    for (const line of ready.lines) demand(line.code, line.color, line.extra, sourceKeys.get(plan.orderKey), plan.orderRef, plan.id);
  }
  return [...map.values()].flatMap((row2) => {
    const p = state.products.find((p2) => p2.code === row2.code);
    if (!p || !p.colors.includes(row2.color)) return [];
    const finished = state.stock.filter((s) => s.code === row2.code && s.color === row2.color).reduce((n, s) => n + Math.max(0, s.pcs), 0), mixed = row2.color === "Mixed Color";
    const loose = mixed ? 0 : state.loose.filter((s) => s.code === row2.code && s.color === row2.color).reduce((n, s) => n + Math.max(0, s.pcs), 0);
    const planned = mixed ? 0 : (state.productionPlans || []).filter((p2) => p2.id !== excludePlanId && p2.code === row2.code && ["Draft", "Released"].includes(p2.status)).reduce((n, p2) => n + p2.rows.filter((r) => r.color === row2.color).reduce((sum, r) => sum + Math.max(0, r.target - r.assembled), 0), 0);
    const short = Math.max(0, row2.pcs - finished - loose - planned);
    return [{ code: p.code, name: p.name, color: row2.color, pack: p.pack, demand: row2.pcs, finished, loose, planned, short, suggestedBdl: Math.ceil(short / p.pack), orderKeys: [...row2.keys], orderRefs: [...row2.refs], dispatchPlanIds: [...row2.plans], kind: mixed ? "packing" : "production" }];
  }).sort((a, b) => a.code.localeCompare(b.code) || a.color.localeCompare(b.color));
}

// lib/operations.ts
var initial = () => ({ products: structuredClone(products), colors: [...colors], racks: ["A-01", "A-02", "A-03", "B-01", "B-02", "B-03", "C-01", "C-02"], loose: [], stock: [], orders: [], logs: [], dispatch: [], materials: [], materialPlan: {} });

// tests/dispatch-planning-api.mts
import { createServer } from "node:http";
import { spawn } from "node:child_process";
import { build } from "esbuild";
var base = process.env.preview_endpoint;
assert.ok(base);
var root = path.resolve("dist/server");
var files = ["index.js", ...fs.readdirSync(root, { recursive: true, encoding: "utf8" }).filter((f) => f !== "index.js" && /\.(m?js)$/.test(f))];
var salt = randomBytes(32).toString("hex");
var password = "TEST_" + randomBytes(12).toString("hex");
var hash = pbkdf2Sync(password, salt, 1e5, 32, "sha256").toString("hex");
var mf = new Miniflare({ modules: files.map((f) => ({ type: "ESModule", path: path.join(root, f) })), modulesRoot: root, compatibilityDate: "2026-05-15", compatibilityFlags: ["nodejs_compat"], d1Databases: ["DB"], r2Buckets: ["BUCKET"], bindings: { ADMIN_INITIAL_PASSWORD_HASH: salt + ":" + hash } });
var results = {};
var failures = [];
var server;
var check = async (name, fn) => {
  try {
    await fn();
    results[name] = true;
    console.log("PASS " + name);
  } catch (e) {
    results[name] = false;
    failures.push(name + ": " + String(e));
    console.log("FAIL " + name + ": " + String(e));
  }
};
try {
  const db = await mf.getD1Database("DB");
  for (const f of fs.readdirSync("drizzle").filter((f2) => f2.endsWith(".sql")).sort()) for (const sql of fs.readFileSync("drizzle/" + f, "utf8").split("--> statement-breakpoint")) if (sql.trim()) await db.prepare(sql).run();
  await db.prepare("INSERT INTO operations_state VALUES(1,42,?)").bind(JSON.stringify(initial())).run();
  const call = async (route, body, cookie = "", status = 200, extra = {}) => {
    const r = await mf.dispatchFetch(base + route, { headers: { Origin: base, ...extra, ...cookie ? { Cookie: cookie } : {}, ...body !== void 0 ? { "Content-Type": "application/json" } : {} }, ...body !== void 0 ? { method: "POST", body: JSON.stringify(body) } : {} });
    const data = await r.json();
    assert.equal(r.status, status, route + " " + JSON.stringify(data).slice(0, 300));
    return { data, cookie: r.headers.get("set-cookie")?.split(";")[0] || "" };
  };
  const admin = (await call("/api/admin-auth", { action: "login", username: "sphomes_admin", password })).cookie;
  const read = async (cookie = admin) => (await call("/api/state", void 0, cookie)).data;
  const fixture = (await read()).state;
  fixture.products = [{ code: "TEST_A", name: "TEST Bucket", category: "TEST", pack: 10, dealerRate: 100, colors: ["Blue", "Red", "Mixed Color"], colorApplicabilityConfirmed: true, assemblyBom: [], secretMarker: "TEST_MANUFACTURING_SECRET" }, { code: "TEST_B", name: "TEST Stool", category: "TEST", pack: 20, dealerRate: 50, colors: ["Blue"], colorApplicabilityConfirmed: true }];
  fixture.orders = [{ id: "TEST_L1", orderId: "TEST_O1", ref: "TEST_SO1", date: "2026-01-01", party: "TEST_PRIVATE_PARTY", contact: "000", code: "TEST_A", color: "Blue", pcs: 20, remaining: 20, packedAt: 10, grossPaise: 2e5, basicPaise: 17e4, taxPaise: 3e4, discountPercent: 15, remarks: "TEST original remarks" }, { id: "TEST_L2", orderId: "TEST_O1", ref: "TEST_SO1", date: "2026-01-01", party: "TEST_PRIVATE_PARTY", code: "TEST_B", color: "Blue", pcs: 20, remaining: 20, packedAt: 20, grossPaise: 1e5 }];
  fixture.stock = [{ code: "TEST_A", color: "Blue", rack: "A-01", pcs: 7 }, { code: "TEST_A", color: "Blue", rack: "A-02", pcs: 30 }, { code: "TEST_A", color: "Red", rack: "A-01", pcs: 30 }, { code: "TEST_B", color: "Blue", rack: "A-01", pcs: 30 }];
  fixture.loose = [];
  fixture.logs = [];
  fixture.dispatch = [];
  fixture.dispatchPlans = [];
  fixture.productionPlans = [];
  const reset = async (patch = {}) => db.prepare("UPDATE operations_state SET payload=? WHERE id=1").bind(JSON.stringify({ ...structuredClone(fixture), ...patch })).run();
  const send = async (a, c = admin, status = 200) => call("/api/state", { ...a, revision: (await read()).revision }, c, status);
  const unchanged = async (a, c = admin, status = 400) => {
    const before = await read();
    await send(a, c, status);
    assert.deepEqual(await read(), before);
  };
  let dispatch = "", production = "", packing = "";
  const draft = (lines = [{ code: "TEST_A", color: "Blue", qty: 2, unit: "BDL", rack: "" }]) => ({ type: "saveDispatchPlan", orderKey: "order:TEST_O1", date: "2026-01-01", vehicle: "TEST Truck", notes: "TEST_INTERNAL_DISPATCH_NOTES", deliveryNote: "TEST_DN", lines });
  const plan = async () => (await read()).state.dispatchPlans[0];
  const step = async (type, c = dispatch, extra = {}, status = 200) => {
    const p = await plan();
    return send({ type, planId: p.id, expectedVersion: p.version, ...extra }, c, status);
  };
  const approved = async (lines) => {
    await send(draft(lines), dispatch);
    await step("submitDispatchPlan");
    await step("approveDispatchPlan", admin);
  };
  await check("department create login logout disable and old-session invalidation", async () => {
    for (const role of ["Dispatch", "Production", "Packing"]) {
      const username = "test_" + role.toLowerCase();
      const d = (await call("/api/staff-admin", { action: "save", role, username, password }, admin)).data;
      assert.equal(d.accounts.find((a) => a.role === role).username, username);
      const auth = await call("/api/staff-auth", { action: "login", username, password });
      assert.equal(auth.data.account.role, role);
      if (role === "Dispatch") dispatch = auth.cookie;
      if (role === "Production") production = auth.cookie;
      if (role === "Packing") packing = auth.cookie;
    }
    const once = (await call("/api/staff-auth", { action: "login", username: "test_dispatch", password })).cookie;
    await call("/api/staff-auth", { action: "logout" }, once);
    assert.equal((await call("/api/staff-auth", void 0, once)).data.account, null);
    await call("/api/staff-admin", { action: "disable", role: "Dispatch" }, admin);
    assert.equal((await call("/api/staff-auth", void 0, dispatch)).data.account, null);
    await call("/api/staff-auth", { action: "login", username: "test_dispatch", password }, "", 401);
    await call("/api/staff-admin", { action: "save", role: "Dispatch", username: "test_dispatch", password }, admin);
    dispatch = (await call("/api/staff-auth", { action: "login", username: "test_dispatch", password })).cookie;
  });
  await reset();
  await check("real permission matrix denies forbidden actions and forged identities", async () => {
    for (const c of ["", production, packing]) for (const type of ["saveDispatchPlan", "submitDispatchPlan", "approveDispatchPlan", "rejectDispatchPlan", "cancelDispatchPlan", "executeDispatchPlan"]) await unchanged({ ...draft(), type, erpActor: { name: "Admin", role: "Admin" }, role: "Admin" }, c, 403);
    for (const type of ["approveDispatchPlan", "rejectDispatchPlan", "dispatch", "dispatchBatch", "order", "orderBatch", "product", "minimums", "manufacturingMaster"]) await unchanged({ ...draft(), type, erpActor: { name: "Admin", role: "Admin" }, role: "Admin" }, dispatch, 403);
    await send({ ...draft(), erpActor: { name: "FORGED", role: "Admin" }, enteredBy: "FORGED" }, dispatch);
    assert.deepEqual((await plan()).history.map((h) => [h.actor, h.role]), [["test_dispatch", "Dispatch"]]);
  });
  await check("staff projections exclude financial dispatch and manufacturing secrets", async () => {
    const d = (await read(dispatch)).state;
    assert.equal(d.products[0].dealerRate, void 0);
    assert.equal(d.products[0].secretMarker, void 0);
    assert.equal(d.orders[0].grossPaise, void 0);
    assert.equal(d.orders[0].discountPercent, void 0);
    assert.equal(d.manufacturing, void 0);
    assert.equal(d.primaryDiscounts, void 0);
    assert.deepEqual(d.attendanceEmployees, []);
    for (const c of [production, packing]) {
      const s = (await read(c)).state;
      assert.equal(s.dispatchPlans, void 0);
      assert.equal(JSON.stringify(s).includes("TEST_INTERNAL_DISPATCH_NOTES"), false);
      assert.equal(JSON.stringify(s.orders).includes("TEST_PRIVATE_PARTY"), false);
      assert.equal(JSON.stringify(s.orders).includes("grossPaise"), false);
      assert.ok(Array.isArray(s.productionSuggestions));
    }
  });
  await check("draft save reload immutable order inventory active uniqueness and audit snapshots", async () => {
    const p = await plan(), s = (await read()).state;
    assert.equal(p.lines[0].pcs, 20);
    assert.equal(p.notes, "TEST_INTERNAL_DISPATCH_NOTES");
    assert.equal(p.orderKey, "order:TEST_O1");
    assert.deepEqual(s.orders, fixture.orders);
    assert.deepEqual(s.stock, fixture.stock);
    await unchanged(draft(), dispatch);
    await send({ ...draft([{ code: "TEST_A", color: "Red", qty: 1, unit: "BDL", rack: "A-01" }]), planId: p.id, expectedVersion: p.version }, dispatch);
    const edited = await plan();
    assert.equal(edited.version, 2);
    assert.equal(edited.history[0].lines[0].color, "Blue");
    assert.equal(edited.lines[0].color, "Red");
    assert.equal(edited.lines[0].pcs, 10);
    assert.deepEqual((await read()).state.orders, fixture.orders);
  });
  await check("invalid dispatch fields and quantities reject atomically", async () => {
    await reset();
    for (const qty of [0, -1, 1.5, "1.5", true, null, "", "1e2", 1000000001]) await unchanged(draft([{ code: "TEST_A", color: "Blue", qty, unit: "BDL", rack: "" }]), dispatch);
    for (const lines of [[], [{ code: "BAD", color: "Blue", qty: 1, unit: "BDL" }], [{ code: "TEST_A", color: "BAD", qty: 1, unit: "BDL" }], [{ code: "TEST_A", color: "Blue", qty: 1, unit: "BAD" }], [{ code: "TEST_A", color: "Blue", qty: 10, unit: "PCS" }], [{ code: "TEST_A", color: "Blue", qty: 1, unit: "BDL", rack: "BAD" }], [{ code: "TEST_A", color: "Blue", qty: 1, unit: "BDL" }, { code: "TEST_A", color: "Blue", qty: 2, unit: "BDL" }]]) await unchanged(draft(lines), dispatch);
    for (const date of ["", "0000-01-01", "2026-02-30", "2025-02-29", "2026-13-01"]) await unchanged({ ...draft(), date }, dispatch);
  });
  await check("saved legacy partial PCS plan requires whole-BDL edit before approval and execution", async () => {
    await reset();
    await send(draft(), dispatch);
    let before = await read(), legacy = structuredClone(before.state);
    legacy.dispatchPlans[0].lines[0].pcs = 15;
    await db.prepare("UPDATE operations_state SET revision=?,payload=? WHERE id=1").bind(before.revision + 1, JSON.stringify(legacy)).run();
    const p = await plan(), snapshot = await read();
    const result = await call("/api/state", { type: "submitDispatchPlan", planId: p.id, expectedVersion: p.version, revision: snapshot.revision }, dispatch, 400);
    assert.match(result.data.error, /partial PCS/);
    assert.deepEqual(await read(), snapshot);
    await send({ ...draft([{ code: "TEST_A", color: "Blue", qty: 1, unit: "BDL", rack: "" }]), planId: p.id, expectedVersion: p.version }, dispatch);
    assert.equal((await plan()).lines[0].pcs, 10);
    await step("submitDispatchPlan");
    await step("approveDispatchPlan", admin);
    assert.deepEqual((await read()).state.orders, fixture.orders);
  });
  await check("reject requires reason then edit resubmit approval; edits reset Submitted and Approved", async () => {
    await reset();
    await send(draft(), dispatch);
    await step("executeDispatchPlan", dispatch, { date: "2026-01-01" }, 400);
    await step("submitDispatchPlan");
    await step("rejectDispatchPlan", admin, { reason: "" }, 400);
    await step("rejectDispatchPlan", admin, { reason: "TEST change quantities" });
    assert.equal((await plan()).status, "Rejected");
    assert.equal((await plan()).history.at(-1).reason, "TEST change quantities");
    await step("submitDispatchPlan");
    let p = await plan();
    await send({ ...draft(), planId: p.id, expectedVersion: p.version }, dispatch);
    assert.equal((await plan()).status, "Draft");
    await step("submitDispatchPlan");
    await step("approveDispatchPlan", admin);
    p = await plan();
    assert.equal(p.approvedBy, "Admin");
    await send({ ...draft(), planId: p.id, expectedVersion: p.version }, dispatch);
    assert.equal((await plan()).status, "Draft");
    assert.equal((await plan()).approvedBy, void 0);
  });
  await check("CAS revision and plan version leave whole state unchanged", async () => {
    const before = await read(), p = await plan();
    await call("/api/state", { type: "submitDispatchPlan", planId: p.id, expectedVersion: p.version, revision: before.revision - 1 }, dispatch, 409);
    assert.deepEqual(await read(), before);
    await unchanged({ type: "submitDispatchPlan", planId: p.id, expectedVersion: p.version - 1 }, dispatch);
  });
  await check("actual dispatch stored lines atomic racks matching fulfilment extras unchanged finance idempotence", async () => {
    await reset();
    await approved([{ code: "TEST_A", color: "Blue", qty: 3, unit: "BDL", rack: "" }, { code: "TEST_A", color: "Red", qty: 1, unit: "BDL", rack: "" }]);
    await step("executeDispatchPlan", dispatch, { date: "2026-01-01", lines: [{ code: "TEST_B", color: "Blue", qty: 9999, unit: "PCS" }], erpActor: { name: "FORGED", role: "Admin" } });
    let s = (await read()).state, p = await plan();
    assert.equal(p.status, "Dispatched");
    assert.equal(p.fulfilledPcs, 20);
    assert.equal(p.extraPcs, 20);
    assert.equal(s.stock.find((s2) => s2.code === "TEST_A" && s2.color === "Blue" && s2.rack === "A-01").pcs, 0);
    assert.equal(s.stock.find((s2) => s2.code === "TEST_A" && s2.color === "Blue" && s2.rack === "A-02").pcs, 7);
    assert.equal(s.orders[0].remaining, 0);
    assert.equal(s.orders[1].remaining, 20);
    assert.deepEqual(s.orders.map(({ remaining, ...r }) => r), fixture.orders.map(({ remaining, ...r }) => r));
    assert.equal(s.dispatch.reduce((n, r) => n + r.pcs, 0), 40);
    assert.ok(s.dispatch.every((r) => r.dispatchPlanId === p.id && r.orderKey === p.orderKey && r.enteredBy === "test_dispatch"));
    assert.ok(s.logs.every((r) => r.department === "Dispatch"));
    const stock = structuredClone(s.stock), rows = structuredClone(s.dispatch);
    await step("executeDispatchPlan", dispatch, { date: "2026-01-01" });
    s = (await read()).state;
    assert.deepEqual(s.stock, stock);
    assert.deepEqual(s.dispatch, rows);
    await unchanged({ ...draft(), planId: p.id, expectedVersion: p.version }, dispatch);
  });
  await check("substitution colour never fulfils original demand; partial allows subsequent linked plan", async () => {
    await reset();
    await approved([{ code: "TEST_A", color: "Red", qty: 1, unit: "BDL", rack: "" }]);
    await step("executeDispatchPlan", dispatch, { date: "2026-01-01" });
    assert.deepEqual((await read()).state.orders, fixture.orders);
    await send(draft([{ code: "TEST_A", color: "Blue", qty: 1, unit: "BDL", rack: "" }]), dispatch);
    await step("submitDispatchPlan");
    await step("approveDispatchPlan", admin);
    await step("executeDispatchPlan", dispatch, { date: "2026-01-01" });
    assert.equal((await read()).state.orders[0].remaining, 10);
    await send(draft(), dispatch);
    assert.equal((await read()).state.dispatchPlans.length, 3);
  });
  await check("insufficient specific rack future date and changed order block atomically", async () => {
    await reset();
    await approved([{ code: "TEST_A", color: "Blue", qty: 1, unit: "BDL", rack: "A-01" }, { code: "TEST_B", color: "Blue", qty: 1, unit: "BDL", rack: "" }]);
    let p = await plan();
    await unchanged({ type: "executeDispatchPlan", planId: p.id, expectedVersion: p.version, date: "2026-01-01" }, dispatch);
    await step("cancelDispatchPlan");
    await approved();
    p = await plan();
    await unchanged({ type: "executeDispatchPlan", planId: p.id, expectedVersion: p.version, date: "9999-01-01" }, dispatch);
    await send({ type: "dispatch", order: "TEST_L1", rack: "A-01", qty: 1, unit: "PCS", date: "2026-01-01" });
    p = await plan();
    await unchanged({ type: "executeDispatchPlan", planId: p.id, expectedVersion: p.version, date: "2026-01-01" }, dispatch);
  });
  await check("pack rack changes detected and cancelled plan locked with unchanged inventory", async () => {
    await reset();
    await approved([{ code: "TEST_A", color: "Blue", qty: 1, unit: "BDL", rack: "A-01" }]);
    await send({ type: "product", ...fixture.products[0], editing: true, pack: 12 });
    let p = await plan();
    await unchanged({ type: "executeDispatchPlan", planId: p.id, expectedVersion: p.version, date: "2026-01-01" }, dispatch);
    const before = (await read()).state;
    await step("cancelDispatchPlan");
    assert.deepEqual((await read()).state.stock, before.stock);
    await unchanged({ type: "submitDispatchPlan", planId: p.id, expectedVersion: (await plan()).version }, dispatch);
    await reset();
    await approved([{ code: "TEST_A", color: "Blue", qty: 1, unit: "BDL", rack: "A-01" }]);
    await send({ type: "rack", old: "A-01", name: "TEST_RACK" });
    p = await plan();
    await unchanged({ type: "executeDispatchPlan", planId: p.id, expectedVersion: p.version, date: "2026-01-01" }, dispatch);
  });
  await check("production demand aggregate approved extras only safe sources mixed review and real staff suggestions", async () => {
    await reset({ stock: [], orders: [...fixture.orders, { ...fixture.orders[0], id: "TEST_L3", orderId: void 0, ref: "TEST_LEGACY", party: "TEST_LEGACY_PRIVATE", pcs: 10, remaining: 10 }, { ...fixture.orders[0], id: "TEST_L4", orderId: "TEST_MIXED", color: "Mixed Color", pcs: 13, remaining: 13 }] });
    await approved([{ code: "TEST_A", color: "Blue", qty: 3, unit: "BDL", rack: "" }]);
    let s = (await read(production)).state, row2 = s.productionSuggestions.find((r) => r.code === "TEST_A" && r.color === "Blue");
    assert.equal(row2.demand, 40);
    assert.equal(row2.short, 40);
    assert.equal(row2.suggestedBdl, 4);
    assert.ok(row2.orderKeys.every((k) => k.startsWith("line:") && !k.includes("PRIVATE")));
    assert.equal(s.productionSuggestions.find((r) => r.color === "Mixed Color").kind, "packing");
    assert.notDeepEqual(productionSuggestions(s), s.productionSuggestions);
    await step("cancelDispatchPlan");
    row2 = (await read(production)).state.productionSuggestions.find((r) => r.code === "TEST_A" && r.color === "Blue");
    assert.equal(row2.demand, 30);
  });
  await check("demand subtracts finished loose and unassembled target without double-counting output", async () => {
    await reset({ stock: [{ code: "TEST_A", color: "Blue", rack: "A-01", pcs: 5 }], loose: [{ code: "TEST_A", color: "Blue", pcs: 5 }], orders: [{ ...fixture.orders[0], remaining: 100, pcs: 100 }] });
    await send({ type: "productionPlan", code: "TEST_A", date: "2026-01-01", singles: { Blue: 4 } });
    let s = (await read()).state;
    assert.equal(productionSuggestions(s)[0].short, 50);
    let p = s.productionPlans[0];
    await send({ type: "releaseProductionPlan", planId: p.id });
    await send({ type: "production", planId: p.id, code: "TEST_A", color: "Blue", qty: 20, operator: "TEST", machine: "TEST", date: "2026-01-01", shift: "Day", processReason: "TEST no machine settings configured" });
    s = (await read()).state;
    const row2 = productionSuggestions(s)[0];
    assert.equal(row2.loose, 25);
    assert.equal(row2.planned, 20);
    assert.equal(row2.short, 50);
  });
  await check("linked shortage saves refs blocks covered stale targets edit and explicit manual switch", async () => {
    await reset({ stock: [] });
    const a = { type: "productionPlan", code: "TEST_A", date: "2026-01-01", singles: { Blue: 2 }, sourceMode: "shortage", sourceOrderKeys: ["line:TEST_L1"] };
    await send(a, production);
    let p = (await read()).state.productionPlans[0];
    assert.deepEqual(p.sourceOrderRefs, ["TEST_SO1"]);
    assert.deepEqual(p.sourceOrderKeys, ["line:TEST_L1"]);
    assert.equal((await read(production)).state.productionSuggestions.find((r) => r.code === "TEST_A").short, 0);
    await unchanged(a, production);
    await send({ ...a, planId: p.id, remarks: "TEST revised" }, production);
    assert.equal((await read()).state.productionPlans[0].remarks, "TEST revised");
    await send({ ...a, sourceMode: "manual" }, production);
    assert.equal((await read()).state.productionPlans[0].sourceMode, void 0);
  });
  await check("draft rejected and stale-approved extras excluded from production suggestions", async () => {
    await reset({ stock: [] });
    await send(draft([{ code: "TEST_A", color: "Blue", qty: 4, unit: "BDL", rack: "" }]), dispatch);
    const demand = async () => (await read(production)).state.productionSuggestions.find((r) => r.code === "TEST_A" && r.color === "Blue").demand;
    assert.equal(await demand(), 20);
    await step("submitDispatchPlan");
    assert.equal(await demand(), 20);
    await step("rejectDispatchPlan", admin, { reason: "TEST no extras" });
    assert.equal(await demand(), 20);
    await step("submitDispatchPlan");
    await step("approveDispatchPlan", admin);
    assert.equal(await demand(), 40);
    await send({ type: "opening", code: "TEST_A", color: "Blue", qty: 1, unit: "PCS", rack: "A-01" });
    await send({ type: "dispatch", order: "TEST_L1", qty: 1, unit: "PCS", rack: "A-01", date: "2026-01-01" });
    assert.equal(await demand(), 19);
  });
  await reset();
  if (process.env.DISPATCH_TOUCH_REVIEW === "1") {
    const shades = Array.from({ length: 104 }, (_, i) => `TEST_Shade_${i}`);
    fixture.products[0].colors.push(...shades);
    fixture.products.push({ ...fixture.products[1], code: "TEST_C", name: "TEST Other product" });
    fixture.orders.push(...shades.map((color, i) => ({ ...fixture.orders[0], id: `TEST_ZERO_${i}`, color, pcs: 10, remaining: 10 })));
    await reset();
  }
  if (process.env.DISPATCH_REVIEW === "1") {
    await check("review PCS forged roles boundaries and legacy status gates are atomic", async () => {
      for (const c of [admin, dispatch]) await unchanged({ ...draft([{ code: "TEST_A", color: "Blue", qty: 10, unit: "PCS", rack: "" }]), erpActor: { role: "Admin", name: "FORGED" }, role: "Admin" }, c);
      await send(draft([{ code: "TEST_A", color: "Blue", qty: 1e8, unit: "BDL", rack: "" }]), dispatch);
      assert.equal((await plan()).lines[0].pcs, 1e9);
      await reset();
      await unchanged(draft([{ code: "TEST_A", color: "Blue", qty: 100000001, unit: "BDL", rack: "" }]), dispatch);
      for (const status of ["Draft", "Submitted", "Approved"]) {
        await reset();
        await send(draft(), dispatch);
        const snapshot = await read(), legacy = structuredClone(snapshot.state), p = legacy.dispatchPlans[0];
        p.status = status;
        p.lines[0].pcs = 15;
        p.orderSignature = JSON.stringify(legacy.orders.map((o) => [o.id, o.code, o.color, o.pcs, o.remaining, o.packedAt]).sort((a, b) => a[0].localeCompare(b[0])));
        await db.prepare("UPDATE operations_state SET revision=?,payload=? WHERE id=1").bind(snapshot.revision + 1, JSON.stringify(legacy)).run();
        const action = status === "Draft" ? "submitDispatchPlan" : status === "Submitted" ? "approveDispatchPlan" : "executeDispatchPlan";
        await unchanged({ type: action, planId: p.id, expectedVersion: p.version, date: "2026-01-01" }, status === "Submitted" ? admin : dispatch);
      }
      await reset();
    });
    const review = structuredClone(fixture);
    review.products[0].code = "TEST_A";
    review.products[0].name = "TEST Bucket";
    review.orders.push({ ...review.orders[0], id: "TEST_PARTIAL_LINE", orderId: "TEST_PARTIAL", ref: "TEST_PARTIAL", pcs: 15, remaining: 15 }, { ...review.orders[0], id: "TEST_DONE_LINE", orderId: "TEST_DONE", ref: "TEST_DONE", remaining: 0 }, { ...review.orders[0], id: "TEST_LEGACY_LINE", orderId: "TEST_LEGACY", ref: "TEST_LEGACY" });
    await reset(review);
    await send({ ...draft(), orderKey: "order:TEST_LEGACY" }, dispatch);
    const snap = await read();
    snap.state.dispatchPlans[0].lines[0].pcs = 15;
    await db.prepare("UPDATE operations_state SET revision=?,payload=? WHERE id=1").bind(snap.revision + 1, JSON.stringify(snap.state)).run();
  }
  if (process.env.DISPATCH_BROWSER === "1") {
    const bundles = await build({ entryPoints: ["tests/dispatch-planning-fixture.tsx"], bundle: true, write: false, outdir: "fixture", format: "iife", jsx: "automatic", minify: true });
    const js = bundles.outputFiles.find((f) => f.path.endsWith(".js")).text, css = bundles.outputFiles.find((f) => f.path.endsWith(".css")).text;
    server = createServer(async (req, res) => {
      try {
        if (req.url?.startsWith("/api/")) {
          const chunks = [];
          for await (const c of req) chunks.push(Buffer.from(c));
          const body = Buffer.concat(chunks), origin = "http://" + req.headers.host, headers = new Headers();
          for (const [k, v] of Object.entries(req.headers)) if (v && !["connection", "content-length", "transfer-encoding"].includes(k)) headers.set(k, Array.isArray(v) ? v.join(",") : v);
          const r = await mf.dispatchFetch(origin + req.url, { method: req.method, headers, ...body.length ? { body } : {} });
          const out = {};
          r.headers.forEach((v, k) => {
            if (k !== "set-cookie") out[k] = v;
          });
          const cookies = r.headers.getSetCookie();
          if (cookies.length) out["set-cookie"] = cookies;
          res.writeHead(r.status, out);
          res.end(Buffer.from(await r.arrayBuffer()));
        } else if (req.url?.startsWith("/products/") || req.url?.startsWith("/brand/")) {
          const file = path.resolve("public", "." + req.url);
          if (!file.startsWith(path.resolve("public") + path.sep) || !fs.existsSync(file)) {
            res.writeHead(404);
            res.end();
            return;
          }
          res.end(fs.readFileSync(file));
        } else {
          res.writeHead(200, { "Content-Type": "text/html" });
          res.end(`<!doctype html><meta name="viewport" content="width=device-width, initial-scale=1"><style>${css}</style><div id="root"></div><script>${js}</script>`);
        }
      } catch (e) {
        res.writeHead(500);
        res.end(String(e));
      }
    });
    await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
    const address = server.address();
    assert.ok(address && typeof address === "object");
    const url = new URL(base);
    url.protocol = "http:";
    url.hostname = address.address;
    url.port = String(address.port);
    url.pathname = "/";
    await check("actual operations staff browser integrated Worker D1", async () => {
      const code = await new Promise((resolve) => {
        const child = spawn("/usr/local/bin/python3", [process.env.DISPATCH_TOUCH_REVIEW === "1" ? "tests/e2e_dispatch_touch_iter20.py" : process.env.DISPATCH_REVIEW === "1" ? "tests/e2e_dispatch_bdl_review_iter18.py" : "tests/e2e_dispatch_planning_iter15.py"], { stdio: "inherit", env: { ...process.env, DISPATCH_FIXTURE_URL: url.toString(), DISPATCH_TEST_PASSWORD: password, DISPATCH_ADMIN_COOKIE: admin } });
        child.on("exit", resolve);
      });
      assert.equal(code, 0);
    });
  }
  fs.writeFileSync(process.env.DISPATCH_REVIEW === "1" ? "test_reports/dispatch_bdl_api_iter18.json" : "test_reports/dispatch_planning_api_iter15.json", JSON.stringify({ results, failures }, null, 2));
  assert.equal(failures.length, 0, failures.join("\n"));
} finally {
  server?.close();
  await mf.dispose();
}
