// tests/tally-invoices-api.mts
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
var has = (v) => v !== void 0 && v !== null && v !== "";
function readParameters(raw2) {
  if (raw2 == null) return {};
  if (typeof raw2 !== "object" || Array.isArray(raw2)) throw Error("Invalid process parameter form.");
  const record = raw2, out = {};
  for (const f of parameterList) {
    const v = record[f.key];
    if (!has(v)) continue;
    if (f.choices) {
      if (typeof v !== "string" || !f.choices.includes(v)) throw Error("Invalid " + f.label);
      out[f.key] = v;
    } else {
      if (typeof v !== "number" && typeof v !== "string" || String(v).trim() === "") throw Error("Invalid " + f.label);
      const n = Number(v);
      if (!Number.isFinite(n) || n < 0 || n > 1e9) throw Error("Invalid " + f.label);
      out[f.key] = n;
    }
  }
  return out;
}

// lib/contractor-packing.ts
function positiveValue(value, max = 1e6) {
  const n = Number(value);
  return Number.isFinite(n) && n > 0 && n <= max ? n : void 0;
}
function optionalDecimal(value, label, max = 1e6, precision = 3) {
  if (value === "" || value === null || value === void 0) return void 0;
  const n = positiveValue(value, max), factor = 10 ** precision;
  if (n === void 0 || Math.abs(n * factor - Math.round(n * factor)) > 1e-6) throw Error(label + " must be positive, with at most " + precision + " decimal places.");
  return n;
}

// lib/inner-packing.ts
function validateInnerStandard(pack, colors2, raw2) {
  if (!raw2 || typeof raw2 !== "object") throw Error("Enter inner packing standard.");
  const input = raw2, pcsPerInner = Number(input.pcsPerInner), innersPerBdl = Number(input.innersPerBdl);
  if (!Number.isSafeInteger(pcsPerInner) || pcsPerInner < 1 || !Number.isSafeInteger(innersPerBdl) || innersPerBdl < 1 || pcsPerInner * innersPerBdl !== pack) throw Error("PCS per Inner \xD7 Inners per BDL must equal standard PCS per BDL.");
  if (!input.mix || typeof input.mix !== "object" || Array.isArray(input.mix)) throw Error("Enter colour breakup per inner.");
  const entries = Object.entries(input.mix).map(([c, v]) => [c, Number(v)]);
  if (entries.some(([c, v]) => !colors2.includes(c) || c === "Mixed Color" || !Number.isSafeInteger(v) || v < 0)) throw Error("Use valid individual colours and whole PCS per inner.");
  const mix = Object.fromEntries(entries.filter(([, v]) => v > 0));
  const counts = Object.values(mix);
  if (counts.length < 2 || counts.reduce((n, v) => n + v, 0) !== pcsPerInner) throw Error("Mixed inner requires at least two colours; total must equal PCS per Inner.");
  return { pcsPerInner, innersPerBdl, mix };
}

// lib/mould-repairs.ts
var activeRepair = (s, mouldId) => s.mouldRepairs?.find((r) => r.mouldId === mouldId && !r.closedAt);
var mouldStatus = (s, mouldId) => activeRepair(s, mouldId) || s.manufacturing?.moulds.find((m) => m.id === mouldId)?.status === "Repair" ? "Repair" : "Active";

// lib/manufacturing.ts
var emptyManufacturing = () => ({ machines: [], moulds: [], items: [], mappings: [], itemMoulds: [], mouldMachines: [], racks: [], locations: [], standards: [] });
var manufacturing = (s) => s.manufacturing || emptyManufacturing();
var str = (v) => String(v ?? "").trim();
var required = (v, label) => {
  const t = str(v);
  if (!t || t.length > 100) throw Error("Enter " + label);
  return t;
};
var number = (v, label, required2 = false, whole2 = false) => {
  if (v === "" || v == null) {
    if (required2) throw Error("Enter " + label);
    return void 0;
  }
  const n = Number(v);
  if (!Number.isFinite(n) || n < 0 || required2 && n <= 0 || whole2 && !Number.isSafeInteger(n) || n > 1e9) throw Error("Invalid " + label);
  return n;
};
var dimensions = (r, keys) => Object.fromEntries(keys.map((k) => [k, number(r[k], k)]));
var fields = (r, keys) => Object.fromEntries(keys.map((k) => [k, str(r[k]).slice(0, 300)]));
var machineFields = ["platenL", "platenW", "tieL", "tieW", "screwMm", "shotG", "minMouldMm", "maxMouldMm", "hourlyCost"];
var mouldFields = ["length", "width", "height", "weightKg", "cavities"];
var itemFields = ["productL", "productW", "productH", "bundleL", "bundleW", "bundleH", "grossBundleKg"];
var rackFields = ["length", "width", "height", "maxKg"];
var processFields = ["cycleSec", "cavities", "runnerG", "productG", "coolingSec", "holdingSec"];
var processNotes = ["material", "injectionPressure", "injectionSpeed", "holdingPressure", "barrelZones", "otherSettings", "remarks"];
var idFor = (...parts) => JSON.stringify(parts);
function legacyMoulds(s, sku) {
  return [...new Set(manufacturing(s).mappings.filter((x) => x.sku === sku && x.approved).map((x) => x.mouldId))];
}
function mouldForSku(s, sku) {
  return manufacturing(s).itemMoulds?.find((x) => x.sku === sku)?.mouldId || ((ids) => ids.length === 1 ? ids[0] : "")(legacyMoulds(s, sku));
}
function machinesForMould(s, mouldId) {
  const m = manufacturing(s), saved = m.mouldMachines?.find((x) => x.mouldId === mouldId);
  return saved ? { machineIds: saved.machineIds, preferredMachineId: saved.preferredMachineId || "" } : { machineIds: [...new Set(m.mappings.filter((x) => x.mouldId === mouldId && x.approved).map((x) => x.machineId))], preferredMachineId: m.mappings.find((x) => x.mouldId === mouldId && x.approved && x.preferred)?.machineId || "" };
}
function saveManufacturing(s, a) {
  const m = s.manufacturing ??= emptyManufacturing(), r = a.record || {}, kind = a.kind;
  let v;
  const sku = () => {
    const p = s.products.find((p2) => p2.code === r.sku);
    if (!p) throw Error("Select item code.");
    return p;
  };
  const mapping = () => {
    const x = m.mappings.find((x2) => x2.id === r.mappingId);
    if (!x) throw Error("Select approved machine/mould mapping.");
    return x;
  };
  switch (kind) {
    case "machines": {
      const id = required(r.id, "machine ID").toUpperCase();
      v = { id, name: required(r.name, "machine name"), tonnage: number(r.tonnage, "tonnage", true), ...dimensions(r, machineFields), ...fields(r, ["make", "model", "notes"]) };
      if (v.minMouldMm && v.maxMouldMm && v.minMouldMm > v.maxMouldMm) throw Error("Mould height range invalid.");
      break;
    }
    case "moulds": {
      const id = required(r.id, "mould ID").toUpperCase();
      v = { id, name: required(r.name, "mould name"), ...dimensions(r, mouldFields), ...fields(r, ["notes"]), status: mouldStatus(s, id) };
      if (v.cavities !== void 0 && (!Number.isSafeInteger(v.cavities) || v.cavities < 1)) throw Error("Cavities must be a positive whole number.");
      break;
    }
    case "items": {
      const p = sku();
      v = { id: p.code, sku: p.code, ...dimensions(r, itemFields) };
      if (Object.hasOwn(r, "stdWeightG")) {
        const weight = optionalDecimal(r.stdWeightG, "Standard item weight (g/PCS)");
        if (weight === void 0) delete p.stdWeightG;
        else p.stdWeightG = weight;
      }
      break;
    }
    case "racks": {
      if (!s.racks.includes(r.rack)) throw Error("Select an existing rack.");
      v = { id: r.rack, rack: r.rack, ...dimensions(r, rackFields), ...fields(r, ["godown", "notes"]) };
      break;
    }
    case "locations": {
      const p = sku();
      if (!p.colors.includes(r.color) || !s.racks.includes(r.rack)) throw Error("Select valid colour and rack.");
      v = { id: idFor(p.code, r.color), sku: p.code, color: r.color, rack: r.rack };
      break;
    }
    case "itemMoulds": {
      const p = sku(), mouldId = str(r.mouldId);
      if (!m.moulds.some((x) => x.id === mouldId)) throw Error("Select an existing mould.");
      const previous = mouldForSku(s, p.code);
      if (previous && previous !== mouldId && r.replace !== true) throw Error("Confirm replacement of the existing item mould.");
      v = { id: p.code, sku: p.code, mouldId };
      break;
    }
    case "mouldMachines": {
      const mouldId = str(r.mouldId);
      if (!m.moulds.some((x) => x.id === mouldId)) throw Error("Select an existing mould.");
      if (!Array.isArray(r.machineIds) || r.approved !== true) throw Error("Select machines and confirm technical approval.");
      const ids = r.machineIds;
      if (ids.length > m.machines.length || new Set(ids).size !== ids.length || ids.some((x) => typeof x !== "string" || !m.machines.some((machine) => machine.id === x))) throw Error("Select valid, unique machines.");
      const preferredMachineId = str(r.preferredMachineId);
      if (preferredMachineId && !ids.includes(preferredMachineId)) throw Error("Preferred machine must be in the approved list.");
      v = { id: mouldId, mouldId, machineIds: ids, preferredMachineId };
      break;
    }
    case "mappings": {
      const p = sku(), mouldId = str(r.mouldId), machineId = str(r.machineId);
      if (!m.machines.some((x) => x.id === machineId) || !m.moulds.some((x) => x.id === mouldId) || r.approved !== true) throw Error("Select machine and mould and confirm technical approval.");
      const existing = mouldForSku(s, p.code);
      if (existing && existing !== mouldId) throw Error("Item already has a mould. Use Item \u2192 Mould to change it.");
      v = { id: idFor(p.code, machineId, mouldId), sku: p.code, machineId, mouldId, preferred: r.preferred === true, approved: true, notes: str(r.notes).slice(0, 300) };
      if (v.preferred) {
        for (const x of m.mappings) if (x.sku === p.code) x.preferred = false;
      }
      m.itemMoulds ??= [];
      if (!m.itemMoulds.some((x) => x.sku === p.code)) m.itemMoulds.push({ id: p.code, sku: p.code, mouldId });
      const current = m.mouldMachines?.find((x) => x.mouldId === mouldId);
      const choices = machinesForMould(s, mouldId);
      if (!choices.machineIds.includes(machineId)) choices.machineIds.push(machineId);
      if (v.preferred) choices.preferredMachineId = machineId;
      if (current) Object.assign(current, choices);
      else (m.mouldMachines ??= []).push({ id: mouldId, mouldId, ...choices });
      break;
    }
    case "standards": {
      const x = mapping();
      v = { id: x.id, mappingId: x.id, ...dimensions(r, processFields), ...fields(r, processNotes) };
      v.cycleSec = number(r.cycleSec, "cycle seconds", true);
      v.cavities = number(r.cavities, "cavities", true, true);
      const old2 = m.standards.find((t) => t.id === x.id);
      v.parameters = readParameters(r.parameters ?? old2?.parameters);
      v.referenceSource = str(r.referenceSource ?? old2?.referenceSource).slice(0, 150);
      if (v.parameters.coolingSec !== void 0) v.coolingSec = v.parameters.coolingSec;
      if (v.parameters.holdingSec !== void 0) v.holdingSec = v.parameters.holdingSec;
      v.version = (Number(old2?.version) || 0) + 1;
      v.updatedAt = (/* @__PURE__ */ new Date()).toISOString();
      break;
    }
    default:
      throw Error("Unknown master.");
  }
  const records = m[kind] ?? (m[kind] = []), old = records.find((x) => x.id === v.id);
  if (old) Object.assign(old, v);
  else records.push(v);
}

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

// lib/production-planning.ts
var str2 = (x) => String(x ?? "").trim();
var whole = (x, max = 1e8) => {
  const n = Number(x);
  if (!Number.isSafeInteger(n) || n < 0 || n > max) throw Error("Enter valid whole quantities.");
  return n;
};
function validateBom(s, p, input) {
  if (!Array.isArray(input) || input.length > 50) throw Error("Enter up to 50 assembly components.");
  const seen = /* @__PURE__ */ new Set();
  return input.map((l) => {
    const c = s.components?.find((c2) => c2.code === l.componentCode), qty = whole(l.qty, 1e4), colorMode = l.colorMode, fixedColor = str2(l.fixedColor);
    if (!c || qty < 1 || !["same", "fixed"].includes(colorMode)) throw Error("Select valid component and PCS per finished item.");
    if (colorMode === "same" && p.colors.filter((x) => x !== "Mixed Color").some((x) => !c.colors.includes(x))) throw Error(c.code + " must support every individual body colour, or choose fixed colour.");
    if (colorMode === "fixed" && !c.colors.includes(fixedColor)) throw Error("Select component fixed colour.");
    const k = JSON.stringify([c.code, colorMode, colorMode === "fixed" ? fixedColor : ""]);
    if (seen.has(k)) throw Error("Duplicate assembly component rule.");
    seen.add(k);
    return { componentCode: c.code, qty, colorMode, ...colorMode === "fixed" ? { fixedColor } : {} };
  });
}

// lib/operations.ts
var initial = () => ({ products: structuredClone(products), colors: [...colors], racks: ["A-01", "A-02", "A-03", "B-01", "B-02", "B-03", "C-01", "C-02"], loose: [], stock: [], orders: [], logs: [], dispatch: [], materials: [], materialPlan: {} });

// lib/tally-invoices.ts
var todayIndia = () => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata", year: "numeric", month: "2-digit", day: "2-digit" }).format(/* @__PURE__ */ new Date());

// lib/rack-import-data.ts
var rackImportId = "2026-12-24-3f6d05a5101cefc2";
var rackImportRows = [
  ["C310", "Blue", "E56-III"],
  ["C310", "Orange", "E55-III"],
  ["C310", "Green", "E55-III"],
  ["C310", "Pink", "E56-III"],
  ["C310", "Silver", "E57-III"],
  ["C310", "M.BEIGH", "E57-III"],
  ["C310", "M.WHITE", "E57-III"],
  ["C310", "Mixed Color", "E56-III"],
  ["C307", "Blue", "G77-III"],
  ["C307", "Orange", "G78-III"],
  ["C307", "Green", "G78-III"],
  ["C307", "Pink", "G77-III"],
  ["C307", "Silver", "G79-III"],
  ["C307", "M.BEIGH", "G79-III"],
  ["C307", "M.WHITE", "G79-III"],
  ["C307", "Mixed Color", "G77-III"],
  ["C313", "Blue", "E60-III"],
  ["C313", "Orange", "E61-III"],
  ["C313", "Green", "E61-III"],
  ["C313", "Pink", "E60-III"],
  ["C313", "Silver", "E63-III"],
  ["C313", "M.BEIGH", "E62-III"],
  ["C313", "M.WHITE", "E62-III"],
  ["C313", "Mixed Color", "E60-III"],
  ["ST01", "Blue", "E51&52-III"],
  ["ST01", "Orange", "E51&52-III"],
  ["ST01", "Green", "E51&52-III"],
  ["ST01", "Pink", "E51&52-III"],
  ["ST01", "Silver", "E51&52-III"],
  ["ST01", "M.BEIGH", "E51&52-III"],
  ["ST01", "M.WHITE", "E51&52-III"],
  ["ST01", "Mixed Color", "E51&52-III"],
  ["D014", "Blue", "A12-I"],
  ["D014", "Orange", "A12-II"],
  ["D014", "Pink", "A12-I"],
  ["D014", "Silver", "A12-III"],
  ["C014", "Blue", "B13-I"],
  ["C014", "Orange", "B13-I"],
  ["C014", "Pink", "B13-I"],
  ["C015", "Blue", "A9-I&II"],
  ["C015", "Orange", "B16-I"],
  ["C015", "Green", "B16-I"],
  ["C015", "Pink", "A9-I&II"],
  ["PO16", "Blue", "A8-I&II"],
  ["PO16", "Orange", "B17-I&II"],
  ["PO16", "Green", "B17-I&II"],
  ["PO16", "Pink", "A8-I&II"],
  ["PO16", "Silver", "A8-III"],
  ["PO18", "Blue", "A10-I&II"],
  ["PO18", "Orange", "B15-I&II"],
  ["PO18", "Green", "B15-I&II"],
  ["PO18", "Pink", "A10-I&II"],
  ["PO18", "Silver", "A10-III"],
  ["C017", "Blue", "A5&A6-I"],
  ["C017", "Orange", "B19-I&II"],
  ["C017", "Green", "B19-I&II"],
  ["C017", "Pink", "A5&A6-I"],
  ["C017", "Silver", "A6-II"],
  ["C019", "Blue", "A4-I"],
  ["C019", "Orange", "B21-I"],
  ["C019", "Green", "B21-I"],
  ["C019", "Pink", "A4-I"],
  ["C019", "Silver", "A4-II"],
  ["C020", "Blue", "A7-I"],
  ["C020", "Orange", "B18-I"],
  ["C020", "Green", "B18-I"],
  ["C020", "Pink", "A7-I"],
  ["C020", "Silver", "A7-II"],
  ["C022", "Blue", "A3-I"],
  ["C022", "Orange", "B22-I"],
  ["C022", "Green", "B22-I"],
  ["C022", "Pink", "A3-I"],
  ["C022", "Silver", "A3-II"],
  ["C024", "Blue", "A1-I"],
  ["C024", "Orange", "B24-I"],
  ["C024", "Green", "B24-I"],
  ["C024", "Pink", "A1-I"],
  ["C024", "Silver", "A1-II"],
  ["I016", "Blue", "A2-II"],
  ["I016", "Orange", "B23-II"],
  ["I016", "Pink", "A2-II"],
  ["I016", "Silver", "A2-III"],
  ["I017", "Blue", "A2-I"],
  ["I017", "Orange", "B23-I"],
  ["I017", "Pink", "A2-I"],
  ["K023", "Blue", "A11-II"],
  ["K023", "Orange", "A11-II"],
  ["M021", "Blue", "B13-II"],
  ["M021", "Orange", "B13-II"],
  ["M021", "Pink", "B13-II"],
  ["P007", "Blue", "D45-II"],
  ["P007", "Orange", "D45-II"],
  ["P007", "Pink", "D45-II"],
  ["B010", "Blue", "D44-II"],
  ["B010", "Orange", "D44-II"],
  ["B010", "Pink", "D44-II"],
  ["T211", "Blue", "D38-II"],
  ["T211", "Orange", "D38-I"],
  ["T211", "Pink", "D38-II"],
  ["L215", "Blue", "C36-I"],
  ["L215", "Orange", "D39-I"],
  ["L215", "Green", "D39-I"],
  ["L215", "Pink", "C36-I"],
  ["L215", "Silver", "C36-II"],
  ["L215", "M.BEIGH", "D39-II"],
  ["L215", "M.WHITE", "D39-II"],
  ["B220", "Blue", "D43-I"],
  ["B220", "Orange", "D43-II"],
  ["B220", "Green", "D43-II"],
  ["B220", "Pink", "D43-I"],
  ["B220", "Silver", "C32-II"],
  ["B220", "M.BEIGH", "C32-II"],
  ["B220", "M.WHITE", "C32-II"],
  ["V225", "Blue", "C34-I"],
  ["V225", "Orange", "D41-I"],
  ["V225", "Green", "D41-I"],
  ["V225", "Pink", "C34-I"],
  ["V225", "Silver", "C34-II"],
  ["V225", "M.BEIGH", "D41-II"],
  ["V225", "M.WHITE", "D41-II"],
  ["B235", "Blue", "C33-I"],
  ["B235", "Orange", "D42-I"],
  ["B235", "Green", "D42-I"],
  ["B235", "Pink", "C33-I"],
  ["B235", "Silver", "C33-II"],
  ["B235", "M.BEIGH", "D42-II"],
  ["B235", "M.WHITE", "D42-II"],
  ["A255", "Blue", "C31-I"],
  ["A255", "Orange", "D44-I"],
  ["A255", "Green", "D44-I"],
  ["A255", "Pink", "C32-I"],
  ["B223", "Blue", "C31-III"],
  ["B223", "Orange", "C31-III"],
  ["B223", "Pink", "C31-III"],
  ["S262", "Blue", "C30-I"],
  ["S262", "Orange", "C30-I"],
  ["S262", "Green", "C30-I"],
  ["G504", "Blue", "E57-I"],
  ["G504", "Orange", "F70-I"],
  ["G504", "Green", "F70-I"],
  ["G504", "Pink", "E57-I"],
  ["G504", "Silver", "E57-II"],
  ["G504", "M.BEIGH", "E57-II"],
  ["G504", "M.WHITE", "E57-II"],
  ["G509", "Blue", "E56-I"],
  ["G509", "Orange", "F71-I"],
  ["G509", "Green", "F71-I"],
  ["G509", "Pink", "E56-II"],
  ["G509", "Silver", "F71-II"],
  ["G509", "M.BEIGH", "F71-II"],
  ["G509", "M.WHITE", "F71-II"],
  ["G513", "Blue", "F69-I"],
  ["G513", "Orange", "E58-I"],
  ["G513", "Green", "E58-I"],
  ["G513", "Pink", "F69-I"],
  ["G513", "Silver", "F69-II"],
  ["G513", "M.BEIGH", "F69-II"],
  ["G513", "M.WHITE", "F69-II"],
  ["G518", "Blue", "E59-I"],
  ["G518", "Orange", "F68-I"],
  ["G518", "Green", "F68-I"],
  ["G518", "Pink", "E59-II"],
  ["G518", "Silver", "F68-II"],
  ["G518", "M.BEIGH", "F68-II"],
  ["G518", "M.WHITE", "F68-II"],
  ["R103", "Blue", "E51-I"],
  ["R103", "Orange", "F76-I"],
  ["R103", "Green", "F76-I"],
  ["R103", "Pink", "E51-I"],
  ["R103", "Silver", "E51-II"],
  ["R103", "M.BEIGH", "F76-II"],
  ["R103", "M.WHITE", "F76-II"],
  ["R105", "Blue", "C28-I"],
  ["R105", "Orange", "D47-I"],
  ["R105", "Green", "D47-I"],
  ["R105", "Pink", "C28-I"],
  ["R105", "Silver", "C28-II)"],
  ["R105", "M.BEIGH", "D47-II"],
  ["R105", "M.WHITE", "D47-II"],
  ["R107", "Blue", "E54-I"],
  ["R107", "Orange", "F73-I"],
  ["R107", "Green", "F73-I"],
  ["R107", "Pink", "E54-II"],
  ["R107", "Silver", "F73-II"],
  ["R107", "M.BEIGH", "F73-II"],
  ["R107", "M.WHITE", "F73-II"],
  ["R110", "Blue", "E53-I"],
  ["R110", "Orange", "F74-I"],
  ["R110", "Green", "F74-I"],
  ["R110", "Pink", "E53-II"],
  ["R110", "Silver", "F74-II"],
  ["R110", "M.BEIGH", "F74-II"],
  ["R110", "M.WHITE", "F74-II"],
  ["R113", "Blue", "E52-I"],
  ["R113", "Orange", "F75-I"],
  ["R113", "Green", "F75-I"],
  ["R113", "Pink", "E52-II"],
  ["R113", "Silver", "F75-II"],
  ["R113", "M.BEIGH", "F75-II"],
  ["R113", "M.WHITE", "F75-II"],
  ["R116", "Blue", "C26-I"],
  ["R116", "Orange", "D49-I"],
  ["R116", "Green", "D49-I"],
  ["R116", "Pink", "C26-II"],
  ["R116", "Silver", "C26-III"],
  ["R116", "M.BEIGH", "D49-II"],
  ["R116", "M.WHITE", "D49-II"],
  ["R120", "Blue", "C25-I"],
  ["R120", "Orange", "D50-I"],
  ["R120", "Green", "D50-I"],
  ["R120", "Pink", "C25-II"],
  ["R120", "Silver", "C25-III"],
  ["R120", "M.BEIGH", "D50-II"],
  ["R120", "M.WHITE", "D50-II"],
  ["R127", "Blue", "C27-I"],
  ["R127", "Orange", "D48-I"],
  ["R127", "Green", "D48-I"],
  ["R127", "Pink", "C27-I"],
  ["R127", "Silver", "C27-II"],
  ["R127", "M.BEIGH", "D48-II"],
  ["R127", "M.WHITE", "D48-II"],
  ["SW4M", "Blue", "G82-III"],
  ["SW4M", "Orange", "G83-III"],
  ["SW4M", "Green", "G83-III"],
  ["SW4M", "Pink", "G82-III"],
  ["SW4M", "Silver", "G84-III"],
  ["SW4M", "M.BEIGH", "G85-III"],
  ["SW4M", "M.WHITE", "G85-III"],
  ["SW4M", "Mixed Color", "G82-III"],
  ["KC015", "Blue", "E60-I"],
  ["KC015", "Orange", "E60-II"],
  ["KC015", "Green", "E60-II"],
  ["KC015", "Pink", "E60-I"],
  ["KC015", "Silver", "E60-III"],
  ["KC015", "M.BEIGH", "E60-III"],
  ["KC015", "M.WHITE", "E60-III"],
  ["KC015", "Mixed Color", "E60-I"],
  ["MJ20", "Blue", "A11-I"],
  ["MJ20", "Orange", "B14-I"],
  ["MJ20", "Pink", "B14-I"],
  ["RT01", "Blue", "F64-II"],
  ["RT01", "Red", "F64-II"],
  ["RT02", "Blue", "F64-I"],
  ["RT02", "Red", "F64-I"],
  ["RT03", "Blue", "F65-I"],
  ["RT03", "Red", "F65-I"],
  ["RT04", "Blue", "F66-I"],
  ["RT04", "Red", "F66-I"],
  ["RT05", "Blue", "F66-I"],
  ["RT05", "Red", "F66-I"],
  ["RT05", "M.BEIGH", "F67-I"]
];

// lib/rack-import.ts
function applyRackImport(state) {
  if (state.rackMappingImport?.id === rackImportId) return state;
  const seen = /* @__PURE__ */ new Set(), itemCodes = /* @__PURE__ */ new Set(), rackCodes = /* @__PURE__ */ new Set();
  for (const [code, color, rack] of rackImportRows) {
    const key = JSON.stringify([code, color]);
    if (seen.has(key) || !code || !color || !rack || rack.length >= 60 || color.length >= 60) throw Error("Invalid rack import entry: " + key);
    if (state.products.filter((p) => p.code === code).length !== 1) throw Error("Missing or ambiguous rack import product: " + code);
    seen.add(key);
    itemCodes.add(code);
    rackCodes.add(rack);
  }
  const next = structuredClone(state), m = next.manufacturing ??= emptyManufacturing();
  let addedRacks = 0, addedColours = 0, addedProductColours = 0, changedMappings = 0, unchangedMappings = 0;
  for (const [sku, color, rack] of rackImportRows) {
    const p = next.products.find((p2) => p2.code === sku);
    if (!next.racks.includes(rack)) {
      next.racks.push(rack);
      addedRacks++;
    }
    if (!next.colors.includes(color)) {
      next.colors.push(color);
      addedColours++;
    }
    if (!p.colors.includes(color)) {
      p.colors.push(color);
      addedProductColours++;
    }
    const old = m.locations.find((x) => x.sku === sku && x.color === color);
    if (old?.rack === rack) {
      unchangedMappings++;
      continue;
    }
    if (old) Object.assign(old, { id: JSON.stringify([sku, color]), rack });
    else saveManufacturing(next, { kind: "locations", record: { sku, color, rack } });
    changedMappings++;
  }
  return { rackMappingImport: { id: rackImportId, assignments: seen.size, items: itemCodes.size, rackCodes: rackCodes.size, addedRacks, addedColours, addedProductColours, changedMappings, unchangedMappings }, ...Object.fromEntries(Object.entries(next).filter(([key]) => key !== "rackMappingImport")) };
}

// lib/weight-import-data.ts
var weightImportId = "2026-12-24-55b5973ab1cde8b6";
var weightImportRows = [
  ["C310", 72],
  ["C307", 48],
  ["C313", 93],
  ["ST01", 47],
  ["ST03", 47],
  ["R001", 80],
  ["POT01", 155],
  ["D014", 465],
  ["C014", 360],
  ["C015", 395],
  ["C016", 460],
  ["M015", 425],
  ["PO16", 410],
  ["PO18", 620],
  ["P020", 715],
  ["P022", 950],
  ["C017", 530],
  ["C019", 684],
  ["C020", 824],
  ["C022", 1120],
  ["C024", 1600],
  ["I016", 580],
  ["I017", 680],
  ["K017", 455],
  ["K018", 600],
  ["K023", 1040],
  ["M021", 1130],
  ["P007", 120],
  ["B010", 174],
  ["PL007", 181],
  ["BL010", 264],
  ["T211", 305],
  ["L215", 510],
  ["B220", 750],
  ["V225", 870],
  ["B235", 1185],
  ["A255", 1710],
  ["B223", 860],
  ["S262", 1900],
  ["S275", 2100],
  ["SH275", 2178],
  ["AS2110", 3250],
  ["A2110", 3300],
  ["G504", 430],
  ["T507", 783],
  ["G509", 815],
  ["G513", 1400],
  ["G518", 1250],
  ["G511", 1071],
  ["R506", 783],
  ["BC700", 695],
  ["R103", 212],
  ["R105", 250],
  ["R107", 362],
  ["R110", 450],
  ["R113", 592],
  ["R116", 712],
  ["R120", 886],
  ["R127", 1197],
  ["RL105", 314],
  ["RL107", 436],
  ["L105", 94],
  ["L107", 120],
  ["DS411", 497],
  ["DSF414", 630],
  ["DL10", 353],
  ["DL13", 598],
  ["DB11", 353],
  ["DB14", 455],
  ["PB07", 438],
  ["PB012", 632],
  ["PUK108", 632],
  ["PB015", 845],
  ["B440", 1150],
  ["B460", 1920],
  ["B480", 2700],
  ["S40", 464],
  ["S60", 615],
  ["S80", 865],
  ["L40", 330],
  ["L60", 568],
  ["L80", 700],
  ["DSF441", 1654],
  ["DSF461", 2585],
  ["DSF481", 3617],
  ["SW4M", 88],
  ["SW5L", 143],
  ["SW7B", 176],
  ["KC015", 381],
  ["KC018", 545],
  ["KC022", 860],
  ["B767", 465],
  ["MJ20", 730],
  ["FBN500", 1420],
  ["FSN536", 1440],
  ["S535", 1560],
  ["RT01", 125],
  ["RT02", 202],
  ["RT03", 246],
  ["RT04", 344],
  ["RT05", 485],
  ["G006", 84],
  ["G008", 155],
  ["G010", 251],
  ["G012", 430],
  ["G014", 590],
  ["G016", 800]
];

// lib/weight-import.ts
function applyWeightImport(state) {
  if (state.weightMappingImport?.id === weightImportId) return state;
  const seen = /* @__PURE__ */ new Set();
  for (const [code, weight] of weightImportRows) {
    if (seen.has(code) || !code || !Number.isFinite(weight) || weight <= 0 || weight > 1e9) throw Error("Invalid weight import entry: " + code);
    if (state.products.filter((p) => p.code === code).length !== 1) throw Error("Missing or ambiguous weight import product: " + code);
    seen.add(code);
  }
  const next = structuredClone(state);
  let changedWeights = 0, unchangedWeights = 0;
  for (const [code, weight] of weightImportRows) {
    const p = next.products.find((p2) => p2.code === code);
    if (p.stdWeightG === weight) {
      unchangedWeights++;
      continue;
    }
    p.stdWeightG = weight;
    changedWeights++;
  }
  const { weightMappingImport: previous, ...rest } = next;
  return { weightMappingImport: { id: weightImportId, items: seen.size, changedWeights, unchangedWeights, unit: "g/PCS" }, ...rest };
}

// lib/colour-import-data.ts
var colourImportId = "2026-12-24-f4888a27643d0af1";
var colourImportRows = [
  ["C310", ["Blue", "Orange", "Firoza Green", "Pink", "Silver", "M.BEIGH", "M.WHITE", "Mixed Color"]],
  ["C307", ["Blue", "Orange", "Firoza Green", "Pink", "Silver", "M.BEIGH", "M.WHITE", "Mixed Color"]],
  ["C313", ["Blue", "Orange", "Firoza Green", "Pink", "Silver", "M.BEIGH", "M.WHITE", "Mixed Color"]],
  ["ST01", ["Blue", "Orange", "Firoza Green", "Pink", "Silver", "M.BEIGH", "M.WHITE", "Mixed Color"]],
  ["ST03", ["Blue", "Orange", "Firoza Green", "Pink", "Silver", "Mixed Color"]],
  ["R001", ["Blue", "Orange", "Mixed Color"]],
  ["POT01", ["Blue", "Orange", "Mixed Color"]],
  ["D014", ["Blue", "Orange", "Pink", "Silver", "Mixed Color"]],
  ["C014", ["Blue", "Orange", "Pink", "Mixed Color"]],
  ["C015", ["Blue", "Orange", "Green", "Pink", "Mixed Color"]],
  ["C016", ["Blue", "Orange", "Green", "Mixed Color"]],
  ["M015", ["Blue", "Orange", "Green", "Mixed Color"]],
  ["PO16", ["Blue", "Orange", "Green", "Pink", "Silver", "Mixed Color"]],
  ["PO18", ["Blue", "Orange", "Green", "Pink", "Silver", "Mixed Color"]],
  ["P020", ["Blue", "Orange", "Green", "Pink", "Mixed Color"]],
  ["P022", ["Blue", "Orange", "Green", "Pink", "Mixed Color"]],
  ["C017", ["Blue", "Orange", "Green", "Pink", "Silver", "Mixed Color"]],
  ["C019", ["Blue", "Orange", "Green", "Pink", "Silver", "Mixed Color"]],
  ["C020", ["Blue", "Orange", "Green", "Pink", "Silver", "Mixed Color"]],
  ["C022", ["Blue", "Orange", "Green", "Pink", "Silver", "Mixed Color"]],
  ["C024", ["Blue", "Orange", "Green", "Pink", "Silver", "Mixed Color"]],
  ["I016", ["Blue", "Orange", "Green", "Pink", "Silver", "Mixed Color"]],
  ["I017", ["Blue", "Orange", "Green", "Pink", "Mixed Color"]],
  ["K017", ["Blue", "Orange", "Green", "Mixed Color"]],
  ["K018", ["Blue", "Orange", "Green", "Mixed Color"]],
  ["K023", ["Blue", "Orange", "Green", "Mixed Color"]],
  ["M021", ["Blue", "Orange", "Green", "Pink", "Mixed Color"]],
  ["P007", ["Blue", "Orange", "Pink", "Mixed Color"]],
  ["B010", ["Blue", "Orange", "Pink", "Mixed Color"]],
  ["PL007", ["Blue", "Orange", "Mixed Color"]],
  ["BL010", ["Blue", "Orange", "Mixed Color"]],
  ["T211", ["Blue", "Orange", "Pink", "Mixed Color"]],
  ["L215", ["Blue", "Orange", "Firoza Green", "Pink", "Silver", "M.BEIGH", "M.WHITE", "Mixed Color"]],
  ["B220", ["Blue", "Orange", "Firoza Green", "Pink", "Silver", "M.BEIGH", "M.WHITE", "Mixed Color"]],
  ["V225", ["Blue", "Orange", "Firoza Green", "Pink", "Silver", "M.BEIGH", "M.WHITE", "Mixed Color"]],
  ["B235", ["Blue", "Orange", "Firoza Green", "Pink", "Silver", "M.BEIGH", "M.WHITE", "Mixed Color"]],
  ["A255", ["Blue", "Orange", "Firoza Green", "Pink", "Mixed Color"]],
  ["B223", ["Blue", "Orange", "Pink", "Mixed Color"]],
  ["S262", ["Blue", "Orange", "Firoza Green", "Mixed Color"]],
  ["S275", ["Blue", "Orange", "Mixed Color"]],
  ["SH275", ["Blue", "Orange", "Mixed Color"]],
  ["AS2110", ["Blue", "Orange", "Mixed Color"]],
  ["A2110", ["Blue", "Orange", "Mixed Color"]],
  ["G504", ["Blue", "Orange", "Firoza Green", "Pink", "Silver", "M.BEIGH", "M.WHITE", "Mixed Color"]],
  ["T507", ["Blue", "Orange", "Firoza Green", "Pink", "Silver", "Mixed Color"]],
  ["G509", ["Blue", "Orange", "Firoza Green", "Pink", "Silver", "M.BEIGH", "M.WHITE", "Mixed Color"]],
  ["G513", ["Blue", "Orange", "Firoza Green", "Pink", "Silver", "M.BEIGH", "M.WHITE", "Mixed Color"]],
  ["G518", ["Blue", "Orange", "Firoza Green", "Pink", "Silver", "M.BEIGH", "M.WHITE", "Mixed Color"]],
  ["G511", ["Blue", "Orange", "Firoza Green", "Pink", "Silver", "Mixed Color"]],
  ["R506", ["Blue", "Orange", "Firoza Green", "Pink", "Silver", "Mixed Color"]],
  ["BC700", ["Blue", "Orange", "Firoza Green", "Red", "Mixed Color"]],
  ["R103", ["Blue", "Orange", "Firoza Green", "Pink", "Silver", "M.BEIGH", "M.WHITE", "Marble B", "Mixed Color"]],
  ["R105", ["Blue", "Orange", "Firoza Green", "Pink", "Silver", "M.BEIGH", "M.WHITE", "Marble B", "Mixed Color"]],
  ["R107", ["Blue", "Orange", "Firoza Green", "Pink", "Silver", "M.BEIGH", "M.WHITE", "Marble B", "Mixed Color"]],
  ["R110", ["Blue", "Orange", "Firoza Green", "Pink", "Silver", "M.BEIGH", "M.WHITE", "Marble B", "Mixed Color"]],
  ["R113", ["Blue", "Orange", "Firoza Green", "Pink", "Silver", "M.BEIGH", "M.WHITE", "Marble B", "Mixed Color"]],
  ["R116", ["Blue", "Orange", "Firoza Green", "Pink", "Silver", "M.BEIGH", "M.WHITE", "Marble B", "Mixed Color"]],
  ["R120", ["Blue", "Orange", "Firoza Green", "Pink", "Silver", "M.BEIGH", "M.WHITE", "Marble B", "Mixed Color"]],
  ["R127", ["Blue", "Orange", "Firoza Green", "Pink", "Silver", "M.BEIGH", "M.WHITE", "Marble B", "Mixed Color"]],
  ["RL105", ["Blue", "Orange", "Firoza Green", "Pink", "Silver", "M.BEIGH", "M.WHITE", "Marble B", "Mixed Color"]],
  ["RL107", ["Blue", "Orange", "Firoza Green", "Pink", "Silver", "M.BEIGH", "M.WHITE", "Marble B", "Mixed Color"]],
  ["L105", ["Blue", "Orange", "Firoza Green", "Pink", "Silver", "M.BEIGH", "M.WHITE", "Marble B", "Mixed Color"]],
  ["L107", ["Blue", "Orange", "Firoza Green", "Pink", "Silver", "M.BEIGH", "M.WHITE", "Marble B", "Mixed Color"]],
  ["DS411", ["Blue", "Orange", "Firoza Green", "Pink", "Silver", "Mixed Color"]],
  ["DSF414", ["Blue", "Orange", "Firoza Green", "Pink", "Silver", "Mixed Color"]],
  ["DL10", ["Blue", "Orange", "Firoza Green", "Pink", "Silver", "Mixed Color"]],
  ["DL13", ["Blue", "Orange", "Firoza Green", "Pink", "Silver", "Mixed Color"]],
  ["DB11", ["Blue", "Orange", "Firoza Green", "Pink", "Silver", "Mixed Color"]],
  ["DB14", ["Blue", "Orange", "Firoza Green", "Pink", "Silver", "Black", "Red", "Yellow", "Mixed Color"]],
  ["PB07", ["Dark Blue", "Green", "Silver", "Black", "Red", "Yellow", "Mixed Color"]],
  ["PB012", ["Dark Blue", "Green", "Silver", "Black", "Red", "Yellow", "Mixed Color"]],
  ["PUK108", ["Dark Blue", "Green", "Silver", "Black", "Red", "Yellow", "Mixed Color"]],
  ["PB015", ["Dark Blue", "Green", "Silver", "Black", "Red", "Yellow", "Mixed Color"]],
  ["B440", ["Dark Blue", "Green", "Black", "Red", "Yellow"]],
  ["B460", ["Dark Blue", "Green", "Black", "Red", "Yellow"]],
  ["B480", ["Dark Blue", "Green", "Black", "Red", "Yellow"]],
  ["S40", ["Blue", "Dark Blue", "Green", "Black", "Red", "Yellow"]],
  ["S60", ["Blue", "Dark Blue", "Green", "Black", "Red", "Yellow"]],
  ["S80", ["Blue", "Dark Blue", "Green", "Black", "Red", "Yellow"]],
  ["L40", ["Blue", "Dark Blue", "Green", "Black", "Red", "Yellow"]],
  ["L60", ["Blue", "Dark Blue", "Green", "Black", "Red", "Yellow"]],
  ["L80", ["Blue", "Dark Blue", "Green", "Black", "Red", "Yellow"]],
  ["DSF441", ["Dark Blue", "Green", "Black", "Red", "Yellow"]],
  ["DSF461", ["Dark Blue", "Green", "Black", "Red", "Yellow"]],
  ["DSF481", ["Dark Blue", "Green", "Black", "Red", "Yellow"]],
  ["SW4M", ["Blue", "Orange", "Firoza Green", "Pink", "Silver", "M.BEIGH", "M.WHITE", "Mixed Color"]],
  ["SW5L", ["Blue", "Orange", "Firoza Green", "Pink", "Silver", "M.BEIGH", "M.WHITE", "Mixed Color"]],
  ["SW7B", ["Blue", "Orange", "Firoza Green", "Pink", "Silver", "M.BEIGH", "M.WHITE", "Mixed Color"]],
  ["KC015", ["Blue", "Orange", "Firoza Green", "Pink", "Silver", "M.BEIGH", "M.WHITE", "Mixed Color"]],
  ["KC018", ["Blue", "Orange", "Firoza Green", "Pink", "Mixed Color"]],
  ["KC022", ["Blue", "Orange", "Firoza Green", "Pink", "Mixed Color"]],
  ["B767", ["Blue", "Orange", "Mixed Color"]],
  ["MJ20", ["Blue", "Orange", "Pink", "Mixed Color"]],
  ["FBN500", ["Blue", "Ice Green", "Mixed Color"]],
  ["FSN536", ["Blue", "Ice Green", "Mixed Color"]],
  ["S535", ["Blue", "Ice Green", "Mixed Color"]],
  ["RT01", ["Blue", "Red", "Mixed Color"]],
  ["RT02", ["Blue", "Red", "Mixed Color"]],
  ["RT03", ["Blue", "Red", "Mixed Color"]],
  ["RT04", ["Blue", "Red", "Mixed Color"]],
  ["RT05", ["Blue", "M.BEIGH", "Red", "Mixed Color"]],
  ["G006", ["Red Ocean"]],
  ["G008", ["Red Ocean"]],
  ["G010", ["Red Ocean"]],
  ["G012", ["Red Ocean"]],
  ["G014", ["Red Ocean"]],
  ["G016", ["Red Ocean"]]
];

// lib/colour-review.ts
function colourReview(state) {
  const innerStandards = [], assemblyBoms = [], pendingOrders = [];
  for (const p of state.products) {
    if (p.innerStandard) try {
      validateInnerStandard(p.pack, p.colors, p.innerStandard);
    } catch {
      innerStandards.push({ code: p.code, unavailableColours: Object.keys(p.innerStandard.mix || {}).filter((c) => !p.colors.includes(c)) });
    }
    if (p.assemblyBom?.length) try {
      validateBom(state, p, p.assemblyBom);
    } catch (e) {
      assemblyBoms.push({ code: p.code, message: e instanceof Error ? e.message : "Review assembly BOM." });
    }
  }
  for (const o of state.orders) if (o.remaining > 0 && !state.products.find((p) => p.code === o.code)?.colors.includes(o.color) && !pendingOrders.some((x) => x.code === o.code && x.color === o.color)) pendingOrders.push({ code: o.code, color: o.color });
  return { innerStandards, assemblyBoms, pendingOrders };
}

// lib/colour-import.ts
function applyColourImport(state) {
  if (state.colourMappingImport?.id === colourImportId) return state;
  const codes = /* @__PURE__ */ new Set();
  for (const [code, colors2] of colourImportRows) {
    if (codes.has(code) || !colors2.length || new Set(colors2).size !== colors2.length || colors2.some((c) => !c || c.length >= 60) || state.products.filter((p) => p.code === code).length !== 1) throw Error("Invalid or missing colour import product: " + code);
    codes.add(code);
  }
  const next = structuredClone(state), m = next.manufacturing ??= emptyManufacturing();
  let options = 0, mixedAllowed = 0, newGlobalColours = 0, changedItems = 0, copiedFirozaRacks = 0, innerStandardConflicts = 0, bomConflicts = 0;
  for (const [code, colors2] of colourImportRows) {
    const p = next.products.find((p2) => p2.code === code);
    if (JSON.stringify(p.colors) !== JSON.stringify(colors2)) changedItems++;
    for (const c of colors2) if (!next.colors.includes(c)) {
      next.colors.push(c);
      newGlobalColours++;
    }
    const previousMin = Object.fromEntries(Object.entries(p.minByColorBdl || {}).filter(([c]) => !colors2.includes(c)));
    if (Object.keys(previousMin).length) p.retiredColorMinimums = { ...p.retiredColorMinimums || {}, ...previousMin };
    p.colors = [...colors2];
    p.verified = true;
    p.colorApplicabilityConfirmed = true;
    options += colors2.length;
    if (colors2.includes("Mixed Color")) mixedAllowed++;
    const original = m.locations.find((l) => l.sku === code && l.color === "Green");
    if (!colors2.includes("Green") && colors2.includes("Firoza Green") && original && !m.locations.some((l) => l.sku === code && l.color === "Firoza Green") && next.racks.includes(original.rack)) {
      saveManufacturing(next, { kind: "locations", record: { sku: code, color: "Firoza Green", rack: original.rack } });
      copiedFirozaRacks++;
    }
    if (p.innerStandard) try {
      validateInnerStandard(p.pack, p.colors, p.innerStandard);
    } catch {
      innerStandardConflicts++;
    }
    if (p.assemblyBom?.length) try {
      validateBom(next, p, p.assemblyBom);
    } catch {
      bomConflicts++;
    }
  }
  const obsolete = (code, color) => codes.has(code) && !next.products.find((p) => p.code === code)?.colors.includes(color);
  const marker = { id: colourImportId, items: codes.size, options, mixedAllowed, mixedDisabled: codes.size - mixedAllowed, newGlobalColours, changedItems, legacyRackMappings: m.locations.filter((l) => obsolete(l.sku, l.color)).length, copiedFirozaRacks, legacyStockLines: next.stock.filter((l) => l.pcs > 0 && obsolete(l.code, l.color)).length, legacyLooseLines: next.loose.filter((l) => l.pcs > 0 && obsolete(l.code, l.color)).length, legacyPendingOrders: next.orders.filter((l) => l.remaining > 0 && obsolete(l.code, l.color)).length, activePlanConflicts: (next.productionPlans || []).filter((pl) => ["Draft", "Released"].includes(pl.status) && (pl.rows.some((r) => obsolete(pl.code, r.color)) || pl.mixedBdl > 0 && obsolete(pl.code, "Mixed Color"))).length, innerStandardConflicts, bomConflicts };
  const { colourMappingImport: previous, ...rest } = next;
  return { colourMappingImport: marker, ...rest };
}
function recordColourReview(state) {
  if (!state.colourMappingImport || state.colourMappingImport.reviewDetails) return state;
  return { colourMappingImport: { ...state.colourMappingImport, reviewDetails: colourReview(state) }, ...Object.fromEntries(Object.entries(state).filter(([key]) => key !== "colourMappingImport")) };
}

// tests/tally-invoices-api.mts
var salt = randomBytes(32).toString("hex");
var password = "QA-" + randomBytes(16).toString("hex");
var hash = pbkdf2Sync(password, salt, 1e5, 32, "sha256").toString("hex");
var root = path.resolve("dist/server");
var moduleFiles = ["index.js", ...fs.readdirSync(root, { recursive: true, encoding: "utf8" }).filter((f) => f !== "index.js" && /\.(m?js)$/.test(f))];
var mf = new Miniflare({ modules: moduleFiles.map((f) => ({ type: "ESModule", path: path.join(root, f) })), modulesRoot: root, compatibilityDate: "2026-05-15", compatibilityFlags: ["nodejs_compat"], d1Databases: ["DB"], r2Buckets: ["BUCKET"], bindings: { ADMIN_INITIAL_PASSWORD_HASH: salt + ":" + hash } });
try {
  const db = await mf.getD1Database("DB"), files = fs.readdirSync("drizzle").filter((f) => f.endsWith(".sql")).sort();
  const migrate = async (f) => {
    for (const sql of fs.readFileSync("drizzle/" + f, "utf8").split("--> statement-breakpoint")) if (sql.trim()) await db.prepare(sql).run();
  };
  for (const f of files.filter((f2) => Number(f2.slice(0, 4)) < 11)) await migrate(f);
  const s = recordColourReview(applyColourImport(applyWeightImport(applyRackImport(initial())))), today = todayIndia();
  s.products.push({ code: "QA-123", name: "QA item", pack: 20, colors: ["Blue", "Pink"], dealerRate: 100, min: 0 });
  s.orders = [{ id: "blue", ref: "SO1", party: "QA Distributor", date: today, code: "QA-123", color: "Blue", pcs: 100, remaining: 40, packedAt: 20 }, { id: "pink", ref: "SO1", party: "QA Distributor", date: today, code: "QA-123", color: "Pink", pcs: 100, remaining: 60, packedAt: 20 }];
  s.dispatch = [{ id: "db", orderLineId: "blue", ref: "SO1", party: "QA Distributor", code: "QA-123", color: "Blue", pcs: 60, deliveryNote: "DN1" }, { id: "dp", orderLineId: "pink", ref: "SO1", party: "QA Distributor", code: "QA-123", color: "Pink", pcs: 40, deliveryNote: "DN1" }];
  s.stock = [{ code: "QA-123", color: "Blue", rack: "A-01", pcs: 500 }];
  await db.prepare("INSERT INTO operations_state VALUES(1,42,?)").bind(JSON.stringify(s)).run();
  const now = Date.now();
  await db.prepare("INSERT INTO distributors VALUES(?,?,?,?,?,?,?,?,?)").bind("EXISTING", "qa_existing", "QA Distributor", "0000000000", "Halol", salt, hash, "active", now).run();
  await db.prepare("INSERT INTO bizom_mapping VALUES(?,?,?,?)").bind("distributor", "source", "EXISTING", now).run();
  const protectedTables = ["operations_state", "distributors", "staff_accounts", "company_sales_records", "company_salesmen", "bizom_mapping", "tally_debtor_master", "tally_debtor_links"];
  const snapshot = async () => Object.fromEntries(await Promise.all(protectedTables.map(async (t) => [t, (await db.prepare("SELECT * FROM " + t + " ORDER BY rowid").all()).results])));
  const before = await snapshot();
  await migrate(files.find((f) => f.startsWith("0011_")));
  assert.deepEqual(await snapshot(), before);
  const base = "http://localhost", api = async (p, body, headers = {}, expected = 200) => {
    const r = await mf.dispatchFetch(base + p, { headers: { Origin: base, ...headers, ...body !== void 0 ? { "Content-Type": "application/json" } : {} }, ...body !== void 0 ? { method: "POST", body: JSON.stringify(body) } : {} });
    const d = await r.json();
    assert.equal(r.status, expected, JSON.stringify(d));
    return { d, cookie: r.headers.get("set-cookie")?.split(";")[0] || "" };
  };
  const report = "/api/tally-invoices", sync = "/api/tally-invoice-sync";
  await api(report, void 0, {}, 403);
  await api(sync, void 0, {}, 401);
  const cookie = (await api("/api/admin-auth", { action: "login", username: "sphomes_admin", password })).cookie;
  assert.ok(cookie);
  const admin = { Cookie: cookie };
  let overview = (await api(report, void 0, admin)).d;
  assert.equal(overview.hasSnapshots, false);
  assert.equal(overview.rows.length, 2);
  await api(report, { action: "invoice", quantity: 100 }, admin, 400);
  await api(report, { action: "configure", company: "SACHIN PLASTICS" }, { ...admin, Origin: "https://invalid.example" }, 403);
  const cfg = (await api(report, { action: "configure", company: "SACHIN PLASTICS" }, admin)).d;
  assert.match(cfg.token, /^[0-9a-f]{64}$/);
  const stored = await db.prepare("SELECT * FROM tally_invoice_connector").first();
  assert.notEqual(stored.token_hash, cfg.token);
  assert.match(stored.token_hash, /^[0-9a-f]{64}$/);
  const bearer = { Authorization: "Bearer " + cfg.token };
  await api(sync, void 0, { Authorization: "Bearer " + "0".repeat(64) }, 401);
  const plan = (await api(sync, void 0, bearer)).d;
  assert.equal(plan.company, "SACHIN PLASTICS");
  const batch = plan.windows[0], v = { guid: "QA-voucher", alterId: 1, number: "IV1", date: today, party: "QA Distributor", lines: [{ item: "QA-123", colour: "Blue", orderRef: "SO1", deliveryNote: "DN1", qtyText: "2 Box", quantity: 2, unit: "BOX" }, { item: "QA-123", colour: "Pink", orderRef: "SO1", deliveryNote: "DN1", qtyText: "1 Box", quantity: 1, unit: "BOX" }] };
  const payload = { company: plan.company, ...batch, complete: true, vouchers: [v] };
  await api(sync, { ...payload, company: "Wrong" }, bearer, 400);
  await api(sync, { ...payload, complete: false }, bearer, 400);
  await api(sync, payload, bearer);
  await api(sync, payload, bearer);
  overview = (await api(report, void 0, admin)).d;
  assert.equal(overview.hasSnapshots, true);
  assert.equal(overview.covered, 1);
  assert.deepEqual(overview.rows.map((r) => r.outstanding), [60, 80]);
  assert.equal(overview.totalUnmatched, 0);
  assert.ok(!JSON.stringify(overview).includes(cfg.token));
  assert.equal((await db.prepare("SELECT COUNT(*) AS n FROM tally_invoice_snapshots").first()).n, 1);
  await api(sync, { ...payload, vouchers: [v, v] }, bearer, 400);
  assert.deepEqual((await api(report, void 0, admin)).d.rows.map((r) => r.outstanding), [60, 80]);
  await api(sync, { ...payload, vouchers: [] }, bearer);
  assert.deepEqual((await api(report, void 0, admin)).d.rows.map((r) => r.outstanding), [100, 100]);
  const rotated = (await api(report, { action: "configure", company: plan.company }, admin)).d;
  assert.notEqual(rotated.token, cfg.token);
  await api(sync, payload, bearer, 401);
  await api(sync, payload, { Authorization: "Bearer " + rotated.token });
  await api(report, { action: "fetch" }, admin);
  assert.deepEqual(await snapshot(), before);
  console.log("Live-style API (local only): migration preserves all existing records; admin-only settings, bearer token, full snapshot retry, cancellation, invalid snapshots, rotation, SO1 3/4 BDL outstanding and unchanged business data passed.");
} finally {
  await mf.dispose();
}
