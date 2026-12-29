// tests/operations.test.ts
import assert from "node:assert/strict";

// lib/sales-order-number.ts
function allocateSalesOrderRef(state) {
  let last = Number.isSafeInteger(state.lastSalesOrderSerial) && state.lastSalesOrderSerial >= 0 ? state.lastSalesOrderSerial : 0;
  for (const row2 of [...state.orders, ...state.dispatch, ...state.logs.filter((l) => l.type === "Sales order" || l.type === "Dispatch")]) {
    const match = /^SO[.\- ]?(\d+)$/i.exec(String(row2.ref ?? "").trim());
    if (!match) continue;
    const number2 = Number(match[1]);
    if (Number.isSafeInteger(number2)) last = Math.max(last, number2);
  }
  if (last >= Number.MAX_SAFE_INTEGER) throw Error("Sales order serial limit reached. Contact Admin.");
  state.lastSalesOrderSerial = last + 1;
  return "SO" + String(state.lastSalesOrderSerial);
}

// lib/sku-stock-taking.ts
var SKU_STOCK_AREA = "__FINISHED_ALL_RACKS__";
function skuClosingRows(state, code) {
  const product = state.products.find((p) => p.code === code);
  if (!product) return [];
  if (!Number.isSafeInteger(product.pack) || product.pack <= 0) throw Error("This SKU needs a valid PCS per BDL before stock taking.");
  const stock = state.stock.filter((r) => r.code === code);
  const colors2 = [.../* @__PURE__ */ new Set([...product.colors, ...stock.filter((r) => r.pcs !== 0).map((r) => r.color)])];
  return colors2.map((color) => {
    const pcs = stock.filter((r) => r.color === color).reduce((sum, r) => sum + Number(r.pcs || 0), 0);
    if (!Number.isSafeInteger(pcs) || pcs < 0 || pcs > 1e9) throw Error("Review invalid system stock for " + color + " before counting.");
    return { id: JSON.stringify([code, color, SKU_STOCK_AREA]), code, name: product.name, color, location: SKU_STOCK_AREA, pack: product.pack, snapshotPcs: pcs, systemAtCount: pcs };
  });
}
function countInput(bdl, loosePcs, pack) {
  const blank = (v) => v === void 0 || v === null || String(v).trim() === "";
  if (blank(bdl) && blank(loosePcs)) return { pcs: null };
  if (blank(bdl) || blank(loosePcs)) return { pcs: null, error: "Enter both BDL and loose PCS; use 0 where none." };
  const valid = (v) => (typeof v === "string" || typeof v === "number") && /^\d+$/.test(String(v).trim()) && Number.isSafeInteger(Number(v)) && Number(v) <= 1e8;
  if (!valid(bdl) || !valid(loosePcs)) return { pcs: null, error: "Use non-negative whole numbers for BDL and loose PCS." };
  const pcs = Number(bdl) * pack + Number(loosePcs);
  if (!Number.isSafeInteger(pack) || pack <= 0 || !Number.isSafeInteger(pcs) || pcs > 1e9) return { pcs: null, error: "Physical quantity is too large." };
  return { pcs };
}

// lib/stock-taking-report.ts
function snapshot(state, code) {
  if (typeof code !== "string") throw Error("Select a valid SKU.");
  const rows2 = skuClosingRows(state, code);
  if (!rows2.length || rows2.length > 500) throw Error("Select a valid SKU with 1\u2013500 applicable colours.");
  return { rows: rows2, item: { code, name: rows2[0].name, pack: rows2[0].pack, capturedAt: (/* @__PURE__ */ new Date()).toISOString(), added: false } };
}
function stockReportActions(state, a, actor, parseDate) {
  const takes = state.stockTakes ??= [];
  if (!actor) throw Error("Enter counted by / staff name.");
  if (a.type === "stockTakeStart") {
    if (takes.some((t) => t.mode === "sku-report" && t.status === "Open")) throw Error("Continue the open stock report before starting another.");
    const date2 = parseDate(a.date), today = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata", year: "numeric", month: "2-digit", day: "2-digit" }).format(/* @__PURE__ */ new Date());
    if (date2 > today) throw Error("Physical count date cannot be in the future.");
    const captured = snapshot(state, a.code);
    takes.unshift({ id: crypto.randomUUID(), mode: "sku-report", date: date2, createdAt: (/* @__PURE__ */ new Date()).toISOString(), startedBy: actor, status: "Open", rows: captured.rows, skus: [captured.item] });
    return;
  }
  const report2 = takes.find((t) => t.id === a.takeId && t.mode === "sku-report");
  if (!report2 || report2.status !== "Open") throw Error("Open stock report not found.");
  const skus = report2.skus || [];
  if (a.type === "stockTakeAdd") {
    if (skus.some((s2) => s2.code === a.code)) throw Error("This SKU is already in the report. Use Edit.");
    if (skus.some((s2) => !s2.added)) throw Error("Add or cancel the current SKU before selecting another.");
    if (skus.length >= 100) throw Error("A report can contain up to 100 SKUs.");
    const captured = snapshot(state, a.code);
    if (report2.rows.length + captured.rows.length > 5e3) throw Error("Maximum 5,000 colour rows per report.");
    report2.skus = [...skus, captured.item];
    report2.rows.push(...captured.rows);
    return;
  }
  const item = skus.find((s2) => s2.code === a.code);
  if (a.type === "stockTakeSave") {
    if (!item || a.commitSku !== true) throw Error("Select a SKU and use Add SKU to report.");
    const rows2 = report2.rows.filter((r) => r.code === item.code);
    if (!Array.isArray(a.lines) || a.lines.length !== rows2.length) throw Error("Count every colour of this SKU, including explicit zeros.");
    const seen = /* @__PURE__ */ new Set(), now = (/* @__PURE__ */ new Date()).toISOString();
    const updates = a.lines.map((line) => {
      const row2 = rows2.find((r) => r.id === line.id);
      if (!row2 || seen.has(line.id)) throw Error("Invalid or duplicate SKU colour line.");
      seen.add(line.id);
      const input = countInput(line.bdl, line.loosePcs, row2.pack);
      if (input.pcs === null) throw Error(row2.color + ": " + (input.error || "Enter BDL and loose PCS, including zero."));
      return { row: row2, record: { bdl: Number(line.bdl), loosePcs: Number(line.loosePcs), systemAtCount: row2.snapshotPcs, countedAt: now, countedBy: actor } };
    });
    for (const { row: row2, record } of updates) Object.assign(row2, record);
    item.added = true;
    return;
  }
  if (a.type === "stockTakeRemove") {
    if (!item) throw Error("SKU not found in this report.");
    report2.skus = skus.filter((s2) => s2.code !== item.code);
    report2.rows = report2.rows.filter((r) => r.code !== item.code);
    if (!report2.skus.length) {
      report2.status = "Cancelled";
      report2.cancelledAt = (/* @__PURE__ */ new Date()).toISOString();
    }
    return;
  }
  if (a.type === "stockTakeFinish") {
    if (!skus.length || skus.some((s2) => !s2.added) || report2.rows.some((r) => r.bdl === void 0 || r.loosePcs === void 0)) throw Error("Add every selected SKU to the report before completing it.");
    report2.status = "Completed";
    report2.completedAt = (/* @__PURE__ */ new Date()).toISOString();
    return;
  }
  throw Error("This report supports adding SKUs, saving their counts, removing draft SKUs and completing the report only.");
}

// lib/stock-taking.ts
var LOOSE_AREA = "__UNPACKED__";
var key = (code, color, location) => JSON.stringify([code, color, location]);
var text = (x, max = 150) => String(x ?? "").trim().slice(0, max);
var integer = (x, label) => {
  if (x === "" || x === null || x === void 0 || !Number.isSafeInteger(Number(x)) || Number(x) < 0 || Number(x) > 1e8) throw Error("Enter valid whole " + label + ".");
  return Number(x);
};
var date = (v) => {
  const d = String(v ?? "").trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(d) || Number(d.slice(0, 4)) < 1 || !Number.isFinite(Date.parse(d)) || new Date(d).toISOString().slice(0, 10) !== d) throw Error("Select a valid date.");
  return d;
};
function systemStock(s2, code, color, location) {
  return (location === LOOSE_AREA ? s2.loose : s2.stock.filter((x) => x.rack === location)).filter((x) => x.code === code && x.color === color).reduce((n, x) => n + Number(x.pcs || 0), 0);
}
function expectedRows(s2) {
  const map = /* @__PURE__ */ new Map();
  for (const x of [...s2.stock.map((x2) => ({ ...x2, location: x2.rack })), ...s2.loose.map((x2) => ({ ...x2, location: LOOSE_AREA }))]) {
    const p = s2.products.find((p3) => p3.code === x.code);
    if (!p || !(x.pcs > 0)) continue;
    const id = key(x.code, x.color, x.location);
    const row2 = map.get(id) || { id, code: x.code, name: p.name, color: x.color, location: x.location, pack: p.pack, snapshotPcs: 0 };
    row2.snapshotPcs += x.pcs;
    map.set(id, row2);
  }
  return [...map.values()].sort((a, b) => a.location.localeCompare(b.location) || a.code.localeCompare(b.code) || a.color.localeCompare(b.color));
}
var physicalPcs = (r) => r.bdl === void 0 || r.loosePcs === void 0 ? null : r.bdl * r.pack + r.loosePcs;
var variance = (r) => {
  const p = physicalPcs(r);
  return p === null || r.systemAtCount === void 0 ? null : p - r.systemAtCount;
};
function stockTakeActions(s2, a) {
  const takes = s2.stockTakes ??= [];
  const actor = text(a.enteredBy || a.counter, 100);
  if (a.type === "stockTakeStart" && a.mode === "sku-report" || takes.some((t2) => t2.id === a.takeId && t2.mode === "sku-report")) return stockReportActions(s2, a, actor, date);
  if (a.type === "stockTakeStart") {
    if (a.mode === "sku-colour") {
      const code = text(a.code, 60), physicalDate = date(a.date), today = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata", year: "numeric", month: "2-digit", day: "2-digit" }).format(/* @__PURE__ */ new Date());
      if (!actor) throw Error("Enter counted by / staff name.");
      if (physicalDate > today) throw Error("Physical count date cannot be in the future.");
      if (takes.some((t2) => t2.mode === "sku-colour" && t2.code === code && t2.status === "Open")) throw Error("Continue the open count for this SKU before starting another.");
      const rows2 = skuClosingRows(s2, code);
      if (!rows2.length) throw Error("Select a valid SKU with applicable colours.");
      takes.unshift({ id: crypto.randomUUID(), mode: "sku-colour", code, date: physicalDate, createdAt: (/* @__PURE__ */ new Date()).toISOString(), startedBy: actor, status: "Open", rows: rows2 });
      return;
    }
    if (a.mode !== void 0) throw Error("Invalid stock count mode.");
    if (!actor) throw Error("Enter counted by / staff name.");
    if (takes.some((t2) => t2.status === "Open")) throw Error("Complete the open stock count before starting another.");
    takes.unshift({ id: crypto.randomUUID(), date: date(a.date), createdAt: (/* @__PURE__ */ new Date()).toISOString(), startedBy: actor, status: "Open", rows: expectedRows(s2) });
    return;
  }
  const t = takes.find((t2) => t2.id === a.takeId);
  if (!t || t.status !== "Open") throw Error("Open stock taking session not found.");
  if (t.mode === "sku-colour" && ["stockTakeAdd", "stockTakeSync"].includes(a.type)) throw Error("This count uses a fixed starting snapshot; its colour rows cannot be changed.");
  if (a.type === "stockTakeAdd") {
    const p = s2.products.find((p3) => p3.code === a.code);
    if (!p || !p.colors.includes(a.color) || !(a.location === LOOSE_AREA || s2.racks.includes(a.location))) throw Error("Select valid item, colour and rack / area.");
    const id = key(p.code, a.color, a.location);
    if (t.rows.some((r) => r.id === id)) throw Error("This item / colour / location is already in the count.");
    t.rows.push({ id, code: p.code, name: p.name, color: a.color, location: a.location, pack: p.pack, snapshotPcs: 0 });
    return;
  }
  if (a.type === "stockTakeSync") {
    for (const r of expectedRows(s2)) if (!t.rows.some((x) => x.id === r.id)) t.rows.push({ ...r, snapshotPcs: 0 });
    return;
  }
  if (a.type === "stockTakeSave") {
    if (!actor) throw Error("Enter counted by / staff name.");
    if (!Array.isArray(a.lines) || !a.lines.length || a.lines.length > 500) throw Error("Enter up to 500 count lines.");
    const seen = /* @__PURE__ */ new Set(), now = (/* @__PURE__ */ new Date()).toISOString();
    const updates = a.lines.map((x) => {
      const r = t.rows.find((r2) => r2.id === x.id);
      if (!r || seen.has(x.id)) throw Error("Invalid or duplicate count line.");
      seen.add(x.id);
      if (t.mode === "sku-colour") {
        const input = countInput(x.bdl, x.loosePcs, r.pack);
        if (input.pcs === null) throw Error(r.color + ": " + (input.error || "Enter both BDL and loose PCS, including explicit zero."));
      }
      const bdl = integer(x.bdl, "BDL"), loosePcs = integer(x.loosePcs, "loose PCS");
      if (r.location === LOOSE_AREA && bdl !== 0) throw Error("Unpacked production must be counted in PCS only.");
      if (!Number.isSafeInteger(bdl * r.pack + loosePcs) || bdl * r.pack + loosePcs > 1e9) throw Error("Count quantity too large.");
      const p = s2.products.find((p3) => p3.code === r.code);
      if (t.mode !== "sku-colour" && (!p || p.pack !== r.pack)) throw Error("Standard packing has changed. Ask Admin to review this stock count.");
      return { r, record: { bdl, loosePcs, systemAtCount: t.mode === "sku-colour" ? r.snapshotPcs : systemStock(s2, r.code, r.color, r.location), countedAt: now, countedBy: actor, remarks: text(x.remarks, 300) } };
    });
    if (t.mode === "sku-colour" && a.complete === true && t.rows.some((r) => !updates.some((u) => u.r.id === r.id) && physicalPcs(r) === null)) throw Error("Count every colour, including explicit zeros, before completing.");
    for (const { r, record } of updates) Object.assign(r, record);
    if (t.mode === "sku-colour" && a.complete === true) {
      t.status = "Completed";
      t.completedAt = now;
    }
    return;
  }
  if (a.type === "stockTakeFinish") {
    if (t.rows.some((r) => physicalPcs(r) === null)) throw Error("Count all rows, including explicit zero quantities, before completion.");
    if (t.mode !== "sku-colour" && expectedRows(s2).some((r) => !t.rows.some((x) => r.id === x.id))) throw Error("New system stock locations found. Add current stock rows before completing.");
    t.status = "Completed";
    t.completedAt = (/* @__PURE__ */ new Date()).toISOString();
    return;
  }
  throw Error("Unknown stock count action.");
}

// lib/attendance.ts
var statuses = ["Present", "Absent", "Half Day", "Leave", "Weekly Off"];
var txt = (v, max) => String(v ?? "").trim().slice(0, max);
function validDate(v) {
  const d = txt(v, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(d) || !Number.isFinite(Date.parse(d)) || (/* @__PURE__ */ new Date(d + "T00:00:00Z")).toISOString().slice(0, 10) !== d) throw Error("Enter valid attendance date.");
  return d;
}
function minutes(v) {
  if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(v)) throw Error("Use valid HH:MM time.");
  return Number(v.slice(0, 2)) * 60 + Number(v.slice(3));
}
function attendanceActions(s2, a) {
  const employees = s2.attendanceEmployees ??= [], records = s2.attendanceRecords ??= [];
  if (a.type === "attendanceEmployee") {
    const id = txt(a.id, 50).toUpperCase(), name = txt(a.name, 100), team = txt(a.team, 80);
    if (!/^[A-Z0-9][A-Z0-9._-]{0,49}$/.test(id) || !name) throw Error("Enter a valid employee ID and name.");
    const old2 = employees.find((x) => x.id === id);
    const emp = { id, name, team, active: a.active !== false };
    if (old2) Object.assign(old2, emp);
    else employees.push(emp);
    return;
  }
  if (a.type === "attendanceSave") {
    const date2 = validDate(a.date), enteredBy = txt(a.enteredBy || a.recorder, 100);
    if (!enteredBy) throw Error("Enter attendance recorder.");
    if (!Array.isArray(a.lines) || !a.lines.length || a.lines.length > 500) throw Error("Select at least one employee and attendance status.");
    const seen = /* @__PURE__ */ new Set(), updates = a.lines.map((r) => {
      const e = employees.find((x) => x.id === r.employeeId);
      if (!e || seen.has(e.id) || !e.active && !records.some((x) => x.employeeId === e.id && x.date === date2)) throw Error("Invalid or duplicate employee.");
      seen.add(e.id);
      if (!statuses.includes(r.status) || !["Day", "Night", "Other"].includes(r.shift)) throw Error("Select attendance status and shift.");
      let inTime = txt(r.inTime, 5), outTime = txt(r.outTime, 5), workedMinutes;
      if (["Present", "Half Day"].includes(r.status)) {
        if (inTime && outTime) {
          const start = minutes(inTime), end = minutes(outTime);
          workedMinutes = (end - start + 1440) % 1440;
          if (workedMinutes === 0) throw Error("In and out time cannot be identical.");
        } else if (inTime) minutes(inTime);
        else if (outTime) minutes(outTime);
      } else {
        inTime = "";
        outTime = "";
      }
      const old2 = records.find((x) => x.employeeId === e.id && x.date === date2);
      const record = { id: old2?.id || crypto.randomUUID(), employeeId: e.id, name: e.name, team: e.team, date: date2, shift: r.shift, status: r.status, inTime, outTime, workedMinutes, remarks: txt(r.remarks, 250), enteredBy, updatedAt: (/* @__PURE__ */ new Date()).toISOString() };
      return { old: old2, record };
    });
    for (const { old: old2, record } of updates) {
      if (old2) Object.assign(old2, record);
      else records.unshift(record);
    }
    return;
  }
  throw Error("Unknown attendance action.");
}

// lib/process-parameters.ts
var cell = (key3, choices) => ({ key: key3, choices });
var row = (label, ...cells) => ({ label, cells });
var block = (title, columns, rows2) => ({ title, columns, rows: rows2 });
var onoff = ["ON", "OFF"];
var single = (title, rows2) => block(title, ["Set value"], rows2);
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
var monitorFields = [{ key: "cycleCount", label: "Cycle count" }, { key: "fillTime", label: "Fill time (s)" }, { key: "refillTime", label: "Refill time (s)" }, { key: "iuForward", label: "IU forward time (s)" }, { key: "iuRetract", label: "IU retract time (s)" }, { key: "transfer", label: "Actual transfer position (mm)" }, { key: "cushion", label: "Cushion position (mm)" }];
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
function standardParameters(std) {
  return std?.parameters || {};
}
function equalParameter(a, b) {
  return typeof a === "number" ? Number(b) === a : String(a) === String(b);
}
function differences(standard2, actual) {
  return parameterList.filter((f) => has(standard2[f.key]) && has(actual[f.key]) && !equalParameter(standard2[f.key], actual[f.key]));
}
function captureRun(a, std) {
  const standard2 = standardParameters(std), actual = readParameters(a.processActual);
  const configured = Object.keys(standard2);
  const missing2 = configured.filter((k) => !has(actual[k]));
  const deviations = differences(standard2, actual);
  const reason = String(a.processReason ?? "").trim().slice(0, 500);
  if (missing2.length) throw Error("Record all " + configured.length + " configured process values. " + missing2.length + " missing.");
  if (a.processCaptureRequired && !["Day", "Night", "Other"].includes(a.shift)) throw Error("Select production shift.");
  if (a.processCaptureRequired && !Object.keys(actual).length && !reason) throw Error("Enter actual process settings, or explain why settings are unavailable.");
  if ((configured.length || a.processCaptureRequired && Object.keys(actual).length) && a.processVerified !== true) throw Error("Confirm that the entered setpoints were checked on the machine.");
  if (deviations.length && !reason) throw Error("Enter the reason for changed process parameters.");
  const monitor = {};
  for (const f of monitorFields) {
    const v = a.processMonitor?.[f.key];
    if (!has(v)) continue;
    const n = Number(v);
    if (!Number.isFinite(n) || n < 0 || n > 1e12 || f.key === "cycleCount" && !Number.isSafeInteger(n)) throw Error("Invalid " + f.label);
    monitor[f.key] = n;
  }
  return { processActual: actual, processMonitor: monitor, processVerified: a.processVerified === true, processReason: reason, processDeviationKeys: deviations.map((f) => f.key), processStatus: configured.length ? deviations.length ? "Changed" : "Matches standard" : Object.keys(actual).length ? "No detailed standard" : reason ? "Settings unavailable" : "Not recorded", shift: String(a.shift ?? "").trim().slice(0, 40), batchRef: String(a.batchRef ?? "").trim().slice(0, 100), actualMaterial: String(a.actualMaterial ?? "").trim().slice(0, 150) };
}

// lib/packing-report.ts
var whole = (v) => Number.isSafeInteger(Number(v)) && Number(v) > 0 ? Number(v) : 0;
function packingLogUnits(log, product) {
  const pcs = whole(log.pcs), snapshot2 = whole(log.packedAt) || whole(log.innerPacking?.pcsPerInner) * whole(log.innerPacking?.innersPerBdl), pack = snapshot2 || whole(product?.pack);
  if (log.unit === "BDL" && snapshot2 && pcs % snapshot2 === 0) return { pack, bdl: pcs / snapshot2, loose: 0, pcs, estimated: false };
  if (log.unit === "PCS") return { pack, bdl: 0, loose: pcs, pcs, estimated: false };
  return { pack, bdl: pack ? Math.floor(pcs / pack) : 0, loose: pack ? pcs % pack : pcs, pcs, estimated: !snapshot2 || !log.innerPacking };
}
function packingReport(state, from, to) {
  const byCode = new Map(state.products.map((p) => [p.code, p])), map = /* @__PURE__ */ new Map();
  const get = (code, color) => {
    const key3 = JSON.stringify([code, color]);
    let row2 = map.get(key3);
    if (!row2) {
      const p = byCode.get(code);
      row2 = { code, name: p?.name || code, color, pack: whole(p?.pack), packedBdl: 0, packedLoose: 0, packedPcs: 0, mixedUsed: 0, leftPcs: 0, estimated: false, sizes: [] };
      map.set(key3, row2);
    }
    return row2;
  };
  for (const l of state.logs) {
    if (l.type !== "Packing" || from && l.date < from || to && l.date > to) continue;
    const row2 = get(l.code, l.color), u = packingLogUnits(l, byCode.get(l.code));
    row2.packedBdl += u.bdl;
    row2.packedLoose += u.loose;
    row2.packedPcs += u.pcs;
    row2.estimated ||= u.estimated;
    if (u.pack && !row2.sizes.includes(u.pack)) row2.sizes.push(u.pack);
    if (Array.isArray(l.mix)) for (const c of l.mix) get(l.code, c.color).mixedUsed += whole(c.pcs);
  }
  for (const l of state.loose) if (whole(l.pcs)) get(l.code, l.color).leftPcs += whole(l.pcs);
  return [...map.values()].sort((a, b) => a.code.localeCompare(b.code) || a.color.localeCompare(b.color));
}
function reportTotals(rows2) {
  return rows2.reduce((a, r) => ({ packedBdl: a.packedBdl + r.packedBdl, mixedBdl: a.mixedBdl + (r.color === "Mixed Color" ? r.packedBdl : 0), singleBdl: a.singleBdl + (r.color !== "Mixed Color" ? r.packedBdl : 0), packedLoose: a.packedLoose + r.packedLoose, packedPcs: a.packedPcs + r.packedPcs, leftPcs: a.leftPcs + r.leftPcs }), { packedBdl: 0, mixedBdl: 0, singleBdl: 0, packedLoose: 0, packedPcs: 0, leftPcs: 0 });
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
function contractorSnapshot(state, p) {
  return { contractorName: state.packingContractor?.name || "Packing Contractor", stdWeightG: positiveValue(p.stdWeightG), ratePerKg: positiveValue(state.packingContractor?.ratePerKg) };
}
function contractorReport(state, month, includeLegacy = false) {
  const products2 = new Map(state.products.map((p) => [p.code, p]));
  const rows2 = state.logs.filter((l) => l.type === "Packing" && String(l.date).slice(0, 7) === month && (l.contractorPacking || includeLegacy)).map((l) => {
    const p = products2.get(l.code), snap = l.contractorPacking, units = packingLogUnits(l, p);
    const historicalWeight = positiveValue(snap?.stdWeightG), historicalRate = positiveValue(snap?.ratePerKg);
    const weightG = historicalWeight ?? positiveValue(p?.stdWeightG), rate2 = historicalRate ?? positiveValue(state.packingContractor?.ratePerKg);
    const kg = weightG === void 0 ? null : units.pcs * weightG / 1e3;
    const payable = kg === null || rate2 === void 0 ? null : kg * rate2;
    return { id: l.id, date: l.date, code: l.code, name: p?.name || l.code, color: l.color, contractor: snap?.contractorName || state.packingContractor?.name || "Packing Contractor", pcs: units.pcs, bdl: units.bdl, weightG, rate: rate2, kg, payable, legacy: !snap, estimated: !historicalWeight || !historicalRate };
  });
  const totals = rows2.reduce((t, r) => ({ pcs: t.pcs + r.pcs, bdl: t.bdl + r.bdl, kg: t.kg + (r.kg ?? 0), payable: t.payable + (r.payable ?? 0), missingWeight: t.missingWeight + (r.kg === null ? 1 : 0), missingRate: t.missingRate + (r.rate === void 0 ? 1 : 0), estimated: t.estimated + (r.estimated ? 1 : 0) }), { pcs: 0, bdl: 0, kg: 0, payable: 0, missingWeight: 0, missingRate: 0, estimated: 0 });
  return { rows: rows2, totals, legacyCount: state.logs.filter((l) => l.type === "Packing" && String(l.date).slice(0, 7) === month && !l.contractorPacking).length };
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
function innerStandard(p) {
  if (!p?.innerStandard) return null;
  try {
    return validateInnerStandard(p.pack, p.colors, p.innerStandard);
  } catch {
    return null;
  }
}
function fixedMix(std, bdl) {
  return Object.entries(std.mix).map(([color, pcs]) => ({ color, pcs: pcs * std.innersPerBdl * bdl }));
}
function fixedMixCapacity(std, balances) {
  return Math.min(...fixedMix(std, 1).map((r) => Math.floor((balances[r.color] || 0) / r.pcs)));
}
function batchInnerStandard(p, mix) {
  const std = innerStandard(p);
  if (!std) return null;
  try {
    return validateInnerStandard(p.pack, p.colors, { ...std, mix });
  } catch {
    return null;
  }
}
function canAdjustInner(std, balances) {
  const caps = Object.entries(balances).filter(([c]) => c !== "Mixed Color").map(([, v]) => Math.floor(v / std.innersPerBdl)).filter((v) => v > 0);
  return caps.length >= 2 && std.pcsPerInner >= 2 && caps.reduce((a, b) => a + b, 0) >= std.pcsPerInner;
}
function mixPackingUnit(p) {
  const std = innerStandard(p), multiplier = std?.innersPerBdl || 1;
  return { std, multiplier, capacity: std?.pcsPerInner || p.pack, label: std ? "Liner" : "BDL" };
}
function masterMixFromUnit(p, recipe2) {
  const { multiplier } = mixPackingUnit(p);
  return Object.fromEntries(Object.entries(recipe2).map(([c, v]) => [c, v * multiplier]));
}
function unitMixFromMaster(p, recipe2) {
  const { multiplier } = mixPackingUnit(p);
  return Object.fromEntries(Object.entries(recipe2).map(([c, v]) => [c, v / multiplier]));
}

// lib/stock-minimums.ts
var whole2 = (value) => {
  const n = Number(value);
  return Number.isSafeInteger(n) && n >= 0 ? n : 0;
};
function legacyMinimumBdl(pcs, pack) {
  return pack > 0 ? Math.ceil(whole2(pcs) / pack) : 0;
}
function colorMinimumBdl(p, color) {
  if (!p) return 0;
  return p.minByColorBdl !== void 0 ? whole2(p.minByColorBdl[color]) : legacyMinimumBdl(p.minByColor?.[color], p.pack);
}
function overallMinimumBdl(p) {
  return p ? p.minBdl === void 0 ? legacyMinimumBdl(p.min, p.pack) : whole2(p.minBdl) : 0;
}
function colorMinimum(p, color) {
  return p ? colorMinimumBdl(p, color) * p.pack : 0;
}
function overallMinimum(p) {
  return p ? overallMinimumBdl(p) * p.pack : 0;
}
function minimumText(pcs, pack) {
  return pcs > 0 && pack > 0 ? Math.ceil(pcs / pack).toLocaleString("en-IN") + " BDL (" + pcs.toLocaleString("en-IN") + " PCS)" : "Not set";
}
function minimumRows(s2) {
  const byCode = /* @__PURE__ */ new Map(), byColor = /* @__PURE__ */ new Map();
  for (const e of s2.stock) {
    const qty = Number(e.pcs) || 0, key3 = JSON.stringify([e.code, e.color]);
    byCode.set(e.code, (byCode.get(e.code) || 0) + qty);
    byColor.set(key3, (byColor.get(key3) || 0) + qty);
  }
  return s2.products.flatMap((p) => {
    const rows2 = p.colors.map((color) => {
      const min2 = colorMinimum(p, color), stock = byColor.get(JSON.stringify([p.code, color])) || 0;
      return { code: p.code, color, pack: p.pack, min: min2, stock, shortage: Math.max(0, min2 - stock) };
    });
    const min = overallMinimum(p);
    if (min > 0) {
      const stock = byCode.get(p.code) || 0;
      rows2.push({ code: p.code, color: "All colours", pack: p.pack, min, stock, shortage: Math.max(0, min - stock), overall: true });
    }
    return rows2;
  });
}

// lib/packing-planner.ts
var MIXED_COLOR = "Mixed Color";
function perBundleRecipe(p) {
  const std = innerStandard(p);
  return std ? Object.fromEntries(fixedMix(std, 1).map((r) => [r.color, r.pcs])) : null;
}
function validRecipe(pack, colors2, recipe2) {
  const nonzero = Object.entries(recipe2).filter(([, v]) => v !== 0);
  return nonzero.length >= 2 && nonzero.every(([c, v]) => c !== MIXED_COLOR && colors2.includes(c) && Number.isSafeInteger(v) && v > 0) && nonzero.reduce((n, [, v]) => n + v, 0) === pack;
}
function mixedCapacity(p, balances, recipe2) {
  return p.colors.includes(MIXED_COLOR) && validRecipe(p.pack, p.colors, recipe2) ? Math.min(...Object.entries(recipe2).filter(([, v]) => v > 0).map(([c, v]) => Math.floor((balances[c] || 0) / v))) : 0;
}
function packingDemand(state, p, color) {
  const finished = state.stock.filter((r) => r.code === p.code && r.color === color).reduce((n, r) => n + r.pcs, 0), pending = state.orders.filter((r) => r.code === p.code && r.color === color).reduce((n, r) => n + Math.max(0, r.remaining || 0), 0), minimum = colorMinimum(p, color);
  return { finished, pending, minimum, needed: Math.ceil(Math.max(0, pending + minimum - finished) / p.pack) };
}
function demandMixed(state, p, balances, recipe2) {
  const reserved = {};
  for (const c of p.colors) if (c !== MIXED_COLOR) {
    const single2 = packingDemand(state, p, c).needed;
    reserved[c] = Math.max(0, (balances[c] || 0) - single2 * p.pack);
  }
  const mixedNeed = Math.max(0, packingDemand(state, p, MIXED_COLOR).needed - Math.floor((balances[MIXED_COLOR] || 0) / p.pack));
  return Math.min(mixedNeed, mixedCapacity(p, reserved, recipe2));
}
function calculatePlan(p, balances, recipe2, mixedBdl, singles = {}) {
  const maxMixed = mixedCapacity(p, balances, recipe2);
  const mixed = Math.max(0, Math.min(maxMixed, Number.isSafeInteger(mixedBdl) ? mixedBdl : 0));
  const rows2 = p.colors.map((color) => {
    const available2 = balances[color] || 0, mixPcs = color === MIXED_COLOR ? 0 : (recipe2[color] || 0) * mixed;
    const max = Math.max(0, Math.floor((available2 - mixPcs) / p.pack));
    const desired = singles[color];
    const bdl = desired === void 0 ? max : Math.min(max, Math.max(0, Number.isSafeInteger(desired) ? desired : 0));
    return { color, available: available2, mixPcs, max, bdl, remaining: available2 - mixPcs - bdl * p.pack };
  });
  const singleBdl = rows2.filter((r) => r.color !== MIXED_COLOR).reduce((n, r) => n + r.bdl, 0), existingMixedBdl = rows2.find((r) => r.color === MIXED_COLOR)?.bdl || 0;
  return { maxMixed, mixed, rows: rows2, singleBdl, existingMixedBdl, totalBdl: mixed + singleBdl + existingMixedBdl, leftover: rows2.reduce((n, r) => n + r.remaining, 0) };
}

// lib/production-packing.ts
var clean = (r) => Object.fromEntries(Object.entries(r).filter(([, v]) => v > 0));
var sameRecipe = (a, b) => JSON.stringify(Object.entries(clean(a)).sort()) === JSON.stringify(Object.entries(clean(b)).sort());
function planPackingStatus(s2, plan2) {
  const packed = {}, used = {}, available2 = {};
  for (const l of s2.logs.filter((l2) => l2.type === "Packing" && l2.productionPackingPlanId === plan2.id)) {
    packed[l.color] = (packed[l.color] || 0) + l.pcs / plan2.pack;
    for (const r of l.mix || [{ color: l.color, pcs: l.pcs }]) used[r.color] = (used[r.color] || 0) + r.pcs;
  }
  for (const r of plan2.rows) available2[r.color] = Math.max(0, Math.min(r.assembled - (used[r.color] || 0), s2.loose.find((l) => l.code === plan2.code && l.color === r.color)?.pcs || 0));
  const revision = plan2.packingRevisions?.at(-1);
  const remain = (c, target) => Math.max(0, target - (packed[c] || 0) + (revision?.basePacked[c] || 0));
  const singles = Object.fromEntries(plan2.rows.map((r) => [r.color, revision ? remain(r.color, revision.singles[r.color] || 0) : Math.max(0, r.singleBdl - (packed[r.color] || 0))]));
  return { packed, used, available: available2, revision, singles, mixed: revision ? remain(MIXED_COLOR, revision.mixedBdl) : Math.max(0, plan2.mixedBdl - (packed[MIXED_COLOR] || 0)) };
}
function recipeAllowed(p, mix) {
  if (!p.colors.includes(MIXED_COLOR) || !validRecipe(p.pack, p.colors, mix)) return false;
  const std = innerStandard(p);
  return !std || !!batchInnerStandard(p, Object.fromEntries(Object.entries(mix).map(([c, v]) => [c, v / std.innersPerBdl])));
}
function savePackingRevision(s2, a) {
  const plan2 = s2.productionPlans?.find((p3) => p3.id === a.planId), p = s2.products.find((p3) => p3.code === plan2?.code);
  if (!plan2 || plan2.status === "Draft" || !p || p.pack !== plan2.pack) throw Error("Select released plan with matching master packing.");
  const status = planPackingStatus(s2, plan2), colors2 = p.colors.filter((c) => c !== MIXED_COLOR), reason = String(a.reason || "").trim(), mixed = Number(a.mixedBdl), singles = a.singles, mix = a.mix;
  if (!reason || reason.length > 250 || !Number.isSafeInteger(mixed) || mixed < 0 || !singles || !mix || [...Object.entries(mix), ...Object.entries(singles)].some(([c, v]) => !colors2.includes(c) || !Number.isSafeInteger(v) || v < 0)) throw Error("Enter valid quantities and adjustment reason.");
  if (mixed && !recipeAllowed(p, mix)) throw Error("Mixed recipe must match master PCS and fixed inner size.");
  const result = calculatePlan(p, status.available, mix, mixed, { ...Object.fromEntries(colors2.map((c) => [c, 0])), ...singles, [MIXED_COLOR]: 0 });
  if (result.mixed !== mixed || result.rows.some((r) => r.bdl !== (singles[r.color] || 0))) throw Error("Packing plan exceeds actual available PCS. Adjust quantities.");
  const revision = { id: crypto.randomUUID(), date: (/* @__PURE__ */ new Date()).toISOString(), reason, mix: clean(mix), mixedBdl: mixed, singles: clean(singles), basePacked: status.packed };
  (plan2.packingRevisions ??= []).push(revision);
}
function syncExtraProductionPacking(s2, plan2) {
  const p = s2.products.find((x) => x.code === plan2.code);
  if (!p || p.pack !== plan2.pack) return false;
  const st = planPackingStatus(s2, plan2), mix = st.revision?.mix || plan2.mix || {}, colors2 = p.colors.filter((c) => c !== MIXED_COLOR), mixed = st.mixed;
  const baseline = Object.fromEntries(colors2.map((c) => [c, st.singles[c] || 0]));
  const added = Object.fromEntries(colors2.map((c) => [c, Math.min(plan2.autoPackingPending?.[c] || 0, Math.floor(Math.max(0, (st.available[c] || 0) - mixed * (mix[c] || 0) - (baseline[c] || 0) * p.pack) / p.pack))]));
  const singles = Object.fromEntries(colors2.map((c) => [c, (baseline[c] || 0) + (added[c] || 0)]));
  if (!colors2.some((c) => added[c] > 0)) return false;
  try {
    const result = calculatePlan(p, st.available, mix, mixed, { ...singles, [MIXED_COLOR]: 0 });
    if (result.mixed !== mixed || result.rows.some((r) => r.color !== MIXED_COLOR && r.bdl !== (singles[r.color] || 0))) return false;
    savePackingRevision(s2, { planId: plan2.id, reason: "Extra actual production ready for packing", mixedBdl: mixed, singles, mix });
    for (const c of colors2) if (added[c] > 0) plan2.autoPackingPending[c] -= added[c];
    return true;
  } catch {
    return false;
  }
}
function validateLinkedPacking(s2, a, p, color, pcs, mix) {
  if (!a.productionPackingPlanId) return;
  const plan2 = s2.productionPlans?.find((p3) => p3.id === a.productionPackingPlanId);
  if (!plan2 || plan2.code !== p.code || plan2.pack !== p.pack || a.unit !== "BDL") throw Error("Invalid linked packing plan or master packing changed.");
  const st = planPackingStatus(s2, plan2);
  if (!st.revision || st.revision.id !== a.packingRevisionId) throw Error("Packing plan changed. Open current revision.");
  const bdl = pcs / p.pack;
  if (bdl > (color === MIXED_COLOR ? st.mixed : st.singles[color] || 0)) throw Error("Quantity exceeds remaining revised packing plan.");
  if (color === MIXED_COLOR && (!mix || !sameRecipe(st.revision.mix, Object.fromEntries(mix.map((r) => [r.color, r.pcs / bdl]))))) throw Error("Mixed colour ratio must match saved packing plan.");
  for (const r of mix || [{ color, pcs }]) if (r.pcs > (st.available[r.color] || 0)) throw Error("Insufficient plan-ready " + r.color + " PCS. Revise packing plan.");
}

// lib/manufacturing.ts
var emptyManufacturing = () => ({ machines: [], moulds: [], items: [], mappings: [], itemMoulds: [], mouldMachines: [], racks: [], locations: [], standards: [] });
var manufacturing = (s2) => s2.manufacturing || emptyManufacturing();
var str = (v) => String(v ?? "").trim();
var required = (v, label) => {
  const t = str(v);
  if (!t || t.length > 100) throw Error("Enter " + label);
  return t;
};
var number = (v, label, required2 = false, whole4 = false) => {
  if (v === "" || v == null) {
    if (required2) throw Error("Enter " + label);
    return void 0;
  }
  const n = Number(v);
  if (!Number.isFinite(n) || n < 0 || required2 && n <= 0 || whole4 && !Number.isSafeInteger(n) || n > 1e9) throw Error("Invalid " + label);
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
function legacyMoulds(s2, sku) {
  return [...new Set(manufacturing(s2).mappings.filter((x) => x.sku === sku && x.approved).map((x) => x.mouldId))];
}
function mouldForSku(s2, sku) {
  return manufacturing(s2).itemMoulds?.find((x) => x.sku === sku)?.mouldId || ((ids) => ids.length === 1 ? ids[0] : "")(legacyMoulds(s2, sku));
}
function machinesForMould(s2, mouldId) {
  const m2 = manufacturing(s2), saved = m2.mouldMachines?.find((x) => x.mouldId === mouldId);
  return saved ? { machineIds: saved.machineIds, preferredMachineId: saved.preferredMachineId || "" } : { machineIds: [...new Set(m2.mappings.filter((x) => x.mouldId === mouldId && x.approved).map((x) => x.machineId))], preferredMachineId: m2.mappings.find((x) => x.mouldId === mouldId && x.approved && x.preferred)?.machineId || "" };
}
function saveManufacturing(s2, a) {
  const m2 = s2.manufacturing ??= emptyManufacturing(), r = a.record || {}, kind = a.kind;
  let v;
  const sku = () => {
    const p = s2.products.find((p3) => p3.code === r.sku);
    if (!p) throw Error("Select item code.");
    return p;
  };
  const mapping2 = () => {
    const x = m2.mappings.find((x2) => x2.id === r.mappingId);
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
      v = { id, name: required(r.name, "mould name"), ...dimensions(r, mouldFields), ...fields(r, ["notes"]) };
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
      if (!s2.racks.includes(r.rack)) throw Error("Select an existing rack.");
      v = { id: r.rack, rack: r.rack, ...dimensions(r, rackFields), ...fields(r, ["godown", "notes"]) };
      break;
    }
    case "locations": {
      const p = sku();
      if (!p.colors.includes(r.color) || !s2.racks.includes(r.rack)) throw Error("Select valid colour and rack.");
      v = { id: idFor(p.code, r.color), sku: p.code, color: r.color, rack: r.rack };
      break;
    }
    case "itemMoulds": {
      const p = sku(), mouldId = str(r.mouldId);
      if (!m2.moulds.some((x) => x.id === mouldId)) throw Error("Select an existing mould.");
      const previous = mouldForSku(s2, p.code);
      if (previous && previous !== mouldId && r.replace !== true) throw Error("Confirm replacement of the existing item mould.");
      v = { id: p.code, sku: p.code, mouldId };
      break;
    }
    case "mouldMachines": {
      const mouldId = str(r.mouldId);
      if (!m2.moulds.some((x) => x.id === mouldId)) throw Error("Select an existing mould.");
      if (!Array.isArray(r.machineIds) || r.approved !== true) throw Error("Select machines and confirm technical approval.");
      const ids = r.machineIds;
      if (ids.length > m2.machines.length || new Set(ids).size !== ids.length || ids.some((x) => typeof x !== "string" || !m2.machines.some((machine) => machine.id === x))) throw Error("Select valid, unique machines.");
      const preferredMachineId = str(r.preferredMachineId);
      if (preferredMachineId && !ids.includes(preferredMachineId)) throw Error("Preferred machine must be in the approved list.");
      v = { id: mouldId, mouldId, machineIds: ids, preferredMachineId };
      break;
    }
    case "mappings": {
      const p = sku(), mouldId = str(r.mouldId), machineId = str(r.machineId);
      if (!m2.machines.some((x) => x.id === machineId) || !m2.moulds.some((x) => x.id === mouldId) || r.approved !== true) throw Error("Select machine and mould and confirm technical approval.");
      const existing = mouldForSku(s2, p.code);
      if (existing && existing !== mouldId) throw Error("Item already has a mould. Use Item \u2192 Mould to change it.");
      v = { id: idFor(p.code, machineId, mouldId), sku: p.code, machineId, mouldId, preferred: r.preferred === true, approved: true, notes: str(r.notes).slice(0, 300) };
      if (v.preferred) {
        for (const x of m2.mappings) if (x.sku === p.code) x.preferred = false;
      }
      m2.itemMoulds ??= [];
      if (!m2.itemMoulds.some((x) => x.sku === p.code)) m2.itemMoulds.push({ id: p.code, sku: p.code, mouldId });
      const current = m2.mouldMachines?.find((x) => x.mouldId === mouldId);
      const choices = machinesForMould(s2, mouldId);
      if (!choices.machineIds.includes(machineId)) choices.machineIds.push(machineId);
      if (v.preferred) choices.preferredMachineId = machineId;
      if (current) Object.assign(current, choices);
      else (m2.mouldMachines ??= []).push({ id: mouldId, mouldId, ...choices });
      break;
    }
    case "standards": {
      const x = mapping2();
      v = { id: x.id, mappingId: x.id, ...dimensions(r, processFields), ...fields(r, processNotes) };
      v.cycleSec = number(r.cycleSec, "cycle seconds", true);
      v.cavities = number(r.cavities, "cavities", true, true);
      const old3 = m2.standards.find((t) => t.id === x.id);
      v.parameters = readParameters(r.parameters ?? old3?.parameters);
      v.referenceSource = str(r.referenceSource ?? old3?.referenceSource).slice(0, 150);
      if (v.parameters.coolingSec !== void 0) v.coolingSec = v.parameters.coolingSec;
      if (v.parameters.holdingSec !== void 0) v.holdingSec = v.parameters.holdingSec;
      v.version = (Number(old3?.version) || 0) + 1;
      v.updatedAt = (/* @__PURE__ */ new Date()).toISOString();
      break;
    }
    default:
      throw Error("Unknown master.");
  }
  const records = m2[kind] ?? (m2[kind] = []), old2 = records.find((x) => x.id === v.id);
  if (old2) Object.assign(old2, v);
  else records.push(v);
}
function approvedMappings(s2, code) {
  const m2 = manufacturing(s2), mouldId = mouldForSku(s2, code);
  if (!mouldId) return [];
  const setting = machinesForMould(s2, mouldId);
  return setting.machineIds.filter((id) => m2.machines.some((x) => x.id === id)).map((machineId) => {
    const old2 = m2.mappings.find((x) => x.sku === code && x.machineId === machineId && x.mouldId === mouldId && x.approved);
    return { id: old2?.id || idFor(code, machineId, mouldId), sku: code, machineId, mouldId, preferred: machineId === setting.preferredMachineId, approved: true };
  }).sort((a, b) => Number(b.preferred) - Number(a.preferred));
}
function mappingLabel(s2, id) {
  const m2 = manufacturing(s2), x = m2.mappings.find((x2) => x2.id === id) || s2.products.flatMap((p) => approvedMappings(s2, p.code)).find((x2) => x2.id === id);
  return x ? x.machineId + " \xB7 " + x.mouldId + (x.preferred ? " (Preferred)" : "") : "Not assigned";
}
function planMachine(s2, product, id) {
  const choices = approvedMappings(s2, product.code);
  if (!choices.length && !id && !mouldForSku(s2, product.code) && !legacyMoulds(s2, product.code).length) return {};
  const x = choices.find((x2) => x2.id === id);
  if (!x) throw Error("Select an approved machine for this item's mould in Manufacturing Masters.");
  const standard2 = manufacturing(s2).standards.find((t) => t.mappingId === x.id);
  return { mappingId: x.id, machineId: x.machineId, mouldId: x.mouldId, processStandard: standard2 ? structuredClone(standard2) : void 0 };
}
function productionMetrics(s2, a, p, good) {
  const plan2 = s2.productionPlans?.find((x) => x.id === a.planId), options = approvedMappings(s2, p.code), id = plan2?.mappingId || a.mappingId;
  const choice = options.find((x) => x.id === id) || (plan2 && plan2.mappingId === id ? manufacturing(s2).mappings.find((x) => x.id === id && x.sku === p.code) : void 0) || (plan2 && plan2.mappingId === id && plan2.machineId && plan2.mouldId ? { id, machineId: plan2.machineId, mouldId: plan2.mouldId } : void 0);
  if ((options.length || id || mouldForSku(s2, p.code) || legacyMoulds(s2, p.code).length) && !choice) throw Error("Select approved machine / mould.");
  if (plan2?.mappingId && a.mappingId && a.mappingId !== plan2.mappingId) throw Error("Use machine and mould assigned to production plan.");
  const std = plan2?.processStandard || manufacturing(s2).standards.find((t) => t.mappingId === id);
  const reported = !(a.shiftMinutes === "" || a.shiftMinutes == null);
  const shift = number(a.shiftMinutes, "shift minutes", reported), down = number(a.downtimeMinutes, "downtime minutes") || 0, reject = number(a.rejectedPcs, "rejected PCS", false, true) || 0;
  if (down > 0 && !reported || reported && down >= shift) throw Error("Downtime must be less than shift minutes.");
  const productive = reported ? shift - down : void 0, expected = productive && std?.cycleSec && std?.cavities ? productive * 60 / std.cycleSec * std.cavities : void 0;
  return { ...captureRun(a, std), machine: choice?.machineId || str(a.machine), ...choice ? { mappingId: choice.id, mouldId: choice.mouldId } : {}, ...std ? { processStandard: structuredClone(std) } : {}, ...reported ? { shiftMinutes: shift, downtimeMinutes: down, productiveMinutes: productive } : {}, rejectedPcs: reject, ...expected ? { expectedPcs: expected, efficiency: good / expected * 100 } : {}, ...reported && productive ? { actualPcsHr: good * 60 / productive } : {}, actualCycleSec: number(a.actualCycleSec, "actual cycle seconds"), actualWeightG: number(a.actualWeightG, "actual weight g"), downtimeReason: str(a.downtimeReason).slice(0, 250) };
}
function mappedRack(s2, sku, color) {
  return manufacturing(s2).locations.find((x) => x.sku === sku && x.color === color)?.rack || "";
}
function bundleCapacity(s2, rack, sku) {
  const m2 = manufacturing(s2), r = m2.racks.find((x) => x.id === rack), i = m2.items.find((x) => x.sku === sku);
  if (!r || !i || ![r.length, r.width, r.height, i.bundleL, i.bundleW, i.bundleH].every((x) => Number(x) > 0)) return null;
  const dim = Math.max(Math.floor(r.length / i.bundleL) * Math.floor(r.width / i.bundleW), Math.floor(r.length / i.bundleW) * Math.floor(r.width / i.bundleL)) * Math.floor(r.height / i.bundleH);
  if (r.maxKg > 0 && !(i.grossBundleKg > 0)) return null;
  const weight = r.maxKg > 0 ? Math.floor(r.maxKg / i.grossBundleKg) : Infinity;
  return Math.min(dim, weight);
}
function projectedAllocations(s2, excludeId) {
  const rows2 = [], covered = /* @__PURE__ */ new Map();
  const add = (sku, color, bdl) => {
    if (bdl > 0) rows2.push({ sku, color, bdl, rack: mappedRack(s2, sku, color) });
  };
  for (const p of s2.productionPlans || []) {
    if (p.status === "Cancelled") continue;
    const st = planPackingStatus(s2, p);
    const active = p.status === "Draft" || p.status === "Released";
    const mixBdl = active ? Math.max(st.mixed, p.mixedBdl - (st.packed["Mixed Color"] || 0)) : st.mixed;
    const singles = Object.fromEntries(p.rows.map((r) => [r.color, active ? Math.max(st.singles[r.color] || 0, r.singleBdl - (st.packed[r.color] || 0)) : st.singles[r.color] || 0]));
    if (p.id !== excludeId) {
      for (const [c, v] of Object.entries(singles)) add(p.code, c, v);
      add(p.code, "Mixed Color", mixBdl);
    }
    const recipe2 = st.revision?.mix || p.mix;
    for (const r of p.rows) {
      const k = idFor(p.code, r.color), accounted = (singles[r.color] || 0) * p.pack + mixBdl * Math.max(recipe2[r.color] || 0, active ? p.mix[r.color] || 0 : 0);
      covered.set(k, (covered.get(k) || 0) + Math.min(accounted, Math.max(0, r.assembled - (st.used[r.color] || 0))));
    }
  }
  for (const l of s2.loose) {
    const p = s2.products.find((p3) => p3.code === l.code);
    if (p) add(l.code, l.color, Math.ceil(Math.max(0, l.pcs - (covered.get(idFor(l.code, l.color)) || 0)) / p.pack));
  }
  return rows2;
}
function rackCapacity(s2, rack, sku, excludePlanId) {
  const current = s2.stock.filter((l) => l.rack === rack && l.pcs > 0).map((l) => ({ sku: l.code, color: l.color, rack, bdl: Math.ceil(l.pcs / (s2.products.find((p) => p.code === l.code)?.pack || 1)) }));
  const pending = projectedAllocations(s2, excludePlanId).filter((a) => a.rack === rack), capacity = bundleCapacity(s2, rack, sku);
  const fraction = (rows2) => {
    let sum = 0;
    for (const x of rows2) {
      const c = bundleCapacity(s2, rack, x.sku);
      if (!c) return null;
      sum += x.bdl / c;
    }
    return sum;
  };
  const occupied = fraction(current), reserved = fraction(pending);
  const remaining = capacity === null || occupied === null || reserved === null ? null : Math.max(0, Math.floor(capacity * Math.max(0, 1 - occupied - reserved) + 1e-8));
  return { capacity, occupied, reserved, remaining, currentBdl: current.reduce((n, x) => n + x.bdl, 0), plannedBdl: pending.reduce((n, x) => n + x.bdl, 0) };
}
function planStorage(s2, plan2, excludePlanId) {
  const reqs = [...plan2.rows.filter((r) => r.singleBdl > 0).map((r) => ({ color: r.color, bdl: r.singleBdl })), ...plan2.mixedBdl ? [{ color: "Mixed Color", bdl: plan2.mixedBdl }] : []];
  const grouped2 = /* @__PURE__ */ new Map();
  for (const r of reqs) {
    const rack = mappedRack(s2, plan2.code, r.color), key3 = rack || "unmapped:" + r.color;
    const g = grouped2.get(key3) || { rack, colors: [], bdl: 0 };
    g.colors.push(r.color);
    g.bdl += r.bdl;
    grouped2.set(key3, g);
  }
  return [...grouped2.values()].map((g) => ({ ...g, ...g.rack ? rackCapacity(s2, g.rack, plan2.code, excludePlanId) : { capacity: null, occupied: null, reserved: null, remaining: null, currentBdl: 0, plannedBdl: 0 } }));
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

// lib/catalogue-colours.ts
var catalogueShades = ["Firoza Green", "Ice Green", "Baby Blue", "Dark Blue"];
function normaliseShade(colour) {
  const n = colour.trim().toLowerCase().replace(/[-_]+/g, " ").replace(/\s+/g, " ");
  if (/^(firoza|firozi|feroza|firoza green|firozi green|feroza green|firozagreen)$/.test(n)) return "firoza green";
  if (/^(ice|icegreen|ice green)$/.test(n)) return "ice green";
  if (/^(babyblue|baby blue)$/.test(n)) return "baby blue";
  if (/^(darkblue|dark blue)$/.test(n)) return "dark blue";
  return n;
}

// lib/pricing.ts
var dealerRates = {
  C310: 29,
  C307: 18,
  C313: 34,
  ST01: 18,
  ST03: 20,
  R001: 27,
  POT01: 41,
  D014: 118,
  C014: 95,
  C015: 91,
  C016: 113,
  M015: 109,
  PO16: 102,
  PO18: 154,
  P020: 195,
  P022: 243,
  C017: 134,
  C019: 172,
  C020: 222,
  C022: 288,
  C024: 408,
  I016: 150,
  I017: 163,
  K017: 116,
  K018: 152,
  K023: 249,
  M021: 284,
  P007: 34,
  B010: 57,
  PL007: 54,
  BL010: 86,
  T211: 82,
  L215: 154,
  B220: 218,
  V225: 261,
  B235: 318,
  A255: 494,
  B223: 238,
  S262: 499,
  S275: 574,
  SH275: 612,
  AS2110: 885,
  A2110: 966,
  G504: 136,
  T507: 159,
  G509: 254,
  G513: 386,
  G518: 367,
  G511: 358,
  R506: 254,
  BC700: 159,
  R103: 64,
  R105: 75,
  R107: 111,
  R110: 141,
  R113: 177,
  R116: 211,
  R120: 261,
  R127: 345,
  RL105: 102,
  RL107: 145,
  L105: 27,
  L107: 34,
  DS411: 143,
  DSF414: 181,
  DL10: 127,
  DL13: 163,
  DB11: 91,
  DB14: 122,
  PB07: 122,
  PB012: 177,
  PUK108: 195,
  PB015: 218,
  B440: 376,
  B460: 535,
  B480: 739,
  S40: 129,
  S60: 181,
  S80: 231,
  L40: 102,
  L60: 147,
  L80: 195,
  DSF441: 440,
  DSF461: 658,
  DSF481: 903,
  SW4M: 29,
  SW5L: 45,
  SW7B: 57,
  KC015: 118,
  KC018: 154,
  KC022: 249,
  B767: 136,
  MJ20: 218,
  FBN500: 204,
  FSN536: 344,
  S535: 373,
  RT01: 39,
  RT02: 59,
  RT03: 70,
  RT04: 100,
  RT05: 141,
  G006: 16,
  G008: 27,
  G010: 43,
  G012: 70,
  G014: 93,
  G016: 134
};
var GST_RATE = 18;
function priceLine(rate2, pcs) {
  if (!Number.isFinite(rate2) || rate2 <= 0 || !Number.isSafeInteger(pcs) || pcs < 0) throw Error("Valid dealer rate and quantity required");
  const grossPaise = Math.round(rate2 * 100) * pcs;
  if (!Number.isSafeInteger(grossPaise) || grossPaise > Number.MAX_SAFE_INTEGER / 100) throw Error("Order amount too large");
  const basicPaise = Math.round(grossPaise * 100 / 118);
  const taxPaise = grossPaise - basicPaise;
  return { rate: rate2, basicRate: rate2 / 1.18, gstRate: GST_RATE, basicPaise, taxPaise, grossPaise };
}

// lib/order-groups.ts
function orderKey(x) {
  if (x.orderId) return "order:" + x.orderId;
  if (x.requestId) return "request:" + JSON.stringify([x.submitter || "", x.requestId]);
  return "legacy:" + JSON.stringify([x.ref, x.party, x.date]);
}
function groupOrders(orders, stock) {
  const groups = /* @__PURE__ */ new Map();
  for (const o of orders) {
    const key3 = orderKey(o);
    const items = groups.get(key3) || [];
    items.push(o);
    groups.set(key3, items);
  }
  return [...groups].map(([key3, items]) => {
    const first = items[0], totalPcs = items.reduce((a, x) => a + x.pcs, 0), pendingPcs = items.reduce((a, x) => a + x.remaining, 0);
    const orderedBdl = items.reduce((a, x) => a + Math.floor(x.pcs / x.packedAt), 0), orderedLoose = items.reduce((a, x) => a + x.pcs % x.packedAt, 0);
    const pendingBdl = items.reduce((a, x) => a + Math.floor(x.remaining / x.packedAt), 0), pendingLoose = items.reduce((a, x) => a + x.remaining % x.packedAt, 0);
    const demand = /* @__PURE__ */ new Map(), onHand = /* @__PURE__ */ new Map();
    for (const x of items) {
      const k = JSON.stringify([x.code, x.color]);
      demand.set(k, (demand.get(k) || 0) + x.remaining);
    }
    for (const x of stock) {
      const k = JSON.stringify([x.code, x.color]);
      onHand.set(k, (onHand.get(k) || 0) + x.pcs);
    }
    const short = [...demand].some(([k, q]) => q > (onHand.get(k) || 0));
    const priced2 = items.every((x) => [x.basicPaise, x.taxPaise, x.grossPaise].every(Number.isSafeInteger));
    return {
      key: key3,
      ref: first.ref,
      party: first.party,
      date: first.date,
      contact: first.contact,
      city: first.city,
      address: first.address,
      gstin: first.gstin,
      remarks: first.remarks,
      source: first.source,
      items,
      totalPcs,
      pendingPcs,
      orderedBdl,
      orderedLoose,
      pendingBdl,
      pendingLoose,
      short,
      priced: priced2,
      basicPaise: items.reduce((a, x) => a + (x.basicPaise || 0), 0),
      taxPaise: items.reduce((a, x) => a + (x.taxPaise || 0), 0),
      grossPaise: items.reduce((a, x) => a + (x.grossPaise || 0), 0),
      status: pendingPcs === 0 ? "Completed" : pendingPcs < totalPcs ? "Part dispatched" : "Pending"
    };
  });
}

// lib/packing-materials.ts
var MATERIAL_TYPES = ["Plastic Liner", "Corrugated Box", "Plastic Raffia Bag", "Corrugated Sheet"];
var materialAllowed = (type, stage) => stage === "inner" ? ["Plastic Liner", "Corrugated Box"].includes(type) : stage === "master" ? ["Plastic Raffia Bag", "Corrugated Sheet", "Corrugated Box"].includes(type) : false;
function validateMaterial(raw2) {
  const str3 = (v) => String(v ?? "").trim();
  const code = str3(raw2.code).toUpperCase(), name = str3(raw2.name), type = str3(raw2.type), spec = str3(raw2.spec), size = str3(raw2.size), supplier = str3(raw2.supplier), weightG = Number(raw2.weightG || 0), onHand = raw2.onHand === "" || raw2.onHand == null ? null : Number(raw2.onHand);
  if (!/^[A-Z0-9][A-Z0-9_.-]{0,39}$/.test(code) || !name || name.length > 150 || !MATERIAL_TYPES.includes(type) || !size && !spec || size.length > 150 || spec.length > 250 || supplier.length > 150) throw Error("Enter valid material code, name, type and size/specification.");
  if (!Number.isFinite(weightG) || weightG < 0 || weightG > 1e5 || onHand !== null && (!Number.isSafeInteger(onHand) || onHand < 0 || onHand > 1e9)) throw Error("Enter valid weight and available stock in PCS.");
  return { code, name, type, spec, ...size ? { size } : {}, supplier, weightG, onHand };
}
function validateMaterialLines(product, materials, input) {
  if (!Array.isArray(input) || input.length > 50) throw Error("Enter up to 50 material lines.");
  const seen = /* @__PURE__ */ new Set();
  return input.map((l) => {
    const materialCode = String(l.materialCode || ""), stage = l.stage, qty = Number(l.qty), m2 = materials.find((x) => x.code === materialCode);
    if (!m2 || !materialAllowed(m2.type, stage) || !Number.isSafeInteger(qty) || qty < 1 || qty > 1e4) throw Error("Select valid material and whole quantity per inner/master.");
    if (stage === "inner" && !innerStandard(product)) throw Error("Set Inner Packing Standard before adding inner material.");
    const key3 = materialCode + "|" + stage;
    if (seen.has(key3)) throw Error("Same material appears twice at the same stage.");
    seen.add(key3);
    return { materialCode, stage, qty };
  });
}
function materialUsage(product, bdl, materials) {
  if (!Number.isSafeInteger(bdl) || bdl < 0 || bdl > 1e7) throw Error("Enter valid planned BDL.");
  const lines = validateMaterialLines(product, materials, product.materialLines || []), std = innerStandard(product);
  return lines.map((l) => {
    const m2 = materials.find((x) => x.code === l.materialCode);
    const pcs = l.qty * bdl * (l.stage === "inner" ? std.innersPerBdl : 1);
    return { ...m2, stage: l.stage, perPack: l.qty, pcs };
  });
}
function materialRequirements(products2, materials, plan2) {
  const map = /* @__PURE__ */ new Map(), missing2 = [];
  for (const p of products2) {
    const bdl = Number(plan2[p.code] || 0);
    if (!bdl) continue;
    if (!p.materialLines?.length) {
      missing2.push(p.code);
      continue;
    }
    for (const row2 of materialUsage(p, bdl, materials)) {
      const g = map.get(row2.code) || { material: materials.find((m2) => m2.code === row2.code), required: 0, products: /* @__PURE__ */ new Set() };
      g.required += row2.pcs;
      g.products.add(p.code);
      map.set(row2.code, g);
    }
  }
  return { missing: missing2, rows: [...map.values()].map((x) => ({ ...x.material, required: x.required, products: [...x.products], purchase: x.material.onHand === null ? null : Math.max(0, x.required - x.material.onHand), requiredKg: x.material.weightG ? x.required * x.material.weightG / 1e3 : null })).sort((a, b) => a.code.localeCompare(b.code)) };
}
function pendingMaterialPlan(s2) {
  const totals = {};
  for (const o of s2.orders) if (o.remaining > 0) totals[o.code] = (totals[o.code] || 0) + o.remaining;
  return Object.fromEntries(s2.products.filter((p) => totals[p.code] > 0).map((p) => [p.code, Math.ceil(totals[p.code] / p.pack)]));
}
var materialSize = (m2) => String(m2.size || m2.spec || "Not recorded");
var materialKey = (m2) => m2.code + "|" + m2.stage;
function packingMaterialUsage(product, pcs, materials, actual = {}) {
  const lines = validateMaterialLines(product, materials, product.materialLines || []);
  const complete = Number.isSafeInteger(pcs / product.pack) && pcs > 0;
  const standard2 = complete && lines.length ? materialUsage(product, pcs / product.pack, materials) : [];
  const keys = new Set(lines.map((l) => l.materialCode + "|" + l.stage));
  if (!actual || typeof actual !== "object" || Array.isArray(actual) || Object.keys(actual).some((k) => !keys.has(k))) throw Error("Invalid packing material usage.");
  return lines.map((l) => {
    const m2 = materials.find((m3) => m3.code === l.materialCode), key3 = l.materialCode + "|" + l.stage, raw2 = actual[key3], expected = standard2.find((r) => materialKey(r) === key3)?.pcs ?? null;
    const entered = raw2 !== void 0 && raw2 !== null && raw2 !== "";
    const count = entered ? Number(raw2) : expected;
    if (entered && (count === null || !Number.isSafeInteger(count) || count < 0 || count > 1e9)) throw Error("Material used quantity must be a non-negative whole number.");
    return { code: m2.code, name: m2.name, type: m2.type, size: materialSize(m2), spec: m2.spec, stage: l.stage, pcs: count, standardPcs: expected, basis: entered ? "Actual entry" : expected !== null ? "Standard" : "Not recorded" };
  });
}
function packingConsumptionReport(state, from, to, productCode = "", materialType = "") {
  const products2 = new Map(state.products.map((p) => [p.code, p.name])), logs = state.logs.filter((l) => l.type === "Packing" && (!from || l.date >= from) && (!to || l.date <= to) && (!productCode || l.code === productCode));
  const rows2 = logs.flatMap((l) => (Array.isArray(l.materialUsage) ? l.materialUsage : []).filter((m2) => !materialType || m2.type === materialType).map((m2) => ({ date: l.date, logId: l.id, productCode: l.code, productName: products2.get(l.code) || l.code, color: l.color, packedPcs: l.pcs, code: m2.code, name: m2.name, type: m2.type, size: materialSize(m2), spec: m2.spec, stage: m2.stage, pcs: m2.pcs === null || m2.pcs === void 0 ? null : Number(m2.pcs), standardPcs: m2.standardPcs ?? null, basis: m2.basis || "Standard (older entry)" })));
  const grouped2 = /* @__PURE__ */ new Map();
  for (const r of rows2) {
    const key3 = JSON.stringify([r.code, r.type, r.size, r.spec, r.stage]);
    const g = grouped2.get(key3) || { code: r.code, name: r.name, type: r.type, size: r.size, spec: r.spec, stage: r.stage, pcs: 0, unknown: 0, standard: 0, actual: 0, products: /* @__PURE__ */ new Set() };
    if (r.pcs === null) g.unknown++;
    else {
      g.pcs += r.pcs;
      if (r.basis === "Actual entry") g.actual += r.pcs;
      else g.standard += r.pcs;
    }
    g.products.add(r.productCode);
    grouped2.set(key3, g);
  }
  return { rows: rows2, summary: [...grouped2.values()].sort((a, b) => a.type.localeCompare(b.type) || a.code.localeCompare(b.code) || a.size.localeCompare(b.size)), missing: logs.filter((l) => !l.materialUsage?.length).length, unknown: rows2.filter((r) => r.pcs === null).length, entryCount: logs.length };
}

// lib/production-planning.ts
var str2 = (x) => String(x ?? "").trim();
var whole3 = (x, max = 1e8) => {
  const n = Number(x);
  if (!Number.isSafeInteger(n) || n < 0 || n > max) throw Error("Enter valid whole quantities.");
  return n;
};
var key2 = (r) => JSON.stringify([r.code, r.color]);
function componentAvailable(s2, code, color) {
  return s2.componentStock?.find((r) => r.code === code && r.color === color)?.pcs || 0;
}
function validateComponent(s2, a) {
  const code = str2(a.code).toUpperCase(), name = str2(a.name), colors2 = Array.isArray(a.colors) ? [...new Set(a.colors.map(str2))] : [];
  if (!/^[A-Z0-9][A-Z0-9_.-]{0,39}$/.test(code) || !name || name.length > 100 || !colors2.length || colors2.some((c) => c !== "Common" && (!s2.colors.includes(c) || c === "Mixed Color"))) throw Error("Enter component code, name and valid colours.");
  return { code, name, colors: colors2 };
}
function validateBom(s2, p, input) {
  if (!Array.isArray(input) || input.length > 50) throw Error("Enter up to 50 assembly components.");
  const seen = /* @__PURE__ */ new Set();
  return input.map((l) => {
    const c = s2.components?.find((c2) => c2.code === l.componentCode), qty = whole3(l.qty, 1e4), colorMode = l.colorMode, fixedColor = str2(l.fixedColor);
    if (!c || qty < 1 || !["same", "fixed"].includes(colorMode)) throw Error("Select valid component and PCS per finished item.");
    if (colorMode === "same" && p.colors.filter((x) => x !== "Mixed Color").some((x) => !c.colors.includes(x))) throw Error(c.code + " must support every individual body colour, or choose fixed colour.");
    if (colorMode === "fixed" && !c.colors.includes(fixedColor)) throw Error("Select component fixed colour.");
    const k = JSON.stringify([c.code, colorMode, colorMode === "fixed" ? fixedColor : ""]);
    if (seen.has(k)) throw Error("Duplicate assembly component rule.");
    seen.add(k);
    return { componentCode: c.code, qty, colorMode, ...colorMode === "fixed" ? { fixedColor } : {} };
  });
}
function requirementsFor(bom, rows2) {
  const result = /* @__PURE__ */ new Map();
  for (const row2 of rows2) for (const b of bom) {
    const r = { code: b.componentCode, color: b.colorMode === "same" ? row2.color : b.fixedColor, pcs: row2.target * b.qty };
    if (!Number.isSafeInteger(r.pcs) || r.pcs > 1e12) throw Error("Component requirement too large.");
    const k = key2(r), old2 = result.get(k);
    if (old2) old2.pcs += r.pcs;
    else result.set(k, r);
  }
  return [...result.values()];
}
function buildPlan(s2, a) {
  const p = s2.products.find((p3) => p3.code === a.code);
  if (!p) throw Error("Select valid item.");
  const date2 = str2(a.date);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date2) || Number.isNaN(Date.parse(date2))) throw Error("Select plan date.");
  const colors2 = p.colors.filter((c) => c !== "Mixed Color"), mixedBdl = whole3(a.mixedBdl || 0, 1e6), singles = a.singles || {}, inputMix = a.mix || {};
  if (!singles || typeof singles !== "object" || Array.isArray(singles) || Object.keys(singles).some((c) => !colors2.includes(c))) throw Error("Invalid single colour quantities.");
  const std = innerStandard(p);
  if (mixedBdl && !p.colors.includes("Mixed Color")) throw Error("Mixed Color is not applicable to this item.");
  if (mixedBdl && p.innerStandard && !std) throw Error("Review the inner packing colour recipe before planning mixed bundles.");
  let mix = {};
  if (mixedBdl) {
    if (std) mix = Object.fromEntries(fixedMix(std, 1).map((r) => [r.color, r.pcs]));
    else {
      if (typeof inputMix !== "object" || Array.isArray(inputMix) || Object.keys(inputMix).some((c) => !colors2.includes(c))) throw Error("Select valid mixed colours.");
      mix = Object.fromEntries(Object.entries(inputMix).map(([c, v]) => [c, whole3(v, p.pack)]).filter(([, v]) => Number(v) > 0));
      if (Object.keys(mix).length < 2 || Object.values(mix).reduce((n, v) => n + v, 0) !== p.pack) throw Error("Mixed PCS/BDL must equal " + p.pack + " and include at least 2 colours.");
    }
  }
  const rows2 = colors2.map((color) => {
    const singleBdl = whole3(singles[color] || 0, 1e6), mixedPcs = mixedBdl * (mix[color] || 0), target = singleBdl * p.pack + mixedPcs;
    return { color, singleBdl, mixedPcs, target, produced: 0, assembled: 0 };
  }).filter((r) => r.target > 0);
  if (!rows2.length || rows2.some((r) => !Number.isSafeInteger(r.target) || r.target > 1e8)) throw Error("Enter positive BDL targets within quantity limits.");
  const bom = validateBom(s2, p, p.assemblyBom || []), remarks = str2(a.remarks);
  if (remarks.length > 500) throw Error("Remarks too long.");
  return { date: date2, code: p.code, name: p.name, pack: p.pack, mixedBdl, mix, rows: rows2, bom, requirements: requirementsFor(bom, rows2), remarks, ...planMachine(s2, p, a.mappingId) };
}
function activePlans(s2, code) {
  return (s2.productionPlans || []).filter((p) => p.code === code && ["Draft", "Released"].includes(p.status));
}
function stockChange(s2, rows2, sign) {
  for (const r of rows2) {
    const old2 = s2.componentStock.find((x) => key2(x) === key2(r));
    if (old2) old2.pcs += r.pcs * sign;
    else s2.componentStock.push({ ...r, pcs: r.pcs * sign });
  }
}
function planReadiness(s2, p) {
  return p.requirements.map((r) => {
    const available2 = componentAvailable(s2, r.code, r.color), reserved = p.reserved.find((x) => key2(x) === key2(r))?.pcs || 0;
    return { ...r, available: available2, reserved, short: p.status === "Draft" ? Math.max(0, r.pcs - available2) : 0 };
  });
}
function getPlan(s2, id) {
  const p = s2.productionPlans.find((p3) => p3.id === id);
  if (!p) throw Error("Production plan not found.");
  return p;
}
function releasePlan(s2, id) {
  const p = getPlan(s2, id);
  if (p.status !== "Draft") throw Error("Only draft plans can be released.");
  const product = s2.products.find((x) => x.code === p.code);
  if (!product || p.rows.some((r) => !product.colors.includes(r.color)) || p.mixedBdl > 0 && !product.colors.includes("Mixed Color")) throw Error("Review the draft: item colour applicability has changed.");
  const short = planReadiness(s2, p).filter((r) => r.short);
  if (short.length) throw Error("Assembly items short: " + short.map((r) => r.code + " " + r.color + " " + r.short + " PCS").join(", "));
  stockChange(s2, p.requirements, -1);
  p.reserved = structuredClone(p.requirements);
  p.status = "Released";
}
function cancelPlan(s2, id) {
  const p = getPlan(s2, id);
  if (!["Draft", "Released"].includes(p.status)) throw Error("Plan is not active.");
  if (p.rows.some((r) => r.produced > r.assembled)) throw Error("Complete pending assembly before cancelling remaining plan.");
  stockChange(s2, p.reserved, 1);
  p.reserved = [];
  p.status = "Cancelled";
}
function done(p) {
  if (p.rows.every((r) => r.produced >= r.target && r.assembled >= r.produced)) p.status = "Completed";
}
function queueExtraPacking(p, row2, previous) {
  const before = Math.floor(Math.max(0, previous - row2.target) / p.pack), after = Math.floor(Math.max(0, row2.assembled - row2.target) / p.pack);
  if (after > before) (p.autoPackingPending ??= {})[row2.color] = (p.autoPackingPending?.[row2.color] || 0) + after - before;
}
function reserveExtra(s2, p, color, pcs) {
  if (!p.bom.length) return;
  const extra = requirementsFor(p.bom, [{ color, target: pcs }]), short = extra.filter((r) => componentAvailable(s2, r.code, r.color) < r.pcs);
  if (short.length) throw Error("Assembly parts short for actual production: " + short.map((r) => r.code + " " + r.color + " " + (r.pcs - componentAvailable(s2, r.code, r.color)) + " PCS").join(", "));
  stockChange(s2, extra, -1);
  for (const r of extra) for (const list of [p.requirements, p.reserved]) {
    const old2 = list.find((x) => key2(x) === key2(r));
    if (old2) old2.pcs += r.pcs;
    else list.push({ ...r });
  }
}
function planProduction(s2, a, product, color, pcs) {
  if (!a.planId) {
    const bom = validateBom(s2, product, product.assemblyBom || []);
    if (!bom.length) return { plan: void 0, ready: true };
    const p3 = { id: crypto.randomUUID(), date: String(a.date || (/* @__PURE__ */ new Date()).toISOString().slice(0, 10)), code: product.code, name: product.name, pack: product.pack, mixedBdl: 0, mix: {}, rows: [{ color, singleBdl: 0, mixedPcs: 0, target: 0, produced: 0, assembled: 0 }], bom, requirements: [], reserved: [], status: "Released", remarks: "Automatic assembly record for plan-free production", ...a.mappingId ? { mappingId: String(a.mappingId) } : {} };
    reserveExtra(s2, p3, color, pcs);
    p3.rows[0].produced = pcs;
    s2.productionPlans.unshift(p3);
    return { plan: p3, ready: false };
  }
  const p = getPlan(s2, a.planId);
  if (!["Released", "Completed"].includes(p.status) || p.code !== product.code) throw Error("Select a released or completed plan for this item.");
  if (p.pack !== product.pack || !product.colors.includes(color)) throw Error("Review current product colour and packing before recording production.");
  if (!Number.isSafeInteger(pcs) || pcs < 1 || pcs > 1e8 || p.rows.some((r) => r.color === color && r.produced + pcs > 1e8)) throw Error("Actual production quantity is too large.");
  const row2 = p.rows.find((r) => r.color === color), extra = Math.max(0, pcs - Math.max(0, (row2?.target || 0) - (row2?.produced || 0)));
  reserveExtra(s2, p, color, extra);
  const target = row2 || { color, singleBdl: 0, mixedPcs: 0, target: 0, produced: 0, assembled: 0 };
  if (!row2) p.rows.push(target);
  target.produced += pcs;
  if (!p.bom.length) {
    const previous = target.assembled;
    target.assembled += pcs;
    queueExtraPacking(p, target, previous);
  }
  p.status = "Released";
  done(p);
  return { plan: p, ready: !p.bom.length };
}
function completeAssembly(s2, a) {
  const p = getPlan(s2, a.planId), color = str2(a.color), pcs = whole3(a.qty);
  if (p.status !== "Released" || !p.bom.length || pcs < 1) throw Error("Select released assembly plan and valid quantity.");
  const row2 = p.rows.find((r) => r.color === color);
  if (!row2 || pcs > row2.produced - row2.assembled) throw Error("Assembly quantity exceeds unassembled main body stock.");
  const use = requirementsFor(p.bom, [{ color, target: pcs }]);
  if (use.some((r) => (p.reserved.find((x) => key2(x) === key2(r))?.pcs || 0) < r.pcs)) throw Error("Reserved parts insufficient.");
  for (const r of use) p.reserved.find((x) => key2(x) === key2(r)).pcs -= r.pcs;
  const previous = row2.assembled;
  row2.assembled += pcs;
  queueExtraPacking(p, row2, previous);
  done(p);
  return { plan: p, color, pcs, used: use };
}
function recordComponent(s2, a) {
  const c = s2.components.find((c2) => c2.code === a.code), color = str2(a.color), pcs = whole3(a.qty), kind = str2(a.kind);
  if (!c || !c.colors.includes(color) || pcs < 1 || !["Production", "Opening Stock"].includes(kind)) throw Error("Select component, colour, quantity and entry type.");
  if (kind === "Production" && (!str2(a.operator) || !str2(a.machine))) throw Error("Enter component operator and machine.");
  stockChange(s2, [{ code: c.code, color, pcs }], 1);
  return { code: c.code, color, pcs, kind };
}

// lib/dispatch-plans.ts
var orderItems = (state, key3) => state.orders.filter((o) => orderKey(o) === key3);
function orderSignature(state, key3) {
  return JSON.stringify(orderItems(state, key3).map((o) => [o.id, o.code, o.color, o.pcs, o.remaining, o.packedAt]).sort((a, b) => String(a[0]).localeCompare(String(b[0]))));
}
function dispatchText(value, max, label) {
  if (typeof value !== "string" && value !== void 0) throw Error("Invalid " + label + ".");
  const text2 = String(value ?? "").trim();
  if (text2.length > max) throw Error(label + " is too long.");
  return text2;
}
function dispatchDate(value) {
  const d = String(value ?? "");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(d) || Number(d.slice(0, 4)) < 1 || !Number.isFinite(Date.parse(d)) || new Date(d).toISOString().slice(0, 10) !== d) throw Error("Choose a valid date.");
  return d;
}
function parseDispatchLines(state, raw2) {
  if (!Array.isArray(raw2) || !raw2.length || raw2.length > 100) throw Error("Add 1\u2013100 SKU/colour lines to the dispatch plan.");
  const seen = /* @__PURE__ */ new Set();
  return raw2.map((input) => {
    if (!input || typeof input !== "object") throw Error("Invalid dispatch line.");
    const p = state.products.find((p3) => p3.code === input.code), color = String(input.color || ""), unit = input.unit;
    if (!p || !p.colors.includes(color)) throw Error("Select an applicable SKU and colour.");
    if (unit !== "BDL") throw Error("Dispatch plans accept whole BDL only. Adjust any partial PCS first.");
    if (!["string", "number"].includes(typeof input.qty) || !/^\d+$/.test(String(input.qty)) || !Number.isSafeInteger(Number(input.qty)) || Number(input.qty) <= 0) throw Error("Dispatch quantities must be positive whole numbers.");
    const pcs = Number(input.qty) * p.pack;
    if (!Number.isSafeInteger(pcs) || pcs > 1e9 || !Number.isSafeInteger(p.pack) || p.pack < 1) throw Error("Dispatch quantity is too large or packing is invalid.");
    const rack = String(input.rack || "");
    if (rack && !state.racks.includes(rack)) throw Error("Select a valid rack or automatic allocation.");
    const key3 = JSON.stringify([p.code, color]);
    if (seen.has(key3)) throw Error("Each SKU and colour must appear only once. Edit its existing quantity.");
    seen.add(key3);
    return { id: crypto.randomUUID(), code: p.code, color, pcs, pack: p.pack, rack };
  });
}
function dispatchReadiness(state, plan2) {
  const items = orderItems(state, plan2.orderKey), changed2 = plan2.status === "Approved" && plan2.orderSignature !== orderSignature(state, plan2.orderKey);
  const lines = plan2.lines.map((line) => {
    const product = state.products.find((p) => p.code === line.code), available2 = state.stock.filter((s2) => s2.code === line.code && s2.color === line.color && (!line.rack || s2.rack === line.rack)).reduce((n, s2) => n + Math.max(0, s2.pcs), 0), pending = items.filter((o) => o.code === line.code && o.color === line.color).reduce((n, o) => n + o.remaining, 0);
    const partial = !Number.isSafeInteger(line.pack) || line.pack < 1 || line.pcs % line.pack !== 0;
    return { ...line, available: available2, pending, short: Math.max(0, line.pcs - available2), extra: Math.max(0, line.pcs - pending), partial, invalid: partial || !product || !product.colors.includes(line.color) || product.pack !== line.pack || !!line.rack && !state.racks.includes(line.rack) };
  });
  return { lines, changed: changed2, ready: !changed2 && lines.length > 0 && lines.every((l) => !l.short && !l.invalid), originalPending: items.reduce((n, o) => n + o.remaining, 0) };
}

// lib/dispatch-plan-actions.ts
var actorOf = (a) => {
  const actor = a.erpActor;
  if (!actor || typeof actor.name !== "string" || !["Admin", "Dispatch"].includes(actor.role)) throw Error("Authenticated dispatch access is required.");
  return actor;
};
function audit(plan2, event, actor, reason) {
  const at = (/* @__PURE__ */ new Date()).toISOString();
  plan2.updatedAt = at;
  plan2.history.push({ at, actor: actor.name, role: actor.role, event, version: plan2.version, status: plan2.status, notes: plan2.notes, lines: structuredClone(plan2.lines), date: plan2.date, vehicle: plan2.vehicle, deliveryNote: plan2.deliveryNote, ...reason ? { reason } : {} });
}
function validateCurrent(state, p) {
  if (!orderItems(state, p.orderKey).length) throw Error("Linked sales order no longer exists.");
  const lines = dispatchReadiness(state, p).lines;
  if (lines.some((l) => l.partial)) throw Error("Saved plan contains partial PCS. Edit it to whole BDL and resubmit for approval.");
  if (lines.some((l) => l.invalid)) throw Error("Product, colour, pack size or rack changed. Edit and resubmit this plan.");
}
function dispatchPlanAction(state, a) {
  const actor = actorOf(a), plans = state.dispatchPlans ??= [], old2 = plans.find((p) => p.id === a.planId);
  if (a.type === "saveDispatchPlan") {
    if (a.planId && !old2) throw Error("Dispatch plan not found.");
    if (old2 && (!["Draft", "Submitted", "Approved", "Rejected"].includes(old2.status) || a.expectedVersion !== old2.version)) throw Error("Plan changed or is locked. Reload before editing.");
    const key3 = old2?.orderKey || dispatchText(a.orderKey, 1e3, "sales order reference"), items2 = orderItems(state, key3);
    if (!items2.length) throw Error("Select a sales order reference.");
    if (plans.some((p3) => p3.id !== old2?.id && p3.orderKey === key3 && !["Dispatched", "Cancelled"].includes(p3.status))) throw Error("An active dispatch plan already exists for this order. Open it to edit.");
    const lines = parseDispatchLines(state, a.lines), date3 = dispatchDate(a.date), notes = dispatchText(a.notes, 2e3, "Dispatch notes"), vehicle = dispatchText(a.vehicle, 100, "Vehicle"), deliveryNote2 = dispatchText(a.deliveryNote, 100, "Delivery reference"), now = (/* @__PURE__ */ new Date()).toISOString();
    const id = old2?.id || crypto.randomUUID();
    const p = { id, ref: old2?.ref || "DP-" + id.slice(0, 8).toUpperCase(), orderKey: key3, orderRef: items2[0].ref, party: items2[0].party, date: date3, vehicle, deliveryNote: deliveryNote2, notes, lines, status: "Draft", version: (old2?.version || 0) + 1, createdAt: old2?.createdAt || now, updatedAt: now, history: old2 ? structuredClone(old2.history) : [] };
    audit(p, old2 ? "Saved changes; approval reset" : "Created", actor);
    if (old2) plans[plans.indexOf(old2)] = p;
    else plans.unshift(p);
    return;
  }
  if (!old2) throw Error("Dispatch plan not found.");
  if (a.type === "executeDispatchPlan" && old2.status === "Dispatched") return;
  if (a.expectedVersion !== old2.version) throw Error("Dispatch plan changed. Reload and review the latest version.");
  if (["Dispatched", "Cancelled"].includes(old2.status)) throw Error("Completed or cancelled dispatch plans cannot be changed.");
  if (a.type === "submitDispatchPlan") {
    if (!["Draft", "Rejected"].includes(old2.status)) throw Error("Only draft or rejected plans can be submitted.");
    validateCurrent(state, old2);
    old2.status = "Submitted";
    old2.version++;
    delete old2.rejectionReason;
    audit(old2, "Submitted for admin approval", actor);
    return;
  }
  if (a.type === "approveDispatchPlan" || a.type === "rejectDispatchPlan") {
    if (actor.role !== "Admin") throw Error("Admin approval is required.");
    if (old2.status !== "Submitted") throw Error("Submit the plan before approval or rejection.");
    if (a.type === "rejectDispatchPlan") {
      const reason = dispatchText(a.reason, 500, "Rejection reason");
      if (!reason) throw Error("Enter a reason for the dispatch team.");
      old2.rejectionReason = reason;
      old2.status = "Rejected";
      old2.version++;
      audit(old2, "Rejected", actor, reason);
      return;
    }
    validateCurrent(state, old2);
    old2.status = "Approved";
    old2.approvedAt = (/* @__PURE__ */ new Date()).toISOString();
    old2.approvedBy = actor.name;
    old2.orderSignature = orderSignature(state, old2.orderKey);
    old2.version++;
    audit(old2, "Approved", actor);
    return;
  }
  if (a.type === "cancelDispatchPlan") {
    old2.status = "Cancelled";
    old2.version++;
    audit(old2, "Cancelled before dispatch", actor);
    return;
  }
  if (a.type !== "executeDispatchPlan") throw Error("Unknown dispatch plan action.");
  if (old2.status !== "Approved") throw Error("Admin must approve this exact plan before dispatch.");
  validateCurrent(state, old2);
  const readiness = dispatchReadiness(state, old2);
  if (readiness.changed) throw Error("Sales order fulfilment changed since approval. Edit and resubmit the plan.");
  if (!readiness.ready) throw Error("Insufficient stock: " + readiness.lines.filter((l) => l.short).map((l) => `${l.code} ${l.color}: ${l.short} PCS short`).join(", "));
  const date2 = dispatchDate(a.date), today = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata", year: "numeric", month: "2-digit", day: "2-digit" }).format(/* @__PURE__ */ new Date());
  if (date2 > today) throw Error("Actual dispatch date cannot be in the future.");
  const allocations = [];
  for (const line of old2.lines) {
    let remaining = line.pcs;
    for (const stock of state.stock.filter((s2) => s2.code === line.code && s2.color === line.color && (!line.rack || s2.rack === line.rack) && s2.pcs > 0).sort((a2, b) => a2.rack.localeCompare(b.rack))) {
      const pcs = Math.min(remaining, stock.pcs);
      if (pcs) allocations.push({ stock, pcs, line });
      remaining -= pcs;
      if (!remaining) break;
    }
    if (remaining) throw Error("Stock changed; review rack availability.");
  }
  const dispatchId = crypto.randomUUID(), deliveryNote = old2.deliveryNote || "DN-" + dispatchId.slice(0, 12).toUpperCase(), items = orderItems(state, old2.orderKey);
  let fulfilled = 0, extra = 0;
  for (const allocation of allocations) {
    allocation.stock.pcs -= allocation.pcs;
    let left = allocation.pcs;
    const record = (pcs, order2) => {
      const row2 = { id: crypto.randomUUID(), date: date2, ref: old2.orderRef, party: old2.party, orderKey: old2.orderKey, ...order2 ? { orderLineId: order2.id } : { extra: true }, dispatchId, dispatchPlanId: old2.id, deliveryNote, invoice: old2.deliveryNote, vehicle: old2.vehicle, notes: old2.notes, code: allocation.line.code, color: allocation.line.color, pack: allocation.line.pack, rack: allocation.stock.rack, pcs, enteredBy: actor.name };
      state.dispatch.unshift(row2);
      state.logs.unshift({ ...row2, id: crypto.randomUUID(), type: "Dispatch", team: actor.name });
    };
    for (const order2 of items.filter((o) => o.code === allocation.line.code && o.color === allocation.line.color && o.remaining > 0)) {
      const pcs = Math.min(left, order2.remaining);
      if (pcs) {
        order2.remaining -= pcs;
        left -= pcs;
        fulfilled += pcs;
        record(pcs, order2);
      }
      if (!left) break;
    }
    if (left) {
      extra += left;
      record(left);
    }
  }
  old2.status = "Dispatched";
  old2.dispatchId = dispatchId;
  old2.fulfilledPcs = fulfilled;
  old2.extraPcs = extra;
  old2.dispatchedAt = (/* @__PURE__ */ new Date()).toISOString();
  old2.version++;
  audit(old2, "Dispatch confirmed", actor);
}

// lib/production-demand.ts
function productionSuggestions(state, excludePlanId) {
  const sourceKeys = /* @__PURE__ */ new Map();
  for (const o of [...state.orders].sort((a, b) => String(a.id).localeCompare(String(b.id)))) if (!sourceKeys.has(orderKey(o))) sourceKeys.set(orderKey(o), "line:" + o.id);
  const map = /* @__PURE__ */ new Map();
  const demand = (code, color, pcs, key3, ref, planId) => {
    if (!(pcs > 0)) return;
    const id = JSON.stringify([code, color]), row2 = map.get(id) || { code, color, pcs: 0, keys: /* @__PURE__ */ new Set(), refs: /* @__PURE__ */ new Set(), plans: /* @__PURE__ */ new Set() };
    row2.pcs += pcs;
    row2.keys.add(key3);
    row2.refs.add(ref);
    if (planId) row2.plans.add(planId);
    map.set(id, row2);
  };
  for (const order2 of state.orders) demand(order2.code, order2.color, order2.remaining, sourceKeys.get(orderKey(order2)), order2.ref);
  for (const plan2 of state.dispatchPlans || []) {
    if (plan2.status !== "Approved") continue;
    const ready2 = dispatchReadiness(state, plan2);
    if (ready2.changed || ready2.lines.some((l) => l.invalid)) continue;
    for (const line of ready2.lines) demand(line.code, line.color, line.extra, sourceKeys.get(plan2.orderKey), plan2.orderRef, plan2.id);
  }
  return [...map.values()].flatMap((row2) => {
    const p = state.products.find((p3) => p3.code === row2.code);
    if (!p || !p.colors.includes(row2.color)) return [];
    const finished = state.stock.filter((s2) => s2.code === row2.code && s2.color === row2.color).reduce((n, s2) => n + Math.max(0, s2.pcs), 0), mixed = row2.color === "Mixed Color";
    const loose = mixed ? 0 : state.loose.filter((s2) => s2.code === row2.code && s2.color === row2.color).reduce((n, s2) => n + Math.max(0, s2.pcs), 0);
    const planned = mixed ? 0 : (state.productionPlans || []).filter((p3) => p3.id !== excludePlanId && p3.code === row2.code && ["Draft", "Released"].includes(p3.status)).reduce((n, p3) => n + p3.rows.filter((r) => r.color === row2.color).reduce((sum, r) => sum + Math.max(0, r.target - r.assembled), 0), 0);
    const short = Math.max(0, row2.pcs - finished - loose - planned);
    return [{ code: p.code, name: p.name, color: row2.color, pack: p.pack, demand: row2.pcs, finished, loose, planned, short, suggestedBdl: Math.ceil(short / p.pack), orderKeys: [...row2.keys], orderRefs: [...row2.refs], dispatchPlanIds: [...row2.plans], kind: mixed ? "packing" : "production" }];
  }).sort((a, b) => a.code.localeCompare(b.code) || a.color.localeCompare(b.color));
}
function productionLinks(state, action, plan2, old2) {
  const mode = action.sourceMode ?? old2?.sourceMode;
  if (mode !== "shortage") return { sourceMode: void 0, sourceOrderKeys: void 0, sourceOrderRefs: void 0, sourceDispatchPlanIds: void 0 };
  if (plan2.mixedBdl) throw Error("Mixed-colour shortages require packing/recipe review, not automatic manufacturing targets.");
  const suggestions = productionSuggestions(state, old2?.id).filter((s2) => s2.code === plan2.code && s2.kind === "production");
  const keys = action.sourceOrderKeys ?? old2?.sourceOrderKeys;
  if (!Array.isArray(keys) || !keys.length || keys.length > 2e3 || keys.some((k) => typeof k !== "string" || !suggestions.some((s2) => s2.orderKeys.includes(k)))) throw Error("Linked demand changed. Refresh the sales-order suggestions.");
  for (const row2 of plan2.rows) {
    const need = suggestions.find((s2) => s2.color === row2.color);
    if (!need || need.short <= 0 || row2.target > need.suggestedBdl * (state.products.find((p) => p.code === plan2.code)?.pack || 0)) throw Error("Shortage changed or is already planned. Refresh suggestions, or create a separate manual plan.");
  }
  return { sourceMode: "shortage", sourceOrderKeys: [...new Set(keys)], sourceOrderRefs: [...new Set(keys.map((k) => state.orders.find((o) => "line:" + o.id === k)?.ref).filter(Boolean))], sourceDispatchPlanIds: [...new Set(suggestions.filter((s2) => plan2.rows.some((r) => r.color === s2.color) && s2.orderKeys.some((k) => keys.includes(k))).flatMap((s2) => s2.dispatchPlanIds))] };
}

// lib/colour-master.ts
function colourDeletionImpact(state, color) {
  const products2 = state.products.filter((p) => p.colors.includes(color));
  const offers = (state.primaryDiscounts?.deadStock || []).filter((r) => r.color === color).length;
  const stockPcs = state.stock.filter((r) => r.color === color).reduce((n, r) => n + Math.max(0, Number(r.pcs) || 0), 0);
  const loosePcs = state.loose.filter((r) => r.color === color).reduce((n, r) => n + Math.max(0, Number(r.pcs) || 0), 0);
  const historyOrders = state.orders.filter((r) => r.color === color && !(r.remaining > 0)).length;
  const blockers = [];
  if (state.orders.some((r) => r.color === color && r.remaining > 0)) blockers.push("Complete or resolve pending sales orders for this colour first.");
  if (state.productionPlans?.some((p) => ["Draft", "Released"].includes(p.status) && (p.rows?.some((r) => r.color === color) || Number(p.mix?.[color]) > 0 || p.requirements?.some((r) => r.color === color) || p.reserved?.some((r) => r.color === color)))) blockers.push("Complete or cancel active production plans using this colour first.");
  if (state.dispatchPlans?.some((p) => !["Dispatched", "Cancelled"].includes(p.status) && p.lines.some((r) => r.color === color))) blockers.push("Complete or cancel active dispatch plans using this colour first.");
  if (state.products.some((p) => p.innerStandard && Object.hasOwn(p.innerStandard.mix || {}, color))) blockers.push("Review or disable inner packing recipes using this colour first.");
  if (state.products.some((p) => p.assemblyBom?.some((b) => b.colorMode === "fixed" && b.fixedColor === color))) blockers.push("Review assembly standards using this fixed component colour first.");
  if (state.componentStock?.some((r) => r.color === color && r.pcs > 0)) blockers.push("Use or reconcile component stock for this colour first.");
  return { products: products2.length, offers, stockPcs, loosePcs, historyOrders, blockers };
}
function deleteMasterColour(state, color) {
  if (!state.colors.includes(color)) throw Error("Colour is no longer in the master. Refresh and try again.");
  if (color === "Mixed Color") throw Error("Mixed Color is a required item-wise option and cannot be deleted.");
  const impact = colourDeletionImpact(state, color);
  if (impact.blockers.length) throw Error(impact.blockers.join(" "));
  state.colors = state.colors.filter((c) => c !== color);
  for (const p of state.products) {
    if (!p.colors.includes(color)) continue;
    p.colors = p.colors.filter((c) => c !== color);
    p.colorApplicabilityConfirmed = true;
    if (p.minByColorBdl) delete p.minByColorBdl[color];
    if (p.minByColor) delete p.minByColor[color];
  }
  for (const component of state.components || []) component.colors = component.colors.filter((c) => c !== color);
  if (state.manufacturing) state.manufacturing.locations = state.manufacturing.locations.filter((l) => l.color !== color);
  if (impact.offers && state.primaryDiscounts) {
    const settings = state.primaryDiscounts;
    state.primaryDiscounts = { ...settings, version: settings.version + 1, updatedAt: Date.now(), deadStock: settings.deadStock?.filter((r) => r.color !== color) };
  }
}

// lib/operations.ts
var MIXED = "Mixed Color";
var initial = () => ({ products: structuredClone(products), colors: [...colors], racks: ["A-01", "A-02", "A-03", "B-01", "B-02", "B-03", "C-01", "C-02"], loose: [], stock: [], orders: [], logs: [], dispatch: [], materials: [], materialPlan: {} });
function normalize(s2) {
  s2.dispatchPlans ??= [];
  s2.stockTakes ??= [];
  s2.attendanceEmployees ??= [];
  s2.attendanceRecords ??= [];
  s2.manufacturing ??= emptyManufacturing();
  s2.materials ??= [];
  s2.materialPlan ??= {};
  s2.components ??= [];
  s2.componentStock ??= [];
  s2.productionPlans ??= [];
  const canonical = (c) => c === "Mixed" ? MIXED : c;
  s2.colors = [.../* @__PURE__ */ new Set([...s2.colors.map(canonical), MIXED])];
  if (!s2.catalogueShadeMasterVersion) {
    for (const shade of catalogueShades) if (!s2.colors.some((c) => normaliseShade(c) === normaliseShade(shade))) s2.colors.push(shade);
    s2.catalogueShadeMasterVersion = 1;
  }
  for (const p of s2.products) {
    p.colors = [.../* @__PURE__ */ new Set([...p.colors.map(canonical), ...p.colorApplicabilityConfirmed ? [] : [MIXED]])];
    const levels2 = /* @__PURE__ */ new Map();
    for (const [color, value] of Object.entries(p.minByColorBdl ?? p.minByColor ?? {})) {
      const c = canonical(color), n = p.minByColorBdl === void 0 ? legacyMinimumBdl(value, p.pack) : Number(value);
      if (p.colors.includes(c) && Number.isSafeInteger(n) && n > 0) levels2.set(c, Math.max(levels2.get(c) || 0, n));
    }
    p.minByColorBdl = Object.fromEntries(levels2);
    p.minByColor = Object.fromEntries([...levels2].map(([c, n]) => [c, n * p.pack]));
    p.minBdl = overallMinimumBdl(p);
    p.min = p.minBdl * p.pack;
    if (p.dealerRate === void 0 && dealerRates[p.code] !== void 0) p.dealerRate = dealerRates[p.code];
  }
  for (const e of [...s2.loose, ...s2.stock, ...s2.orders, ...s2.logs, ...s2.dispatch]) if (e.color) e.color = canonical(e.color);
  for (const key3 of ["loose", "stock"]) {
    const rows2 = [];
    for (const e of s2[key3]) {
      const existing = rows2.find((x) => x.code === e.code && x.color === e.color && (key3 === "loose" || x.rack === e.rack));
      if (existing) existing.pcs += e.pcs;
      else rows2.push(e);
    }
    s2[key3] = rows2;
  }
  return s2;
}
function apply(s2, a) {
  normalize(s2);
  const ensure = (ok, msg) => {
    if (!ok) throw new Error(msg);
  };
  const str3 = (x) => String(x ?? "").trim();
  const positive = (x) => {
    const n = Number(x);
    ensure(Number.isSafeInteger(n) && n > 0, "Quantity must be a positive whole number");
    return n;
  };
  const id = () => crypto.randomUUID();
  const date2 = str3(a.date) || (/* @__PURE__ */ new Date()).toISOString().slice(0, 10);
  const log = (type, extra) => s2.logs.unshift({ id: id(), date: date2, type, ...extra });
  const p = s2.products.find((p3) => p3.code === a.code);
  const color = str3(a.color) === "Mixed" ? MIXED : str3(a.color), rack = str3(a.rack);
  const validate = (allowExisting = false) => {
    ensure(p, "Select valid product");
    ensure(p.colors.includes(color) || allowExisting, "Select applicable product colour");
  };
  const balance = (arr, key3, delta) => {
    const r = arr.find((v) => Object.keys(key3).every((k) => v[k] === key3[k]));
    const n = (r?.pcs || 0) + delta;
    ensure(n >= 0, "Insufficient stock");
    if (r) r.pcs = n;
    else arr.push({ ...key3, pcs: n });
  };
  const qty = () => {
    const q = positive(a.qty);
    return a.unit === "BDL" ? q * p.pack : q;
  };
  const rk = (r) => ensure(s2.racks.includes(r), "Select valid rack");
  switch (a.type) {
    case "stockTakeStart":
    case "stockTakeAdd":
    case "stockTakeSync":
    case "stockTakeSave":
    case "stockTakeFinish":
    case "stockTakeRemove": {
      stockTakeActions(s2, a);
      break;
    }
    case "attendanceEmployee":
    case "attendanceSave": {
      attendanceActions(s2, a);
      break;
    }
    case "product": {
      const code = str3(a.code).toUpperCase(), name = str3(a.name), category = str3(a.category), pack = positive(a.pack), minBdl = a.minBdl !== void 0 ? Number(a.minBdl || 0) : legacyMinimumBdl(a.min, pack), min = minBdl * pack;
      const enteredWeight = Object.hasOwn(a, "stdWeightG") ? optionalDecimal(a.stdWeightG, "Standard weight (g/PCS)") : void 0;
      const dealerRate = a.dealerRate === "" || a.dealerRate == null ? void 0 : Number(a.dealerRate);
      ensure(dealerRate === void 0 || Number.isFinite(dealerRate) && dealerRate > 0 && dealerRate <= 1e7 && Math.abs(dealerRate * 100 - Math.round(dealerRate * 100)) < 1e-6, "Enter a valid dealer rate (GST inclusive)");
      const old2 = s2.products.find((x) => x.code === code);
      ensure(!Object.hasOwn(a, "photoId") || a.photoId === null || typeof a.photoId === "string" && /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(a.photoId), "Upload a valid product photo.");
      ensure(a.editing === true ? !!old2 : !old2, a.editing === true ? "Product no longer exists. Reload the product list." : "Product code already exists. Use Edit to change it.");
      ensure(code.length <= 60 && name.length <= 150 && category.length <= 100, "Product code, name or category is too long.");
      const confirmed = old2?.colorApplicabilityConfirmed === true || a.colorApplicabilityConfirmed === true;
      const c = [.../* @__PURE__ */ new Set([...Array.isArray(a.colors) ? a.colors.map(str3).map((c2) => c2 === "Mixed" ? MIXED : c2) : [], ...confirmed ? [] : [MIXED]])];
      ensure(code && name && category && c.length && c.every((x) => s2.colors.includes(x)) && Number.isSafeInteger(minBdl) && minBdl >= 0 && Number.isSafeInteger(min) && min >= 0, "Product details invalid");
      ensure(!(s2.primaryDiscounts?.deadStock || []).some((r) => r.code === code && !c.includes(r.color)), "Remove the dead-stock offer in Discount Management before removing its colour.");
      if (old2) {
        if (activePlans(s2, code).length) ensure(old2.pack === pack && old2.colors.every((x) => c.includes(x)), "Complete or cancel active production plans before changing pack size or removing colours");
        if (old2.assemblyBom?.length) validateBom(s2, { ...old2, colors: c }, old2.assemblyBom);
        if (old2.innerStandard) validateInnerStandard(pack, c, old2.innerStandard);
        const used = [...s2.stock, ...s2.loose, ...s2.orders].filter((x) => x.code === code);
        ensure(used.every((x) => !old2.colors.includes(x.color) || c.includes(x.color)), "Cannot remove a colour with stock/order history");
        Object.assign(old2, { name, category, pack, min, minBdl, colors: c, minByColorBdl: Object.fromEntries(Object.entries(old2.minByColorBdl || {}).filter(([color2]) => c.includes(color2))), minByColor: Object.fromEntries(Object.entries(old2.minByColorBdl || {}).filter(([color2]) => c.includes(color2)).map(([color2, n]) => [color2, Number(n) * pack])), verified: true, ...confirmed ? { colorApplicabilityConfirmed: true } : {}, ...dealerRate !== void 0 ? { dealerRate } : {} });
      } else s2.products.push({ code, name, category, pack, min, minBdl, minByColorBdl: {}, minByColor: {}, colors: c, verified: true, ...confirmed ? { colorApplicabilityConfirmed: true } : {}, ...dealerRate !== void 0 ? { dealerRate } : {} });
      if (Object.hasOwn(a, "stdWeightG")) {
        const weight = enteredWeight;
        const product = s2.products.find((x) => x.code === code);
        if (weight === void 0) delete product.stdWeightG;
        else product.stdWeightG = weight;
      }
      if (Object.hasOwn(a, "photoId")) s2.products.find((x) => x.code === code).photoId = a.photoId;
      break;
    }
    case "manufacturingMaster": {
      saveManufacturing(s2, a);
      break;
    }
    case "component": {
      const component = validateComponent(s2, a.component || {}), old2 = s2.components.find((x) => x.code === component.code);
      if (old2) {
        ensure(a.editing === true, "Component code already exists.");
        ensure(old2.colors.every((c) => component.colors.includes(c)), "Existing component colours cannot be removed.");
        Object.assign(old2, component);
      } else s2.components.push(component);
      break;
    }
    case "assemblyBom": {
      ensure(p, "Select product");
      ensure(!activePlans(s2, p.code).length, "Complete or cancel active plans before editing assembly standard.");
      p.assemblyBom = validateBom(s2, p, a.lines);
      break;
    }
    case "componentEntry": {
      const r = recordComponent(s2, a);
      log("Component " + r.kind, { code: r.code, color: r.color, pcs: r.pcs, team: str3(a.operator), machine: str3(a.machine), component: true });
      break;
    }
    case "productionPlan": {
      const v = buildPlan(s2, a), old2 = s2.productionPlans.find((p3) => p3.id === a.planId), links = productionLinks(s2, a, v, old2);
      if (a.planId) {
        ensure(old2?.status === "Draft", "Only draft plans can be edited.");
        Object.assign(old2, v, links);
      } else s2.productionPlans.unshift({ ...v, ...links, id: id(), status: "Draft", reserved: [] });
      break;
    }
    case "packingRevision": {
      savePackingRevision(s2, a);
      const plan2 = s2.productionPlans?.find((p3) => p3.id === a.planId);
      if (plan2) plan2.autoPackingPending = {};
      break;
    }
    case "releaseProductionPlan": {
      releasePlan(s2, a.planId);
      break;
    }
    case "cancelProductionPlan": {
      cancelPlan(s2, a.planId);
      break;
    }
    case "assemblyComplete": {
      ensure(str3(a.operator), "Assembly operator required");
      const r = completeAssembly(s2, a);
      balance(s2.loose, { code: r.plan.code, color: r.color }, r.pcs);
      syncExtraProductionPacking(s2, r.plan);
      log("Assembly Complete", { code: r.plan.code, color: r.color, pcs: r.pcs, team: str3(a.operator), planId: r.plan.id, partsUsed: r.used });
      break;
    }
    case "productWeights": {
      ensure(Array.isArray(a.weights) && a.weights.length > 0 && a.weights.length <= s2.products.length, "Select product weights to update");
      const seen = /* @__PURE__ */ new Set();
      const updates = a.weights.map((r) => {
        const product = s2.products.find((p3) => p3.code === r.code);
        ensure(product && !seen.has(r.code), "Unknown or duplicate product code");
        seen.add(r.code);
        return { product, weight: optionalDecimal(r.stdWeightG, "Standard weight (g/PCS)") };
      });
      for (const { product, weight } of updates) {
        if (weight === void 0) delete product.stdWeightG;
        else product.stdWeightG = weight;
      }
      break;
    }
    case "packingContractor": {
      const name = str3(a.name);
      ensure(name.length > 0 && name.length <= 100, "Enter contractor name");
      s2.packingContractor = { name, ratePerKg: optionalDecimal(a.ratePerKg, "Contract rate (\u20B9/kg)", 1e5, 2) };
      break;
    }
    case "material": {
      const m2 = validateMaterial(a.material || {}), old2 = s2.materials.find((x) => x.code === m2.code);
      ensure(!old2 || a.editing === true, "Material code already exists. Edit the existing material.");
      if (old2) {
        if (old2.type !== m2.type) ensure(!s2.products.some((p3) => (p3.materialLines || []).some((l) => l.materialCode === m2.code)), "Cannot change type of material assigned to products.");
        Object.assign(old2, m2);
      } else s2.materials.push(m2);
      break;
    }
    case "materialLines": {
      ensure(p, "Select valid product");
      p.materialLines = validateMaterialLines(p, s2.materials, a.lines);
      break;
    }
    case "materialPlan": {
      ensure(a.plan && typeof a.plan === "object" && !Array.isArray(a.plan), "Invalid plan.");
      const plan2 = {};
      for (const [code, raw2] of Object.entries(a.plan)) {
        const q = Number(raw2);
        ensure(s2.products.some((p3) => p3.code === code) && Number.isSafeInteger(q) && q >= 0 && q <= 1e7, "Plan must be valid whole BDL quantities.");
        if (q > 0) plan2[code] = q;
      }
      s2.materialPlan = plan2;
      break;
    }
    case "innerStandard": {
      ensure(p, "Select valid product");
      if (a.enabled === false) {
        ensure(!(p.materialLines || []).some((l) => l.stage === "inner"), "Remove inner packing material assignment before disabling inner packing standard.");
        delete p.innerStandard;
        break;
      }
      p.innerStandard = validateInnerStandard(p.pack, p.colors, a.standard);
      break;
    }
    case "minimums": {
      ensure(p, "Select valid product");
      ensure(Array.isArray(a.levels) && a.levels.length === p.colors.length, "Enter minimum stock for every configured colour");
      const seen = /* @__PURE__ */ new Set(), levels2 = [];
      for (const level of a.levels) {
        const c = str3(level.color), q = Number(level.qty), unit = str3(level.unit);
        ensure(p.colors.includes(c) && !seen.has(c), "Invalid or duplicate colour");
        seen.add(c);
        ensure(unit === "BDL" && Number.isSafeInteger(q) && q >= 0, "Minimum stock must be a whole number in BDL (0 = not set)");
        const pcs = q * p.pack;
        ensure(Number.isSafeInteger(pcs) && pcs >= 0, "Minimum stock quantity too large");
        if (q > 0) levels2.push([c, q]);
      }
      p.minByColorBdl = Object.fromEntries(levels2);
      p.minByColor = Object.fromEntries(levels2.map(([c, n]) => [c, n * p.pack]));
      break;
    }
    case "deleteColor": {
      deleteMasterColour(s2, str3(a.color));
      break;
    }
    case "rack":
    case "color": {
      const name = str3(a.name), old2 = str3(a.old);
      ensure(name.length > 0 && name.length < 60, "Enter name");
      ensure(a.type !== "color" || old2 !== MIXED || name === MIXED, "Mixed Color cannot be renamed");
      ensure(a.type !== "color" || name !== "Mixed", "Use Mixed Color");
      if (a.type === "color" && old2 && name !== old2) ensure(!s2.components.some((c) => c.colors.includes(old2)) && !s2.productionPlans.some((p3) => ["Draft", "Released"].includes(p3.status) && p3.rows.some((r) => r.color === old2)), "Colour is in an assembly component or active production plan.");
      const arr = a.type === "rack" ? s2.racks : s2.colors;
      ensure(!arr.includes(name) || name === old2, "Already exists");
      if (old2) {
        ensure(arr.includes(old2), "Master record not found");
        arr[arr.indexOf(old2)] = name;
        if (a.type === "rack") {
          s2.stock.forEach((x) => {
            if (x.rack === old2) x.rack = name;
          });
          for (const r of s2.manufacturing.racks) if (r.rack === old2) {
            r.rack = name;
            r.id = name;
          }
          for (const l of s2.manufacturing.locations) if (l.rack === old2) l.rack = name;
        } else {
          for (const p3 of s2.products) {
            p3.colors = p3.colors.map((c) => c === old2 ? name : c);
            p3.minByColor = Object.fromEntries(Object.entries(p3.minByColor || {}).map(([c, n]) => [c === old2 ? name : c, n]));
            p3.minByColorBdl = Object.fromEntries(Object.entries(p3.minByColorBdl || {}).map(([c, n]) => [c === old2 ? name : c, n]));
            if (p3.innerStandard?.mix) p3.innerStandard.mix = Object.fromEntries(Object.entries(p3.innerStandard.mix).map(([c, n]) => [c === old2 ? name : c, n]));
          }
          for (const l of s2.manufacturing.locations) if (l.color === old2) {
            l.color = name;
            l.id = JSON.stringify([l.sku, name]);
          }
          for (const x of [...s2.stock, ...s2.loose, ...s2.orders]) if (x.color === old2) x.color = name;
        }
      } else arr.push(name);
      break;
    }
    case "production": {
      validate();
      ensure(typeof a.qty === "number" || typeof a.qty === "string" && /^\d+$/.test(a.qty.trim()), "Enter a whole PCS production quantity.");
      const pcs = positive(a.qty);
      ensure(pcs <= 1e8, "Actual production quantity too large");
      const metrics = productionMetrics(s2, a, p, pcs);
      ensure(str3(a.operator) && metrics.machine, "Operator and machine required");
      const planned = planProduction(s2, a, p, color, pcs);
      if (planned.ready) {
        balance(s2.loose, { code: a.code, color }, pcs);
        if (planned.plan) syncExtraProductionPacking(s2, planned.plan);
      }
      log("Production", { code: a.code, color, pcs, team: str3(a.operator), ...metrics, ...planned.plan ? { planId: planned.plan.id, awaitingAssembly: !planned.ready } : {} });
      break;
    }
    case "packing": {
      validate(a.mixMode !== "combine" && s2.loose.some((x) => x.code === a.code && x.color === color && x.pcs > 0) || color !== MIXED && s2.loose.some((x) => x.code === a.code && x.color === color && x.pcs > 0));
      rk(rack);
      const pcs = qty();
      const materialsUsed = packingMaterialUsage(p, pcs, s2.materials, a.materialActual ?? {});
      const contractor = a.contractorPacking === true || !str3(a.team) ? contractorSnapshot(s2, p) : void 0;
      let mix;
      const std = innerStandard(p);
      ensure(!p.innerStandard || std, "Review inner packing standard: saved recipe includes unavailable colour or invalid packing.");
      let batchStd = std;
      const adjusted = a.adjustInnerMix === true;
      const adjustmentReason = str3(a.adjustmentReason);
      if (adjusted) {
        ensure(std && color === MIXED && a.mixMode === "combine", "Temporary ratio applies only to mixed inner packing.");
        batchStd = batchInnerStandard(p, a.batchMix);
        ensure(batchStd, "Temporary colour breakup must have two or more colours and equal fixed PCS per Inner.");
        ensure(adjustmentReason.length > 0 && adjustmentReason.length <= 250, "Enter a reason for changing the mixing ratio.");
      }
      if (std) {
        ensure(a.unit === "BDL", "Inner packing items must be packed in complete master BDL.");
        if (color === MIXED && a.mixMode !== "combine") ensure(a.confirmInnerMix === true, "Confirm already mixed stock follows the fixed inner standard.");
      }
      if (color === MIXED && a.mixMode === "combine") {
        ensure(a.unit === "BDL", "Mixed bundles must be packed in BDL");
        const entries = Object.entries(a.mix || {}).filter(([, v]) => Number(v) > 0);
        mix = batchStd ? fixedMix(batchStd, positive(a.qty)) : entries.map(([c, v]) => ({ color: c, pcs: positive(v) }));
        if (std && a.mix && Object.keys(a.mix).length) ensure(entries.length === mix.length && mix.every((r) => Number(a.mix[r.color]) === r.pcs), "Mixed colour must follow the fixed inner packing standard.");
        ensure(mix.length >= 2 && mix.every((x) => x.color !== MIXED && p.colors.includes(x.color)), "Select at least two individual colours");
        ensure(mix.reduce((n, x) => n + x.pcs, 0) === pcs, "Mixed colour total must equal BDL \xD7 standard pack");
        if (!std) ensure(mix.every((r) => r.pcs % positive(a.qty) === 0), "Direct master mixing requires whole colour PCS per BDL.");
        for (const row2 of mix) ensure((s2.loose.find((x) => x.code === a.code && x.color === row2.color)?.pcs || 0) >= row2.pcs, "Insufficient " + row2.color + " loose stock");
        validateLinkedPacking(s2, a, p, color, pcs, mix);
        for (const row2 of mix) balance(s2.loose, { code: a.code, color: row2.color }, -row2.pcs);
      } else {
        validateLinkedPacking(s2, a, p, color, pcs);
        balance(s2.loose, { code: a.code, color }, -pcs);
      }
      balance(s2.stock, { code: a.code, color, rack }, pcs);
      log("Packing", { ...a.productionPackingPlanId ? { productionPackingPlanId: a.productionPackingPlanId, packingRevisionId: a.packingRevisionId } : {}, code: a.code, color, rack, pcs, unit: a.unit === "BDL" ? "BDL" : "PCS", packedAt: p.pack, team: contractor?.contractorName || str3(a.team), ...contractor ? { contractorPacking: contractor } : {}, ...mix ? { mix } : {}, ...materialsUsed.length ? { materialUsage: materialsUsed } : {}, ...std ? { innerPacking: { pcsPerInner: std.pcsPerInner, innersPerBdl: std.innersPerBdl, totalInners: positive(a.qty) * std.innersPerBdl, standardMix: std.mix, ...adjusted ? { batchMix: batchStd.mix, adjustmentReason } : {}, source: color === MIXED ? a.mixMode === "combine" ? adjusted ? "temporary recipe" : "fixed recipe" : "already mixed" : "single colour" } } : {} });
      break;
    }
    case "opening": {
      validate();
      rk(rack);
      const pcs = qty();
      balance(s2.stock, { code: a.code, color, rack }, pcs);
      log("Opening stock", { code: a.code, color, rack, pcs, team: str3(a.team) });
      break;
    }
    case "transfer": {
      validate(s2.stock.some((x) => x.code === a.code && x.color === color && x.rack === rack && x.pcs > 0));
      rk(rack);
      rk(a.to);
      ensure(rack !== a.to, "Choose different racks");
      const pcs = qty();
      balance(s2.stock, { code: a.code, color, rack }, -pcs);
      balance(s2.stock, { code: a.code, color, rack: a.to }, pcs);
      log("Rack transfer", { code: a.code, color, rack, to: a.to, pcs });
      break;
    }
    case "orderBatch": {
      ensure(str3(a.party), "Enter distributor / party");
      ensure(Array.isArray(a.lines) && a.lines.length >= 1 && a.lines.length <= 100, "Add 1\u2013100 order items");
      const working = structuredClone(s2), orderId = id(), keys = /* @__PURE__ */ new Set();
      const ref = str3(a.ref) || allocateSalesOrderRef(working);
      ensure(!s2.orders.some((x) => x.ref === ref && x.party === str3(a.party)), "Order number already exists for this party");
      for (const line of a.lines) {
        const key3 = JSON.stringify([line.code, line.color]);
        ensure(!keys.has(key3), "Duplicate product and colour. Combine the quantities.");
        keys.add(key3);
        apply(working, { type: "order", unit: "BDL", date: date2, party: a.party, ref, contact: a.contact, city: a.city, address: a.address, gstin: a.gstin, remarks: a.remarks, code: line.code, color: line.color, qty: line.qty, orderId });
      }
      Object.assign(s2, working);
      break;
    }
    case "order": {
      validate();
      ensure(str3(a.party), "Enter distributor / party");
      ensure(a.unit === "BDL", "Sales orders must be in BDL only");
      const pcs = qty();
      ensure(p.dealerRate > 0, "Set the dealer rate in Product Master before ordering");
      const pricing = priceLine(p.dealerRate, pcs);
      const ref = str3(a.ref) || allocateSalesOrderRef(s2);
      s2.orders.unshift({ id: id(), ref, date: date2, party: str3(a.party), code: a.code, color, pcs, packedAt: p.pack, remaining: pcs, ...a.orderId ? { orderId: a.orderId } : {}, ...pricing, contact: str3(a.contact), city: str3(a.city), ...typeof a.address === "string" ? { address: str3(a.address) } : {}, ...typeof a.gstin === "string" ? { gstin: str3(a.gstin) } : {}, remarks: str3(a.remarks) });
      log("Sales order", { code: a.code, color, pcs, team: str3(a.party), ref, ...a.orderId ? { orderId: a.orderId } : {} });
      break;
    }
    case "saveDispatchPlan":
    case "submitDispatchPlan":
    case "approveDispatchPlan":
    case "rejectDispatchPlan":
    case "cancelDispatchPlan":
    case "executeDispatchPlan": {
      dispatchPlanAction(s2, a);
      break;
    }
    case "dispatchBatch": {
      ensure(Array.isArray(a.lines) && a.lines.length >= 1 && a.lines.length <= 100, "Select dispatch quantities");
      const working = structuredClone(s2), seen = /* @__PURE__ */ new Set(), dispatchId = id();
      let count = 0;
      for (const line of a.lines) {
        const q = Number(line.qty);
        ensure(Number.isSafeInteger(q) && q >= 0, "Invalid dispatch quantity");
        if (!q) continue;
        ensure(!seen.has(line.order), "Duplicate dispatch line");
        seen.add(line.order);
        const o = working.orders.find((x) => x.id === line.order);
        ensure(o && orderKey(o) === a.orderKey, "Dispatch line does not belong to selected order");
        ensure(line.unit === "BDL" || line.unit === "PCS", "Choose BDL or PCS");
        apply(working, { type: "dispatch", date: date2, order: line.order, qty: q, unit: line.unit, rack: line.rack, invoice: a.invoice, vehicle: a.vehicle, dispatchId });
        count++;
      }
      ensure(count > 0, "Enter quantity for at least one item");
      Object.assign(s2, working);
      break;
    }
    case "dispatch": {
      const o = s2.orders.find((o2) => o2.id === a.order);
      ensure(o && o.remaining > 0, "Choose pending order");
      const p3 = s2.products.find((p4) => p4.code === o.code);
      rk(rack);
      const pcs = positive(a.qty) * (a.unit === "BDL" ? p3.pack : 1);
      ensure(pcs <= o.remaining, "Quantity exceeds pending order");
      balance(s2.stock, { code: o.code, color: o.color, rack }, -pcs);
      o.remaining -= pcs;
      const deliveryNote = str3(a.invoice) || "DN-" + (a.dispatchId || id()).replace(/-/g, "").slice(0, 12).toUpperCase();
      const entry2 = { id: id(), date: date2, ref: o.ref, party: o.party, deliveryNote, orderLineId: o.id, orderKey: orderKey(o), ...a.dispatchId ? { dispatchId: a.dispatchId } : {}, code: o.code, color: o.color, rack, pcs, pack: p3.pack, invoice: str3(a.invoice), vehicle: str3(a.vehicle) };
      s2.dispatch.unshift(entry2);
      log("Dispatch", entry2);
      break;
    }
    default:
      throw new Error("Unknown action");
  }
  if (a.type === "color" && a.old && str3(a.old) !== str3(a.name) && s2.primaryDiscounts?.deadStock?.some((r) => r.color === str3(a.old))) {
    s2.primaryDiscounts = { ...s2.primaryDiscounts, version: s2.primaryDiscounts.version + 1, updatedAt: Date.now(), deadStock: s2.primaryDiscounts.deadStock.map((r) => r.color === str3(a.old) ? { ...r, color: str3(a.name) } : r) };
  }
  return s2;
}

// lib/product-photos.ts
var productPhotos = {
  "C310": {
    "photo": "/products/C310.jpeg",
    "photoNote": "Range photo"
  },
  "C307": {
    "photo": "/products/C310.jpeg",
    "photoNote": "Range photo"
  },
  "C313": {
    "photo": "/products/C310.jpeg",
    "photoNote": "Range photo"
  },
  "ST01": {
    "photo": "/products/ST01.jpeg",
    "photoNote": "Product photo"
  },
  "ST03": {
    "photo": "/products/ST03.jpeg",
    "photoNote": "Product photo"
  },
  "R001": {
    "photo": "/products/R001.jpeg",
    "photoNote": "Product photo"
  },
  "POT01": {
    "photo": "/products/POT01.jpeg",
    "photoNote": "Product photo"
  },
  "D014": {
    "photo": "/products/D014.jpeg",
    "photoNote": "Product photo"
  },
  "C014": {
    "photo": "/products/C014.jpeg",
    "photoNote": "Illustrative product photo"
  },
  "C015": {
    "photo": "/products/C015.jpeg",
    "photoNote": "Range photo"
  },
  "C016": {
    "photo": "/products/C015.jpeg",
    "photoNote": "Range photo"
  },
  "M015": {
    "photo": "/products/M015.jpeg",
    "photoNote": "Product photo"
  },
  "PO16": {
    "photo": "/products/PO16.jpeg",
    "photoNote": "Range photo"
  },
  "PO18": {
    "photo": "/products/PO16.jpeg",
    "photoNote": "Range photo"
  },
  "P020": {
    "photo": "/products/PO16.jpeg",
    "photoNote": "Range photo"
  },
  "P022": {
    "photo": "/products/PO16.jpeg",
    "photoNote": "Range photo"
  },
  "C017": {
    "photo": "/products/C017.jpeg",
    "photoNote": "Range photo"
  },
  "C019": {
    "photo": "/products/C017.jpeg",
    "photoNote": "Range photo"
  },
  "C020": {
    "photo": "/products/C017.jpeg",
    "photoNote": "Range photo"
  },
  "C022": {
    "photo": "/products/C017.jpeg",
    "photoNote": "Range photo"
  },
  "C024": {
    "photo": "/products/C017.jpeg",
    "photoNote": "Range photo"
  },
  "I016": {
    "photo": "/products/I016.jpeg",
    "photoNote": "Range photo"
  },
  "I017": {
    "photo": "/products/I016.jpeg",
    "photoNote": "Range photo"
  },
  "K017": {
    "photo": "/products/K017.jpeg",
    "photoNote": "Range photo"
  },
  "K018": {
    "photo": "/products/K017.jpeg",
    "photoNote": "Range photo"
  },
  "K023": {
    "photo": "/products/K023.jpeg",
    "photoNote": "Product photo"
  },
  "M021": {
    "photo": "/products/M021.jpeg",
    "photoNote": "Product photo"
  },
  "P007": {
    "photo": "/products/P007.jpeg",
    "photoNote": "Range photo"
  },
  "B010": {
    "photo": "/products/P007.jpeg",
    "photoNote": "Range photo"
  },
  "PL007": {
    "photo": "/products/PL007.jpeg",
    "photoNote": "Range photo"
  },
  "BL010": {
    "photo": "/products/PL007.jpeg",
    "photoNote": "Range photo"
  },
  "T211": {
    "photo": "/products/T211.jpeg",
    "photoNote": "Product photo"
  },
  "L215": {
    "photo": "/products/L215.jpeg",
    "photoNote": "Product photo"
  },
  "B220": {
    "photo": "/products/B220.jpeg",
    "photoNote": "Range photo"
  },
  "V225": {
    "photo": "/products/B220.jpeg",
    "photoNote": "Range photo"
  },
  "B235": {
    "photo": "/products/B220.jpeg",
    "photoNote": "Range photo"
  },
  "A255": {
    "photo": "/products/B220.jpeg",
    "photoNote": "Range photo"
  },
  "B223": {
    "photo": "/products/B223.jpeg",
    "photoNote": "Product photo"
  },
  "S262": {
    "photo": "/products/S262.jpeg",
    "photoNote": "Product photo"
  },
  "S275": {
    "photo": "/products/S275.jpeg",
    "photoNote": "Product photo"
  },
  "SH275": {
    "photo": "/products/SH275.jpeg",
    "photoNote": "Product photo"
  },
  "AS2110": {
    "photo": "/products/AS2110.jpeg",
    "photoNote": "Product photo"
  },
  "A2110": {
    "photo": "/products/A2110.jpeg",
    "photoNote": "Product photo"
  },
  "G504": {
    "photo": "/products/G504.jpeg",
    "photoNote": "Product photo"
  },
  "T507": {
    "photo": "/products/T507.jpeg",
    "photoNote": "Product photo"
  },
  "G509": {
    "photo": "/products/G509.jpeg",
    "photoNote": "Product photo"
  },
  "G513": {
    "photo": "/products/G513.jpeg",
    "photoNote": "Product photo"
  },
  "G518": {
    "photo": "/products/G518.jpeg",
    "photoNote": "Product photo"
  },
  "G511": {
    "photo": "/products/G511.jpeg",
    "photoNote": "Product photo"
  },
  "R506": {
    "photo": "/products/R506.jpeg",
    "photoNote": "Product photo"
  },
  "BC700": {
    "photo": "/products/BC700.jpeg",
    "photoNote": "Product photo"
  },
  "R103": {
    "photo": "/products/R103.jpeg",
    "photoNote": "Range photo"
  },
  "R105": {
    "photo": "/products/R103.jpeg",
    "photoNote": "Range photo"
  },
  "R107": {
    "photo": "/products/R103.jpeg",
    "photoNote": "Range photo"
  },
  "R110": {
    "photo": "/products/R103.jpeg",
    "photoNote": "Range photo"
  },
  "R113": {
    "photo": "/products/R103.jpeg",
    "photoNote": "Range photo"
  },
  "R116": {
    "photo": "/products/R103.jpeg",
    "photoNote": "Range photo"
  },
  "R120": {
    "photo": "/products/R103.jpeg",
    "photoNote": "Range photo"
  },
  "R127": {
    "photo": "/products/R103.jpeg",
    "photoNote": "Range photo"
  },
  "RL105": {
    "photo": "/products/RL105.jpeg",
    "photoNote": "Range photo"
  },
  "RL107": {
    "photo": "/products/RL105.jpeg",
    "photoNote": "Range photo"
  },
  "L105": {
    "photo": "/products/L105.jpeg",
    "photoNote": "Range photo"
  },
  "L107": {
    "photo": "/products/L105.jpeg",
    "photoNote": "Range photo"
  },
  "DS411": {
    "photo": "/products/DS411.jpeg",
    "photoNote": "Range photo"
  },
  "DSF414": {
    "photo": "/products/DS411.jpeg",
    "photoNote": "Range photo"
  },
  "DL10": {
    "photo": "/products/DL10.jpeg",
    "photoNote": "Range photo"
  },
  "DL13": {
    "photo": "/products/DL10.jpeg",
    "photoNote": "Range photo"
  },
  "DB11": {
    "photo": "/products/DB11.jpeg",
    "photoNote": "Range photo"
  },
  "DB14": {
    "photo": "/products/DB11.jpeg",
    "photoNote": "Range photo"
  },
  "PB07": {
    "photo": "/products/PB07.jpeg",
    "photoNote": "Product photo"
  },
  "PB012": {
    "photo": "/products/PB012.jpeg",
    "photoNote": "Product photo"
  },
  "PUK108": {
    "photo": "/products/PUK108.jpeg",
    "photoNote": "Product photo"
  },
  "PB015": {
    "photo": "/products/PB015.jpeg",
    "photoNote": "Product photo"
  },
  "B440": {
    "photo": "/products/B440.jpeg",
    "photoNote": "Range photo"
  },
  "B460": {
    "photo": "/products/B440.jpeg",
    "photoNote": "Range photo"
  },
  "B480": {
    "photo": "/products/B440.jpeg",
    "photoNote": "Range photo"
  },
  "S40": {
    "photo": "/products/S40.jpeg",
    "photoNote": "Range photo"
  },
  "S60": {
    "photo": "/products/S40.jpeg",
    "photoNote": "Range photo"
  },
  "S80": {
    "photo": "/products/S40.jpeg",
    "photoNote": "Range photo"
  },
  "L40": {
    "photo": "/products/L40.jpeg",
    "photoNote": "Range photo"
  },
  "L60": {
    "photo": "/products/L40.jpeg",
    "photoNote": "Range photo"
  },
  "L80": {
    "photo": "/products/L40.jpeg",
    "photoNote": "Range photo"
  },
  "DSF441": {
    "photo": "/products/DSF441.jpeg",
    "photoNote": "Range photo"
  },
  "DSF461": {
    "photo": "/products/DSF441.jpeg",
    "photoNote": "Range photo"
  },
  "DSF481": {
    "photo": "/products/DSF441.jpeg",
    "photoNote": "Range photo"
  },
  "SW4M": {
    "photo": "/products/SW4M.jpeg",
    "photoNote": "Range photo"
  },
  "SW5L": {
    "photo": "/products/SW4M.jpeg",
    "photoNote": "Range photo"
  },
  "SW7B": {
    "photo": "/products/SW7B.jpeg",
    "photoNote": "Product photo"
  },
  "KC015": {
    "photo": "/products/KC015.jpeg",
    "photoNote": "Range photo"
  },
  "KC018": {
    "photo": "/products/KC015.jpeg",
    "photoNote": "Range photo"
  },
  "KC022": {
    "photo": "/products/KC015.jpeg",
    "photoNote": "Range photo"
  },
  "B767": {
    "photo": "/products/B767.jpeg",
    "photoNote": "Product photo"
  },
  "MJ20": {
    "photo": "/products/MJ20.jpeg",
    "photoNote": "Product photo"
  },
  "FBN500": {
    "photo": "/products/FBN500.jpeg",
    "photoNote": "Product photo"
  },
  "FSN536": {
    "photo": "/products/FSN536.jpeg",
    "photoNote": "Product photo"
  },
  "S535": {
    "photo": "/products/S535.jpeg",
    "photoNote": "Product photo"
  },
  "RT01": {
    "photo": "/products/RT01.jpeg",
    "photoNote": "Range photo"
  },
  "RT02": {
    "photo": "/products/RT01.jpeg",
    "photoNote": "Range photo"
  },
  "RT03": {
    "photo": "/products/RT01.jpeg",
    "photoNote": "Range photo"
  },
  "RT04": {
    "photo": "/products/RT01.jpeg",
    "photoNote": "Range photo"
  },
  "RT05": {
    "photo": "/products/RT01.jpeg",
    "photoNote": "Range photo"
  },
  "G006": {
    "photo": "/products/G006.jpeg",
    "photoNote": "Range photo"
  },
  "G008": {
    "photo": "/products/G006.jpeg",
    "photoNote": "Range photo"
  },
  "G010": {
    "photo": "/products/G006.jpeg",
    "photoNote": "Range photo"
  },
  "G012": {
    "photo": "/products/G006.jpeg",
    "photoNote": "Range photo"
  },
  "G014": {
    "photo": "/products/G006.jpeg",
    "photoNote": "Range photo"
  },
  "G016": {
    "photo": "/products/G006.jpeg",
    "photoNote": "Range photo"
  }
};

// lib/packing-availability.ts
function packingAvailability(products2, loose) {
  return products2.flatMap((p) => {
    const availableColors = [.../* @__PURE__ */ new Set([...p.colors, ...loose.filter((x) => x.code === p.code && x.pcs > 0).map((x) => x.color)])];
    const balances = Object.fromEntries(availableColors.map((c) => [c, loose.filter((x) => x.code === p.code && x.color === c).reduce((n, x) => n + Math.max(0, Number(x.pcs) || 0), 0)]));
    const total = Object.values(balances).reduce((n, v) => n + v, 0);
    if (!total) return [];
    const individual = p.colors.filter((c) => c !== MIXED && balances[c] > 0);
    const individualTotal = individual.reduce((n, c) => n + balances[c], 0);
    const std = innerStandard(p);
    const mixBdl = std ? fixedMixCapacity(std, balances) : Math.floor(individualTotal / p.pack);
    const adjustable = !!std && canAdjustInner(std, balances);
    const canCombine = p.colors.includes(MIXED) && individual.length >= 2 && (mixBdl >= 1 || adjustable);
    const existing = (balances[MIXED] || 0) > 0;
    return [{ code: p.code, total, balances, individual, individualTotal, canCombine, existing, mixBdl, adjustable, colors: availableColors.filter((c) => balances[c] > 0 || c === MIXED && canCombine) }];
  });
}

// lib/production-plan-context.ts
function productionPlanContext(state, product, excludePlanId) {
  const sku = product.code, pack = Number(product.pack) || 1;
  const sum = (entries, color) => entries.filter((r) => r.code === sku && r.color === color).reduce((n, r) => n + Math.max(0, Number(r.pcs) || 0), 0);
  const colors2 = [.../* @__PURE__ */ new Set([...product.colors, ...state.stock.filter((r) => r.code === sku).map((r) => r.color), ...state.loose.filter((r) => r.code === sku).map((r) => r.color)])];
  const stock = colors2.map((color) => {
    const finished = sum(state.stock, color), loose = sum(state.loose, color), minimum = colorMinimum(product, color);
    return { color, finished, bdl: Math.floor(finished / pack), pieces: finished % pack, loose, minimum, short: Math.max(0, minimum - finished) };
  });
  const history = (state.productionPlans || []).filter((p) => p.code === sku && p.id !== excludePlanId).sort((a, b) => b.date.localeCompare(a.date));
  return { stock, history, finished: stock.reduce((n, r) => n + r.finished, 0), bdl: stock.reduce((n, r) => n + r.bdl, 0), pieces: stock.reduce((n, r) => n + r.pieces, 0), loose: stock.reduce((n, r) => n + r.loose, 0) };
}

// lib/trial-reset.ts
var transactionKeys = ["loose", "stock", "orders", "logs", "dispatch", "componentStock", "productionPlans", "stockTakes", "attendanceRecords"];
function trialCounts(s2) {
  return { ...Object.fromEntries(transactionKeys.map((k) => [k, (s2[k] || []).length])), materialPlan: Object.keys(s2.materialPlan || {}).length };
}
function resetTrialTransactions(s2) {
  return { ...s2, loose: [], stock: [], orders: [], logs: [], dispatch: [], componentStock: [], productionPlans: [], stockTakes: [], attendanceRecords: [], materialPlan: {} };
}
function masterSnapshot(s2) {
  const copy = { ...s2 };
  for (const k of transactionKeys) delete copy[k];
  delete copy.materialPlan;
  return JSON.stringify(copy);
}

// lib/staff-permissions.ts
var actions = { Dispatch: ["saveDispatchPlan", "submitDispatchPlan", "cancelDispatchPlan", "executeDispatchPlan"], Production: ["production", "productionPlan", "componentEntry", "assemblyComplete", "attendanceSave", "packingRevision"], Packing: ["packing", "packingRevision", "stockTakeStart", "stockTakeAdd", "stockTakeSync", "stockTakeSave", "stockTakeFinish", "stockTakeRemove"] };
function allowedStaffAction(role, action) {
  return !!actions[role]?.includes(action?.type) && !(action.type === "componentEntry" && action.kind !== "Production");
}
function departmentState(s2, role) {
  if (role === "Dispatch") return {
    products: s2.products.map(({ code, name, category, pack, colors: colors2, photoId }) => ({ code, name, category, pack, colors: colors2, photoId })),
    colors: s2.colors,
    racks: s2.racks,
    stock: s2.stock.map(({ code, color, rack, pcs }) => ({ code, color, rack, pcs })),
    loose: [],
    logs: [],
    orders: s2.orders.map(({ id, orderId, requestId, submitter, ref, party, date: date2, code, color, pcs, remaining, packedAt, contact, city, address }) => ({ id, orderId, requestId, submitter, ref, party, date: date2, code, color, pcs, remaining, packedAt, contact, city, address })),
    dispatch: s2.dispatch.map(({ id, date: date2, ref, party, orderKey: orderKey2, orderLineId, dispatchId, dispatchPlanId, deliveryNote, vehicle, code, color, rack, pcs, pack, extra, notes }) => ({ id, date: date2, ref, party, orderKey: orderKey2, orderLineId, dispatchId, dispatchPlanId, deliveryNote, vehicle, code, color, rack, pcs, pack, extra, notes })),
    dispatchPlans: s2.dispatchPlans || [],
    productionPlans: [],
    components: [],
    componentStock: [],
    stockTakes: [],
    attendanceEmployees: [],
    attendanceRecords: []
  };
  const orders = /* @__PURE__ */ new Map();
  for (const o of s2.orders) {
    if (!(o.remaining > 0)) continue;
    const key3 = JSON.stringify([o.code, o.color]), p = s2.products.find((p3) => p3.code === o.code), r = orders.get(key3) || { id: key3, ref: "Production demand", party: "", date: "", code: o.code, color: o.color, pcs: 0, remaining: 0, packedAt: p?.pack || 1 };
    r.pcs += o.remaining;
    r.remaining += o.remaining;
    orders.set(key3, r);
  }
  const products2 = s2.products.map((p) => {
    const result = { ...p };
    delete result.dealerRate;
    return result;
  });
  const logs = s2.logs.filter((l) => ["Production", "Packing", "Component Production", "Assembly Complete"].includes(l.type)).map((l) => {
    const { contractorPacking, processActual, processStandard, processMonitor, processReason, processDeviationKeys, actualMaterial, ...rest } = l;
    return { ...rest, ...contractorPacking ? { contractorPacking: { contractorName: contractorPacking.contractorName, stdWeightG: contractorPacking.stdWeightG } } : {}, ...role === "Production" ? { processActual, processStandard, processMonitor, processReason, processDeviationKeys, actualMaterial } : {} };
  });
  const manufacturing2 = s2.manufacturing ? { ...s2.manufacturing, machines: s2.manufacturing.machines.map((machine) => {
    const result = { ...machine };
    delete result.hourlyCost;
    return result;
  }), ...role === "Packing" ? { standards: [] } : {} } : void 0;
  const productionPlans = s2.productionPlans?.map((p) => role === "Packing" ? { ...p, processStandard: void 0 } : p);
  const departmentData = { ...s2 };
  delete departmentData.primaryDiscounts;
  delete departmentData.dispatchPlans;
  return { ...departmentData, products: products2, logs, manufacturing: manufacturing2, productionPlans, productionSuggestions: productionSuggestions(s2), orders: [...orders.values()], dispatch: [], attendanceEmployees: role === "Production" ? s2.attendanceEmployees : [], attendanceRecords: role === "Production" ? s2.attendanceRecords : [], stockTakes: role === "Packing" ? s2.stockTakes : [], packingContractor: s2.packingContractor ? { name: s2.packingContractor.name } : void 0 };
}

// tests/operations.test.ts
var s = initial();
assert.equal(s.products.length, 107);
assert.ok(s.products.flatMap((p) => p.colors).length > 150);
var base = { date: "2026-12-22", code: "G513", color: "Blue" };
apply(s, { ...base, type: "production", qty: 100, operator: "Operator 1", machine: "Machine 1" });
apply(s, { ...base, type: "packing", qty: 4, unit: "BDL", rack: "A-01", team: "Team A" });
assert.equal(s.loose[0].pcs, 20);
assert.equal(s.stock[0].pcs, 80);
assert.throws(() => apply(structuredClone(s), { ...base, type: "packing", qty: 2, unit: "BDL", rack: "A-01", team: "Team A" }));
apply(s, { ...base, type: "transfer", qty: 1, unit: "BDL", rack: "A-01", to: "A-02" });
assert.equal(s.stock[0].pcs, 60);
assert.equal(s.stock[1].pcs, 20);
apply(s, { ...base, type: "order", qty: 3, unit: "BDL", party: "Test" });
var order = s.orders[0];
assert.equal(order.remaining, 60);
assert.throws(() => apply(structuredClone(s), { type: "dispatch", date: base.date, order: order.id, rack: "A-02", qty: 2, unit: "BDL" }));
apply(s, { type: "dispatch", date: base.date, order: order.id, rack: "A-01", qty: 2, unit: "BDL" });
assert.equal(order.remaining, 20);
assert.equal(s.stock[0].pcs, 20);
apply(s, { type: "dispatch", date: base.date, order: order.id, rack: "A-02", qty: 1, unit: "BDL" });
assert.equal(order.remaining, 0);
assert.equal(s.dispatch.length, 2);
apply(s, { type: "rack", old: "A-01", name: "RACK-01" });
assert.equal(s.stock[0].rack, "RACK-01");
apply(s, { type: "color", old: "Blue", name: "Royal Blue" });
assert.ok(s.products[0].colors.includes("Royal Blue"));
assert.equal(s.stock[0].color, "Royal Blue");
console.log("Production, packing, transfer, partial dispatch, negative stock, and master rename checks passed.");
var m = initial();
assert.ok(m.products.every((p) => p.colors.includes("Mixed Color")));
assert.throws(() => apply(m, { ...base, type: "order", qty: 20, unit: "PCS", party: "Test" }), /BDL only/);
apply(m, { ...base, type: "production", qty: 50, operator: "Test", machine: "M1" });
apply(m, { ...base, color: "Orange", type: "production", qty: 30, operator: "Test", machine: "M1" });
assert.throws(() => apply(structuredClone(m), { ...base, color: "Mixed Color", type: "packing", qty: 2, unit: "BDL", rack: "A-01", team: "A", mixMode: "combine", mix: { Blue: 20, Orange: 10 } }), /total must equal/);
apply(m, { ...base, color: "Mixed Color", type: "packing", qty: 2, unit: "BDL", rack: "A-01", team: "A", mixMode: "combine", mix: { Blue: 20, Orange: 20 } });
assert.equal(m.stock.find((x) => x.color === "Mixed Color")?.pcs, 40);
assert.equal(m.loose.find((x) => x.color === "Blue")?.pcs, 30);
assert.equal(m.loose.find((x) => x.color === "Orange")?.pcs, 10);
apply(m, { ...base, color: "Mixed Color", type: "order", qty: 2, unit: "BDL", party: "Test" });
apply(m, { type: "dispatch", order: m.orders[0].id, rack: "A-01", qty: 2, unit: "BDL" });
assert.equal(m.orders[0].remaining, 0);
assert.equal(m.stock.find((x) => x.color === "Mixed Color")?.pcs, 0);
var legacy = initial();
legacy.colors = ["Mixed", "Blue"];
legacy.products[0].colors = ["Mixed", "Blue"];
legacy.stock = [{ code: legacy.products[0].code, color: "Mixed", rack: "A-01", pcs: 30 }, { code: legacy.products[0].code, color: "Mixed Color", rack: "A-01", pcs: 20 }];
normalize(legacy);
assert.equal(legacy.stock.length, 1);
assert.equal(legacy.stock[0].pcs, 50);
assert.equal(legacy.stock[0].color, "Mixed Color");
normalize(legacy);
assert.equal(legacy.stock[0].pcs, 50);
console.log("BDL-only sales order, Mixed Color master upgrade, packing split, and dispatch tests passed.");
assert.equal(Object.keys(dealerRates).length, 107);
assert.equal(Object.keys(productPhotos).length, 107);
assert.ok(initial().products.every((p) => dealerRates[p.code] > 0 && productPhotos[p.code]));
var rate = priceLine(386, 20);
assert.equal(rate.grossPaise, 772e3);
assert.equal(rate.basicPaise + rate.taxPaise, rate.grossPaise);
var priced = initial();
apply(priced, { ...base, type: "order", qty: 1, unit: "BDL", party: "Test" });
assert.equal(priced.orders[0].grossPaise, 772e3);
assert.equal(priced.orders[0].basicPaise + priced.orders[0].taxPaise, 772e3);
console.log("All 107 rates/photos matched; GST split and order-rate snapshot passed.");
var ms = initial();
var mp = ms.products.find((p) => p.code === "G513");
var levels = mp.colors.map((c) => ({ color: c, qty: c === "Blue" ? 3 : c === "Orange" ? 1 : c === "Mixed Color" ? 2 : 0, unit: "BDL" }));
apply(ms, { type: "minimums", code: "G513", levels });
assert.equal(colorMinimum(mp, "Blue"), 60);
assert.equal(colorMinimumBdl(mp, "Blue"), 3);
assert.equal(minimumText(60, 20), "3 BDL (60 PCS)");
assert.throws(() => apply(ms, { type: "minimums", code: "G513", levels: levels.map((l) => ({ ...l, unit: "PCS" })) }), /whole number in BDL/);
assert.equal(colorMinimum(mp, "Orange"), 20);
assert.equal(colorMinimum(mp, "Mixed Color"), 40);
for (const [color, rack, qty] of [["Blue", "A-01", 20], ["Blue", "A-02", 20], ["Orange", "A-01", 10], ["Mixed Color", "B-01", 50]]) apply(ms, { type: "opening", code: "G513", color, rack, qty, unit: "PCS" });
var rows = minimumRows(ms).filter((x) => x.code === "G513");
assert.equal(rows.find((x) => x.color === "Blue")?.shortage, 20);
assert.equal(rows.find((x) => x.color === "Orange")?.shortage, 10);
assert.equal(rows.find((x) => x.color === "Mixed Color")?.shortage, 0);
assert.equal(rows.find((x) => x.color === "Green")?.min, 0);
assert.throws(() => apply(ms, { type: "minimums", code: "G513", levels: levels.map((l) => l.color === "Blue" ? { ...l, qty: -1 } : l) }), /whole number/);
apply(ms, { type: "color", old: "Blue", name: "Royal Blue" });
assert.equal(colorMinimum(mp, "Royal Blue"), 60);
assert.equal(minimumRows(ms).find((x) => x.code === "G513" && x.color === "Royal Blue")?.stock, 40);
mp.minBdl = 10;
assert.equal(minimumRows(ms).find((x) => x.code === "G513" && x.overall)?.shortage, 100);
console.log("Colour-wise minimum BDL, stock across racks, Mixed Color, rename and legacy overall thresholds passed.");
var batch = initial();
apply(batch, { type: "orderBatch", date: base.date, party: "Group Test", ref: "SO-GROUP", lines: [{ code: "G513", color: "Blue", qty: 2 }, { code: "S262", color: "Orange", qty: 3 }] });
assert.equal(batch.orders.length, 2);
var grouped = groupOrders(batch.orders, batch.stock);
assert.equal(grouped.length, 1);
assert.equal(grouped[0].items.length, 2);
assert.equal(grouped[0].orderedBdl, 5);
assert.equal(grouped[0].totalPcs, 85);
assert.equal(grouped[0].grossPaise, batch.orders.reduce((a, x) => a + x.grossPaise, 0));
assert.equal(grouped[0].status, "Pending");
assert.throws(() => apply(batch, { type: "orderBatch", date: base.date, party: "Group Test", ref: "SO-BAD", lines: [{ code: "G513", color: "Blue", qty: 1 }, { code: "BAD", color: "Orange", qty: 2 }] }));
assert.equal(batch.orders.length, 2);
apply(batch, { type: "opening", code: "G513", color: "Blue", rack: "A-01", qty: 40, unit: "PCS" });
apply(batch, { type: "opening", code: "S262", color: "Orange", rack: "A-02", qty: 45, unit: "PCS" });
grouped = groupOrders(batch.orders, batch.stock);
assert.equal(grouped[0].short, false);
var one = batch.orders.find((x) => x.code === "G513");
var two = batch.orders.find((x) => x.code === "S262");
assert.throws(() => apply(batch, { type: "dispatchBatch", orderKey: orderKey(one), lines: [{ order: one.id, qty: 1, unit: "BDL", rack: "A-01" }, { order: two.id, qty: 99, unit: "BDL", rack: "A-02" }] }));
assert.equal(batch.dispatch.length, 0);
assert.equal(batch.orders.find((x) => x.id === one.id)?.remaining, 40);
apply(batch, { type: "dispatchBatch", date: base.date, orderKey: orderKey(one), lines: [{ order: one.id, qty: 1, unit: "BDL", rack: "A-01" }, { order: two.id, qty: 3, unit: "BDL", rack: "A-02" }], invoice: "INV1" });
grouped = groupOrders(batch.orders, batch.stock);
assert.equal(grouped[0].status, "Part dispatched");
assert.equal(grouped[0].pendingBdl, 1);
assert.equal(batch.dispatch.length, 2);
assert.equal(batch.dispatch[0].dispatchId, batch.dispatch[1].dispatchId);
apply(batch, { type: "dispatchBatch", orderKey: orderKey(one), lines: [{ order: one.id, qty: 1, unit: "BDL", rack: "A-01" }] });
assert.equal(groupOrders(batch.orders, batch.stock)[0].status, "Completed");
var old = [{ id: "1", ref: "OLD", party: "Test", date: "2026-12-22", code: "G513", color: "Blue", pcs: 20, remaining: 20, packedAt: 20 }, { id: "2", ref: "OLD", party: "Test", date: "2026-12-22", code: "S262", color: "Orange", pcs: 15, remaining: 15, packedAt: 15 }, { id: "3", ref: "OLD", party: "Other", date: "2026-12-22", code: "S262", color: "Orange", pcs: 15, remaining: 15, packedAt: 15 }];
assert.equal(groupOrders(old, []).length, 2);
assert.equal(groupOrders(old, [])[0].items.length, 2);
console.log("Order-wise grouping, totals, atomic multi-item submission, atomic partial dispatch, and legacy grouping passed.");
var pk = initial();
assert.equal(packingAvailability(pk.products, pk.loose).length, 0);
var pa = { ...base, operator: "Op", machine: "M1" };
apply(pk, { ...pa, type: "production", qty: 20 });
apply(pk, { ...pa, type: "production", color: "Orange", qty: 10 });
var ready = packingAvailability(pk.products, pk.loose);
assert.equal(ready.length, 1);
assert.equal(ready[0].code, "G513");
assert.equal(ready[0].total, 30);
assert.deepEqual(ready[0].individual, ["Blue", "Orange"]);
assert.ok(ready[0].canCombine);
assert.ok(ready[0].colors.includes("Mixed Color"));
apply(pk, { ...base, type: "packing", qty: 1, unit: "BDL", rack: "A-01", team: "A" });
ready = packingAvailability(pk.products, pk.loose);
assert.equal(ready[0].total, 10);
assert.deepEqual(ready[0].colors, ["Orange"]);
assert.equal(ready[0].canCombine, false);
apply(pk, { ...base, color: "Orange", type: "packing", qty: 10, unit: "PCS", rack: "A-01", team: "A" });
assert.equal(packingAvailability(pk.products, pk.loose).length, 0);
apply(pk, { ...pa, color: "Mixed Color", type: "production", qty: 20 });
ready = packingAvailability(pk.products, pk.loose);
assert.deepEqual(ready[0].colors, ["Mixed Color"]);
assert.equal(ready[0].existing, true);
assert.equal(ready[0].canCombine, false);
console.log("Packing selector only includes unconsumed production products and available colours, including valid mixed sources.");
var inner = initial();
var ip = inner.products.find((p) => p.code === "G513");
var standard = { pcsPerInner: 4, innersPerBdl: 5, mix: { Blue: 2, Orange: 1, Green: 1 } };
assert.throws(() => apply(inner, { type: "innerStandard", code: ip.code, enabled: true, standard: { ...standard, innersPerBdl: 4 } }), /must equal standard/);
assert.throws(() => apply(inner, { type: "innerStandard", code: ip.code, enabled: true, standard: { ...standard, mix: { Blue: 4 } } }), /at least two/);
apply(inner, { type: "innerStandard", code: ip.code, enabled: true, standard });
assert.deepEqual(innerStandard(ip), standard);
assert.deepEqual(fixedMix(standard, 2), [{ color: "Blue", pcs: 20 }, { color: "Orange", pcs: 10 }, { color: "Green", pcs: 10 }]);
for (const [color, qty] of [["Blue", 70], ["Orange", 25], ["Green", 15]]) apply(inner, { ...base, type: "production", color, qty, operator: "Op", machine: "M1" });
assert.equal(fixedMixCapacity(standard, { Blue: 70, Orange: 25, Green: 15 }), 3);
assert.equal(packingAvailability(inner.products, inner.loose)[0].mixBdl, 3);
var mixPack = { ...base, type: "packing", color: "Mixed Color", unit: "BDL", qty: 2, rack: "A-01", team: "A", mixMode: "combine" };
assert.throws(() => apply(structuredClone(inner), { ...mixPack, mix: { Blue: 30, Orange: 10 } }), /fixed inner packing/);
assert.throws(() => apply(structuredClone(inner), { ...mixPack, qty: 4 }), /Insufficient Green/);
apply(inner, mixPack);
assert.equal(inner.loose.find((x) => x.color === "Blue")?.pcs, 50);
assert.equal(inner.loose.find((x) => x.color === "Orange")?.pcs, 15);
assert.equal(inner.loose.find((x) => x.color === "Green")?.pcs, 5);
assert.equal(inner.logs[0].innerPacking.totalInners, 10);
assert.equal(inner.stock.find((x) => x.color === "Mixed Color")?.pcs, 40);
assert.throws(() => apply(structuredClone(inner), { ...base, type: "packing", qty: 4, unit: "PCS", rack: "A-01", team: "A" }), /complete master BDL/);
apply(inner, { ...base, type: "packing", qty: 1, unit: "BDL", rack: "A-01", team: "A" });
assert.equal(inner.logs[0].innerPacking.totalInners, 5);
assert.equal(inner.logs[0].innerPacking.source, "single colour");
assert.equal(inner.loose.find((x) => x.color === "Blue")?.pcs, 30);
apply(inner, { ...base, type: "production", color: "Mixed Color", qty: 20, operator: "Op", machine: "M1" });
assert.throws(() => apply(structuredClone(inner), { ...mixPack, qty: 1, mixMode: "existing" }), /Confirm already mixed/);
apply(inner, { ...mixPack, qty: 1, mixMode: "existing", confirmInnerMix: true });
apply(inner, { type: "color", old: "Blue", name: "Royal Blue" });
assert.equal(innerStandard(ip)?.mix["Royal Blue"], 2);
apply(inner, { type: "innerStandard", code: ip.code, enabled: false });
assert.equal(innerStandard(ip), null);
console.log("Fixed SKU inner packing, automatic mixed recipe, single-colour bundles, stock limits and colour rename passed.");
var mat = initial();
var make = (code, type, onHand, weightG = 0) => apply(mat, { type: "material", material: { code, name: code, type, spec: "Sample size", supplier: "Sample supplier", onHand, weightG } });
make("LIN-01", "Plastic Liner", 8, 10);
make("BOX-01", "Corrugated Box", null, 100);
make("BAG-01", "Plastic Raffia Bag", 1);
make("SHEET-01", "Corrugated Sheet", null);
apply(mat, { type: "innerStandard", code: "G513", enabled: true, standard: { pcsPerInner: 4, innersPerBdl: 5, mix: { Blue: 2, Orange: 1, Green: 1 } } });
apply(mat, { type: "materialLines", code: "G513", lines: [{ materialCode: "LIN-01", stage: "inner", qty: 1 }, { materialCode: "BOX-01", stage: "inner", qty: 1 }, { materialCode: "BOX-01", stage: "master", qty: 1 }, { materialCode: "BAG-01", stage: "master", qty: 1 }, { materialCode: "SHEET-01", stage: "master", qty: 2 }] });
apply(mat, { type: "materialLines", code: "G504", lines: [{ materialCode: "BAG-01", stage: "master", qty: 2 }, { materialCode: "SHEET-01", stage: "master", qty: 1 }] });
assert.throws(() => apply(mat, { type: "materialLines", code: "G504", lines: [{ materialCode: "LIN-01", stage: "inner", qty: 1 }] }), /Set Inner Packing Standard/);
assert.throws(() => apply(mat, { type: "materialLines", code: "G513", lines: [{ materialCode: "BAG-01", stage: "inner", qty: 1 }] }), /valid material/);
assert.throws(() => apply(mat, { type: "innerStandard", code: "G513", enabled: false }), /Remove inner packing material/);
apply(mat, { type: "materialPlan", plan: { G513: 2, G504: 3, R105: 1 } });
var mr = materialRequirements(mat.products, mat.materials, mat.materialPlan);
assert.equal(mr.rows.find((x) => x.code === "LIN-01")?.required, 10);
assert.equal(mr.rows.find((x) => x.code === "LIN-01")?.purchase, 2);
assert.equal(mr.rows.find((x) => x.code === "BOX-01")?.required, 12);
assert.equal(mr.rows.find((x) => x.code === "BOX-01")?.requiredKg, 1.2);
assert.equal(mr.rows.find((x) => x.code === "BAG-01")?.required, 8);
assert.equal(mr.rows.find((x) => x.code === "BAG-01")?.purchase, 7);
assert.deepEqual(mr.missing, ["R105"]);
apply(mat, { ...base, type: "production", qty: 20, operator: "Op", machine: "M1" });
apply(mat, { ...base, type: "packing", qty: 1, unit: "BDL", rack: "A-01", team: "A" });
assert.equal(mat.logs[0].materialUsage.find((x) => x.code === "LIN-01")?.pcs, 5);
assert.equal(mat.materials.find((x) => x.code === "LIN-01")?.onHand, 8);
apply(mat, { ...base, type: "order", qty: 2, unit: "BDL", party: "Test" });
assert.equal(pendingMaterialPlan(mat).G513, 2);
console.log("Shared packing materials, inner/master component usage, purchase plan aggregation, missing BOM and packing history passed.");
var planState = initial();
var planProduct = planState.products.find((p) => p.code === "G513");
apply(planState, { type: "innerStandard", code: "G513", enabled: true, standard: { pcsPerInner: 4, innersPerBdl: 5, mix: { Blue: 2, Orange: 1, Green: 1 } } });
var recipe = perBundleRecipe(planProduct);
assert.deepEqual(recipe, { Blue: 10, Orange: 5, Green: 5 });
var available = { Blue: 100, Orange: 65, Green: 30, "Mixed Color": 20 };
assert.equal(mixedCapacity(planProduct, available, recipe), 6);
var plan = calculatePlan(planProduct, available, recipe, 4);
assert.equal(plan.mixed, 4);
assert.equal(plan.singleBdl, 5);
assert.equal(plan.existingMixedBdl, 1);
assert.equal(plan.totalBdl, 10);
assert.equal(plan.leftover, 15);
assert.equal(plan.rows.find((r) => r.color === "Blue")?.remaining, 0);
assert.equal(plan.rows.find((r) => r.color === "Orange")?.remaining, 5);
assert.equal(plan.rows.find((r) => r.color === "Green")?.remaining, 10);
assert.equal(calculatePlan(planProduct, available, recipe, 99).mixed, 6);
assert.equal(calculatePlan(planProduct, available, { Blue: 20 }, 4).mixed, 0);
assert.equal(calculatePlan(planProduct, available, recipe, 4, { Blue: 1 }).singleBdl, 3);
apply(planState, { ...base, type: "order", qty: 3, unit: "BDL", party: "Test" });
apply(planState, { ...base, color: "Mixed Color", type: "order", qty: 5, unit: "BDL", party: "Test" });
assert.equal(demandMixed(planState, planProduct, available, recipe), 4);
console.log("Packing planner fixed mix capacity, available colour consumption, single balance and demand reservation passed.");
var adjustedBatch = initial();
var bp = adjustedBatch.products.find((p) => p.code === "G513");
apply(adjustedBatch, { type: "innerStandard", code: bp.code, enabled: true, standard: { pcsPerInner: 4, innersPerBdl: 5, mix: { Blue: 2, Orange: 1, Green: 1 } } });
for (const [color, qty] of [["Blue", 30], ["Orange", 30], ["Green", 2]]) apply(adjustedBatch, { ...base, type: "production", color, qty, operator: "Op", machine: "M1" });
var cap = packingAvailability(adjustedBatch.products, adjustedBatch.loose)[0];
assert.equal(cap.mixBdl, 0);
assert.equal(cap.adjustable, true);
assert.equal(cap.canCombine, true);
assert.ok(cap.colors.includes("Mixed Color"));
assert.equal(canAdjustInner(innerStandard(bp), cap.balances), true);
var changed = { Blue: 2, Orange: 2, Green: 0 };
assert.deepEqual(batchInnerStandard(bp, changed)?.mix, { Blue: 2, Orange: 2 });
var adj = { ...base, type: "packing", color: "Mixed Color", qty: 2, unit: "BDL", rack: "A-01", team: "A", mixMode: "combine", adjustInnerMix: true, batchMix: changed, adjustmentReason: "Green shortage" };
assert.throws(() => apply(structuredClone(adjustedBatch), { ...adj, batchMix: { Blue: 1, Orange: 2 } }), /equal fixed PCS per Inner/);
assert.throws(() => apply(structuredClone(adjustedBatch), { ...adj, batchMix: { Blue: 4 } }), /two or more/);
assert.throws(() => apply(structuredClone(adjustedBatch), { ...adj, qty: 4 }), /Insufficient/);
assert.throws(() => apply(structuredClone(adjustedBatch), { ...adj, adjustmentReason: "" }), /Enter a reason/);
apply(adjustedBatch, adj);
assert.equal(adjustedBatch.loose.find((x) => x.color === "Blue")?.pcs, 10);
assert.equal(adjustedBatch.loose.find((x) => x.color === "Orange")?.pcs, 10);
assert.equal(adjustedBatch.loose.find((x) => x.color === "Green")?.pcs, 2);
assert.equal(adjustedBatch.stock.find((x) => x.color === "Mixed Color")?.pcs, 40);
assert.deepEqual(bp.innerStandard.mix, { Blue: 2, Orange: 1, Green: 1 });
assert.deepEqual(adjustedBatch.logs[0].innerPacking.batchMix, { Blue: 2, Orange: 2 });
assert.equal(adjustedBatch.logs[0].innerPacking.adjustmentReason, "Green shortage");
console.log("Batch-only mixing adjustment handles shortage, validates inner count and preserves original standard.");
var rs = initial();
apply(rs, { ...base, type: "production", qty: 100, operator: "Op", machine: "M1" });
apply(rs, { ...base, color: "Orange", type: "production", qty: 60, operator: "Op", machine: "M1" });
apply(rs, { ...base, type: "packing", qty: 2, unit: "BDL", rack: "A-01", team: "A" });
apply(rs, { ...base, color: "Mixed Color", type: "packing", qty: 1, unit: "BDL", rack: "A-01", team: "A", mixMode: "combine", mix: { Blue: 10, Orange: 10 } });
apply(rs, { ...base, color: "Orange", type: "packing", qty: 5, unit: "PCS", rack: "A-01", team: "A" });
var report = packingReport(rs, base.date, base.date);
var rt = reportTotals(report);
assert.equal(rt.packedBdl, 3);
assert.equal(rt.mixedBdl, 1);
assert.equal(rt.singleBdl, 2);
assert.equal(rt.packedLoose, 5);
assert.equal(rt.packedPcs, 65);
assert.equal(rt.leftPcs, 95);
assert.equal(report.find((r) => r.color === "Blue")?.leftPcs, 50);
assert.equal(report.find((r) => r.color === "Blue")?.mixedUsed, 10);
assert.equal(report.find((r) => r.color === "Orange")?.leftPcs, 45);
assert.equal(reportTotals(packingReport(rs, "2000-01-01", "2000-01-01")).packedBdl, 0);
assert.equal(reportTotals(packingReport(rs, "2000-01-01", "2000-01-01")).leftPcs, 95);
assert.equal(packingLogUnits({ pcs: 42 }, { pack: 20 }).bdl, 2);
assert.equal(packingLogUnits({ pcs: 42 }, { pack: 20 }).loose, 2);
assert.equal(packingLogUnits({ pcs: 42 }, { pack: 20 }).estimated, true);
assert.equal(packingLogUnits({ pcs: 40, unit: "BDL", packedAt: 20 }, { pack: 10 }).bdl, 2);
console.log("Final packing report reconciles actual BDL, mixed input usage, packed PCS, current leftover and historical pack snapshots.");
var cp = initial();
apply(cp, { type: "productWeights", weights: [{ code: "G513", stdWeightG: 500 }] });
apply(cp, { type: "packingContractor", name: "Contractor 1", ratePerKg: 2.5 });
apply(cp, { ...base, type: "production", qty: 100, operator: "A", machine: "M1" });
apply(cp, { ...base, type: "packing", qty: 1, unit: "BDL", rack: "A-01", contractorPacking: true });
var cr = contractorReport(cp, "2026-12");
assert.equal(cr.totals.pcs, 20);
assert.equal(cr.totals.kg, 10);
assert.equal(cr.totals.payable, 25);
apply(cp, { type: "productWeights", weights: [{ code: "G513", stdWeightG: 600 }] });
apply(cp, { type: "packingContractor", name: "Contractor 1", ratePerKg: 3 });
apply(cp, { ...base, type: "packing", qty: 5, unit: "PCS", rack: "A-01", contractorPacking: true });
cr = contractorReport(cp, "2026-12");
assert.equal(cr.totals.kg, 13);
assert.equal(cr.totals.payable, 34);
assert.equal(cr.totals.estimated, 0);
apply(cp, { ...base, type: "packing", qty: 5, unit: "PCS", rack: "A-01", team: "Team A" });
assert.equal(contractorReport(cp, "2026-12").totals.pcs, 25);
assert.equal(contractorReport(cp, "2026-12", true).totals.pcs, 30);
assert.equal(contractorReport(cp, "2026-11").totals.pcs, 0);
var missing = initial();
apply(missing, { ...base, type: "production", qty: 40, operator: "A", machine: "M1" });
apply(missing, { ...base, type: "packing", qty: 1, unit: "BDL", rack: "A-01", contractorPacking: true });
assert.equal(contractorReport(missing, "2026-12").totals.missingWeight, 1);
assert.equal(contractorReport(missing, "2026-12").totals.missingRate, 1);
apply(missing, { type: "productWeights", weights: [{ code: "G513", stdWeightG: 500 }] });
apply(missing, { type: "packingContractor", name: "A", ratePerKg: 2.5 });
assert.equal(contractorReport(missing, "2026-12").totals.payable, 25);
assert.equal(contractorReport(missing, "2026-12").totals.estimated, 1);
assert.throws(() => apply(cp, { type: "productWeights", weights: [{ code: "G513", stdWeightG: -5 }] }));
console.log("Contractor weights, rate snapshots, month filters, legacy inclusion, and missing-master reporting passed.");
var cm = initial();
apply(cm, { type: "material", material: { code: "SHEET-A", name: "Sheet A", type: "Corrugated Sheet", size: "20 \xD7 30 inch", spec: "3 ply", weightG: 0, onHand: 100 } });
apply(cm, { type: "materialLines", code: "G513", lines: [{ materialCode: "SHEET-A", stage: "master", qty: 2 }] });
apply(cm, { ...base, type: "production", qty: 100, operator: "X", machine: "M" });
apply(cm, { ...base, type: "packing", qty: 2, unit: "BDL", rack: "A-01", contractorPacking: true, materialActual: { "SHEET-A|master": 5 } });
assert.equal(cm.logs[0].materialUsage[0].pcs, 5);
assert.equal(cm.logs[0].materialUsage[0].standardPcs, 4);
assert.equal(cm.logs[0].materialUsage[0].size, "20 \xD7 30 inch");
assert.throws(() => apply(cm, { ...base, type: "packing", qty: 1, unit: "BDL", rack: "A-01", materialActual: { "SHEET-A|master": -1 } }));
assert.equal(cm.loose[0].pcs, 60);
apply(cm, { type: "material", editing: true, material: { code: "SHEET-A", name: "Sheet A", type: "Corrugated Sheet", size: "25 \xD7 30 inch", spec: "3 ply", weightG: 0, onHand: 100 } });
apply(cm, { ...base, type: "packing", qty: 1, unit: "BDL", rack: "A-01" });
apply(cm, { ...base, type: "packing", qty: 5, unit: "PCS", rack: "A-01" });
apply(cm, { ...base, type: "packing", qty: 5, unit: "PCS", rack: "A-01", materialActual: { "SHEET-A|master": 1 } });
var consumption = packingConsumptionReport(cm, "2026-12-01", "2026-12-31");
assert.equal(consumption.summary.length, 2);
assert.equal(consumption.summary.find((x) => x.size === "20 \xD7 30 inch")?.actual, 5);
assert.equal(consumption.summary.find((x) => x.size === "25 \xD7 30 inch")?.pcs, 3);
assert.equal(consumption.unknown, 1);
assert.equal(consumption.missing, 0);
assert.equal(packingConsumptionReport(cm, "2026-11-01", "2026-11-30").rows.length, 0);
assert.equal(cm.materials[0].onHand, 100);
assert.equal(packingMaterialUsage(cm.products.find((p) => p.code === "G513"), 20, cm.materials)[0].pcs, 2);
console.log("Packing material size snapshots, actual usage overrides, partial quantities, date filters and aggregation passed.");
var pp = initial();
var ppSku = pp.products.find((p) => p.code === "G513");
apply(pp, { type: "component", component: { code: "HANDLE", name: "Handle", colors: ["Common"] } });
apply(pp, { type: "component", component: { code: "LID", name: "Matching lid", colors: ppSku.colors.filter((c) => c !== "Mixed Color") } });
apply(pp, { type: "assemblyBom", code: "G513", lines: [{ componentCode: "HANDLE", qty: 1, colorMode: "fixed", fixedColor: "Common" }, { componentCode: "LID", qty: 1, colorMode: "same" }] });
var planInput = { type: "productionPlan", code: "G513", date: "2026-12-22", mixedBdl: 2, mix: { Blue: 10, Orange: 10 }, singles: { Blue: 1 } };
apply(pp, planInput);
var ppPlan = pp.productionPlans[0];
assert.equal(ppPlan.rows.find((r) => r.color === "Blue")?.target, 40);
assert.equal(ppPlan.rows.find((r) => r.color === "Orange")?.target, 20);
assert.equal(ppPlan.requirements.find((r) => r.code === "HANDLE")?.pcs, 60);
assert.equal(planReadiness(pp, ppPlan).find((r) => r.code === "HANDLE")?.short, 60);
assert.throws(() => apply(pp, { type: "releaseProductionPlan", planId: ppPlan.id }), /short/);
assert.throws(() => apply(pp, { ...base, type: "production", qty: 20, operator: "A", machine: "M" }), /Assembly parts short/);
var compEntry = (code, color, qty) => apply(pp, { type: "componentEntry", kind: "Production", date: base.date, code, color, qty, operator: "A", machine: "M" });
compEntry("HANDLE", "Common", 60);
compEntry("LID", "Blue", 40);
compEntry("LID", "Orange", 20);
apply(pp, { type: "releaseProductionPlan", planId: ppPlan.id });
assert.equal(ppPlan.status, "Released");
assert.equal(componentAvailable(pp, "HANDLE", "Common"), 0);
apply(pp, planInput);
var second = pp.productionPlans[0];
assert.throws(() => apply(pp, { type: "releaseProductionPlan", planId: second.id }), /short/);
assert.throws(() => apply(pp, { ...base, type: "production", qty: 41, operator: "A", machine: "M", planId: ppPlan.id }), /Assembly parts short/);
apply(pp, { ...base, type: "production", qty: 40, operator: "A", machine: "M", planId: ppPlan.id });
assert.equal(pp.loose.length, 0);
assert.throws(() => apply(pp, { type: "cancelProductionPlan", planId: ppPlan.id }), /pending assembly/);
assert.throws(() => apply(pp, { ...base, type: "assemblyComplete", qty: 41, operator: "A", planId: ppPlan.id }), /exceeds/);
apply(pp, { ...base, type: "assemblyComplete", qty: 40, operator: "A", planId: ppPlan.id });
assert.equal(pp.loose[0].pcs, 40);
assert.equal(ppPlan.reserved.find((r) => r.code === "HANDLE")?.pcs, 20);
apply(pp, { ...base, color: "Orange", type: "production", qty: 20, operator: "A", machine: "M", planId: ppPlan.id });
apply(pp, { ...base, color: "Orange", type: "assemblyComplete", qty: 20, operator: "A", planId: ppPlan.id });
assert.equal(ppPlan.status, "Completed");
assert.ok(ppPlan.reserved.every((r) => r.pcs === 0));
apply(pp, { type: "cancelProductionPlan", planId: second.id });
var p2 = initial();
apply(p2, { type: "productionPlan", code: "G513", date: base.date, mixedBdl: 0, singles: { Blue: 1 } });
var noBOM = p2.productionPlans[0];
apply(p2, { type: "releaseProductionPlan", planId: noBOM.id });
apply(p2, { ...base, type: "production", qty: 20, operator: "A", machine: "M", planId: noBOM.id });
assert.equal(noBOM.status, "Completed");
assert.equal(p2.loose[0].pcs, 20);
assert.throws(() => buildPlan(p2, { ...planInput, mix: { Blue: 10, Orange: 5 } }), /equal/);
var can = initial();
apply(can, { type: "component", component: { code: "HANDLE", name: "Handle", colors: ["Common"] } });
apply(can, { type: "assemblyBom", code: "G513", lines: [{ componentCode: "HANDLE", qty: 2, colorMode: "fixed", fixedColor: "Common" }] });
apply(can, { type: "componentEntry", kind: "Opening Stock", code: "HANDLE", color: "Common", qty: 40 });
apply(can, { type: "productionPlan", code: "G513", date: base.date, singles: { Blue: 1 } });
var cpPlan = can.productionPlans[0];
apply(can, { type: "releaseProductionPlan", planId: cpPlan.id });
assert.equal(componentAvailable(can, "HANDLE", "Common"), 0);
apply(can, { type: "cancelProductionPlan", planId: cpPlan.id });
assert.equal(componentAvailable(can, "HANDLE", "Common"), 40);
console.log("Production plan mix, colour-wise targets, shared component reservation, release gating, assembly WIP, completion and cancellation passed.");
var lp = initial();
apply(lp, planInput);
var lplan = lp.productionPlans[0];
apply(lp, { type: "releaseProductionPlan", planId: lplan.id });
apply(lp, { ...base, type: "production", qty: 40, operator: "A", machine: "M", planId: lplan.id });
apply(lp, { ...base, color: "Orange", type: "production", qty: 5, operator: "A", machine: "M", planId: lplan.id });
var revisionInput = { type: "packingRevision", planId: lplan.id, mix: { Blue: 10, Orange: 10 }, reason: "Machine breakdown", mixedBdl: 0, singles: { Blue: 2 } };
assert.throws(() => apply(lp, { ...revisionInput, mixedBdl: 2 }), /exceeds/);
apply(lp, revisionInput);
var rid = lplan.packingRevisions[0].id;
var entry = { ...base, type: "packing", qty: 2, unit: "BDL", rack: "A-01", productionPackingPlanId: lplan.id, packingRevisionId: rid };
assert.throws(() => apply(lp, { ...entry, qty: 3 }), /exceeds/);
apply(lp, entry);
assert.equal(planPackingStatus(lp, lplan).packed.Blue, 2);
assert.equal(planPackingStatus(lp, lplan).available.Blue, 0);
assert.equal(lplan.mixedBdl, 2);
assert.equal(lplan.rows.find((r) => r.color === "Blue")?.singleBdl, 1);
assert.throws(() => apply(lp, entry), /exceeds/);
apply(lp, { ...base, color: "Orange", type: "production", qty: 15, operator: "A", machine: "M", planId: lplan.id });
assert.equal(lplan.packingRevisions.length, 1, "normal planned output cannot override a manual packing revision");
apply(lp, { ...revisionInput, reason: "Machine restarted", singles: { Orange: 1 } });
assert.equal(planPackingStatus(lp, lplan).singles.Orange, 1);
assert.equal(lplan.packingRevisions.length, 2);
assert.throws(() => apply(lp, { ...entry, color: "Orange", qty: 1 }), /changed/);
apply(lp, { ...entry, color: "Orange", qty: 1, packingRevisionId: lplan.packingRevisions[1].id });
assert.equal(planPackingStatus(lp, lplan).available.Orange, 0);
console.log("Linked packing revisions, shortage limits, immutable original plan and actual packing checks passed.");
var pc = initial();
var pcItem = pc.products.find((p) => p.code === "G513");
apply(pc, { ...base, type: "opening", qty: 1, unit: "BDL", rack: "A-01" });
apply(pc, { ...base, type: "opening", qty: 5, unit: "PCS", rack: "A-02" });
apply(pc, { ...base, color: "Mixed Color", type: "opening", qty: 2, unit: "BDL", rack: "A-01" });
apply(pc, { ...base, type: "production", qty: 13, operator: "A", machine: "M" });
apply(pc, { ...planInput, date: "2026-12-22" });
apply(pc, { ...planInput, date: "2026-12-20" });
var ctx = productionPlanContext(pc, pcItem);
assert.equal(ctx.stock.find((r) => r.color === "Blue")?.finished, 25);
assert.equal(ctx.stock.find((r) => r.color === "Blue")?.loose, 13);
assert.equal(ctx.stock.find((r) => r.color === "Mixed Color")?.bdl, 2);
assert.equal(ctx.bdl, 3);
assert.equal(ctx.pieces, 5);
assert.equal(ctx.history[0].date, "2026-12-22");
assert.equal(productionPlanContext(pc, pcItem, ctx.history[0].id).history[0].date, "2026-12-20");
console.log("Production planning live rack stock, loose balances, mixed colour, previous plan sorting and edit exclusion passed.");
var linerState = initial();
var linerProduct = linerState.products.find((x) => x.code === "G513");
linerProduct.pack = 24;
apply(linerState, { type: "innerStandard", code: linerProduct.code, enabled: true, standard: { pcsPerInner: 6, innersPerBdl: 4, mix: { Blue: 2, Orange: 2, Green: 2 } } });
var linerRecipe = masterMixFromUnit(linerProduct, { Blue: 2, Orange: 2, Green: 2 });
assert.deepEqual(linerRecipe, { Blue: 8, Orange: 8, Green: 8 });
assert.deepEqual(unitMixFromMaster(linerProduct, linerRecipe), { Blue: 2, Orange: 2, Green: 2 });
assert.equal(mixPackingUnit(linerProduct).capacity, 6);
apply(linerState, { ...planInput, mixedBdl: 2, singles: {} });
var linerPlan = linerState.productionPlans[0];
assert.deepEqual(linerPlan.mix, linerRecipe);
apply(linerState, { type: "releaseProductionPlan", planId: linerPlan.id });
for (const c of ["Blue", "Orange"]) apply(linerState, { ...base, color: c, type: "production", qty: 16, operator: "Op", machine: "M1", planId: linerPlan.id });
var adjustedLiner = { Blue: 3, Orange: 3 };
var masterRecipe = masterMixFromUnit(linerProduct, adjustedLiner);
assert.deepEqual(masterRecipe, { Blue: 12, Orange: 12 });
apply(linerState, { type: "packingRevision", planId: linerPlan.id, mix: masterRecipe, mixedBdl: 1, singles: {}, reason: "Green shortage" });
apply(linerState, { ...base, color: "Mixed Color", type: "packing", qty: 1, unit: "BDL", rack: "A-01", mixMode: "combine", adjustInnerMix: true, batchMix: adjustedLiner, adjustmentReason: "Green shortage", productionPackingPlanId: linerPlan.id, packingRevisionId: linerPlan.packingRevisions[0].id });
assert.equal(linerState.logs[0].innerPacking.totalInners, 4);
assert.deepEqual(linerState.logs[0].mix, [{ color: "Blue", pcs: 12 }, { color: "Orange", pcs: 12 }]);
assert.equal(linerState.loose.find((x) => x.color === "Blue")?.pcs, 4);
assert.deepEqual(linerProduct.innerStandard.mix, { Blue: 2, Orange: 2, Green: 2 });
var directProduct = initial().products.find((x) => x.code === "G513");
assert.equal(mixPackingUnit(directProduct).label, "BDL");
assert.deepEqual(masterMixFromUnit(directProduct, { Blue: 10, Orange: 10 }), { Blue: 10, Orange: 10 });
assert.throws(() => apply(initial(), { ...base, type: "packing", color: "Mixed Color", qty: 2, unit: "BDL", rack: "A-01", mixMode: "combine", mix: { Blue: 19, Orange: 21 } }), /whole colour PCS per BDL/);
console.log("Six-PCS liner, four liners per master, adjusted batch colour consumption, unchanged standard and direct master checks passed.");
var legacyStock = initial();
var legacyItem = legacyStock.products.find((p) => p.code === "G513");
legacyItem.minByColor = { Blue: 21, "Mixed Color": 40 };
legacyItem.min = 19;
assert.equal(colorMinimumBdl(legacyItem, "Blue"), 2);
assert.equal(overallMinimumBdl(legacyItem), 1);
apply(legacyStock, { type: "product", ...legacyItem, editing: true, pack: 25, minBdl: 1 });
assert.equal(colorMinimumBdl(legacyItem, "Blue"), 2);
assert.equal(colorMinimum(legacyItem, "Blue"), 50);
assert.equal(colorMinimum(legacyItem, "Mixed Color"), 50);
assert.equal(overallMinimumBdl(legacyItem), 1);
assert.equal(minimumText(50, 25), "2 BDL (50 PCS)");
console.log("Legacy minimum conversion, bundle thresholds after pack-size change and bracketed PCS passed.");
var mf = initial();
var master = (kind, record) => apply(mf, { type: "manufacturingMaster", kind, record });
master("machines", { id: "M150", name: "150T test", tonnage: 150 });
master("moulds", { id: "MOULD1", name: "Test mould", cavities: 2 });
assert.throws(() => master("mappings", { sku: "G513", machineId: "M150", mouldId: "MOULD1", approved: false }), /confirm technical approval/);
master("mappings", { sku: "G513", machineId: "M150", mouldId: "MOULD1", approved: true, preferred: true });
var mapping = approvedMappings(mf, "G513")[0];
assert.ok(mappingLabel(mf, mapping.id).includes("M150"));
master("standards", { mappingId: mapping.id, cycleSec: 30, cavities: 2 });
master("items", { sku: "G513", bundleL: 600, bundleW: 400, bundleH: 450, grossBundleKg: 10, stdWeightG: 123.456 });
var technicalProduct = mf.products.find((p) => p.code === "G513");
assert.equal(technicalProduct.stdWeightG, 123.456);
assert.equal(manufacturing(mf).items[0].stdWeightG, void 0);
master("items", { sku: "G513", bundleL: 600, bundleW: 400, bundleH: 450, grossBundleKg: 10 });
assert.equal(technicalProduct.stdWeightG, 123.456);
assert.throws(() => master("items", { sku: "G513", stdWeightG: -1 }), /must be positive/);
assert.equal(technicalProduct.stdWeightG, 123.456);
master("racks", { rack: "A-01", length: 2400, width: 1200, height: 1800, maxKg: 1e3 });
master("locations", { sku: "G513", color: "Blue", rack: "A-01" });
master("locations", { sku: "G513", color: "Orange", rack: "A-01" });
assert.equal(bundleCapacity(mf, "A-01", "G513"), 48);
apply(mf, { ...base, type: "opening", qty: 10, unit: "BDL", rack: "A-01" });
assert.equal(rackCapacity(mf, "A-01", "G513").remaining, 38);
assert.throws(() => apply(mf, { ...planInput, mixedBdl: 0, singles: { Blue: 4, Orange: 5 } }), /approved machine/);
apply(mf, { ...planInput, mixedBdl: 0, singles: { Blue: 4, Orange: 5 }, mappingId: mapping.id });
var mfPlan = mf.productionPlans[0];
assert.equal(planStorage(mf, mfPlan, mfPlan.id)[0].bdl, 9);
assert.equal(planStorage(mf, mfPlan, mfPlan.id)[0].remaining, 38);
assert.equal(rackCapacity(mf, "A-01", "G513").remaining, 29);
apply(mf, { type: "releaseProductionPlan", planId: mfPlan.id });
master("standards", { mappingId: mapping.id, cycleSec: 40, cavities: 2 });
apply(mf, { ...base, type: "production", qty: 40, operator: "Op", planId: mfPlan.id, shiftMinutes: 12, downtimeMinutes: 2, rejectedPcs: 2 });
var run = mf.logs[0];
assert.equal(run.machine, "M150");
assert.equal(run.mouldId, "MOULD1");
assert.equal(run.expectedPcs, 40);
assert.equal(run.efficiency, 100);
assert.equal(run.processStandard.cycleSec, 30);
assert.equal(run.rejectedPcs, 2);
assert.equal(rackCapacity(mf, "A-01", "G513").remaining, 29);
assert.throws(() => apply(mf, { ...base, type: "production", qty: 1, operator: "Op", planId: mfPlan.id, shiftMinutes: 5, downtimeMinutes: 6 }), /Downtime/);
console.log("Machine/mould mapping, shared rack occupancy, production reservations, snapshot performance and downtime passed.");
var otherSku = mf.products.find((p) => p.code !== "G513");
master("items", { sku: otherSku.code, bundleL: 1200, bundleW: 400, bundleH: 450, grossBundleKg: 20 });
apply(mf, { type: "opening", code: otherSku.code, color: otherSku.colors[0], qty: 2, unit: "BDL", rack: "A-01" });
assert.equal(rackCapacity(mf, "A-01", "G513").remaining, 25);
apply(mf, { type: "rack", old: "A-01", name: "NEW-A" });
assert.ok(manufacturing(mf).locations.every((l) => l.rack !== "A-01"));
assert.equal(bundleCapacity(mf, "NEW-A", "G513"), 48);
console.log("Different bundle sizes share capacity without double counting; rack rename preserved mappings.");
var processState = initial();
var pm = (kind, record) => apply(processState, { type: "manufacturingMaster", kind, record });
pm("machines", { id: "M1", name: "Test", tonnage: 250 });
pm("moulds", { id: "MOLD", name: "Test", cavities: 1 });
pm("mappings", { sku: "G513", machineId: "M1", mouldId: "MOLD", approved: true });
var mapId = approvedMappings(processState, "G513")[0].id;
pm("standards", { mappingId: mapId, cycleSec: 27, cavities: 1, parameters: { coolingSec: 10, tempNoz: 215, air1: "ON", preSuckBack: 0 } });
var processRun = { ...base, type: "production", qty: 10, operator: "Op", mappingId: mapId, shift: "Day", processCaptureRequired: true, processVerified: true };
assert.throws(() => apply(structuredClone(processState), { ...processRun, processActual: { coolingSec: 10 } }), /missing/);
assert.throws(() => apply(structuredClone(processState), { ...processRun, processActual: { coolingSec: 11, tempNoz: 215, air1: "ON", preSuckBack: 0 } }), /reason/);
assert.throws(() => apply(structuredClone(processState), { ...processRun, processVerified: false, processActual: { coolingSec: 10, tempNoz: 215, air1: "ON", preSuckBack: 0 } }), /Confirm/);
apply(processState, { ...processRun, processActual: { coolingSec: "10.0", tempNoz: 215, air1: "ON", preSuckBack: 0 }, processMonitor: { fillTime: 4.7 } });
var savedProcess = processState.logs[0];
assert.equal(savedProcess.processStatus, "Matches standard");
assert.equal(savedProcess.processActual.preSuckBack, 0);
assert.equal(savedProcess.processMonitor.fillTime, 4.7);
pm("standards", { mappingId: mapId, cycleSec: 28, cavities: 1, parameters: { coolingSec: 12, tempNoz: 220, air1: "ON", preSuckBack: 0 } });
assert.equal(savedProcess.processStandard.parameters.coolingSec, 10);
assert.equal(savedProcess.processStandard.version, 1);
apply(processState, { ...processRun, processActual: { coolingSec: 11, tempNoz: 220, air1: "ON", preSuckBack: 0 }, processReason: "Approved trial" });
assert.equal(processState.logs[0].processStatus, "Changed");
assert.deepEqual(processState.logs[0].processDeviationKeys, ["coolingSec"]);
console.log("Detailed HMI settings, zero values, required capture, change reasons and versioned historical snapshots passed.");
var counting = initial();
apply(counting, { ...base, type: "opening", qty: 45, unit: "PCS", rack: "A-01" });
apply(counting, { ...base, type: "production", qty: 18, operator: "Operator", machine: "M1" });
apply(counting, { type: "stockTakeStart", date: base.date, counter: "Counter" });
var take = counting.stockTakes[0];
var rackRow = take.rows.find((r) => r.location === "A-01");
var looseRow = take.rows.find((r) => r.location === LOOSE_AREA);
assert.equal(rackRow.snapshotPcs, 45);
assert.equal(looseRow.snapshotPcs, 18);
apply(counting, { type: "stockTakeSave", takeId: take.id, counter: "Counter", lines: [{ id: rackRow.id, bdl: 2, loosePcs: 3 }] });
assert.equal(physicalPcs(rackRow), 43);
assert.equal(variance(rackRow), -2);
assert.equal(counting.stock[0].pcs, 45);
assert.throws(() => apply(counting, { type: "stockTakeFinish", takeId: take.id }), /Count all/);
apply(counting, { type: "stockTakeSave", takeId: take.id, counter: "Counter", lines: [{ id: looseRow.id, bdl: 0, loosePcs: 18 }] });
apply(counting, { type: "stockTakeAdd", takeId: take.id, code: base.code, color: "Orange", location: "A-02" });
var extraRow = take.rows.find((r) => r.location === "A-02");
apply(counting, { type: "stockTakeSave", takeId: take.id, counter: "Counter", lines: [{ id: extraRow.id, bdl: 0, loosePcs: 2 }] });
assert.equal(variance(extraRow), 2);
apply(counting, { type: "stockTakeFinish", takeId: take.id });
assert.equal(take.status, "Completed");
assert.throws(() => apply(counting, { type: "stockTakeSave", takeId: take.id, counter: "Counter", lines: [{ id: rackRow.id, bdl: 1, loosePcs: 0 }] }), /Open stock/);
apply(counting, { type: "attendanceEmployee", id: "OP1", name: "Test operator", team: "Production" });
apply(counting, { type: "attendanceSave", date: base.date, recorder: "Admin", lines: [{ employeeId: "OP1", shift: "Night", status: "Present", inTime: "20:00", outTime: "08:00" }] });
assert.equal(counting.attendanceRecords[0].workedMinutes, 720);
apply(counting, { type: "attendanceSave", date: base.date, recorder: "Admin", lines: [{ employeeId: "OP1", shift: "Day", status: "Absent", inTime: "20:00", outTime: "08:00" }] });
assert.equal(counting.attendanceRecords.length, 1);
assert.equal(counting.attendanceRecords[0].inTime, "");
assert.equal(allowedStaffAction("Production", { type: "production" }), true);
assert.equal(allowedStaffAction("Production", { type: "packing" }), false);
assert.equal(allowedStaffAction("Production", { type: "packingRevision" }), true);
assert.equal(allowedStaffAction("Packing", { type: "packingRevision" }), true);
assert.equal(allowedStaffAction("Packing", { type: "manufacturingMaster" }), false);
assert.equal(allowedStaffAction("Packing", { type: "attendanceSave" }), false);
assert.equal(allowedStaffAction("Packing", { type: "stockTakeSave" }), true);
assert.equal(allowedStaffAction("Production", { type: "attendanceSave" }), true);
assert.equal(departmentState(counting, "Packing").attendanceRecords.length, 0);
assert.equal(departmentState(counting, "Production").stockTakes.length, 0);
var reset = resetTrialTransactions(counting);
assert.deepEqual(Object.values(trialCounts(reset)).every((v) => v === 0), true);
assert.equal(masterSnapshot(reset), masterSnapshot(counting));
assert.equal(reset.attendanceEmployees.length, 1);
assert.equal(counting.stock.length, 1);
console.log("Department restrictions, stock-taking count/variance and immutable completion, overnight attendance, and master-preserving trial reset passed.");
