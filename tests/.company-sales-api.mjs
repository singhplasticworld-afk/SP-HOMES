// tests/company-sales-api.mts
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

// lib/operations.ts
var initial = () => ({ products: structuredClone(products), colors: [...colors], racks: ["A-01", "A-02", "A-03", "B-01", "B-02", "B-03", "C-01", "C-02"], loose: [], stock: [], orders: [], logs: [], dispatch: [], materials: [], materialPlan: {} });

// lib/sfa.ts
var indiaDate = (ts = Date.now()) => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(ts));

// lib/company-sales.ts
function check(v, m) {
  if (!v) throw Error(m);
}
function payCalc(d, records, approvedKm) {
  const sales = records.filter((r) => r.kind === "order" && r.dutyId === d.id && r.status !== "Cancelled" && (d.policy.basis === "booked" || r.status === "Completed"));
  const eligibleSales = sales.reduce((n, r) => n + r.totalPaise, 0), p = d.policy, travel = Math.round(approvedKm * p.perKm), daily = d.travel === "Local" ? p.localDaily : p.outDaily, food = d.travel === "Local" ? p.localFood : p.outFood, incentive = p.target > 0 && eligibleSales >= p.target ? p.incentive : 0;
  return { salary: p.salary, travel, daily, food, incentive, eligibleSales, total: p.salary + travel + daily + food + incentive };
}

// lib/company-phase1.ts
var DAY = 864e5;
function validDate(s) {
  if (typeof s !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const n = Date.parse(s);
  return Number.isFinite(n) && new Date(n).toISOString().slice(0, 10) === s;
}
function validMonth(s) {
  return typeof s === "string" && /^\d{4}-\d{2}$/.test(s) && validDate(s + "-01");
}
var addDays = (d, n) => new Date(Date.parse(d) + n * DAY).toISOString().slice(0, 10);
var daysBetween = (a, b) => Math.round((Date.parse(b) - Date.parse(a)) / DAY);
var dayRange = (from, to) => {
  check(validDate(from) && validDate(to) && daysBetween(from, to) >= 0 && daysBetween(from, to) <= 366, "Choose a valid date range of up to 367 days.");
  return Array.from({ length: daysBetween(from, to) + 1 }, (_, i) => addDays(from, i));
};
function monthRange(month) {
  check(validMonth(month), "Select a valid month.");
  const d = /* @__PURE__ */ new Date(month + "-01T00:00:00Z");
  d.setUTCMonth(d.getUTCMonth() + 1);
  return { from: month + "-01", to: addDays(d.toISOString().slice(0, 10), -1) };
}
function planOccurs(p, d) {
  if (d < p.startDate || p.endDate && d > p.endDate) return false;
  const diff = daysBetween(p.startDate, d);
  if (p.frequency === "once") return diff === 0;
  if (p.frequency === "weekly") return diff % 7 === 0;
  if (p.frequency === "fortnightly") return diff % 14 === 0;
  const monthEnd = monthRange(d.slice(0, 7)).to;
  return Number(d.slice(-2)) === Math.min(Number(p.startDate.slice(-2)), Number(monthEnd.slice(-2)));
}
var keyFor = (date, salesmanId, retailerId) => [date, salesmanId, retailerId].join("|");
function plannedVisits(plans, records, from, to) {
  const dates = dayRange(from, to), byKey = /* @__PURE__ */ new Map();
  for (const d of dates) for (const p of plans) if (planOccurs(p, d)) for (const retailerId of p.retailerIds) {
    const key = keyFor(d, p.salesmanId, retailerId);
    if (!byKey.has(key)) byKey.set(key, { key, date: d, salesmanId: p.salesmanId, distributorId: p.distributorId, retailerId, source: p.name, planId: p.id });
  }
  for (const r of records) if (r.kind === "route" && r.active && r.date >= from && r.date <= to) {
    const key = keyFor(r.date, r.salesmanId, r.retailerId);
    if (!byKey.has(key)) byKey.set(key, { key, date: r.date, salesmanId: r.salesmanId, distributorId: r.distributorId, retailerId: r.retailerId, source: "Manual route" });
  }
  return [...byKey.values()].sort((a, b) => a.date.localeCompare(b.date));
}
function plannedStatuses(plans, records, today) {
  const visited = new Set(records.filter((r) => r.kind === "visit").map((v) => keyFor(v.date, v.salesmanId, v.retailerId))), closed = new Set(records.filter((r) => r.kind === "duty" && !!r.endAt).map((d) => d.date + "|" + d.salesmanId));
  return plans.map((p) => ({ ...p, status: visited.has(p.key) ? "Visited" : p.date > today ? "Upcoming" : p.date < today || closed.has(p.date + "|" + p.salesmanId) ? "Missed" : "Pending" }));
}

// lib/company-phase2.ts
function fulfilment(o, moves) {
  const events = moves.filter((m) => m.orderId === o.id).sort((a, b) => a.at - b.at || a.id.localeCompare(b.id));
  const lines = o.lines.map((l, index) => ({ index, ordered: l.pcs, delivered: 0, cancelled: 0, returned: 0, pending: l.pcs, net: 0 }));
  if (!events.some((m) => m.action !== "return")) {
    if (o.status === "Completed") for (const l of lines) l.delivered = l.ordered;
    if (o.status === "Cancelled") for (const l of lines) l.cancelled = l.ordered;
  }
  for (const m of events) for (const a of m.lines) {
    const l = lines[a.index];
    if (!l) continue;
    if (m.action === "deliver") l.delivered += a.pcs;
    if (m.action === "cancel") l.cancelled += a.pcs;
    if (m.action === "return") l.returned += a.pcs;
  }
  for (const l of lines) {
    l.pending = l.ordered - l.delivered - l.cancelled;
    l.net = l.delivered - l.returned;
  }
  const total = (k) => lines.reduce((s, l) => s + l[k], 0);
  const ordered = total("ordered"), delivered = total("delivered"), cancelled = total("cancelled"), returned = total("returned"), pending = total("pending"), net = total("net");
  const accepted = events.some((m) => m.action === "accept" || m.action === "deliver") || o.status === "Completed";
  const status = cancelled === ordered ? "Cancelled" : pending === 0 ? delivered === ordered ? "Fully delivered" : "Closed / part cancelled" : delivered > 0 ? "Partially delivered" : cancelled > 0 ? "Partially cancelled" : accepted ? "Accepted" : "Booked";
  const value = (k) => o.lines.reduce((s, l, i) => s + Math.round(l.totalPaise * lines[i][k] / l.pcs), 0);
  return { lines, events, status, accepted, ordered, delivered, cancelled, returned, pending, net, deliveredValue: value("delivered"), cancelledValue: value("cancelled"), returnedValue: value("returned"), pendingValue: value("pending"), netValue: value("net") };
}

// lib/company-dashboard.ts
function companyDashboard(employees, distributors, records, phase, phase2, tasks, day, today) {
  const duties = records.filter((r) => r.kind === "duty" && r.date === day);
  const visits = records.filter((r) => r.kind === "visit" && r.date === day);
  const orders = records.filter((r) => r.kind === "order" && r.date === day && r.status !== "Cancelled");
  const pay = records.filter((r) => r.kind === "pay" && r.date === day);
  const plans = phase ? plannedStatuses(plannedVisits(phase.plans, records, day, day), records, today) : null;
  const open = (t) => t.status === "Pending" || t.status === "In progress";
  const orderRows = orders.map((o) => ({ o, f: phase2 ? fulfilment(o, phase2.moves) : null }));
  const sum = (os) => ({ count: os.length, booked: os.reduce((n, r) => n + r.o.totalPaise, 0), delivered: phase2 ? os.reduce((n, r) => n + (r.f?.netValue || 0), 0) : null, pending: phase2 ? os.reduce((n, r) => n + (r.f?.pendingValue || 0), 0) : null });
  const sellers = employees.filter((e) => e.status === "active" || duties.some((d) => d.salesmanId === e.id) || visits.some((v) => v.salesmanId === e.id) || orders.some((o) => o.salesmanId === e.id)).map((e) => {
    const ds = duties.filter((d2) => d2.salesmanId === e.id), v = visits.filter((v2) => v2.salesmanId === e.id), os = orderRows.filter((o) => o.o.salesmanId === e.id), p = pay.filter((p2) => p2.salesmanId === e.id), plan = plans?.filter((p2) => p2.salesmanId === e.id), leave = phase2?.leaves.some((l) => l.salesmanId === e.id && l.status === "Approved" && l.from <= day && l.to >= day), d = ds[0], policy = d?.policy || e.policy, eligible = os.filter((r) => policy.basis === "booked" || r.o.status === "Completed").reduce((n, r) => n + r.o.totalPaise, 0), task = tasks?.filter((t) => t.salesmanId === e.id && open(t) && t.due <= day);
    return { employee: e, attendance: ds.some((d2) => !d2.endAt) ? day === today ? "On duty" : "Duty not closed" : ds.length ? "Present" : leave ? "Approved leave" : day > today ? "Upcoming" : "No record", duty: d, visited: new Set(v.map((v2) => v2.retailerId)).size, productive: new Set(os.map((r) => r.o.retailerId)).size, planned: plan?.length ?? null, covered: plan?.filter((p2) => p2.status === "Visited").length ?? null, missed: plan?.filter((p2) => p2.status === "Missed").length ?? null, ...sum(os), target: policy.target, achievement: policy.target > 0 ? eligible / policy.target * 100 : null, km: ds.some((d2) => d2.endKm !== void 0) ? ds.reduce((n, d2) => n + (d2.endKm === void 0 ? 0 : d2.endKm - d2.startKm), 0) : null, openTasks: task?.length ?? null, pendingPay: ds.filter((d2) => d2.endAt && !p.some((x) => x.dutyId === d2.id)).length, approvedIncentive: p.length ? p.reduce((n, x) => n + x.incentive, 0) : null, estimatedIncentive: ds.filter((d2) => d2.endAt && !p.some((x) => x.dutyId === d2.id)).reduce((n, d2) => n + payCalc(d2, records, (d2.endKm ?? d2.startKm) - d2.startKm).incentive, 0) };
  });
  const canonical = new Map(distributors.map((d) => [d.id, d.linkedAccountId || d.id])), group = (id) => canonical.get(id) || id, base = distributors.filter((d) => !d.linkedAccountId);
  const distro = base.map((d) => {
    const ids = distributors.filter((x) => group(x.id) === d.id).map((x) => x.id), belongs = (id) => ids.includes(id), v = visits.filter((x) => belongs(x.distributorId)), os = orderRows.filter((x) => belongs(x.o.distributorId)), shops = records.filter((r) => r.kind === "retailer" && belongs(r.distributorId)), moves = phase2?.moves.filter((m) => belongs(m.distributorId) && indiaDate(m.at) === day);
    return { dist: d, aliases: distributors.filter((x) => x.linkedAccountId === d.id).map((x) => x.firm), mapped: employees.filter((e) => e.status === "active" && e.assignments.some(belongs)).length, outlets: shops.length, visited: new Set(v.map((x) => x.retailerId)).size, productive: new Set(os.map((x) => x.o.retailerId)).size, ...sum(os), acceptedToday: moves?.filter((x) => x.action === "accept").length ?? null, deliveriesToday: moves?.filter((x) => x.action === "deliver").length ?? null, returnsToday: moves?.filter((x) => x.action === "return").length ?? null };
  }).filter((r) => r.dist.status === "active" || r.outlets || r.visited || r.count || r.mapped);
  return { sellers, distro, plans, orders: sum(orderRows), visits: new Set(visits.map((v) => v.salesmanId + "|" + v.retailerId)).size, active: employees.filter((e) => e.status === "active").length, attended: new Set(duties.map((d) => d.salesmanId)).size, openTasks: tasks?.filter((t) => open(t) && t.due <= day).length ?? null, overdueTasks: tasks?.filter((t) => open(t) && t.due < today).length ?? null, pendingLeave: phase2?.leaves.filter((l) => l.status === "Pending").length ?? null, pendingExpense: phase2?.expenses.filter((l) => l.status === "Pending").length ?? null, pendingPay: sellers.reduce((n, r) => n + r.pendingPay, 0) };
}

// tests/company-sales-api.mts
var salt = randomBytes(32).toString("hex");
var password = "LocalTest-" + randomBytes(8).toString("hex");
var hash = pbkdf2Sync(password, salt, 1e5, 32, "sha256").toString("hex");
var root = path.resolve("dist/server");
var moduleFiles = ["index.js", ...fs.readdirSync(root, { recursive: true, encoding: "utf8" }).filter((f) => f !== "index.js" && /\.(m?js)$/.test(f))];
var mf = new Miniflare({ modules: moduleFiles.map((f) => ({ type: "ESModule", path: path.join(root, f) })), modulesRoot: root, compatibilityDate: "2026-05-15", compatibilityFlags: ["nodejs_compat"], d1Databases: ["DB"], r2Buckets: ["BUCKET"], bindings: { ADMIN_INITIAL_PASSWORD_HASH: salt + ":" + hash } });
try {
  const db = await mf.getD1Database("DB");
  const files = fs.readdirSync("drizzle").filter((x) => x.endsWith(".sql")).sort();
  for (const f of files.filter((f2) => Number(f2.slice(0, 4)) < 5)) for (const sql of fs.readFileSync("drizzle/" + f, "utf8").split("--> statement-breakpoint")) if (sql.trim()) await db.prepare(sql).run();
  for (const f of files.filter((f2) => Number(f2.slice(0, 4)) >= 8)) for (const sql of fs.readFileSync("drizzle/" + f, "utf8").split("--> statement-breakpoint")) if (sql.trim()) await db.prepare(sql).run();
  const state = JSON.stringify(initial()), now = Date.now();
  await db.prepare("INSERT INTO operations_state VALUES(1,42,?)").bind(state).run();
  for (const id of ["A", "B", "C"]) await db.prepare("INSERT INTO distributors VALUES(?,?,?,?,?,?,?,?,?)").bind(id, "test_dist_" + id.toLowerCase(), "Test Distributor " + id, "000", "Halol", salt, hash, "active", now).run();
  const oldShop = { id: "old_shop", kind: "retailer", distributorId: "A", name: "Existing outlet", phone: "111", city: "Halol", address: "Market", createdBy: "manager", at: now };
  await db.prepare("INSERT INTO sfa_records VALUES(?,?,?,?)").bind("old_shop", "A", "retailer", JSON.stringify(oldShop)).run();
  await db.prepare("INSERT INTO staff_accounts(role,username,salt,password_hash,status,updated_at) VALUES(?,?,?,?,?,?)").bind("production", "test_production", salt, hash, "active", now).run();
  for (const sql of fs.readFileSync("drizzle/" + files.find((f) => f.startsWith("0005_")), "utf8").split("--> statement-breakpoint")) if (sql.trim()) await db.prepare(sql).run();
  const base = "http://localhost";
  const api = async (path2, body, cookie = "", employee = false, expected = 200) => {
    const h = { Origin: base, ...cookie ? { Cookie: cookie } : {}, ...employee ? { "X-SP-Company-Sales": "employee" } : {} };
    if (body !== void 0) h["Content-Type"] = "application/json";
    const r = await mf.dispatchFetch(base + path2, { headers: h, ...body !== void 0 ? { method: "POST", body: JSON.stringify(body) } : {} });
    const d = await r.json();
    assert.equal(r.status, expected, JSON.stringify(d));
    return { d, cookie: r.headers.get("set-cookie")?.split(";")[0] || "" };
  };
  await api("/api/company-sales", void 0, "", false, 401);
  const admin = (await api("/api/admin-auth", { action: "login", username: "sphomes_admin", password })).cookie;
  assert.ok(admin);
  const policy = { salary: 500, perKm: 3, localDaily: 100, outDaily: 200, localFood: 50, outFood: 100, target: 1, incentive: 100, maxDiscount: 10, basis: "booked" };
  await api("/api/company-sales", { action: "saveEmployee", name: "QA Test", phone: "000", territory: "Halol", username: "test_company", password, assignments: ["A", "B"], policy }, admin);
  const seller = (await api("/api/company-sales-auth", { action: "login", username: "test_company", password })).cookie;
  assert.ok(seller);
  const get = async () => (await api("/api/company-sales", void 0, seller, true)).d;
  const data = await get();
  assert.equal(data.distributors.length, 2);
  assert.ok(data.records.some((r) => r.id === "legacy:old_shop"));
  assert.ok(!data.distributors.some((d) => d.id === "C"));
  const gps2 = { lat: 22.3, lon: 73.2, accuracy: 10 }, photo = "data:image/jpeg;base64," + fs.readFileSync("public/products/T507.jpeg").toString("base64");
  const post = async (a, expected = 200) => api("/api/company-sales", a, seller, true, expected);
  await post({ action: "start", consent: true, travel: "Local", odometer: 1e3, gps: gps2, photo });
  await post({ action: "retailer", distributorId: "B", name: "Test outlet B", phone: "222", city: "Halol", address: "Test market", gps: gps2, photo });
  const retailer = (await get()).records.find((r) => r.kind === "retailer" && r.distributorId === "B");
  await post({ action: "checkin", retailerId: retailer.id, gps: gps2 });
  const p = data.products.find((p3) => p3.dealerRate && p3.colors.length);
  await post({ action: "order", requestId: crypto.randomUUID(), lines: [{ code: p.code, color: p.colors[0], pcs: 3, discount: 5 }], orderDiscount: 0, note: "Test order" });
  await post({ action: "checkout", gps: gps2, outcome: "No order", note: "" });
  await post({ action: "end", gps: gps2, odometer: 1020, photo });
  const view = await get(), duty = view.records.find((r) => r.kind === "duty"), order = view.records.find((r) => r.kind === "order");
  const ph = await mf.dispatchFetch(base + "/api/company-sales?photo=" + encodeURIComponent(duty.startPhoto), { headers: { Cookie: seller, "X-SP-Company-Sales": "employee" } });
  assert.equal(ph.status, 200);
  assert.equal(ph.headers.get("content-type"), "image/jpeg");
  await ph.arrayBuffer();
  const distA = (await api("/api/distributor-auth", { action: "login", username: "test_dist_a", password })).cookie;
  const distB = (await api("/api/distributor-auth", { action: "login", username: "test_dist_b", password })).cookie;
  assert.ok(distA && distB);
  const download = (cookie, mode) => mf.dispatchFetch(base + "/api/company-order-csv", { method: "POST", headers: { Origin: base, Cookie: cookie, "Content-Type": "application/x-www-form-urlencoded" }, body: new URLSearchParams({ mode, id: order.id }).toString() });
  for (const [cookie, mode] of [[seller, "employee"], [distB, "distributor"], [admin, "admin"]]) {
    const csv = await download(cookie, mode);
    assert.equal(csv.status, 200, mode);
    assert.match(csv.headers.get("content-disposition") || "", /attachment.*csv/);
    const body = await csv.text();
    assert.ok(body.includes(order.id) && body.includes("Test outlet B") && body.includes("QA Test") && body.includes("Final INR"));
  }
  assert.equal((await download(distA, "distributor")).status, 403);
  assert.equal((await download("", "employee")).status, 401);
  console.log("Order downloads tested for staff, distributor, admin and denied access.");
  const visibleA = (await api("/api/company-sales", void 0, distA)).d, visibleB = (await api("/api/company-sales", void 0, distB)).d;
  assert.ok(!visibleA.records.some((r) => r.id === order.id));
  assert.ok(visibleB.records.some((r) => r.id === order.id));
  assert.ok(!visibleB.records.some((r) => r.kind === "duty"));
  await api("/api/company-sales", { action: "status", id: order.id, status: "Completed" }, distA, false, 400);
  await api("/api/company-sales", { action: "status", id: order.id, status: "Completed" }, distB);
  await api("/api/company-sales", { action: "approvePay", dutyId: duty.id, approvedKm: 20, note: "" }, admin);
  const report = (await api("/api/company-sales", void 0, admin)).d;
  assert.equal(report.records.find((r) => r.kind === "pay").total, 81e3);
  const existing = await db.prepare("SELECT revision,payload FROM operations_state WHERE id=1").first();
  assert.equal(existing?.revision, 42);
  assert.equal(existing?.payload, state);
  assert.equal((await db.prepare("SELECT payload FROM sfa_records WHERE id='old_shop'").first())?.payload, JSON.stringify(oldShop));
  assert.equal((await db.prepare("SELECT password_hash FROM staff_accounts WHERE role='production'").first())?.password_hash, hash);
  console.log("API integration passed: actual Admin and employee HTTP 200 login, mapped distributor order visibility, photo read, payroll, and unchanged seeded legacy records.");
  await api("/api/company-sales", { action: "saveEmployee", name: "QA Other", phone: "000", territory: "Halol", username: "test_other", password, assignments: ["C"], policy }, admin);
  const other = (await api("/api/company-sales-auth", { action: "login", username: "test_other", password })).cookie;
  const protectedTables = ["operations_state", "distributors", "staff_accounts", "admin_accounts", "sfa_records", "company_salesmen", "company_sales_records", "company_sales_revision", "company_sales_sessions"];
  const snapshot = async () => {
    const result = {};
    for (const table of protectedTables) result[table] = (await db.prepare("SELECT * FROM " + table + " ORDER BY rowid").all()).results;
    return result;
  };
  const before = await snapshot();
  for (const sql of fs.readFileSync("drizzle/" + files.find((f) => f.startsWith("0006_")), "utf8").split("--> statement-breakpoint")) if (sql.trim()) await db.prepare(sql).run();
  assert.deepEqual(await snapshot(), before);
  await api("/api/company-phase1", void 0, "", false, 401);
  assert.equal((await api("/api/company-phase1", void 0, admin)).d.plans.length, 0);
  const today = indiaDate(), month = today.slice(0, 7), salesmanId = data.account.id;
  const plan = { action: "createPlan", name: "QA Beat", salesmanId, distributorId: "B", retailerIds: [retailer.id], frequency: "weekly", startDate: today };
  await api("/api/company-phase1", plan, seller, true, 403);
  await api("/api/company-phase1", plan, distB, false, 403);
  await api("/api/company-phase1", { ...plan, distributorId: "C" }, admin, false, 400);
  const phase = (await api("/api/company-phase1", plan, admin)).d;
  assert.equal(phase.plans.length, 1);
  await api("/api/company-phase1", { action: "saveTarget", salesmanId, month, sales: 5e3, basis: "booked", visits: 20, productive: 10, newRetailers: 3 }, admin);
  await api("/api/company-phase1", { action: "saveProfile", retailerId: retailer.id, category: "A", outletType: "Retail" }, admin);
  await api("/api/company-phase1", { action: "saveSettings", activeDays: 20, inactiveDays: 60, newDays: 15 }, admin);
  const mine = (await api("/api/company-phase1", void 0, seller, true)).d;
  assert.equal(mine.plans.length, 1);
  assert.equal(mine.targets[0].salesPaise, 5e5);
  assert.equal(mine.profiles[0].category, "A");
  assert.equal(mine.settings.activeDays, 20);
  const otherView = (await api("/api/company-phase1", void 0, other, true)).d;
  assert.equal(otherView.plans.length, 0);
  assert.equal(otherView.targets.length, 0);
  assert.equal(otherView.profiles.length, 0);
  const dview = (await api("/api/company-phase1", void 0, distB)).d;
  assert.equal(dview.plans.length, 0);
  assert.equal(dview.targets.length, 0);
  assert.equal(dview.profiles.length, 1);
  await api("/api/company-phase1", { action: "stopPlan", id: mine.plans[0].id }, admin);
  assert.equal((await api("/api/company-phase1", void 0, admin)).d.plans[0].endDate, today);
  const page = await mf.dispatchFetch(base + "/company-field-sales");
  assert.equal(page.status, 200);
  assert.match(await page.text(), /SP HOMES/);
  assert.deepEqual(await snapshot(), before);
  console.log("Phase 1 API integration passed: authenticated configuration, recurring plan, targets, profile, settings, scoped reads, denied unauthorized writes, preserved all seeded Version 38 data and rendered employee entry page.");
  const allProtected = async () => ({ ...await snapshot(), phase1: (await db.prepare("SELECT * FROM company_sales_phase1 ORDER BY rowid").all()).results });
  const before2 = await allProtected();
  for (const sql of fs.readFileSync("drizzle/" + files.find((f) => f.startsWith("0007_")), "utf8").split("--> statement-breakpoint")) if (sql.trim()) await db.prepare(sql).run();
  assert.deepEqual(await allProtected(), before2);
  await api("/api/company-phase2", void 0, "", false, 401);
  assert.equal((await api("/api/company-phase2", void 0, admin)).d.moves.length, 0);
  const v = view.records.find((r) => r.kind === "visit"), requestId = crypto.randomUUID();
  const offline = { action: "order", requestId, lines: [{ code: p.code, color: p.colors[0], pcs: 8, discount: 0, expectedDP: p.dealerRate }], orderDiscount: 0, note: "Offline order", offline: { visitId: v.id, capturedAt: v.at, expectedTotal: Math.round(p.dealerRate * 100) * 8 } };
  await post({ ...offline, requestId: crypto.randomUUID(), offline: { ...offline.offline, expectedTotal: 1 } }, 400);
  await api("/api/company-sales", offline, other, true, 400);
  const ack1 = (await post(offline)).d, ack2 = (await post(offline)).d;
  assert.ok(ack1.order.id);
  assert.deepEqual(ack1.order, ack2.order);
  assert.equal(ack1.order.requestId, requestId);
  let newOrders = (await get()).records.filter((r) => r.kind === "order" && r.requestId === requestId);
  assert.equal(newOrders.length, 1);
  const o = newOrders[0];
  assert.equal(o.offlineCapturedAt, v.at);
  assert.equal(o.visitId, v.id);
  assert.equal(o.date, duty.date);
  const move = async (action, lines, cookie = distB, expected = 200, id = crypto.randomUUID(), orderId = o.id) => api("/api/company-phase2", { action: "move", move: action, orderId, lines, note: "QA", requestId: id }, cookie, false, expected);
  await move("accept", [], distA, 400);
  await move("deliver", [{ index: 0, pcs: 3 }], distB, 400);
  const rid = crypto.randomUUID();
  await move("accept", [], distB, 200, rid);
  await move("accept", [], distB, 200, rid);
  await move("deliver", [{ index: 0, pcs: 9 }], distB, 400);
  await move("deliver", [{ index: 0, pcs: 3 }]);
  await api("/api/company-sales", { action: "status", id: o.id, status: "Completed" }, distB, false, 400);
  await move("return", [{ index: 0, pcs: 4 }], distB, 400);
  await move("return", [{ index: 0, pcs: 1 }]);
  await move("cancel", [{ index: 0, pcs: 2 }]);
  await move("deliver", [{ index: 0, pcs: 3 }]);
  const fm = (await api("/api/company-phase2", void 0, distB)).d;
  assert.equal(fm.moves.filter((m) => m.orderId === o.id).length, 5);
  assert.equal((await api("/api/company-phase2", void 0, distA)).d.moves.length, 0);
  await move("return", [{ index: 0, pcs: 1 }], distB, 200, crypto.randomUUID(), order.id);
  const eReq = { action: "expense", requestId: crypto.randomUUID(), date: today, category: "Parking / toll", amount: 12500, receipt: "TEST", note: "QA claim" };
  await api("/api/company-phase2", eReq, distB, false, 403);
  await api("/api/company-phase2", eReq, seller, true);
  await api("/api/company-phase2", eReq, seller, true);
  const p2 = (await api("/api/company-phase2", void 0, seller, true)).d;
  assert.equal(p2.expenses.length, 1);
  const review = { action: "review", requestId: crypto.randomUUID(), id: p2.expenses[0].id, status: "Approved", approvedAmount: 1e4, note: "QA review" };
  await api("/api/company-phase2", review, seller, true, 403);
  await api("/api/company-phase2", { ...review, approvedAmount: 15e3 }, admin, false, 400);
  await api("/api/company-phase2", review, admin);
  assert.equal((await api("/api/company-phase2", void 0, seller, true)).d.expenses[0].approvedAmount, 1e4);
  assert.equal((await api("/api/company-phase2", void 0, distB)).d.expenses.length, 0);
  assert.equal((await api("/api/company-phase2", void 0, other, true)).d.expenses.length, 0);
  const tomorrow = new Date(Date.parse(today) + 864e5).toISOString().slice(0, 10), leave = { action: "leave", requestId: crypto.randomUUID(), from: tomorrow, to: tomorrow, category: "Casual", note: "QA leave" };
  await api("/api/company-phase2", leave, seller, true);
  await api("/api/company-phase2", { ...leave, requestId: crypto.randomUUID() }, seller, true, 400);
  const l = (await api("/api/company-phase2", void 0, seller, true)).d.leaves[0];
  await api("/api/company-phase2", { action: "review", requestId: crypto.randomUUID(), id: l.id, status: "Approved", note: "" }, admin);
  assert.equal((await api("/api/company-phase2", void 0, seller, true)).d.leaves[0].status, "Approved");
  const after2 = await allProtected();
  for (const name of Object.keys(before2)) if (!["company_sales_records", "company_sales_revision"].includes(name)) assert.deepEqual(after2[name], before2[name], name);
  const oldRecords = before2.company_sales_records, newRecords = after2.company_sales_records;
  for (const r of oldRecords) {
    const updated = newRecords.find((x) => x.id === r.id);
    assert.ok(updated);
    if (r.id !== order.id) assert.deepEqual(updated, r);
    else {
      const old = JSON.parse(r.payload), after = JSON.parse(updated.payload);
      assert.deepEqual(after, { ...old, fulfilmentManaged: true });
    }
  }
  assert.equal(newRecords.filter((r) => !oldRecords.some((x) => x.id === r.id)).length, 1);
  console.log("Phase 2 API passed: migration preserved every existing row, offline idempotent recovery and price check, roles, acceptance/partial delivery/cancellation/returns, expense and leave approval, unchanged payroll and factory state.");
  const outlet = { outletId: "qa-shop", distributorId: "qa-source", distributor: "QA imported distributor", distributorCode: "QA", name: "QA retailer", phone: "000", city: "Halol", address: "QA", area: "", beat: "QA beat", beatId: "1", salesman: "QA", salesmanId: "1", created: today, lat: "22", lon: "73", status: "Active", approved: "Yes" };
  await db.prepare("INSERT INTO bizom_history VALUES(?,?,?,?,?,?,?,?,?)").bind("outlet:qa-shop", "outlet", today, "qa-shop", "", "", 0, "QA", JSON.stringify(outlet)).run();
  const otherId = await db.prepare("SELECT id FROM company_salesmen WHERE username='test_other'").first();
  await db.prepare("INSERT INTO bizom_mapping VALUES(?,?,?,?)").bind("employee", "qa-source", otherId.id, now).run();
  await db.prepare("INSERT INTO bizom_mapping VALUES(?,?,?,?)").bind("distributor", "qa-source", "B", now).run();
  const beforeBooking = await allProtected();
  const otherPost = (a, expected = 200) => api("/api/company-sales", a, other, true, expected);
  const beforeDuty = (await api("/api/company-sales", void 0, other, true)).d;
  assert.ok(beforeDuty.records.some((x) => x.id === "bizom:qa-shop"));
  assert.ok(beforeDuty.distributors.some((x) => x.id === "bizom-dist:qa-source"));
  assert.ok(!(await get()).records.some((x) => x.id === "bizom:qa-shop"));
  await otherPost({ action: "checkin", retailerId: "bizom:qa-shop", gps: gps2 }, 400);
  await otherPost({ action: "start", consent: true, travel: "Local", odometer: 100, gps: gps2, photo });
  await otherPost({ action: "checkin", retailerId: "bizom:qa-shop", gps: gps2 });
  await otherPost({ action: "checkin", retailerId: "bizom:qa-shop", gps: gps2 }, 400);
  const ov = (await api("/api/company-sales", void 0, other, true)).d.records.find((x) => x.kind === "visit");
  const rq = crypto.randomUUID(), job = { action: "order", requestId: rq, lines: [{ code: p.code, color: p.colors[0], pcs: 7, discount: 0, expectedDP: p.dealerRate }], orderDiscount: 0, note: "QA mapped order", offline: { visitId: ov.id, capturedAt: ov.at, expectedTotal: Math.round(p.dealerRate * 100) * 7 } };
  const response1 = (await otherPost(job)).d, response2 = (await otherPost(job)).d;
  assert.equal(response1.ok, true);
  assert.equal(response1.order.distributorId, "bizom-dist:qa-source");
  assert.equal(response1.order.requestId, rq);
  assert.equal(response1.order.totalPaise, job.offline.expectedTotal);
  assert.deepEqual(response2.order, response1.order);
  const bv = (await api("/api/company-sales", void 0, distB)).d.records.filter((x) => x.kind === "order" && x.requestId === rq);
  assert.equal(bv.length, 1);
  assert.equal(bv[0].id, response1.order.id);
  assert.equal(bv[0].lines[0].dp, p.dealerRate);
  assert.equal((await api("/api/company-sales", void 0, distA)).d.records.filter((x) => x.requestId === rq).length, 0);
  await move("accept", [], distB, 200, crypto.randomUUID(), bv[0].id);
  await move("deliver", [{ index: 0, pcs: 3 }], distB, 200, crypto.randomUUID(), bv[0].id);
  await move("deliver", [{ index: 0, pcs: 4 }], distB, 200, crypto.randomUUID(), bv[0].id);
  const afterBooking = await allProtected();
  for (const name of Object.keys(beforeBooking)) if (!["company_sales_records", "company_sales_revision"].includes(name)) assert.deepEqual(afterBooking[name], beforeBooking[name], name);
  for (const old of beforeBooking.company_sales_records) assert.deepEqual(afterBooking.company_sales_records.find((x) => x.id === old.id), old);
  console.log("Imported outlet test passed: HTTP booking receipt, retry returns same order ID, assigned distributor alone sees order, accept/partial/final delivery, DP and original records preserved.");
  const original = await allProtected(), oldPhase2 = (await db.prepare("SELECT * FROM company_sales_phase2 ORDER BY rowid").all()).results;
  await api("/api/company-tasks", void 0, "", false, 401);
  await api("/api/company-tasks", void 0, distB, false, 403);
  const task = { action: "createTask", requestId: crypto.randomUUID(), salesmanId, title: "Follow up retailer", description: "Confirm delivery", distributorId: "B", retailerId: retailer.id, due: today, priority: "High" };
  await api("/api/company-tasks", task, seller, true, 403);
  await api("/api/company-tasks", { ...task, distributorId: "C" }, admin, false, 400);
  await api("/api/company-tasks", task, admin);
  const taskRows = (await api("/api/company-tasks", task, admin)).d.tasks;
  assert.equal(taskRows.length, 1);
  const tid = taskRows[0].id;
  assert.equal((await api("/api/company-tasks", void 0, seller, true)).d.tasks.length, 1);
  assert.equal((await api("/api/company-tasks", void 0, other, true)).d.tasks.length, 0);
  await api("/api/company-tasks", { action: "startTask", id: tid }, other, true, 403);
  await api("/api/company-tasks", { action: "startTask", id: tid }, seller, true);
  await api("/api/company-tasks", { action: "completeTask", id: tid, note: "" }, seller, true, 400);
  await api("/api/company-tasks", { action: "completeTask", id: tid, note: "Retailer confirmed delivery" }, seller, true);
  assert.equal((await api("/api/company-tasks", void 0, admin)).d.tasks[0].status, "Completed");
  const cancelled = (await api("/api/company-tasks", { ...task, requestId: crypto.randomUUID(), title: "Cancel test" }, admin)).d.tasks.find((t) => t.title === "Cancel test");
  await api("/api/company-tasks", { action: "cancelTask", id: cancelled.id, note: "Not required" }, admin);
  assert.equal((await api("/api/company-tasks", void 0, seller, true)).d.tasks.find((t) => t.id === cancelled.id).status, "Cancelled");
  const daily = (await api("/api/company-phase1", { ...plan, frequency: "once", name: "QA single day" }, admin)).d.plans.find((x) => x.name === "QA single day");
  assert.ok(planOccurs(daily, today));
  assert.ok(!planOccurs(daily, tomorrow));
  assert.equal(daily.endDate, today);
  const company = (await api("/api/company-sales", void 0, admin)).d;
  assert.equal(company.distributors.find((d) => d.id === "bizom-dist:qa-source").linkedAccountId, "B");
  const ph1 = (await api("/api/company-phase1", void 0, admin)).d, ph2 = (await api("/api/company-phase2", void 0, admin)).d, ts = (await api("/api/company-tasks", void 0, admin)).d.tasks;
  const dash = companyDashboard(company.employees, company.distributors, company.records, ph1, ph2, ts, today, today);
  assert.equal(dash.sellers.length, 2);
  assert.equal(dash.attended, 2);
  assert.ok(dash.distro.find((d) => d.dist.id === "B").aliases.length === 1);
  assert.ok(!dash.distro.some((d) => d.dist.id === "bizom-dist:qa-source"));
  assert.ok(dash.distro.find((d) => d.dist.id === "B").delivered > 0);
  assert.equal(dash.openTasks, 0);
  const afterTask = await allProtected();
  for (const name of Object.keys(original)) if (name !== "phase1") assert.deepEqual(afterTask[name], original[name], name);
  for (const r of original.phase1) assert.deepEqual(afterTask.phase1.find((x) => x.id === r.id), r);
  assert.deepEqual((await db.prepare("SELECT * FROM company_sales_phase2 ORDER BY rowid").all()).results, oldPhase2);
  console.log("Admin dashboard integration passed: isolated task assignment, employee-only progress and completion, cancellation, route for one day, mapped distributor aggregation, and all existing records preserved.");
} finally {
  await mf.dispose();
}
