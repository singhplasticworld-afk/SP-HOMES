// tests/commercial-pdf-api.mts
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { createHash } from "node:crypto";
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

// lib/order-groups.ts
function orderKey(x) {
  if (x.orderId) return "order:" + x.orderId;
  if (x.requestId) return "request:" + JSON.stringify([x.submitter || "", x.requestId]);
  return "legacy:" + JSON.stringify([x.ref, x.party, x.date]);
}

// lib/dispatch-plans.ts
var orderItems = (state, key) => state.orders.filter((o) => orderKey(o) === key);

// lib/operations.ts
var initial = () => ({ products: structuredClone(products), colors: [...colors], racks: ["A-01", "A-02", "A-03", "B-01", "B-02", "B-03", "C-01", "C-02"], loose: [], stock: [], orders: [], logs: [], dispatch: [], materials: [], materialPlan: {} });

// lib/commercial-documents.ts
var integer = (n) => typeof n === "number" && Number.isSafeInteger(n) && n >= 0;
var safe = (n, label) => {
  if (!integer(n)) throw Error("Saved " + label + " is unavailable; review the source order before preparing a commercial PDF.");
  return n;
};
var bounded = (n) => {
  if (!Number.isSafeInteger(n) || n < 0) throw Error("Order amount exceeds supported limits.");
  return n;
};
var proportion = (paise, pcs, total) => {
  const amount = (BigInt(paise) * BigInt(pcs) + BigInt(Math.floor(total / 2))) / BigInt(total);
  if (amount > BigInt(Number.MAX_SAFE_INTEGER)) throw Error("Order amount exceeds supported limits.");
  return Number(amount);
};
function allocatePaise(paise, priorPcs, shippedPcs, totalPcs) {
  if (!integer(paise) || !integer(priorPcs) || !Number.isSafeInteger(shippedPcs) || shippedPcs <= 0 || !Number.isSafeInteger(totalPcs) || totalPcs <= 0 || priorPcs + shippedPcs > totalPcs) throw Error("Dispatch quantity or saved price needs review.");
  return proportion(paise, priorPcs + shippedPcs, totalPcs) - proportion(paise, priorPcs, totalPcs);
}
function pricedLine(state, order, prior = 0, shipped = order.pcs, rack = "") {
  const pcs = safe(order.pcs, "order quantity"), pack = safe(order.packedAt, "packing"), basic = safe(order.basicPaise, "basic price"), tax = safe(order.taxPaise, "tax"), gross = safe(order.grossPaise, "total");
  if (!pcs || !pack || !shipped || basic + tax !== gross) throw Error("Saved order quantities or totals need review before printing.");
  const d = order.discount;
  const original = safe(d?.originalBasicPaise ?? basic, "original basic price");
  const amounts = [d?.distributorDiscountPaise ?? 0, d?.itemDiscountPaise ?? 0, d?.deadStockDiscountPaise ?? 0, d?.quantityDiscountPaise ?? 0, d?.freightDiscountPaise ?? 0, d?.cashDiscountPaise ?? 0].map((v, i) => safe(v, `discount ${i + 1}`));
  if (bounded(original - amounts.reduce((n, v) => n + v, 0)) !== basic) throw Error("Saved order discount and tax totals do not reconcile; no PDF was issued.");
  const alloc = (n) => allocatePaise(n, prior, shipped, pcs), [side1, side2, dead, qd, freight, cash] = amounts.map(alloc), before = alloc(original) - side1 - side2 - dead;
  const taxable = before - qd - freight - cash, taxableTax = alloc(tax);
  if (taxable < 0) throw Error("Saved order discount exceeds its basic price.");
  const product = state.products.find((p) => p.code === order.code);
  return { code: String(order.code), name: String(product?.name || order.code), hsn: String(order.hsn || product?.hsn || ""), color: String(order.color || ""), rack, pack, pcs: shipped, basicRatePaise: Math.round(original / pcs), discount1: Number(d?.distributorPercent || 0), discount2: Number(d?.itemPercent || 0), deadStockPercent: Number(d?.deadStockPercent || 0), qdPercent: Number(d?.quantityPercent || 0), originalBasicPaise: alloc(original), side1Paise: side1, side2Paise: side2, deadStockPaise: dead, beforeQdPaise: before, qdPaise: qd, freightPaise: freight, cashPaise: cash, basicPaise: taxable, taxPaise: taxableTax, gstRate: Number(order.gstRate || 18) };
}
function salesOrderDocument(state, key) {
  const orders = orderItems(state, key).slice().reverse();
  if (!orders.length) throw Error("Sales order not found.");
  const first = orders[0];
  return { kind: "order", reference: String(first.ref), date: String(first.date), orderRef: String(first.ref), orderDate: String(first.date), party: String(first.party || ""), address: String(first.address || ""), city: String(first.city || ""), gstin: String(first.gstin || ""), remarks: String(first.remarks || ""), vehicle: "", deliveryNote: "", lines: orders.map((o) => pricedLine(state, o)), partial: false };
}
function dispatchedRows(state, plan) {
  if (plan.status !== "Dispatched" || !plan.dispatchId) throw Error("Confirm the approved dispatch before preparing its note.");
  const rows = state.dispatch.filter((r) => r.dispatchPlanId === plan.id && r.dispatchId === plan.dispatchId);
  if (!rows.length || rows.some((r) => r.orderKey !== plan.orderKey)) throw Error("Confirmed dispatch records could not be reconciled.");
  return rows;
}
function dispatchDocument(state, plan) {
  const rows = dispatchedRows(state, plan), orders = orderItems(state, plan.orderKey), first = orders[0];
  if (!first) throw Error("The linked sales order is unavailable.");
  if (rows.some((r) => r.extra || !r.orderLineId)) throw Error("Additional or substituted items have no approved saved price. Use the warehouse note until Admin reviews their commercial price.");
  const lines = [];
  for (const order of orders.slice().reverse()) {
    const own = rows.filter((r) => r.orderLineId === order.id);
    if (!own.length) continue;
    const shipped = own.reduce((n, r) => n + safe(r.pcs, "dispatch quantity"), 0);
    const firstIndex = state.dispatch.findIndex((r) => r.id === own[0].id);
    const prior = state.dispatch.slice(firstIndex + 1).filter((r) => r.orderLineId === order.id && r.dispatchId !== plan.dispatchId).reduce((n, r) => n + safe(r.pcs, "previous dispatch quantity"), 0);
    lines.push(pricedLine(state, order, prior, shipped, [...new Set(own.map((r) => String(r.rack || "")))].filter(Boolean).join(", ")));
  }
  if (!lines.length || lines.reduce((n, l) => n + l.pcs, 0) !== rows.reduce((n, r) => n + r.pcs, 0)) throw Error("Dispatch lines do not reconcile with the linked order.");
  return { kind: "dispatch", reference: String(rows[0].deliveryNote || plan.deliveryNote || plan.ref), date: String(rows[0].date), orderRef: String(first.ref), orderDate: String(first.date), party: String(first.party || ""), address: String(first.address || ""), city: String(first.city || ""), gstin: String(first.gstin || ""), remarks: "", vehicle: String(plan.vehicle || ""), deliveryNote: String(rows[0].deliveryNote || ""), lines, partial: lines.reduce((n, l) => n + l.pcs, 0) < orders.reduce((n, o) => n + o.pcs, 0) };
}
function commercialTotals(lines) {
  const sum = (key) => bounded(lines.reduce((n, l) => n + Number(l[key] || 0), 0));
  const basic = sum("basicPaise"), tax = sum("taxPaise"), unrounded = bounded(basic + tax), rounded = Math.round(unrounded / 100) * 100;
  return { pcs: sum("pcs"), bundles: lines.reduce((n, l) => n + l.pcs / l.pack, 0), original: sum("originalBasicPaise"), side1: sum("side1Paise"), side2: sum("side2Paise"), deadStock: sum("deadStockPaise"), beforeQd: sum("beforeQdPaise"), qd: sum("qdPaise"), freight: sum("freightPaise"), cash: sum("cashPaise"), basic, tax, unrounded, roundOff: rounded - unrounded, rounded };
}

// tests/commercial-pdf-api.mts
var root = path.resolve("dist/server");
var base = "http://localhost:8788";
var files = ["index.js", ...fs.readdirSync(root, { recursive: true, encoding: "utf8" }).filter((f) => f !== "index.js" && /\.(m?js)$/.test(f))];
var mf = new Miniflare({ modules: files.map((f) => ({ type: "ESModule", path: path.join(root, f) })), modulesRoot: root, compatibilityDate: "2026-05-15", compatibilityFlags: ["nodejs_compat"], d1Databases: ["DB"], r2Buckets: ["BUCKET"] });
var hash = (v) => createHash("sha256").update(v).digest("hex");
var token = (char) => char.repeat(64);
var admin = token("a");
var staff = token("b");
var buyer = token("c");
var other = token("d");
var out = (bytes) => execFileSync("pdftotext", ["-layout", "-", "-"], { input: Buffer.from(bytes), encoding: "utf8" });
try {
  const db = await mf.getD1Database("DB");
  for (const f of fs.readdirSync("drizzle").filter((f2) => f2.endsWith(".sql")).sort()) for (const sql of fs.readFileSync("drizzle/" + f, "utf8").split("--> statement-breakpoint")) if (sql.trim()) await db.prepare(sql).run();
  await db.prepare("INSERT INTO admin_accounts(username,salt,password_hash,updated_at) VALUES(?,?,?,?)").bind("sphomes_admin", "TEST_SALT", "TEST_HASH", Date.now()).run();
  await db.prepare("INSERT INTO admin_sessions(token_hash,username,expires_at) VALUES(?,?,?)").bind(hash(admin), "sphomes_admin", Date.now() + 6e4).run();
  await db.prepare("INSERT INTO staff_accounts(role,username,salt,password_hash,status,updated_at) VALUES(?,?,?,?,?,?)").bind("Dispatch", "test_dispatch", "TEST_SALT", "TEST_HASH", "active", Date.now()).run();
  await db.prepare("INSERT INTO staff_sessions(token_hash,role,expires_at) VALUES(?,?,?)").bind(hash(staff), "Dispatch", Date.now() + 6e4).run();
  for (const [id, t] of [["buyerA", buyer], ["buyerB", other]]) {
    await db.prepare("INSERT INTO distributors(id,username,firm,contact,city,salt,password_hash,status,created_at) VALUES(?,?,?,?,?,?,?,?,?)").bind(id, id, "Test buyer", "000", "Punjab", "TEST_SALT", "TEST_HASH", "active", Date.now()).run();
    await db.prepare("INSERT INTO distributor_sessions(token_hash,distributor_id,expires_at) VALUES(?,?,?)").bind(hash(t), id, Date.now() + 6e4).run();
  }
  const sampleProducts = [{ code: "BC700", name: "Moon Baby Chair", category: "Chair", pack: 25, colors: ["Mixed Color"], dealerRate: 147 }, { code: "R506", name: "Five-Leg Patla", category: "Stool", pack: 20, colors: ["Dark Blue"], dealerRate: 71 }, { code: "S262", name: "Shiv Tub", category: "Tub", pack: 15, colors: ["Orange"], dealerRate: 210 }];
  const products2 = initial().products.map((p) => sampleProducts.find((s) => s.code === p.code) ?? p);
  const values = [
    { code: "BC700", color: "Mixed Color", pcs: 50, packedAt: 25, original: 622900, side1: 31145, side2: 11835, qd: 17398, fd: 11250, basic: 551272, tax: 99229, basicRate: 124.58 },
    { code: "R506", color: "Dark Blue", pcs: 60, packedAt: 20, original: 36e4, side1: 18e3, side2: 6840, qd: 10055, fd: 6502, basic: 318603, tax: 57349, basicRate: 60 },
    { code: "S262", color: "Orange", pcs: 30, packedAt: 15, original: 54e4, side1: 27e3, side2: 10260, qd: 0, fd: 10055, basic: 492685, tax: 88683, basicRate: 180 }
  ];
  const orders = values.map((v, i) => ({ id: "L" + i, orderId: "SAMPLE_ORDER", requestId: "SAMPLE_REQUEST", submitter: "distributor:buyerA", source: "Distributor", ref: "TEST_SO125", date: "2026-12-30", party: "Test Buyer", city: "Doraha, Punjab", address: "Test Road, Doraha, Punjab", gstin: "03ABCDE1234F1Z5", contact: "000", remaining: 0, rate: v.basicRate * 1.18, grossPaise: v.basic + v.tax, basicPaise: v.basic, taxPaise: v.tax, gstRate: 18, code: v.code, color: v.color, pcs: v.pcs, packedAt: v.packedAt, discount: { version: 1, distributorPercent: 5, itemPercent: 2, quantityPercent: v.qd ? 3 : 0, freightPercent: 2, originalBasicPaise: v.original, distributorDiscountPaise: v.side1, itemDiscountPaise: v.side2, quantityDiscountPaise: v.qd, freightDiscountPaise: v.fd, cashDiscountPaise: 0 } }));
  const dispatched = orders.map((o, i) => ({ id: "D" + i, orderKey: "order:SAMPLE_ORDER", dispatchId: "DISPATCH1", dispatchPlanId: "PLAN1", orderLineId: o.id, date: "2026-12-31", deliveryNote: "TEST_DN125", vehicle: "TEST_VEHICLE", code: o.code, color: o.color, rack: "A-0" + (i + 1), pcs: o.pcs, pack: o.packedAt }));
  const plan = { id: "PLAN1", ref: "TEST_DP1", orderKey: "order:SAMPLE_ORDER", orderRef: "TEST_SO125", party: "Test Buyer", date: "2026-12-31", vehicle: "TEST_VEHICLE", deliveryNote: "TEST_DN125", notes: "TEST_INTERNAL_NOTE", lines: [], status: "Dispatched", version: 4, createdAt: "", updatedAt: "", history: [], dispatchId: "DISPATCH1" };
  const state = { ...initial(), products: products2, orders: orders.slice().reverse(), dispatch: dispatched.slice().reverse(), dispatchPlans: [plan] };
  const save = async (s = state) => db.prepare("INSERT INTO operations_state(id,revision,payload) VALUES(1,0,?) ON CONFLICT(id) DO UPDATE SET payload=excluded.payload,revision=revision+1").bind(JSON.stringify(s)).run();
  await save();
  const request = async (query, cookie = "", status = 200) => {
    const r = await mf.dispatchFetch(base + "/api/commercial-pdf?" + query, { headers: cookie ? { Cookie: cookie } : {} });
    assert.equal(r.status, status, query + " " + r.status + " " + (r.status !== status ? await r.clone().text() : ""));
    return r;
  };
  const ca = "sp_admin=" + admin, cs = "sp_staff=" + staff, cb = "sp_distributor=" + buyer, co = "sp_distributor=" + other;
  for (const kind of ["dispatch", "warehouse"]) await request("kind=" + kind + "&planId=PLAN1", "", 403);
  for (const role of ["Production", "Packing"]) {
    const t = (role === "Production" ? "e" : "f").repeat(64);
    await db.prepare("INSERT INTO staff_accounts(role,username,salt,password_hash,status,updated_at) VALUES(?,?,?,?,?,?)").bind(role, "TEST_" + role, "TEST_SALT", "TEST_HASH", "active", Date.now()).run();
    await db.prepare("INSERT INTO staff_sessions(token_hash,role,expires_at) VALUES(?,?,?)").bind(hash(t), role, Date.now() + 6e4).run();
    for (const kind of ["order", "dispatch", "warehouse"]) await request("kind=" + kind + "&ref=TEST_SO125&planId=PLAN1", "sp_staff=" + t, 403);
  }
  for (const status of ["Draft", "Submitted", "Approved", "Cancelled"]) {
    await save({ ...state, dispatchPlans: [{ ...plan, status }] });
    for (const kind of ["dispatch", "warehouse"]) {
      const r = await request("kind=" + kind + "&planId=PLAN1", kind === "warehouse" ? cs : ca, 409);
      assert.match((await r.json()).error, /Confirm the approved dispatch/);
    }
  }
  await save();
  assert.equal((await request("kind=order&ref=TEST_SO125", "", 403)).headers.get("content-type")?.includes("json"), true);
  for (const kind of ["order", "dispatch"]) {
    await request("kind=" + kind + "&" + (kind === "order" ? "ref=TEST_SO125" : "planId=PLAN1"), cs, 403);
    await request("kind=" + kind + "&" + (kind === "order" ? "ref=TEST_SO125" : "planId=PLAN1"), co, 404);
  }
  await request("kind=warehouse&planId=PLAN1", cb, 403);
  const receipt = await request("kind=order&ref=TEST_SO125", cb), orderPdf = new Uint8Array(await receipt.arrayBuffer());
  assert.match(receipt.headers.get("content-type") || "", /application\/pdf/);
  assert.match(receipt.headers.get("cache-control") || "", /private, no-store/);
  const text = out(orderPdf);
  for (const v of ["SP HOMES", "SALES ORDER", "TEST_SO125", "Test Buyer", "BC700", "R506", "S262", "14,178.20", "274.53", "278.07", "13,625.60", "2,452.61", "16,078.00", "IGST A/c (18%)", "AMOUNT IN WORDS", "Prepared by", "Buyer confirmation"]) assert.ok(text.includes(v), "PDF omitted " + v + "; tax rows: " + JSON.stringify(text.match(/.{0,25}GST.{0,35}/g)));
  const totals = commercialTotals(salesOrderDocument(state, "order:SAMPLE_ORDER").lines);
  assert.deepEqual([totals.original, totals.side1 + totals.side2, totals.beforeQd, totals.qd, totals.freight, totals.basic, totals.tax, totals.rounded], [1522900, 105080, 1417820, 27453, 27807, 1362560, 245261, 1607800]);
  fs.mkdirSync("test_reports", { recursive: true });
  fs.writeFileSync("test_reports/commercial_sample_sales_order.pdf", orderPdf);
  const dispatchPdf = new Uint8Array(await (await request("kind=dispatch&planId=PLAN1", ca)).arrayBuffer()), dispatchText2 = out(dispatchPdf);
  for (const v of ["DISPATCH NOTE", "TEST_DN125", "TEST_SO125", "TEST_VEHICLE", "A-01", "16,078.00"]) assert.ok(dispatchText2.includes(v), "Dispatch omitted " + v);
  fs.writeFileSync("test_reports/commercial_sample_dispatch_note.pdf", dispatchPdf);
  const warehousePdf = new Uint8Array(await (await request("kind=warehouse&planId=PLAN1", cs)).arrayBuffer()), warehouseText = out(warehousePdf);
  for (const v of ["WAREHOUSE DISPATCH NOTE", "A-01", "A-02", "A-03", "140 PCS"]) assert.ok(warehouseText.includes(v), "Warehouse omitted " + v);
  for (const secret of ["124.58", "16,078.00", "GST", "Basic rate", "DISC.", "274.53", "TEST_INTERNAL_NOTE"]) assert.equal(warehouseText.includes(secret), false, "Warehouse exposed " + secret);
  fs.writeFileSync("test_reports/commercial_sample_warehouse_note.pdf", warehousePdf);
  const before = await db.prepare("SELECT revision,payload FROM operations_state WHERE id=1").first();
  await request("kind=order&key=order%3ASAMPLE_ORDER", ca);
  await request("kind=dispatch&planId=PLAN1", cb);
  await request("kind=warehouse&planId=PLAN1", cs);
  assert.deepEqual(await db.prepare("SELECT revision,payload FROM operations_state WHERE id=1").first(), before);
  assert.equal(allocatePaise(100, 0, 1, 3) + allocatePaise(100, 1, 2, 3), 100);
  const half = orders[0].pcs / 2, firstDispatch = { ...dispatched[0], id: "PART1", dispatchId: "PART1", dispatchPlanId: "PLAN1", pcs: half }, nextDispatch = { ...firstDispatch, id: "PART2", dispatchId: "PART2", dispatchPlanId: "PLAN2" };
  const partial = { ...state, orders: [orders[0]], dispatch: [nextDispatch, firstDispatch], dispatchPlans: [{ ...plan, dispatchId: "PART2", id: "PLAN2" }, { ...plan, dispatchId: "PART1", id: "PLAN1" }] };
  const firstPart = dispatchDocument(partial, partial.dispatchPlans[1]), lastPart = dispatchDocument(partial, partial.dispatchPlans[0]);
  assert.equal(firstPart.partial, true);
  assert.equal(lastPart.partial, true);
  for (const key of ["originalBasicPaise", "side1Paise", "side2Paise", "qdPaise", "freightPaise", "basicPaise", "taxPaise"]) assert.equal(firstPart.lines[0][key] + lastPart.lines[0][key], salesOrderDocument(partial, "order:SAMPLE_ORDER").lines[0][key], "Partial allocation: " + key);
  const one = { ...orders[0], pcs: 25, remaining: 25, packedAt: 25, orderId: "TALLY", ref: "TEST_TALLY", basicPaise: 287002, taxPaise: 51660, grossPaise: 338662, discount: { ...orders[0].discount, originalBasicPaise: 311450, distributorDiscountPaise: 15572, itemDiscountPaise: 0, quantityDiscountPaise: 8876, freightDiscountPaise: 0 } };
  await save({ ...state, orders: [one], dispatch: [], dispatchPlans: [] });
  const tallyText = out(new Uint8Array(await (await request("kind=order&ref=TEST_TALLY", cb)).arrayBuffer()));
  for (const v of ["2,958.78", "88.76", "516.60", "3,387.00"]) assert.ok(tallyText.includes(v), "Tally example omitted " + v);
  for (const count of [1, 15, 50]) {
    const many = Array.from({ length: count }, (_, i) => ({ ...orders[0], id: "ITEM_" + i, code: "CODE" + i, color: "Colour" + i, orderId: "MANY", ref: "TEST_MANY", discount: void 0, basicPaise: 1e4, taxPaise: 1800, grossPaise: 11800, pcs: 25, remaining: 25 }));
    await save({ ...state, orders: many, dispatch: [], dispatchPlans: [], products: [...products2, ...many.map((o) => ({ code: o.code, name: "Product number " + o.id, category: "Test", pack: 25, colors: [o.color], dealerRate: 118 }))] });
    const pdf = new Uint8Array(await (await request("kind=order&ref=TEST_MANY", cb)).arrayBuffer()), extracted = out(pdf);
    const pages = (extracted.match(/Page \d+ of \d+/g) || []).length;
    assert.ok(pages >= 1, "Page count missing");
    assert.equal((extracted.match(/GRAND TOTAL \/ INR/g) || []).length, 1);
    assert.equal((extracted.match(/Description of goods/g) || []).length, pages, "Table header should repeat");
    if (count > 1) assert.ok(pages > 1, "Large order should use multiple A4 pages");
    for (const i of [0, count - 1]) assert.ok(extracted.includes("CODE" + i), "Missing item " + i);
    if (count === 50) fs.writeFileSync("test_reports/commercial_50_line_sample.pdf", pdf);
  }
  await save({ ...state, dispatch: [{ ...dispatched[0], extra: true, orderLineId: void 0 }], dispatchPlans: [plan] });
  const error = await request("kind=dispatch&planId=PLAN1", ca, 409);
  assert.match((await error.json()).error, /Additional or substituted/);
  await request("kind=warehouse&planId=PLAN1", cs, 200);
  await save({ ...state, dispatch: [{ ...dispatched[0], pcs: -1 }], dispatchPlans: [plan] });
  const warehouseError = await request("kind=warehouse&planId=PLAN1", cs, 409);
  const warehouseErrorText = await warehouseError.text();
  assert.match(warehouseErrorText, /quantity|review/);
  assert.doesNotMatch(warehouseErrorText, /124\.58|16078|274\.53|basicPaise|discount|dealerRate/);
  await save({ ...state, orders: [{ ...orders[0], basicPaise: 1 }], dispatch: [], dispatchPlans: [] });
  await request("kind=order&ref=TEST_SO125", ca, 409);
  console.log("PASS: sample totals; Tally single-line; 1/15/50 pages; commercial and warehouse permissions; read-only; substitution/malformed pricing guards.");
} finally {
  await mf.dispose();
}
