// tests/primary-discounts.test.ts
import assert from "node:assert/strict";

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
function priceLine(rate, pcs) {
  if (!Number.isFinite(rate) || rate <= 0 || !Number.isSafeInteger(pcs) || pcs < 0) throw Error("Valid dealer rate and quantity required");
  const grossPaise = Math.round(rate * 100) * pcs;
  if (!Number.isSafeInteger(grossPaise) || grossPaise > Number.MAX_SAFE_INTEGER / 100) throw Error("Order amount too large");
  const basicPaise = Math.round(grossPaise * 100 / 118);
  const taxPaise = grossPaise - basicPaise;
  return { rate, basicRate: rate / 1.18, gstRate: GST_RATE, basicPaise, taxPaise, grossPaise };
}

// lib/dead-stock.ts
function validateDeadStockRules(raw2, products3) {
  if (!Array.isArray(raw2) || raw2.length > 2e3) throw Error("Enter a valid list of up to 2,000 dead-stock offers.");
  const seen = /* @__PURE__ */ new Set();
  return raw2.map((value) => {
    if (!value || typeof value !== "object" || Array.isArray(value)) throw Error("Invalid dead-stock offer.");
    const { code, color, percent: percent2, enabled } = value;
    const product = products3.find((p2) => p2.code === code);
    if (typeof code !== "string" || !product) throw Error("Select a valid product for the dead-stock offer.");
    if (typeof color !== "string" || !product.colors?.includes(color)) throw Error("Select an applicable colour for " + code + ".");
    const key3 = JSON.stringify([code, color]);
    if (seen.has(key3)) throw Error("Only one dead-stock offer is allowed for " + code + " \xB7 " + color + ".");
    seen.add(key3);
    const rate = Number(percent2);
    if (!["number", "string"].includes(typeof percent2) || !Number.isFinite(rate) || rate <= 0 || rate > 100 || Math.abs(rate * 100 - Math.round(rate * 100)) > 1e-6) throw Error("Extra discount must be greater than 0 and at most 100%, with up to 2 decimal places.");
    if (typeof enabled !== "boolean") throw Error("Choose whether the dead-stock offer is active.");
    return { code, color, percent: rate, enabled };
  });
}

// lib/primary-discounts.ts
var emptyPrimaryDiscounts = () => ({ version: 0, enabled: false, distributorPercent: 0, freightPercent: 0, cashPercent: 0, items: {}, quantityRules: [], overrides: {}, deadStock: [] });
var emptyDiscountChoices = () => ({ destinationState: "", directTruck: false, advancePayment: false });
var shippingStates = ["Andaman and Nicobar Islands", "Andhra Pradesh", "Arunachal Pradesh", "Assam", "Bihar", "Chandigarh", "Chhattisgarh", "Dadra and Nagar Haveli and Daman and Diu", "Delhi", "Goa", "Gujarat", "Haryana", "Himachal Pradesh", "Jammu and Kashmir", "Jharkhand", "Karnataka", "Kerala", "Ladakh", "Lakshadweep", "Madhya Pradesh", "Maharashtra", "Manipur", "Meghalaya", "Mizoram", "Nagaland", "Odisha", "Puducherry", "Punjab", "Rajasthan", "Sikkim", "Tamil Nadu", "Telangana", "Tripura", "Uttar Pradesh", "Uttarakhand", "West Bengal"];
function check(ok, msg) {
  if (!ok) throw Error(msg);
}
function percent(value, label) {
  check((typeof value === "number" || typeof value === "string") && String(value).trim() !== "", "Enter " + label + " (0 to 100%).");
  const n = Number(value);
  check(Number.isFinite(n) && n >= 0 && n <= 100 && Math.abs(n * 100 - Math.round(n * 100)) < 1e-6, label + " must be 0\u2013100% with up to 2 decimal places.");
  return n;
}
function record(v, label) {
  check(v && typeof v === "object" && !Array.isArray(v), "Invalid " + label + ".");
  return v;
}
function validatePrimaryDiscounts(raw2, products3, distributorIds, previous) {
  const a2 = record(raw2, "discount master"), items = record(a2.items, "item rules"), overrides = record(a2.overrides, "distributor rules");
  check(typeof a2.enabled === "boolean", "Select whether the discount scheme is enabled.");
  const codes = new Set(products3.map((p2) => p2.code)), ids = new Set(distributorIds);
  const itemRows = Object.entries(items).map(([code, value]) => {
    check(codes.has(code), "Unknown product code: " + code);
    const rule = record(value, "item rule"), minPcs = Number(rule.minPcs);
    check(Number.isSafeInteger(minPcs) && minPcs >= 1 && minPcs <= 1e8, "Enter a whole minimum PCS quantity for " + code + ".");
    return [code, { minPcs, percent: percent(rule.percent, "Item discount for " + code) }];
  });
  const distributorRows = Object.entries(overrides).map(([id, value]) => {
    check(ids.has(id), "Unknown distributor.");
    return [id, percent(value, "Distributor discount")];
  });
  const rawQuantity = a2.quantityRules === void 0 ? previous.quantityRules || [] : a2.quantityRules;
  check(Array.isArray(rawQuantity) && rawQuantity.length <= 100, "Enter up to 100 SKU quantity slabs.");
  const seen = /* @__PURE__ */ new Set();
  const quantityRules = rawQuantity.map((value) => {
    const r = record(value, "quantity slab"), code = String(r.code || ""), minBdl = Number(r.minBdl);
    check(codes.has(code), "Choose a valid SKU for each quantity slab.");
    check(Number.isSafeInteger(minBdl) && minBdl >= 1 && minBdl <= 1e5, "Quantity threshold must be 1\u2013100,000 whole BDL.");
    const key3 = JSON.stringify([code, minBdl]);
    check(!seen.has(key3), "Two quantity slabs for the same SKU cannot begin at the same BDL count.");
    seen.add(key3);
    return { code, minBdl, percent: percent(r.percent, "Quantity discount for " + code) };
  });
  const deadStock = validateDeadStockRules(a2.deadStock === void 0 ? previous.deadStock || [] : a2.deadStock, products3);
  const settings2 = { version: previous.version + 1, enabled: a2.enabled, distributorPercent: percent(a2.distributorPercent, "Default distributor discount"), freightPercent: percent(a2.freightPercent, "Freight discount"), cashPercent: percent(a2.cashPercent, "Cash discount"), items: Object.fromEntries(itemRows), quantityRules, overrides: Object.fromEntries(distributorRows), deadStock, updatedAt: Date.now() };
  return settings2;
}
function primaryPolicy(settings2, distributorId) {
  const s = settings2 || emptyPrimaryDiscounts();
  const enabled = !!distributorId && s.enabled;
  return { version: s.version, enabled, distributorPercent: enabled ? Object.hasOwn(s.overrides, distributorId) ? s.overrides[distributorId] : s.distributorPercent : 0, freightPercent: enabled ? s.freightPercent : 0, cashPercent: enabled ? s.cashPercent : 0, items: enabled ? s.items : {}, quantityRules: enabled ? s.quantityRules || [] : [], deadStock: enabled ? (s.deadStock || []).filter((r) => r.enabled) : [] };
}
function parseDiscountChoices(raw2, policy) {
  if (!policy.enabled) return emptyDiscountChoices();
  if (raw2 === void 0 || raw2 === null) return emptyDiscountChoices();
  const a2 = record(raw2, "discount choices");
  check(typeof a2.directTruck === "boolean" && typeof a2.advancePayment === "boolean", "Invalid discount confirmation.");
  const destinationState = typeof a2.destinationState === "string" ? a2.destinationState : "";
  check(!destinationState || shippingStates.includes(destinationState), "Select a valid destination state.");
  if (a2.directTruck) check(policy.freightPercent > 0 && destinationState && destinationState !== "Gujarat", "Freight discount requires an out-of-state destination and a full truck load direct from the factory.");
  if (a2.advancePayment) check(policy.cashPercent > 0, "Advance-payment discount is not enabled.");
  return { destinationState, directTruck: a2.directTruck, advancePayment: a2.advancePayment };
}
function verifyDiscountVersion(policy, version) {
  if (policy.enabled) check(typeof version === "number" && version === policy.version, "Discount rules have changed. Refresh the order and review current prices.");
  if (!policy.enabled && typeof version === "number" && version !== policy.version) throw Error("Discount rules have changed. Refresh the order and review current prices.");
}
function quotePrimaryOrder(lines2, policy, choices) {
  const sku = /* @__PURE__ */ new Map(), skuBdl = /* @__PURE__ */ new Map();
  for (const l of lines2) {
    check(Number.isSafeInteger(l.pcs) && l.pcs > 0, "Enter valid PCS.");
    sku.set(l.code, (sku.get(l.code) || 0) + l.pcs);
    if (l.pack) {
      check(Number.isSafeInteger(l.pack) && l.pack > 0 && l.pcs % l.pack === 0, "Quantity discount needs whole bundles.");
      skuBdl.set(l.code, (skuBdl.get(l.code) || 0) + l.pcs / l.pack);
    }
  }
  return lines2.map((l) => {
    const original = priceLine(l.rate, l.pcs);
    if (!policy.enabled) return { ...l, ...original, discount: void 0 };
    const skuPcs = sku.get(l.code), rule = Object.hasOwn(policy.items, l.code) ? policy.items[l.code] : void 0;
    const distributorPercent = policy.distributorPercent, itemPercent = rule && skuPcs >= rule.minPcs ? rule.percent : 0;
    const deadStockPercent = policy.deadStock?.find((r) => r.enabled && r.code === l.code && r.color === l.color)?.percent || 0;
    const quantityPercent = l.pack ? [...policy.quantityRules || []].filter((r) => r.code === l.code && r.minBdl <= (skuBdl.get(l.code) || 0)).sort((a2, b4) => b4.minBdl - a2.minBdl)[0]?.percent || 0 : 0;
    const freightPercent = choices.directTruck && choices.destinationState && choices.destinationState !== "Gujarat" && shippingStates.includes(choices.destinationState) ? policy.freightPercent : 0;
    const cashPercent = choices.advancePayment ? policy.cashPercent : 0;
    const afterDistributor = original.grossPaise * (1 - distributorPercent / 100);
    const afterItem = afterDistributor * (1 - itemPercent / 100);
    const afterDeadStock = afterItem * (1 - deadStockPercent / 100);
    const afterQuantity = afterDeadStock * (1 - quantityPercent / 100);
    const afterFreight = afterQuantity * (1 - freightPercent / 100);
    const afterCash = afterFreight * (1 - cashPercent / 100);
    const b0 = original.basicPaise, b1 = Math.round(afterDistributor / 1.18), b2 = Math.round(afterItem / 1.18), bd = Math.round(afterDeadStock / 1.18), bq = Math.round(afterQuantity / 1.18), b3 = Math.round(afterFreight / 1.18), basicPaise = Math.round(afterCash / 1.18), grossPaise = Math.round(afterCash), taxPaise = grossPaise - basicPaise;
    const discount = { version: policy.version, skuPcs, minPcs: rule?.minPcs || 0, distributorPercent, itemPercent, deadStockPercent, quantityPercent, freightPercent, cashPercent, originalBasicPaise: b0, distributorDiscountPaise: b0 - b1, itemDiscountPaise: b1 - b2, deadStockDiscountPaise: b2 - bd, quantityDiscountPaise: bd - bq, freightDiscountPaise: bq - b3, cashDiscountPaise: b3 - basicPaise, choices: { ...choices } };
    return { ...l, rate: original.rate, basicRate: afterCash / 1.18 / 100 / l.pcs, gstRate: original.gstRate, basicPaise, taxPaise, grossPaise, discount };
  });
}
function primaryTotals(lines2) {
  return lines2.reduce((a2, l) => {
    const d = l.discount;
    return { originalBasicPaise: a2.originalBasicPaise + (d?.originalBasicPaise ?? l.basicPaise ?? 0), distributorDiscountPaise: a2.distributorDiscountPaise + (d?.distributorDiscountPaise || 0), itemDiscountPaise: a2.itemDiscountPaise + (d?.itemDiscountPaise || 0), deadStockDiscountPaise: a2.deadStockDiscountPaise + (d?.deadStockDiscountPaise || 0), quantityDiscountPaise: a2.quantityDiscountPaise + (d?.quantityDiscountPaise || 0), freightDiscountPaise: a2.freightDiscountPaise + (d?.freightDiscountPaise || 0), cashDiscountPaise: a2.cashDiscountPaise + (d?.cashDiscountPaise || 0), basicPaise: a2.basicPaise + (l.basicPaise || 0), taxPaise: a2.taxPaise + (l.taxPaise || 0), grossPaise: a2.grossPaise + (l.grossPaise || 0) };
  }, { originalBasicPaise: 0, distributorDiscountPaise: 0, itemDiscountPaise: 0, deadStockDiscountPaise: 0, quantityDiscountPaise: 0, freightDiscountPaise: 0, cashDiscountPaise: 0, basicPaise: 0, taxPaise: 0, grossPaise: 0 });
}
function priceNewPrimaryOrder(orders, policy, rawChoices, version) {
  verifyDiscountVersion(policy, version);
  if (!policy.enabled) return;
  const choices = parseDiscountChoices(rawChoices, policy);
  const quoted = quotePrimaryOrder(orders.map((o) => ({ code: o.code, color: o.color, pcs: o.pcs, rate: o.rate, pack: o.packedAt })), policy, choices);
  quoted.forEach((q, i) => {
    const o = orders[i];
    Object.assign(o, { rate: q.rate, basicRate: q.basicRate, gstRate: q.gstRate, basicPaise: q.basicPaise, taxPaise: q.taxPaise, grossPaise: q.grossPaise, discount: q.discount });
  });
}

// lib/sales-order-number.ts
function allocateSalesOrderRef(state2) {
  let last = Number.isSafeInteger(state2.lastSalesOrderSerial) && state2.lastSalesOrderSerial >= 0 ? state2.lastSalesOrderSerial : 0;
  for (const row2 of [...state2.orders, ...state2.dispatch, ...state2.logs.filter((l) => l.type === "Sales order" || l.type === "Dispatch")]) {
    const match = /^SO[.\- ]?(\d+)$/i.exec(String(row2.ref ?? "").trim());
    if (!match) continue;
    const number2 = Number(match[1]);
    if (Number.isSafeInteger(number2)) last = Math.max(last, number2);
  }
  if (last >= Number.MAX_SAFE_INTEGER) throw Error("Sales order serial limit reached. Contact Admin.");
  state2.lastSalesOrderSerial = last + 1;
  return "SO" + String(state2.lastSalesOrderSerial);
}

// lib/sku-stock-taking.ts
var SKU_STOCK_AREA = "__FINISHED_ALL_RACKS__";
function skuClosingRows(state2, code) {
  const product = state2.products.find((p2) => p2.code === code);
  if (!product) return [];
  if (!Number.isSafeInteger(product.pack) || product.pack <= 0) throw Error("This SKU needs a valid PCS per BDL before stock taking.");
  const stock = state2.stock.filter((r) => r.code === code);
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
function snapshot(state2, code) {
  if (typeof code !== "string") throw Error("Select a valid SKU.");
  const rows = skuClosingRows(state2, code);
  if (!rows.length || rows.length > 500) throw Error("Select a valid SKU with 1\u2013500 applicable colours.");
  return { rows, item: { code, name: rows[0].name, pack: rows[0].pack, capturedAt: (/* @__PURE__ */ new Date()).toISOString(), added: false } };
}
function stockReportActions(state2, a2, actor, parseDate) {
  const takes = state2.stockTakes ??= [];
  if (!actor) throw Error("Enter counted by / staff name.");
  if (a2.type === "stockTakeStart") {
    if (takes.some((t) => t.mode === "sku-report" && t.status === "Open")) throw Error("Continue the open stock report before starting another.");
    const date2 = parseDate(a2.date), today = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata", year: "numeric", month: "2-digit", day: "2-digit" }).format(/* @__PURE__ */ new Date());
    if (date2 > today) throw Error("Physical count date cannot be in the future.");
    const captured = snapshot(state2, a2.code);
    takes.unshift({ id: crypto.randomUUID(), mode: "sku-report", date: date2, createdAt: (/* @__PURE__ */ new Date()).toISOString(), startedBy: actor, status: "Open", rows: captured.rows, skus: [captured.item] });
    return;
  }
  const report = takes.find((t) => t.id === a2.takeId && t.mode === "sku-report");
  if (!report || report.status !== "Open") throw Error("Open stock report not found.");
  const skus = report.skus || [];
  if (a2.type === "stockTakeAdd") {
    if (skus.some((s) => s.code === a2.code)) throw Error("This SKU is already in the report. Use Edit.");
    if (skus.some((s) => !s.added)) throw Error("Add or cancel the current SKU before selecting another.");
    if (skus.length >= 100) throw Error("A report can contain up to 100 SKUs.");
    const captured = snapshot(state2, a2.code);
    if (report.rows.length + captured.rows.length > 5e3) throw Error("Maximum 5,000 colour rows per report.");
    report.skus = [...skus, captured.item];
    report.rows.push(...captured.rows);
    return;
  }
  const item = skus.find((s) => s.code === a2.code);
  if (a2.type === "stockTakeSave") {
    if (!item || a2.commitSku !== true) throw Error("Select a SKU and use Add SKU to report.");
    const rows = report.rows.filter((r) => r.code === item.code);
    if (!Array.isArray(a2.lines) || a2.lines.length !== rows.length) throw Error("Count every colour of this SKU, including explicit zeros.");
    const seen = /* @__PURE__ */ new Set(), now = (/* @__PURE__ */ new Date()).toISOString();
    const updates = a2.lines.map((line) => {
      const row2 = rows.find((r) => r.id === line.id);
      if (!row2 || seen.has(line.id)) throw Error("Invalid or duplicate SKU colour line.");
      seen.add(line.id);
      const input = countInput(line.bdl, line.loosePcs, row2.pack);
      if (input.pcs === null) throw Error(row2.color + ": " + (input.error || "Enter BDL and loose PCS, including zero."));
      return { row: row2, record: { bdl: Number(line.bdl), loosePcs: Number(line.loosePcs), systemAtCount: row2.snapshotPcs, countedAt: now, countedBy: actor } };
    });
    for (const { row: row2, record: record2 } of updates) Object.assign(row2, record2);
    item.added = true;
    return;
  }
  if (a2.type === "stockTakeRemove") {
    if (!item) throw Error("SKU not found in this report.");
    report.skus = skus.filter((s) => s.code !== item.code);
    report.rows = report.rows.filter((r) => r.code !== item.code);
    if (!report.skus.length) {
      report.status = "Cancelled";
      report.cancelledAt = (/* @__PURE__ */ new Date()).toISOString();
    }
    return;
  }
  if (a2.type === "stockTakeFinish") {
    if (!skus.length || skus.some((s) => !s.added) || report.rows.some((r) => r.bdl === void 0 || r.loosePcs === void 0)) throw Error("Add every selected SKU to the report before completing it.");
    report.status = "Completed";
    report.completedAt = (/* @__PURE__ */ new Date()).toISOString();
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
function systemStock(s, code, color, location) {
  return (location === LOOSE_AREA ? s.loose : s.stock.filter((x) => x.rack === location)).filter((x) => x.code === code && x.color === color).reduce((n, x) => n + Number(x.pcs || 0), 0);
}
function expectedRows(s) {
  const map = /* @__PURE__ */ new Map();
  for (const x of [...s.stock.map((x2) => ({ ...x2, location: x2.rack })), ...s.loose.map((x2) => ({ ...x2, location: LOOSE_AREA }))]) {
    const p2 = s.products.find((p3) => p3.code === x.code);
    if (!p2 || !(x.pcs > 0)) continue;
    const id = key(x.code, x.color, x.location);
    const row2 = map.get(id) || { id, code: x.code, name: p2.name, color: x.color, location: x.location, pack: p2.pack, snapshotPcs: 0 };
    row2.snapshotPcs += x.pcs;
    map.set(id, row2);
  }
  return [...map.values()].sort((a2, b2) => a2.location.localeCompare(b2.location) || a2.code.localeCompare(b2.code) || a2.color.localeCompare(b2.color));
}
var physicalPcs = (r) => r.bdl === void 0 || r.loosePcs === void 0 ? null : r.bdl * r.pack + r.loosePcs;
function stockTakeActions(s, a2) {
  const takes = s.stockTakes ??= [];
  const actor = text(a2.enteredBy || a2.counter, 100);
  if (a2.type === "stockTakeStart" && a2.mode === "sku-report" || takes.some((t2) => t2.id === a2.takeId && t2.mode === "sku-report")) return stockReportActions(s, a2, actor, date);
  if (a2.type === "stockTakeStart") {
    if (a2.mode === "sku-colour") {
      const code = text(a2.code, 60), physicalDate = date(a2.date), today = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata", year: "numeric", month: "2-digit", day: "2-digit" }).format(/* @__PURE__ */ new Date());
      if (!actor) throw Error("Enter counted by / staff name.");
      if (physicalDate > today) throw Error("Physical count date cannot be in the future.");
      if (takes.some((t2) => t2.mode === "sku-colour" && t2.code === code && t2.status === "Open")) throw Error("Continue the open count for this SKU before starting another.");
      const rows = skuClosingRows(s, code);
      if (!rows.length) throw Error("Select a valid SKU with applicable colours.");
      takes.unshift({ id: crypto.randomUUID(), mode: "sku-colour", code, date: physicalDate, createdAt: (/* @__PURE__ */ new Date()).toISOString(), startedBy: actor, status: "Open", rows });
      return;
    }
    if (a2.mode !== void 0) throw Error("Invalid stock count mode.");
    if (!actor) throw Error("Enter counted by / staff name.");
    if (takes.some((t2) => t2.status === "Open")) throw Error("Complete the open stock count before starting another.");
    takes.unshift({ id: crypto.randomUUID(), date: date(a2.date), createdAt: (/* @__PURE__ */ new Date()).toISOString(), startedBy: actor, status: "Open", rows: expectedRows(s) });
    return;
  }
  const t = takes.find((t2) => t2.id === a2.takeId);
  if (!t || t.status !== "Open") throw Error("Open stock taking session not found.");
  if (t.mode === "sku-colour" && ["stockTakeAdd", "stockTakeSync"].includes(a2.type)) throw Error("This count uses a fixed starting snapshot; its colour rows cannot be changed.");
  if (a2.type === "stockTakeAdd") {
    const p2 = s.products.find((p3) => p3.code === a2.code);
    if (!p2 || !p2.colors.includes(a2.color) || !(a2.location === LOOSE_AREA || s.racks.includes(a2.location))) throw Error("Select valid item, colour and rack / area.");
    const id = key(p2.code, a2.color, a2.location);
    if (t.rows.some((r) => r.id === id)) throw Error("This item / colour / location is already in the count.");
    t.rows.push({ id, code: p2.code, name: p2.name, color: a2.color, location: a2.location, pack: p2.pack, snapshotPcs: 0 });
    return;
  }
  if (a2.type === "stockTakeSync") {
    for (const r of expectedRows(s)) if (!t.rows.some((x) => x.id === r.id)) t.rows.push({ ...r, snapshotPcs: 0 });
    return;
  }
  if (a2.type === "stockTakeSave") {
    if (!actor) throw Error("Enter counted by / staff name.");
    if (!Array.isArray(a2.lines) || !a2.lines.length || a2.lines.length > 500) throw Error("Enter up to 500 count lines.");
    const seen = /* @__PURE__ */ new Set(), now = (/* @__PURE__ */ new Date()).toISOString();
    const updates = a2.lines.map((x) => {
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
      const p2 = s.products.find((p3) => p3.code === r.code);
      if (t.mode !== "sku-colour" && (!p2 || p2.pack !== r.pack)) throw Error("Standard packing has changed. Ask Admin to review this stock count.");
      return { r, record: { bdl, loosePcs, systemAtCount: t.mode === "sku-colour" ? r.snapshotPcs : systemStock(s, r.code, r.color, r.location), countedAt: now, countedBy: actor, remarks: text(x.remarks, 300) } };
    });
    if (t.mode === "sku-colour" && a2.complete === true && t.rows.some((r) => !updates.some((u) => u.r.id === r.id) && physicalPcs(r) === null)) throw Error("Count every colour, including explicit zeros, before completing.");
    for (const { r, record: record2 } of updates) Object.assign(r, record2);
    if (t.mode === "sku-colour" && a2.complete === true) {
      t.status = "Completed";
      t.completedAt = now;
    }
    return;
  }
  if (a2.type === "stockTakeFinish") {
    if (t.rows.some((r) => physicalPcs(r) === null)) throw Error("Count all rows, including explicit zero quantities, before completion.");
    if (t.mode !== "sku-colour" && expectedRows(s).some((r) => !t.rows.some((x) => r.id === x.id))) throw Error("New system stock locations found. Add current stock rows before completing.");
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
function attendanceActions(s, a2) {
  const employees = s.attendanceEmployees ??= [], records = s.attendanceRecords ??= [];
  if (a2.type === "attendanceEmployee") {
    const id = txt(a2.id, 50).toUpperCase(), name = txt(a2.name, 100), team = txt(a2.team, 80);
    if (!/^[A-Z0-9][A-Z0-9._-]{0,49}$/.test(id) || !name) throw Error("Enter a valid employee ID and name.");
    const old = employees.find((x) => x.id === id);
    const emp = { id, name, team, active: a2.active !== false };
    if (old) Object.assign(old, emp);
    else employees.push(emp);
    return;
  }
  if (a2.type === "attendanceSave") {
    const date2 = validDate(a2.date), enteredBy = txt(a2.enteredBy || a2.recorder, 100);
    if (!enteredBy) throw Error("Enter attendance recorder.");
    if (!Array.isArray(a2.lines) || !a2.lines.length || a2.lines.length > 500) throw Error("Select at least one employee and attendance status.");
    const seen = /* @__PURE__ */ new Set(), updates = a2.lines.map((r) => {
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
      const old = records.find((x) => x.employeeId === e.id && x.date === date2);
      const record2 = { id: old?.id || crypto.randomUUID(), employeeId: e.id, name: e.name, team: e.team, date: date2, shift: r.shift, status: r.status, inTime, outTime, workedMinutes, remarks: txt(r.remarks, 250), enteredBy, updatedAt: (/* @__PURE__ */ new Date()).toISOString() };
      return { old, record: record2 };
    });
    for (const { old, record: record2 } of updates) {
      if (old) Object.assign(old, record2);
      else records.unshift(record2);
    }
    return;
  }
  throw Error("Unknown attendance action.");
}

// lib/process-parameters.ts
var cell = (key3, choices) => ({ key: key3, choices });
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
var parameterList = processGroups.flatMap((g) => g.blocks.flatMap((b2) => b2.rows.flatMap((r) => r.cells.flatMap((c, i) => c ? [{ ...c, label: g.title + " \xB7 " + b2.title + " \xB7 " + r.label + (b2.columns.length > 1 ? " \xB7 " + b2.columns[i] : "") }] : []))));
var monitorFields = [{ key: "cycleCount", label: "Cycle count" }, { key: "fillTime", label: "Fill time (s)" }, { key: "refillTime", label: "Refill time (s)" }, { key: "iuForward", label: "IU forward time (s)" }, { key: "iuRetract", label: "IU retract time (s)" }, { key: "transfer", label: "Actual transfer position (mm)" }, { key: "cushion", label: "Cushion position (mm)" }];
var has = (v) => v !== void 0 && v !== null && v !== "";
function readParameters(raw2) {
  if (raw2 == null) return {};
  if (typeof raw2 !== "object" || Array.isArray(raw2)) throw Error("Invalid process parameter form.");
  const record2 = raw2, out = {};
  for (const f of parameterList) {
    const v = record2[f.key];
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
function equalParameter(a2, b2) {
  return typeof a2 === "number" ? Number(b2) === a2 : String(a2) === String(b2);
}
function differences(standard, actual) {
  return parameterList.filter((f) => has(standard[f.key]) && has(actual[f.key]) && !equalParameter(standard[f.key], actual[f.key]));
}
function captureRun(a2, std) {
  const standard = standardParameters(std), actual = readParameters(a2.processActual);
  const configured = Object.keys(standard);
  const missing = configured.filter((k) => !has(actual[k]));
  const deviations = differences(standard, actual);
  const reason = String(a2.processReason ?? "").trim().slice(0, 500);
  if (missing.length) throw Error("Record all " + configured.length + " configured process values. " + missing.length + " missing.");
  if (a2.processCaptureRequired && !["Day", "Night", "Other"].includes(a2.shift)) throw Error("Select production shift.");
  if (a2.processCaptureRequired && !Object.keys(actual).length && !reason) throw Error("Enter actual process settings, or explain why settings are unavailable.");
  if ((configured.length || a2.processCaptureRequired && Object.keys(actual).length) && a2.processVerified !== true) throw Error("Confirm that the entered setpoints were checked on the machine.");
  if (deviations.length && !reason) throw Error("Enter the reason for changed process parameters.");
  const monitor = {};
  for (const f of monitorFields) {
    const v = a2.processMonitor?.[f.key];
    if (!has(v)) continue;
    const n = Number(v);
    if (!Number.isFinite(n) || n < 0 || n > 1e12 || f.key === "cycleCount" && !Number.isSafeInteger(n)) throw Error("Invalid " + f.label);
    monitor[f.key] = n;
  }
  return { processActual: actual, processMonitor: monitor, processVerified: a2.processVerified === true, processReason: reason, processDeviationKeys: deviations.map((f) => f.key), processStatus: configured.length ? deviations.length ? "Changed" : "Matches standard" : Object.keys(actual).length ? "No detailed standard" : reason ? "Settings unavailable" : "Not recorded", shift: String(a2.shift ?? "").trim().slice(0, 40), batchRef: String(a2.batchRef ?? "").trim().slice(0, 100), actualMaterial: String(a2.actualMaterial ?? "").trim().slice(0, 150) };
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
function contractorSnapshot(state2, p2) {
  return { contractorName: state2.packingContractor?.name || "Packing Contractor", stdWeightG: positiveValue(p2.stdWeightG), ratePerKg: positiveValue(state2.packingContractor?.ratePerKg) };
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
function innerStandard(p2) {
  if (!p2?.innerStandard) return null;
  try {
    return validateInnerStandard(p2.pack, p2.colors, p2.innerStandard);
  } catch {
    return null;
  }
}
function fixedMix(std, bdl) {
  return Object.entries(std.mix).map(([color, pcs]) => ({ color, pcs: pcs * std.innersPerBdl * bdl }));
}
function batchInnerStandard(p2, mix) {
  const std = innerStandard(p2);
  if (!std) return null;
  try {
    return validateInnerStandard(p2.pack, p2.colors, { ...std, mix });
  } catch {
    return null;
  }
}

// lib/stock-minimums.ts
var whole = (value) => {
  const n = Number(value);
  return Number.isSafeInteger(n) && n >= 0 ? n : 0;
};
function legacyMinimumBdl(pcs, pack) {
  return pack > 0 ? Math.ceil(whole(pcs) / pack) : 0;
}
function overallMinimumBdl(p2) {
  return p2 ? p2.minBdl === void 0 ? legacyMinimumBdl(p2.min, p2.pack) : whole(p2.minBdl) : 0;
}

// lib/packing-planner.ts
var MIXED_COLOR = "Mixed Color";
function validRecipe(pack, colors2, recipe) {
  const nonzero = Object.entries(recipe).filter(([, v]) => v !== 0);
  return nonzero.length >= 2 && nonzero.every(([c, v]) => c !== MIXED_COLOR && colors2.includes(c) && Number.isSafeInteger(v) && v > 0) && nonzero.reduce((n, [, v]) => n + v, 0) === pack;
}
function mixedCapacity(p2, balances, recipe) {
  return p2.colors.includes(MIXED_COLOR) && validRecipe(p2.pack, p2.colors, recipe) ? Math.min(...Object.entries(recipe).filter(([, v]) => v > 0).map(([c, v]) => Math.floor((balances[c] || 0) / v))) : 0;
}
function calculatePlan(p2, balances, recipe, mixedBdl, singles = {}) {
  const maxMixed = mixedCapacity(p2, balances, recipe);
  const mixed = Math.max(0, Math.min(maxMixed, Number.isSafeInteger(mixedBdl) ? mixedBdl : 0));
  const rows = p2.colors.map((color) => {
    const available = balances[color] || 0, mixPcs = color === MIXED_COLOR ? 0 : (recipe[color] || 0) * mixed;
    const max = Math.max(0, Math.floor((available - mixPcs) / p2.pack));
    const desired = singles[color];
    const bdl = desired === void 0 ? max : Math.min(max, Math.max(0, Number.isSafeInteger(desired) ? desired : 0));
    return { color, available, mixPcs, max, bdl, remaining: available - mixPcs - bdl * p2.pack };
  });
  const singleBdl = rows.filter((r) => r.color !== MIXED_COLOR).reduce((n, r) => n + r.bdl, 0), existingMixedBdl = rows.find((r) => r.color === MIXED_COLOR)?.bdl || 0;
  return { maxMixed, mixed, rows, singleBdl, existingMixedBdl, totalBdl: mixed + singleBdl + existingMixedBdl, leftover: rows.reduce((n, r) => n + r.remaining, 0) };
}

// lib/production-packing.ts
var clean = (r) => Object.fromEntries(Object.entries(r).filter(([, v]) => v > 0));
var sameRecipe = (a2, b2) => JSON.stringify(Object.entries(clean(a2)).sort()) === JSON.stringify(Object.entries(clean(b2)).sort());
function planPackingStatus(s, plan) {
  const packed = {}, used = {}, available = {};
  for (const l of s.logs.filter((l2) => l2.type === "Packing" && l2.productionPackingPlanId === plan.id)) {
    packed[l.color] = (packed[l.color] || 0) + l.pcs / plan.pack;
    for (const r of l.mix || [{ color: l.color, pcs: l.pcs }]) used[r.color] = (used[r.color] || 0) + r.pcs;
  }
  for (const r of plan.rows) available[r.color] = Math.max(0, Math.min(r.assembled - (used[r.color] || 0), s.loose.find((l) => l.code === plan.code && l.color === r.color)?.pcs || 0));
  const revision = plan.packingRevisions?.at(-1);
  const remain = (c, target) => Math.max(0, target - (packed[c] || 0) + (revision?.basePacked[c] || 0));
  const singles = Object.fromEntries(plan.rows.map((r) => [r.color, revision ? remain(r.color, revision.singles[r.color] || 0) : Math.max(0, r.singleBdl - (packed[r.color] || 0))]));
  return { packed, used, available, revision, singles, mixed: revision ? remain(MIXED_COLOR, revision.mixedBdl) : Math.max(0, plan.mixedBdl - (packed[MIXED_COLOR] || 0)) };
}
function recipeAllowed(p2, mix) {
  if (!p2.colors.includes(MIXED_COLOR) || !validRecipe(p2.pack, p2.colors, mix)) return false;
  const std = innerStandard(p2);
  return !std || !!batchInnerStandard(p2, Object.fromEntries(Object.entries(mix).map(([c, v]) => [c, v / std.innersPerBdl])));
}
function savePackingRevision(s, a2) {
  const plan = s.productionPlans?.find((p3) => p3.id === a2.planId), p2 = s.products.find((p3) => p3.code === plan?.code);
  if (!plan || plan.status === "Draft" || !p2 || p2.pack !== plan.pack) throw Error("Select released plan with matching master packing.");
  const status = planPackingStatus(s, plan), colors2 = p2.colors.filter((c) => c !== MIXED_COLOR), reason = String(a2.reason || "").trim(), mixed = Number(a2.mixedBdl), singles = a2.singles, mix = a2.mix;
  if (!reason || reason.length > 250 || !Number.isSafeInteger(mixed) || mixed < 0 || !singles || !mix || [...Object.entries(mix), ...Object.entries(singles)].some(([c, v]) => !colors2.includes(c) || !Number.isSafeInteger(v) || v < 0)) throw Error("Enter valid quantities and adjustment reason.");
  if (mixed && !recipeAllowed(p2, mix)) throw Error("Mixed recipe must match master PCS and fixed inner size.");
  const result = calculatePlan(p2, status.available, mix, mixed, { ...Object.fromEntries(colors2.map((c) => [c, 0])), ...singles, [MIXED_COLOR]: 0 });
  if (result.mixed !== mixed || result.rows.some((r) => r.bdl !== (singles[r.color] || 0))) throw Error("Packing plan exceeds actual available PCS. Adjust quantities.");
  const revision = { id: crypto.randomUUID(), date: (/* @__PURE__ */ new Date()).toISOString(), reason, mix: clean(mix), mixedBdl: mixed, singles: clean(singles), basePacked: status.packed };
  (plan.packingRevisions ??= []).push(revision);
}
function syncExtraProductionPacking(s, plan) {
  const p2 = s.products.find((x) => x.code === plan.code);
  if (!p2 || p2.pack !== plan.pack) return false;
  const st = planPackingStatus(s, plan), mix = st.revision?.mix || plan.mix || {}, colors2 = p2.colors.filter((c) => c !== MIXED_COLOR), mixed = st.mixed;
  const baseline = Object.fromEntries(colors2.map((c) => [c, st.singles[c] || 0]));
  const added = Object.fromEntries(colors2.map((c) => [c, Math.min(plan.autoPackingPending?.[c] || 0, Math.floor(Math.max(0, (st.available[c] || 0) - mixed * (mix[c] || 0) - (baseline[c] || 0) * p2.pack) / p2.pack))]));
  const singles = Object.fromEntries(colors2.map((c) => [c, (baseline[c] || 0) + (added[c] || 0)]));
  if (!colors2.some((c) => added[c] > 0)) return false;
  try {
    const result = calculatePlan(p2, st.available, mix, mixed, { ...singles, [MIXED_COLOR]: 0 });
    if (result.mixed !== mixed || result.rows.some((r) => r.color !== MIXED_COLOR && r.bdl !== (singles[r.color] || 0))) return false;
    savePackingRevision(s, { planId: plan.id, reason: "Extra actual production ready for packing", mixedBdl: mixed, singles, mix });
    for (const c of colors2) if (added[c] > 0) plan.autoPackingPending[c] -= added[c];
    return true;
  } catch {
    return false;
  }
}
function validateLinkedPacking(s, a2, p2, color, pcs, mix) {
  if (!a2.productionPackingPlanId) return;
  const plan = s.productionPlans?.find((p3) => p3.id === a2.productionPackingPlanId);
  if (!plan || plan.code !== p2.code || plan.pack !== p2.pack || a2.unit !== "BDL") throw Error("Invalid linked packing plan or master packing changed.");
  const st = planPackingStatus(s, plan);
  if (!st.revision || st.revision.id !== a2.packingRevisionId) throw Error("Packing plan changed. Open current revision.");
  const bdl = pcs / p2.pack;
  if (bdl > (color === MIXED_COLOR ? st.mixed : st.singles[color] || 0)) throw Error("Quantity exceeds remaining revised packing plan.");
  if (color === MIXED_COLOR && (!mix || !sameRecipe(st.revision.mix, Object.fromEntries(mix.map((r) => [r.color, r.pcs / bdl]))))) throw Error("Mixed colour ratio must match saved packing plan.");
  for (const r of mix || [{ color, pcs }]) if (r.pcs > (st.available[r.color] || 0)) throw Error("Insufficient plan-ready " + r.color + " PCS. Revise packing plan.");
}

// lib/mould-repairs.ts
var idPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
var activeRepair = (s, mouldId) => s.mouldRepairs?.find((r) => r.mouldId === mouldId && !r.closedAt);
var mouldStatus = (s, mouldId) => activeRepair(s, mouldId) || s.manufacturing?.moulds.find((m) => m.id === mouldId)?.status === "Repair" ? "Repair" : "Active";
function mouldRepairAction(s, a2) {
  if (!["Admin", "Production"].includes(a2.erpActor?.role)) throw Error("Only Admin or Production can change mould repair status.");
  const mould = s.manufacturing?.moulds.find((m) => m.id === a2.mouldId);
  if (!mould) throw Error("Select an existing mould.");
  const name = String(a2.erpActor.name || "").trim();
  if (!name || name.length > 100) throw Error("Production login required.");
  const current = activeRepair(s, mould.id), now = (/* @__PURE__ */ new Date()).toISOString();
  if (a2.type === "mouldRepairStart") {
    if (mouldStatus(s, mould.id) !== "Active") throw Error("This mould is already in Repair.");
    const problem = typeof a2.problem === "string" ? a2.problem.trim() : "";
    if (problem.length < 3 || problem.length > 1e3) throw Error("Describe the mould problem (3\u20131000 characters).");
    if (!Array.isArray(a2.photoIds) || a2.photoIds.length > 3 || new Set(a2.photoIds).size !== a2.photoIds.length || a2.photoIds.some((id) => typeof id !== "string" || !idPattern.test(id))) throw Error("Attach up to three valid problem photos.");
    (s.mouldRepairs ??= []).unshift({ id: crypto.randomUUID(), mouldId: mould.id, problem, photoIds: [...a2.photoIds], openedAt: now, openedBy: name });
    mould.status = "Repair";
  } else if (a2.type === "mouldRepairFinish") {
    if (!current || mouldStatus(s, mould.id) !== "Repair") throw Error("No open repair for this mould.");
    current.closedAt = now;
    current.closedBy = name;
    mould.status = "Active";
  } else throw Error("Unknown mould repair action.");
}

// lib/manufacturing.ts
var emptyManufacturing = () => ({ machines: [], moulds: [], items: [], mappings: [], itemMoulds: [], mouldMachines: [], racks: [], locations: [], standards: [] });
var manufacturing = (s) => s.manufacturing || emptyManufacturing();
var str = (v) => String(v ?? "").trim();
var required = (v, label) => {
  const t = str(v);
  if (!t || t.length > 100) throw Error("Enter " + label);
  return t;
};
var number = (v, label, required2 = false, whole3 = false) => {
  if (v === "" || v == null) {
    if (required2) throw Error("Enter " + label);
    return void 0;
  }
  const n = Number(v);
  if (!Number.isFinite(n) || n < 0 || required2 && n <= 0 || whole3 && !Number.isSafeInteger(n) || n > 1e9) throw Error("Invalid " + label);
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
function saveManufacturing(s, a2) {
  const m = s.manufacturing ??= emptyManufacturing(), r = a2.record || {}, kind = a2.kind;
  let v;
  const sku = () => {
    const p2 = s.products.find((p3) => p3.code === r.sku);
    if (!p2) throw Error("Select item code.");
    return p2;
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
      const p2 = sku();
      v = { id: p2.code, sku: p2.code, ...dimensions(r, itemFields) };
      if (Object.hasOwn(r, "stdWeightG")) {
        const weight = optionalDecimal(r.stdWeightG, "Standard item weight (g/PCS)");
        if (weight === void 0) delete p2.stdWeightG;
        else p2.stdWeightG = weight;
      }
      break;
    }
    case "racks": {
      if (!s.racks.includes(r.rack)) throw Error("Select an existing rack.");
      v = { id: r.rack, rack: r.rack, ...dimensions(r, rackFields), ...fields(r, ["godown", "notes"]) };
      break;
    }
    case "locations": {
      const p2 = sku();
      if (!p2.colors.includes(r.color) || !s.racks.includes(r.rack)) throw Error("Select valid colour and rack.");
      v = { id: idFor(p2.code, r.color), sku: p2.code, color: r.color, rack: r.rack };
      break;
    }
    case "itemMoulds": {
      const p2 = sku(), mouldId = str(r.mouldId);
      if (!m.moulds.some((x) => x.id === mouldId)) throw Error("Select an existing mould.");
      const previous = mouldForSku(s, p2.code);
      if (previous && previous !== mouldId && r.replace !== true) throw Error("Confirm replacement of the existing item mould.");
      v = { id: p2.code, sku: p2.code, mouldId };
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
      const p2 = sku(), mouldId = str(r.mouldId), machineId = str(r.machineId);
      if (!m.machines.some((x) => x.id === machineId) || !m.moulds.some((x) => x.id === mouldId) || r.approved !== true) throw Error("Select machine and mould and confirm technical approval.");
      const existing = mouldForSku(s, p2.code);
      if (existing && existing !== mouldId) throw Error("Item already has a mould. Use Item \u2192 Mould to change it.");
      v = { id: idFor(p2.code, machineId, mouldId), sku: p2.code, machineId, mouldId, preferred: r.preferred === true, approved: true, notes: str(r.notes).slice(0, 300) };
      if (v.preferred) {
        for (const x of m.mappings) if (x.sku === p2.code) x.preferred = false;
      }
      m.itemMoulds ??= [];
      if (!m.itemMoulds.some((x) => x.sku === p2.code)) m.itemMoulds.push({ id: p2.code, sku: p2.code, mouldId });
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
function approvedMappings(s, code) {
  const m = manufacturing(s), mouldId = mouldForSku(s, code);
  if (!mouldId || mouldStatus(s, mouldId) === "Repair") return [];
  const setting = machinesForMould(s, mouldId);
  return setting.machineIds.filter((id) => m.machines.some((x) => x.id === id)).map((machineId) => {
    const old = m.mappings.find((x) => x.sku === code && x.machineId === machineId && x.mouldId === mouldId && x.approved);
    return { id: old?.id || idFor(code, machineId, mouldId), sku: code, machineId, mouldId, preferred: machineId === setting.preferredMachineId, approved: true };
  }).sort((a2, b2) => Number(b2.preferred) - Number(a2.preferred));
}
function planMachine(s, product, id) {
  const mouldId = mouldForSku(s, product.code);
  if (mouldId && mouldStatus(s, mouldId) === "Repair") throw Error(mouldId + " is under repair. Return it to Active before planning production.");
  const choices = approvedMappings(s, product.code);
  if (!choices.length && !id && !mouldId && !legacyMoulds(s, product.code).length) return {};
  const x = choices.find((x2) => x2.id === id);
  if (!x) throw Error("Select an approved machine for this item's mould in Manufacturing Masters.");
  const standard = manufacturing(s).standards.find((t) => t.mappingId === x.id);
  return { mappingId: x.id, machineId: x.machineId, mouldId: x.mouldId, processStandard: standard ? structuredClone(standard) : void 0 };
}
function productionMetrics(s, a2, p2, good) {
  const plan = s.productionPlans?.find((x) => x.id === a2.planId), options = approvedMappings(s, p2.code), id = plan?.mappingId || a2.mappingId;
  const choice = options.find((x) => x.id === id) || (plan && plan.mappingId === id ? manufacturing(s).mappings.find((x) => x.id === id && x.sku === p2.code) : void 0) || (plan && plan.mappingId === id && plan.machineId && plan.mouldId ? { id, machineId: plan.machineId, mouldId: plan.mouldId } : void 0);
  const runningMould = choice?.mouldId || plan?.mouldId || mouldForSku(s, p2.code);
  if (runningMould && mouldStatus(s, runningMould) === "Repair") throw Error(runningMould + " is under repair. Return it to Active before production.");
  if ((options.length || id || mouldForSku(s, p2.code) || legacyMoulds(s, p2.code).length) && !choice) throw Error("Select approved machine / mould.");
  if (plan?.mappingId && a2.mappingId && a2.mappingId !== plan.mappingId) throw Error("Use machine and mould assigned to production plan.");
  const std = plan?.processStandard || manufacturing(s).standards.find((t) => t.mappingId === id);
  const reported = !(a2.shiftMinutes === "" || a2.shiftMinutes == null);
  const shift = number(a2.shiftMinutes, "shift minutes", reported), down = number(a2.downtimeMinutes, "downtime minutes") || 0, reject = number(a2.rejectedPcs, "rejected PCS", false, true) || 0;
  if (down > 0 && !reported || reported && down >= shift) throw Error("Downtime must be less than shift minutes.");
  const productive = reported ? shift - down : void 0, expected = productive && std?.cycleSec && std?.cavities ? productive * 60 / std.cycleSec * std.cavities : void 0;
  return { ...captureRun(a2, std), machine: choice?.machineId || str(a2.machine), ...choice ? { mappingId: choice.id, mouldId: choice.mouldId } : {}, ...std ? { processStandard: structuredClone(std) } : {}, ...reported ? { shiftMinutes: shift, downtimeMinutes: down, productiveMinutes: productive } : {}, rejectedPcs: reject, ...expected ? { expectedPcs: expected, efficiency: good / expected * 100 } : {}, ...reported && productive ? { actualPcsHr: good * 60 / productive } : {}, actualCycleSec: number(a2.actualCycleSec, "actual cycle seconds"), actualWeightG: number(a2.actualWeightG, "actual weight g"), downtimeReason: str(a2.downtimeReason).slice(0, 250) };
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

// lib/order-groups.ts
function orderKey(x) {
  if (x.orderId) return "order:" + x.orderId;
  if (x.requestId) return "request:" + JSON.stringify([x.submitter || "", x.requestId]);
  return "legacy:" + JSON.stringify([x.ref, x.party, x.date]);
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
    const materialCode = String(l.materialCode || ""), stage = l.stage, qty = Number(l.qty), m = materials.find((x) => x.code === materialCode);
    if (!m || !materialAllowed(m.type, stage) || !Number.isSafeInteger(qty) || qty < 1 || qty > 1e4) throw Error("Select valid material and whole quantity per inner/master.");
    if (stage === "inner" && !innerStandard(product)) throw Error("Set Inner Packing Standard before adding inner material.");
    const key3 = materialCode + "|" + stage;
    if (seen.has(key3)) throw Error("Same material appears twice at the same stage.");
    seen.add(key3);
    return { materialCode, stage, qty };
  });
}
function materialUsage(product, bdl, materials) {
  if (!Number.isSafeInteger(bdl) || bdl < 0 || bdl > 1e7) throw Error("Enter valid planned BDL.");
  const lines2 = validateMaterialLines(product, materials, product.materialLines || []), std = innerStandard(product);
  return lines2.map((l) => {
    const m = materials.find((x) => x.code === l.materialCode);
    const pcs = l.qty * bdl * (l.stage === "inner" ? std.innersPerBdl : 1);
    return { ...m, stage: l.stage, perPack: l.qty, pcs };
  });
}
var materialSize = (m) => String(m.size || m.spec || "Not recorded");
var materialKey = (m) => m.code + "|" + m.stage;
function packingMaterialUsage(product, pcs, materials, actual = {}) {
  const lines2 = validateMaterialLines(product, materials, product.materialLines || []);
  const complete = Number.isSafeInteger(pcs / product.pack) && pcs > 0;
  const standard = complete && lines2.length ? materialUsage(product, pcs / product.pack, materials) : [];
  const keys = new Set(lines2.map((l) => l.materialCode + "|" + l.stage));
  if (!actual || typeof actual !== "object" || Array.isArray(actual) || Object.keys(actual).some((k) => !keys.has(k))) throw Error("Invalid packing material usage.");
  return lines2.map((l) => {
    const m = materials.find((m2) => m2.code === l.materialCode), key3 = l.materialCode + "|" + l.stage, raw2 = actual[key3], expected = standard.find((r) => materialKey(r) === key3)?.pcs ?? null;
    const entered = raw2 !== void 0 && raw2 !== null && raw2 !== "";
    const count = entered ? Number(raw2) : expected;
    if (entered && (count === null || !Number.isSafeInteger(count) || count < 0 || count > 1e9)) throw Error("Material used quantity must be a non-negative whole number.");
    return { code: m.code, name: m.name, type: m.type, size: materialSize(m), spec: m.spec, stage: l.stage, pcs: count, standardPcs: expected, basis: entered ? "Actual entry" : expected !== null ? "Standard" : "Not recorded" };
  });
}

// lib/production-planning.ts
var str2 = (x) => String(x ?? "").trim();
var whole2 = (x, max = 1e8) => {
  const n = Number(x);
  if (!Number.isSafeInteger(n) || n < 0 || n > max) throw Error("Enter valid whole quantities.");
  return n;
};
var key2 = (r) => JSON.stringify([r.code, r.color]);
function componentAvailable(s, code, color) {
  return s.componentStock?.find((r) => r.code === code && r.color === color)?.pcs || 0;
}
function validateComponent(s, a2) {
  const code = str2(a2.code).toUpperCase(), name = str2(a2.name), colors2 = Array.isArray(a2.colors) ? [...new Set(a2.colors.map(str2))] : [];
  if (!/^[A-Z0-9][A-Z0-9_.-]{0,39}$/.test(code) || !name || name.length > 100 || !colors2.length || colors2.some((c) => c !== "Common" && (!s.colors.includes(c) || c === "Mixed Color"))) throw Error("Enter component code, name and valid colours.");
  return { code, name, colors: colors2 };
}
function validateBom(s, p2, input) {
  if (!Array.isArray(input) || input.length > 50) throw Error("Enter up to 50 assembly components.");
  const seen = /* @__PURE__ */ new Set();
  return input.map((l) => {
    const c = s.components?.find((c2) => c2.code === l.componentCode), qty = whole2(l.qty, 1e4), colorMode = l.colorMode, fixedColor = str2(l.fixedColor);
    if (!c || qty < 1 || !["same", "fixed"].includes(colorMode)) throw Error("Select valid component and PCS per finished item.");
    if (colorMode === "same" && p2.colors.filter((x) => x !== "Mixed Color").some((x) => !c.colors.includes(x))) throw Error(c.code + " must support every individual body colour, or choose fixed colour.");
    if (colorMode === "fixed" && !c.colors.includes(fixedColor)) throw Error("Select component fixed colour.");
    const k = JSON.stringify([c.code, colorMode, colorMode === "fixed" ? fixedColor : ""]);
    if (seen.has(k)) throw Error("Duplicate assembly component rule.");
    seen.add(k);
    return { componentCode: c.code, qty, colorMode, ...colorMode === "fixed" ? { fixedColor } : {} };
  });
}
function requirementsFor(bom, rows) {
  const result = /* @__PURE__ */ new Map();
  for (const row2 of rows) for (const b2 of bom) {
    const r = { code: b2.componentCode, color: b2.colorMode === "same" ? row2.color : b2.fixedColor, pcs: row2.target * b2.qty };
    if (!Number.isSafeInteger(r.pcs) || r.pcs > 1e12) throw Error("Component requirement too large.");
    const k = key2(r), old = result.get(k);
    if (old) old.pcs += r.pcs;
    else result.set(k, r);
  }
  return [...result.values()];
}
function buildPlan(s, a2) {
  const p2 = s.products.find((p3) => p3.code === a2.code);
  if (!p2) throw Error("Select valid item.");
  const date2 = str2(a2.date);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date2) || Number.isNaN(Date.parse(date2))) throw Error("Select plan date.");
  const colors2 = p2.colors.filter((c) => c !== "Mixed Color"), mixedBdl = whole2(a2.mixedBdl || 0, 1e6), singles = a2.singles || {}, inputMix = a2.mix || {};
  if (!singles || typeof singles !== "object" || Array.isArray(singles) || Object.keys(singles).some((c) => !colors2.includes(c))) throw Error("Invalid single colour quantities.");
  const std = innerStandard(p2);
  if (mixedBdl && !p2.colors.includes("Mixed Color")) throw Error("Mixed Color is not applicable to this item.");
  if (mixedBdl && p2.innerStandard && !std) throw Error("Review the inner packing colour recipe before planning mixed bundles.");
  let mix = {};
  if (mixedBdl) {
    if (std) mix = Object.fromEntries(fixedMix(std, 1).map((r) => [r.color, r.pcs]));
    else {
      if (typeof inputMix !== "object" || Array.isArray(inputMix) || Object.keys(inputMix).some((c) => !colors2.includes(c))) throw Error("Select valid mixed colours.");
      mix = Object.fromEntries(Object.entries(inputMix).map(([c, v]) => [c, whole2(v, p2.pack)]).filter(([, v]) => Number(v) > 0));
      if (Object.keys(mix).length < 2 || Object.values(mix).reduce((n, v) => n + v, 0) !== p2.pack) throw Error("Mixed PCS/BDL must equal " + p2.pack + " and include at least 2 colours.");
    }
  }
  const rows = colors2.map((color) => {
    const singleBdl = whole2(singles[color] || 0, 1e6), mixedPcs = mixedBdl * (mix[color] || 0), target = singleBdl * p2.pack + mixedPcs;
    return { color, singleBdl, mixedPcs, target, produced: 0, assembled: 0 };
  }).filter((r) => r.target > 0);
  if (!rows.length || rows.some((r) => !Number.isSafeInteger(r.target) || r.target > 1e8)) throw Error("Enter positive BDL targets within quantity limits.");
  const bom = validateBom(s, p2, p2.assemblyBom || []), remarks = str2(a2.remarks);
  if (remarks.length > 500) throw Error("Remarks too long.");
  return { date: date2, code: p2.code, name: p2.name, pack: p2.pack, mixedBdl, mix, rows, bom, requirements: requirementsFor(bom, rows), remarks, ...planMachine(s, p2, a2.mappingId) };
}
function activePlans(s, code) {
  return (s.productionPlans || []).filter((p2) => p2.code === code && ["Draft", "Released"].includes(p2.status));
}
function stockChange(s, rows, sign) {
  for (const r of rows) {
    const old = s.componentStock.find((x) => key2(x) === key2(r));
    if (old) old.pcs += r.pcs * sign;
    else s.componentStock.push({ ...r, pcs: r.pcs * sign });
  }
}
function planReadiness(s, p2) {
  return p2.requirements.map((r) => {
    const available = componentAvailable(s, r.code, r.color), reserved = p2.reserved.find((x) => key2(x) === key2(r))?.pcs || 0;
    return { ...r, available, reserved, short: p2.status === "Draft" ? Math.max(0, r.pcs - available) : 0 };
  });
}
function getPlan(s, id) {
  const p2 = s.productionPlans.find((p3) => p3.id === id);
  if (!p2) throw Error("Production plan not found.");
  return p2;
}
function releasePlan(s, id) {
  const p2 = getPlan(s, id);
  if (p2.status !== "Draft") throw Error("Only draft plans can be released.");
  if (p2.mouldId && mouldStatus(s, p2.mouldId) === "Repair") throw Error(p2.mouldId + " is under repair. Return it to Active before releasing the plan.");
  const product = s.products.find((x) => x.code === p2.code);
  if (!product || p2.rows.some((r) => !product.colors.includes(r.color)) || p2.mixedBdl > 0 && !product.colors.includes("Mixed Color")) throw Error("Review the draft: item colour applicability has changed.");
  const short = planReadiness(s, p2).filter((r) => r.short);
  if (short.length) throw Error("Assembly items short: " + short.map((r) => r.code + " " + r.color + " " + r.short + " PCS").join(", "));
  stockChange(s, p2.requirements, -1);
  p2.reserved = structuredClone(p2.requirements);
  p2.status = "Released";
}
function cancelPlan(s, id) {
  const p2 = getPlan(s, id);
  if (!["Draft", "Released"].includes(p2.status)) throw Error("Plan is not active.");
  if (p2.rows.some((r) => r.produced > r.assembled)) throw Error("Complete pending assembly before cancelling remaining plan.");
  stockChange(s, p2.reserved, 1);
  p2.reserved = [];
  p2.status = "Cancelled";
}
function done(p2) {
  if (p2.rows.every((r) => r.produced >= r.target && r.assembled >= r.produced)) p2.status = "Completed";
}
function queueExtraPacking(p2, row2, previous) {
  const before = Math.floor(Math.max(0, previous - row2.target) / p2.pack), after = Math.floor(Math.max(0, row2.assembled - row2.target) / p2.pack);
  if (after > before) (p2.autoPackingPending ??= {})[row2.color] = (p2.autoPackingPending?.[row2.color] || 0) + after - before;
}
function reserveExtra(s, p2, color, pcs) {
  if (!p2.bom.length) return;
  const extra = requirementsFor(p2.bom, [{ color, target: pcs }]), short = extra.filter((r) => componentAvailable(s, r.code, r.color) < r.pcs);
  if (short.length) throw Error("Assembly parts short for actual production: " + short.map((r) => r.code + " " + r.color + " " + (r.pcs - componentAvailable(s, r.code, r.color)) + " PCS").join(", "));
  stockChange(s, extra, -1);
  for (const r of extra) for (const list of [p2.requirements, p2.reserved]) {
    const old = list.find((x) => key2(x) === key2(r));
    if (old) old.pcs += r.pcs;
    else list.push({ ...r });
  }
}
function planProduction(s, a2, product, color, pcs) {
  if (!a2.planId) {
    const bom = validateBom(s, product, product.assemblyBom || []);
    if (!bom.length) return { plan: void 0, ready: true };
    const p3 = { id: crypto.randomUUID(), date: String(a2.date || (/* @__PURE__ */ new Date()).toISOString().slice(0, 10)), code: product.code, name: product.name, pack: product.pack, mixedBdl: 0, mix: {}, rows: [{ color, singleBdl: 0, mixedPcs: 0, target: 0, produced: 0, assembled: 0 }], bom, requirements: [], reserved: [], status: "Released", remarks: "Automatic assembly record for plan-free production", ...a2.mappingId ? { mappingId: String(a2.mappingId) } : {} };
    reserveExtra(s, p3, color, pcs);
    p3.rows[0].produced = pcs;
    s.productionPlans.unshift(p3);
    return { plan: p3, ready: false };
  }
  const p2 = getPlan(s, a2.planId);
  if (!["Released", "Completed"].includes(p2.status) || p2.code !== product.code) throw Error("Select a released or completed plan for this item.");
  if (p2.pack !== product.pack || !product.colors.includes(color)) throw Error("Review current product colour and packing before recording production.");
  if (!Number.isSafeInteger(pcs) || pcs < 1 || pcs > 1e8 || p2.rows.some((r) => r.color === color && r.produced + pcs > 1e8)) throw Error("Actual production quantity is too large.");
  const row2 = p2.rows.find((r) => r.color === color), extra = Math.max(0, pcs - Math.max(0, (row2?.target || 0) - (row2?.produced || 0)));
  reserveExtra(s, p2, color, extra);
  const target = row2 || { color, singleBdl: 0, mixedPcs: 0, target: 0, produced: 0, assembled: 0 };
  if (!row2) p2.rows.push(target);
  target.produced += pcs;
  if (!p2.bom.length) {
    const previous = target.assembled;
    target.assembled += pcs;
    queueExtraPacking(p2, target, previous);
  }
  p2.status = "Released";
  done(p2);
  return { plan: p2, ready: !p2.bom.length };
}
function completeAssembly(s, a2) {
  const p2 = getPlan(s, a2.planId), color = str2(a2.color), pcs = whole2(a2.qty);
  if (p2.status !== "Released" || !p2.bom.length || pcs < 1) throw Error("Select released assembly plan and valid quantity.");
  const row2 = p2.rows.find((r) => r.color === color);
  if (!row2 || pcs > row2.produced - row2.assembled) throw Error("Assembly quantity exceeds unassembled main body stock.");
  const use = requirementsFor(p2.bom, [{ color, target: pcs }]);
  if (use.some((r) => (p2.reserved.find((x) => key2(x) === key2(r))?.pcs || 0) < r.pcs)) throw Error("Reserved parts insufficient.");
  for (const r of use) p2.reserved.find((x) => key2(x) === key2(r)).pcs -= r.pcs;
  const previous = row2.assembled;
  row2.assembled += pcs;
  queueExtraPacking(p2, row2, previous);
  done(p2);
  return { plan: p2, color, pcs, used: use };
}
function recordComponent(s, a2) {
  const c = s.components.find((c2) => c2.code === a2.code), color = str2(a2.color), pcs = whole2(a2.qty), kind = str2(a2.kind);
  if (!c || !c.colors.includes(color) || pcs < 1 || !["Production", "Opening Stock"].includes(kind)) throw Error("Select component, colour, quantity and entry type.");
  if (kind === "Production" && (!str2(a2.operator) || !str2(a2.machine))) throw Error("Enter component operator and machine.");
  stockChange(s, [{ code: c.code, color, pcs }], 1);
  return { code: c.code, color, pcs, kind };
}

// lib/dispatch-plans.ts
var orderItems = (state2, key3) => state2.orders.filter((o) => orderKey(o) === key3);
function orderSignature(state2, key3) {
  return JSON.stringify(orderItems(state2, key3).map((o) => [o.id, o.code, o.color, o.pcs, o.remaining, o.packedAt]).sort((a2, b2) => String(a2[0]).localeCompare(String(b2[0]))));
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
function parseDispatchLines(state2, raw2) {
  if (!Array.isArray(raw2) || !raw2.length || raw2.length > 100) throw Error("Add 1\u2013100 SKU/colour lines to the dispatch plan.");
  const seen = /* @__PURE__ */ new Set();
  return raw2.map((input) => {
    if (!input || typeof input !== "object") throw Error("Invalid dispatch line.");
    const p2 = state2.products.find((p3) => p3.code === input.code), color = String(input.color || ""), unit = input.unit;
    if (!p2 || !p2.colors.includes(color)) throw Error("Select an applicable SKU and colour.");
    if (unit !== "BDL") throw Error("Dispatch plans accept whole BDL only. Adjust any partial PCS first.");
    if (!["string", "number"].includes(typeof input.qty) || !/^\d+$/.test(String(input.qty)) || !Number.isSafeInteger(Number(input.qty)) || Number(input.qty) <= 0) throw Error("Dispatch quantities must be positive whole numbers.");
    const pcs = Number(input.qty) * p2.pack;
    if (!Number.isSafeInteger(pcs) || pcs > 1e9 || !Number.isSafeInteger(p2.pack) || p2.pack < 1) throw Error("Dispatch quantity is too large or packing is invalid.");
    const rack = String(input.rack || "");
    if (rack && !state2.racks.includes(rack)) throw Error("Select a valid rack or automatic allocation.");
    const key3 = JSON.stringify([p2.code, color]);
    if (seen.has(key3)) throw Error("Each SKU and colour must appear only once. Edit its existing quantity.");
    seen.add(key3);
    return { id: crypto.randomUUID(), code: p2.code, color, pcs, pack: p2.pack, rack };
  });
}
function dispatchReadiness(state2, plan) {
  const items = orderItems(state2, plan.orderKey), changed = plan.status === "Approved" && plan.orderSignature !== orderSignature(state2, plan.orderKey);
  const lines2 = plan.lines.map((line) => {
    const product = state2.products.find((p2) => p2.code === line.code), available = state2.stock.filter((s) => s.code === line.code && s.color === line.color && (!line.rack || s.rack === line.rack)).reduce((n, s) => n + Math.max(0, s.pcs), 0), pending = items.filter((o) => o.code === line.code && o.color === line.color).reduce((n, o) => n + o.remaining, 0);
    const partial = !Number.isSafeInteger(line.pack) || line.pack < 1 || line.pcs % line.pack !== 0;
    return { ...line, available, pending, short: Math.max(0, line.pcs - available), extra: Math.max(0, line.pcs - pending), partial, invalid: partial || !product || !product.colors.includes(line.color) || product.pack !== line.pack || !!line.rack && !state2.racks.includes(line.rack) };
  });
  return { lines: lines2, changed, ready: !changed && lines2.length > 0 && lines2.every((l) => !l.short && !l.invalid), originalPending: items.reduce((n, o) => n + o.remaining, 0) };
}

// lib/dispatch-plan-actions.ts
var actorOf = (a2) => {
  const actor = a2.erpActor;
  if (!actor || typeof actor.name !== "string" || !["Admin", "Dispatch"].includes(actor.role)) throw Error("Authenticated dispatch access is required.");
  return actor;
};
function audit(plan, event, actor, reason) {
  const at = (/* @__PURE__ */ new Date()).toISOString();
  plan.updatedAt = at;
  plan.history.push({ at, actor: actor.name, role: actor.role, event, version: plan.version, status: plan.status, notes: plan.notes, lines: structuredClone(plan.lines), date: plan.date, vehicle: plan.vehicle, deliveryNote: plan.deliveryNote, ...reason ? { reason } : {} });
}
function validateCurrent(state2, p2) {
  if (!orderItems(state2, p2.orderKey).length) throw Error("Linked sales order no longer exists.");
  const lines2 = dispatchReadiness(state2, p2).lines;
  if (lines2.some((l) => l.partial)) throw Error("Saved plan contains partial PCS. Edit it to whole BDL and resubmit for approval.");
  if (lines2.some((l) => l.invalid)) throw Error("Product, colour, pack size or rack changed. Edit and resubmit this plan.");
}
function dispatchPlanAction(state2, a2) {
  const actor = actorOf(a2), plans = state2.dispatchPlans ??= [], old = plans.find((p2) => p2.id === a2.planId);
  if (a2.type === "saveDispatchPlan") {
    if (a2.planId && !old) throw Error("Dispatch plan not found.");
    if (old && (!["Draft", "Submitted", "Approved", "Rejected"].includes(old.status) || a2.expectedVersion !== old.version)) throw Error("Plan changed or is locked. Reload before editing.");
    const key3 = old?.orderKey || dispatchText(a2.orderKey, 1e3, "sales order reference"), items2 = orderItems(state2, key3);
    if (!items2.length) throw Error("Select a sales order reference.");
    if (plans.some((p3) => p3.id !== old?.id && p3.orderKey === key3 && !["Dispatched", "Cancelled"].includes(p3.status))) throw Error("An active dispatch plan already exists for this order. Open it to edit.");
    const lines2 = parseDispatchLines(state2, a2.lines), date3 = dispatchDate(a2.date), notes = dispatchText(a2.notes, 2e3, "Dispatch notes"), vehicle = dispatchText(a2.vehicle, 100, "Vehicle"), deliveryNote2 = dispatchText(a2.deliveryNote, 100, "Delivery reference"), now = (/* @__PURE__ */ new Date()).toISOString();
    const id = old?.id || crypto.randomUUID();
    const p2 = { id, ref: old?.ref || "DP-" + id.slice(0, 8).toUpperCase(), orderKey: key3, orderRef: items2[0].ref, party: items2[0].party, date: date3, vehicle, deliveryNote: deliveryNote2, notes, lines: lines2, status: "Draft", version: (old?.version || 0) + 1, createdAt: old?.createdAt || now, updatedAt: now, history: old ? structuredClone(old.history) : [] };
    audit(p2, old ? "Saved changes; approval reset" : "Created", actor);
    if (old) plans[plans.indexOf(old)] = p2;
    else plans.unshift(p2);
    return;
  }
  if (!old) throw Error("Dispatch plan not found.");
  if (a2.type === "executeDispatchPlan" && old.status === "Dispatched") return;
  if (a2.expectedVersion !== old.version) throw Error("Dispatch plan changed. Reload and review the latest version.");
  if (["Dispatched", "Cancelled"].includes(old.status)) throw Error("Completed or cancelled dispatch plans cannot be changed.");
  if (a2.type === "submitDispatchPlan") {
    if (!["Draft", "Rejected"].includes(old.status)) throw Error("Only draft or rejected plans can be submitted.");
    validateCurrent(state2, old);
    old.status = "Submitted";
    old.version++;
    delete old.rejectionReason;
    audit(old, "Submitted for admin approval", actor);
    return;
  }
  if (a2.type === "approveDispatchPlan" || a2.type === "rejectDispatchPlan") {
    if (actor.role !== "Admin") throw Error("Admin approval is required.");
    if (old.status !== "Submitted") throw Error("Submit the plan before approval or rejection.");
    if (a2.type === "rejectDispatchPlan") {
      const reason = dispatchText(a2.reason, 500, "Rejection reason");
      if (!reason) throw Error("Enter a reason for the dispatch team.");
      old.rejectionReason = reason;
      old.status = "Rejected";
      old.version++;
      audit(old, "Rejected", actor, reason);
      return;
    }
    validateCurrent(state2, old);
    old.status = "Approved";
    old.approvedAt = (/* @__PURE__ */ new Date()).toISOString();
    old.approvedBy = actor.name;
    old.orderSignature = orderSignature(state2, old.orderKey);
    old.version++;
    audit(old, "Approved", actor);
    return;
  }
  if (a2.type === "cancelDispatchPlan") {
    old.status = "Cancelled";
    old.version++;
    audit(old, "Cancelled before dispatch", actor);
    return;
  }
  if (a2.type !== "executeDispatchPlan") throw Error("Unknown dispatch plan action.");
  if (old.status !== "Approved") throw Error("Admin must approve this exact plan before dispatch.");
  validateCurrent(state2, old);
  const readiness = dispatchReadiness(state2, old);
  if (readiness.changed) throw Error("Sales order fulfilment changed since approval. Edit and resubmit the plan.");
  if (!readiness.ready) throw Error("Insufficient stock: " + readiness.lines.filter((l) => l.short).map((l) => `${l.code} ${l.color}: ${l.short} PCS short`).join(", "));
  const date2 = dispatchDate(a2.date), today = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata", year: "numeric", month: "2-digit", day: "2-digit" }).format(/* @__PURE__ */ new Date());
  if (date2 > today) throw Error("Actual dispatch date cannot be in the future.");
  const allocations = [];
  for (const line of old.lines) {
    let remaining = line.pcs;
    for (const stock of state2.stock.filter((s) => s.code === line.code && s.color === line.color && (!line.rack || s.rack === line.rack) && s.pcs > 0).sort((a3, b2) => a3.rack.localeCompare(b2.rack))) {
      const pcs = Math.min(remaining, stock.pcs);
      if (pcs) allocations.push({ stock, pcs, line });
      remaining -= pcs;
      if (!remaining) break;
    }
    if (remaining) throw Error("Stock changed; review rack availability.");
  }
  const dispatchId = crypto.randomUUID(), deliveryNote = old.deliveryNote || "DN-" + dispatchId.slice(0, 12).toUpperCase(), items = orderItems(state2, old.orderKey);
  let fulfilled = 0, extra = 0;
  for (const allocation of allocations) {
    allocation.stock.pcs -= allocation.pcs;
    let left = allocation.pcs;
    const record2 = (pcs, order) => {
      const row2 = { id: crypto.randomUUID(), date: date2, ref: old.orderRef, party: old.party, orderKey: old.orderKey, ...order ? { orderLineId: order.id } : { extra: true }, dispatchId, dispatchPlanId: old.id, deliveryNote, invoice: old.deliveryNote, vehicle: old.vehicle, notes: old.notes, code: allocation.line.code, color: allocation.line.color, pack: allocation.line.pack, rack: allocation.stock.rack, pcs, enteredBy: actor.name };
      state2.dispatch.unshift(row2);
      state2.logs.unshift({ ...row2, id: crypto.randomUUID(), type: "Dispatch", team: actor.name });
    };
    for (const order of items.filter((o) => o.code === allocation.line.code && o.color === allocation.line.color && o.remaining > 0)) {
      const pcs = Math.min(left, order.remaining);
      if (pcs) {
        order.remaining -= pcs;
        left -= pcs;
        fulfilled += pcs;
        record2(pcs, order);
      }
      if (!left) break;
    }
    if (left) {
      extra += left;
      record2(left);
    }
  }
  old.status = "Dispatched";
  old.dispatchId = dispatchId;
  old.fulfilledPcs = fulfilled;
  old.extraPcs = extra;
  old.dispatchedAt = (/* @__PURE__ */ new Date()).toISOString();
  old.version++;
  audit(old, "Dispatch confirmed", actor);
}

// lib/production-demand.ts
function productionSuggestions(state2, excludePlanId) {
  const sourceKeys = /* @__PURE__ */ new Map();
  for (const o of [...state2.orders].sort((a2, b2) => String(a2.id).localeCompare(String(b2.id)))) if (!sourceKeys.has(orderKey(o))) sourceKeys.set(orderKey(o), "line:" + o.id);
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
  for (const order of state2.orders) demand(order.code, order.color, order.remaining, sourceKeys.get(orderKey(order)), order.ref);
  for (const plan of state2.dispatchPlans || []) {
    if (plan.status !== "Approved") continue;
    const ready = dispatchReadiness(state2, plan);
    if (ready.changed || ready.lines.some((l) => l.invalid)) continue;
    for (const line of ready.lines) demand(line.code, line.color, line.extra, sourceKeys.get(plan.orderKey), plan.orderRef, plan.id);
  }
  return [...map.values()].flatMap((row2) => {
    const p2 = state2.products.find((p3) => p3.code === row2.code);
    if (!p2 || !p2.colors.includes(row2.color)) return [];
    const finished = state2.stock.filter((s) => s.code === row2.code && s.color === row2.color).reduce((n, s) => n + Math.max(0, s.pcs), 0), mixed = row2.color === "Mixed Color";
    const loose = mixed ? 0 : state2.loose.filter((s) => s.code === row2.code && s.color === row2.color).reduce((n, s) => n + Math.max(0, s.pcs), 0);
    const planned = mixed ? 0 : (state2.productionPlans || []).filter((p3) => p3.id !== excludePlanId && p3.code === row2.code && ["Draft", "Released"].includes(p3.status)).reduce((n, p3) => n + p3.rows.filter((r) => r.color === row2.color).reduce((sum, r) => sum + Math.max(0, r.target - r.assembled), 0), 0);
    const short = Math.max(0, row2.pcs - finished - loose - planned);
    return [{ code: p2.code, name: p2.name, color: row2.color, pack: p2.pack, demand: row2.pcs, finished, loose, planned, short, suggestedBdl: Math.ceil(short / p2.pack), orderKeys: [...row2.keys], orderRefs: [...row2.refs], dispatchPlanIds: [...row2.plans], kind: mixed ? "packing" : "production" }];
  }).sort((a2, b2) => a2.code.localeCompare(b2.code) || a2.color.localeCompare(b2.color));
}
function productionLinks(state2, action, plan, old) {
  const mode = action.sourceMode ?? old?.sourceMode;
  if (mode !== "shortage") return { sourceMode: void 0, sourceOrderKeys: void 0, sourceOrderRefs: void 0, sourceDispatchPlanIds: void 0 };
  if (plan.mixedBdl) throw Error("Mixed-colour shortages require packing/recipe review, not automatic manufacturing targets.");
  const suggestions = productionSuggestions(state2, old?.id).filter((s) => s.code === plan.code && s.kind === "production");
  const keys = action.sourceOrderKeys ?? old?.sourceOrderKeys;
  if (!Array.isArray(keys) || !keys.length || keys.length > 2e3 || keys.some((k) => typeof k !== "string" || !suggestions.some((s) => s.orderKeys.includes(k)))) throw Error("Linked demand changed. Refresh the sales-order suggestions.");
  for (const row2 of plan.rows) {
    const need = suggestions.find((s) => s.color === row2.color);
    if (!need || need.short <= 0 || row2.target > need.suggestedBdl * (state2.products.find((p2) => p2.code === plan.code)?.pack || 0)) throw Error("Shortage changed or is already planned. Refresh suggestions, or create a separate manual plan.");
  }
  return { sourceMode: "shortage", sourceOrderKeys: [...new Set(keys)], sourceOrderRefs: [...new Set(keys.map((k) => state2.orders.find((o) => "line:" + o.id === k)?.ref).filter(Boolean))], sourceDispatchPlanIds: [...new Set(suggestions.filter((s) => plan.rows.some((r) => r.color === s.color) && s.orderKeys.some((k) => keys.includes(k))).flatMap((s) => s.dispatchPlanIds))] };
}

// lib/colour-master.ts
function colourDeletionImpact(state2, color) {
  const products3 = state2.products.filter((p2) => p2.colors.includes(color));
  const offers = (state2.primaryDiscounts?.deadStock || []).filter((r) => r.color === color).length;
  const stockPcs = state2.stock.filter((r) => r.color === color).reduce((n, r) => n + Math.max(0, Number(r.pcs) || 0), 0);
  const loosePcs = state2.loose.filter((r) => r.color === color).reduce((n, r) => n + Math.max(0, Number(r.pcs) || 0), 0);
  const historyOrders = state2.orders.filter((r) => r.color === color && !(r.remaining > 0)).length;
  const blockers = [];
  if (state2.orders.some((r) => r.color === color && r.remaining > 0)) blockers.push("Complete or resolve pending sales orders for this colour first.");
  if (state2.productionPlans?.some((p2) => ["Draft", "Released"].includes(p2.status) && (p2.rows?.some((r) => r.color === color) || Number(p2.mix?.[color]) > 0 || p2.requirements?.some((r) => r.color === color) || p2.reserved?.some((r) => r.color === color)))) blockers.push("Complete or cancel active production plans using this colour first.");
  if (state2.dispatchPlans?.some((p2) => !["Dispatched", "Cancelled"].includes(p2.status) && p2.lines.some((r) => r.color === color))) blockers.push("Complete or cancel active dispatch plans using this colour first.");
  if (state2.products.some((p2) => p2.innerStandard && Object.hasOwn(p2.innerStandard.mix || {}, color))) blockers.push("Review or disable inner packing recipes using this colour first.");
  if (state2.products.some((p2) => p2.assemblyBom?.some((b2) => b2.colorMode === "fixed" && b2.fixedColor === color))) blockers.push("Review assembly standards using this fixed component colour first.");
  if (state2.componentStock?.some((r) => r.color === color && r.pcs > 0)) blockers.push("Use or reconcile component stock for this colour first.");
  return { products: products3.length, offers, stockPcs, loosePcs, historyOrders, blockers };
}
function deleteMasterColour(state2, color) {
  if (!state2.colors.includes(color)) throw Error("Colour is no longer in the master. Refresh and try again.");
  if (color === "Mixed Color") throw Error("Mixed Color is a required item-wise option and cannot be deleted.");
  const impact = colourDeletionImpact(state2, color);
  if (impact.blockers.length) throw Error(impact.blockers.join(" "));
  state2.colors = state2.colors.filter((c) => c !== color);
  for (const p2 of state2.products) {
    if (!p2.colors.includes(color)) continue;
    p2.colors = p2.colors.filter((c) => c !== color);
    p2.colorApplicabilityConfirmed = true;
    if (p2.minByColorBdl) delete p2.minByColorBdl[color];
    if (p2.minByColor) delete p2.minByColor[color];
  }
  for (const component of state2.components || []) component.colors = component.colors.filter((c) => c !== color);
  if (state2.manufacturing) state2.manufacturing.locations = state2.manufacturing.locations.filter((l) => l.color !== color);
  if (impact.offers && state2.primaryDiscounts) {
    const settings2 = state2.primaryDiscounts;
    state2.primaryDiscounts = { ...settings2, version: settings2.version + 1, updatedAt: Date.now(), deadStock: settings2.deadStock?.filter((r) => r.color !== color) };
  }
}

// lib/operations.ts
var MIXED = "Mixed Color";
var initial = () => ({ products: structuredClone(products), colors: [...colors], racks: ["A-01", "A-02", "A-03", "B-01", "B-02", "B-03", "C-01", "C-02"], loose: [], stock: [], orders: [], logs: [], dispatch: [], materials: [], materialPlan: {} });
function normalize(s) {
  s.dispatchPlans ??= [];
  s.stockTakes ??= [];
  s.attendanceEmployees ??= [];
  s.attendanceRecords ??= [];
  s.manufacturing ??= emptyManufacturing();
  s.mouldRepairs ??= [];
  s.materials ??= [];
  s.materialPlan ??= {};
  s.components ??= [];
  s.componentStock ??= [];
  s.productionPlans ??= [];
  const canonical = (c) => c === "Mixed" ? MIXED : c;
  s.colors = [.../* @__PURE__ */ new Set([...s.colors.map(canonical), MIXED])];
  if (!s.catalogueShadeMasterVersion) {
    for (const shade of catalogueShades) if (!s.colors.some((c) => normaliseShade(c) === normaliseShade(shade))) s.colors.push(shade);
    s.catalogueShadeMasterVersion = 1;
  }
  for (const p2 of s.products) {
    p2.colors = [.../* @__PURE__ */ new Set([...p2.colors.map(canonical), ...p2.colorApplicabilityConfirmed ? [] : [MIXED]])];
    const levels = /* @__PURE__ */ new Map();
    for (const [color, value] of Object.entries(p2.minByColorBdl ?? p2.minByColor ?? {})) {
      const c = canonical(color), n = p2.minByColorBdl === void 0 ? legacyMinimumBdl(value, p2.pack) : Number(value);
      if (p2.colors.includes(c) && Number.isSafeInteger(n) && n > 0) levels.set(c, Math.max(levels.get(c) || 0, n));
    }
    p2.minByColorBdl = Object.fromEntries(levels);
    p2.minByColor = Object.fromEntries([...levels].map(([c, n]) => [c, n * p2.pack]));
    p2.minBdl = overallMinimumBdl(p2);
    p2.min = p2.minBdl * p2.pack;
    if (p2.dealerRate === void 0 && dealerRates[p2.code] !== void 0) p2.dealerRate = dealerRates[p2.code];
  }
  for (const e of [...s.loose, ...s.stock, ...s.orders, ...s.logs, ...s.dispatch]) if (e.color) e.color = canonical(e.color);
  for (const key3 of ["loose", "stock"]) {
    const rows = [];
    for (const e of s[key3]) {
      const existing = rows.find((x) => x.code === e.code && x.color === e.color && (key3 === "loose" || x.rack === e.rack));
      if (existing) existing.pcs += e.pcs;
      else rows.push(e);
    }
    s[key3] = rows;
  }
  return s;
}
function apply(s, a2) {
  normalize(s);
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
  const date2 = str3(a2.date) || (/* @__PURE__ */ new Date()).toISOString().slice(0, 10);
  const log = (type, extra) => s.logs.unshift({ id: id(), date: date2, type, ...extra });
  const p2 = s.products.find((p3) => p3.code === a2.code);
  const color = str3(a2.color) === "Mixed" ? MIXED : str3(a2.color), rack = str3(a2.rack);
  const validate = (allowExisting = false) => {
    ensure(p2, "Select valid product");
    ensure(p2.colors.includes(color) || allowExisting, "Select applicable product colour");
  };
  const balance = (arr, key3, delta) => {
    const r = arr.find((v) => Object.keys(key3).every((k) => v[k] === key3[k]));
    const n = (r?.pcs || 0) + delta;
    ensure(n >= 0, "Insufficient stock");
    if (r) r.pcs = n;
    else arr.push({ ...key3, pcs: n });
  };
  const qty = () => {
    const q = positive(a2.qty);
    return a2.unit === "BDL" ? q * p2.pack : q;
  };
  const rk = (r) => ensure(s.racks.includes(r), "Select valid rack");
  switch (a2.type) {
    case "stockTakeStart":
    case "stockTakeAdd":
    case "stockTakeSync":
    case "stockTakeSave":
    case "stockTakeFinish":
    case "stockTakeRemove": {
      stockTakeActions(s, a2);
      break;
    }
    case "attendanceEmployee":
    case "attendanceSave": {
      attendanceActions(s, a2);
      break;
    }
    case "product": {
      const code = str3(a2.code).toUpperCase(), name = str3(a2.name), category = str3(a2.category), pack = positive(a2.pack), minBdl = a2.minBdl !== void 0 ? Number(a2.minBdl || 0) : legacyMinimumBdl(a2.min, pack), min = minBdl * pack;
      const enteredWeight = Object.hasOwn(a2, "stdWeightG") ? optionalDecimal(a2.stdWeightG, "Standard weight (g/PCS)") : void 0;
      const dealerRate = a2.dealerRate === "" || a2.dealerRate == null ? void 0 : Number(a2.dealerRate);
      ensure(dealerRate === void 0 || Number.isFinite(dealerRate) && dealerRate > 0 && dealerRate <= 1e7 && Math.abs(dealerRate * 100 - Math.round(dealerRate * 100)) < 1e-6, "Enter a valid dealer rate (GST inclusive)");
      const old = s.products.find((x) => x.code === code);
      ensure(!Object.hasOwn(a2, "photoId") || a2.photoId === null || typeof a2.photoId === "string" && /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(a2.photoId), "Upload a valid product photo.");
      ensure(a2.editing === true ? !!old : !old, a2.editing === true ? "Product no longer exists. Reload the product list." : "Product code already exists. Use Edit to change it.");
      ensure(code.length <= 60 && name.length <= 150 && category.length <= 100, "Product code, name or category is too long.");
      const confirmed = old?.colorApplicabilityConfirmed === true || a2.colorApplicabilityConfirmed === true;
      const c = [.../* @__PURE__ */ new Set([...Array.isArray(a2.colors) ? a2.colors.map(str3).map((c2) => c2 === "Mixed" ? MIXED : c2) : [], ...confirmed ? [] : [MIXED]])];
      ensure(code && name && category && c.length && c.every((x) => s.colors.includes(x)) && Number.isSafeInteger(minBdl) && minBdl >= 0 && Number.isSafeInteger(min) && min >= 0, "Product details invalid");
      ensure(!(s.primaryDiscounts?.deadStock || []).some((r) => r.code === code && !c.includes(r.color)), "Remove the dead-stock offer in Discount Management before removing its colour.");
      if (old) {
        if (activePlans(s, code).length) ensure(old.pack === pack && old.colors.every((x) => c.includes(x)), "Complete or cancel active production plans before changing pack size or removing colours");
        if (old.assemblyBom?.length) validateBom(s, { ...old, colors: c }, old.assemblyBom);
        if (old.innerStandard) validateInnerStandard(pack, c, old.innerStandard);
        const used = [...s.stock, ...s.loose, ...s.orders].filter((x) => x.code === code);
        ensure(used.every((x) => !old.colors.includes(x.color) || c.includes(x.color)), "Cannot remove a colour with stock/order history");
        Object.assign(old, { name, category, pack, min, minBdl, colors: c, minByColorBdl: Object.fromEntries(Object.entries(old.minByColorBdl || {}).filter(([color2]) => c.includes(color2))), minByColor: Object.fromEntries(Object.entries(old.minByColorBdl || {}).filter(([color2]) => c.includes(color2)).map(([color2, n]) => [color2, Number(n) * pack])), verified: true, ...confirmed ? { colorApplicabilityConfirmed: true } : {}, ...dealerRate !== void 0 ? { dealerRate } : {} });
      } else s.products.push({ code, name, category, pack, min, minBdl, minByColorBdl: {}, minByColor: {}, colors: c, verified: true, ...confirmed ? { colorApplicabilityConfirmed: true } : {}, ...dealerRate !== void 0 ? { dealerRate } : {} });
      if (Object.hasOwn(a2, "stdWeightG")) {
        const weight = enteredWeight;
        const product = s.products.find((x) => x.code === code);
        if (weight === void 0) delete product.stdWeightG;
        else product.stdWeightG = weight;
      }
      if (Object.hasOwn(a2, "photoId")) s.products.find((x) => x.code === code).photoId = a2.photoId;
      break;
    }
    case "manufacturingMaster": {
      saveManufacturing(s, a2);
      break;
    }
    case "mouldRepairStart":
    case "mouldRepairFinish": {
      mouldRepairAction(s, a2);
      break;
    }
    case "component": {
      const component = validateComponent(s, a2.component || {}), old = s.components.find((x) => x.code === component.code);
      if (old) {
        ensure(a2.editing === true, "Component code already exists.");
        ensure(old.colors.every((c) => component.colors.includes(c)), "Existing component colours cannot be removed.");
        Object.assign(old, component);
      } else s.components.push(component);
      break;
    }
    case "assemblyBom": {
      ensure(p2, "Select product");
      ensure(!activePlans(s, p2.code).length, "Complete or cancel active plans before editing assembly standard.");
      p2.assemblyBom = validateBom(s, p2, a2.lines);
      break;
    }
    case "componentEntry": {
      const r = recordComponent(s, a2);
      log("Component " + r.kind, { code: r.code, color: r.color, pcs: r.pcs, team: str3(a2.operator), machine: str3(a2.machine), component: true });
      break;
    }
    case "productionPlan": {
      const v = buildPlan(s, a2), old = s.productionPlans.find((p3) => p3.id === a2.planId), links = productionLinks(s, a2, v, old);
      if (a2.planId) {
        ensure(old?.status === "Draft", "Only draft plans can be edited.");
        Object.assign(old, v, links);
      } else s.productionPlans.unshift({ ...v, ...links, id: id(), status: "Draft", reserved: [] });
      break;
    }
    case "packingRevision": {
      savePackingRevision(s, a2);
      const plan = s.productionPlans?.find((p3) => p3.id === a2.planId);
      if (plan) plan.autoPackingPending = {};
      break;
    }
    case "releaseProductionPlan": {
      releasePlan(s, a2.planId);
      break;
    }
    case "cancelProductionPlan": {
      cancelPlan(s, a2.planId);
      break;
    }
    case "assemblyComplete": {
      ensure(str3(a2.operator), "Assembly operator required");
      const r = completeAssembly(s, a2);
      balance(s.loose, { code: r.plan.code, color: r.color }, r.pcs);
      syncExtraProductionPacking(s, r.plan);
      log("Assembly Complete", { code: r.plan.code, color: r.color, pcs: r.pcs, team: str3(a2.operator), planId: r.plan.id, partsUsed: r.used });
      break;
    }
    case "productWeights": {
      ensure(Array.isArray(a2.weights) && a2.weights.length > 0 && a2.weights.length <= s.products.length, "Select product weights to update");
      const seen = /* @__PURE__ */ new Set();
      const updates = a2.weights.map((r) => {
        const product = s.products.find((p3) => p3.code === r.code);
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
      const name = str3(a2.name);
      ensure(name.length > 0 && name.length <= 100, "Enter contractor name");
      s.packingContractor = { name, ratePerKg: optionalDecimal(a2.ratePerKg, "Contract rate (\u20B9/kg)", 1e5, 2) };
      break;
    }
    case "material": {
      const m = validateMaterial(a2.material || {}), old = s.materials.find((x) => x.code === m.code);
      ensure(!old || a2.editing === true, "Material code already exists. Edit the existing material.");
      if (old) {
        if (old.type !== m.type) ensure(!s.products.some((p3) => (p3.materialLines || []).some((l) => l.materialCode === m.code)), "Cannot change type of material assigned to products.");
        Object.assign(old, m);
      } else s.materials.push(m);
      break;
    }
    case "materialLines": {
      ensure(p2, "Select valid product");
      p2.materialLines = validateMaterialLines(p2, s.materials, a2.lines);
      break;
    }
    case "materialPlan": {
      ensure(a2.plan && typeof a2.plan === "object" && !Array.isArray(a2.plan), "Invalid plan.");
      const plan = {};
      for (const [code, raw2] of Object.entries(a2.plan)) {
        const q = Number(raw2);
        ensure(s.products.some((p3) => p3.code === code) && Number.isSafeInteger(q) && q >= 0 && q <= 1e7, "Plan must be valid whole BDL quantities.");
        if (q > 0) plan[code] = q;
      }
      s.materialPlan = plan;
      break;
    }
    case "innerStandard": {
      ensure(p2, "Select valid product");
      if (a2.enabled === false) {
        ensure(!(p2.materialLines || []).some((l) => l.stage === "inner"), "Remove inner packing material assignment before disabling inner packing standard.");
        delete p2.innerStandard;
        break;
      }
      p2.innerStandard = validateInnerStandard(p2.pack, p2.colors, a2.standard);
      break;
    }
    case "minimums": {
      ensure(p2, "Select valid product");
      ensure(Array.isArray(a2.levels) && a2.levels.length === p2.colors.length, "Enter minimum stock for every configured colour");
      const seen = /* @__PURE__ */ new Set(), levels = [];
      for (const level of a2.levels) {
        const c = str3(level.color), q = Number(level.qty), unit = str3(level.unit);
        ensure(p2.colors.includes(c) && !seen.has(c), "Invalid or duplicate colour");
        seen.add(c);
        ensure(unit === "BDL" && Number.isSafeInteger(q) && q >= 0, "Minimum stock must be a whole number in BDL (0 = not set)");
        const pcs = q * p2.pack;
        ensure(Number.isSafeInteger(pcs) && pcs >= 0, "Minimum stock quantity too large");
        if (q > 0) levels.push([c, q]);
      }
      p2.minByColorBdl = Object.fromEntries(levels);
      p2.minByColor = Object.fromEntries(levels.map(([c, n]) => [c, n * p2.pack]));
      break;
    }
    case "deleteColor": {
      deleteMasterColour(s, str3(a2.color));
      break;
    }
    case "rack":
    case "color": {
      const name = str3(a2.name), old = str3(a2.old);
      ensure(name.length > 0 && name.length < 60, "Enter name");
      ensure(a2.type !== "color" || old !== MIXED || name === MIXED, "Mixed Color cannot be renamed");
      ensure(a2.type !== "color" || name !== "Mixed", "Use Mixed Color");
      if (a2.type === "color" && old && name !== old) ensure(!s.components.some((c) => c.colors.includes(old)) && !s.productionPlans.some((p3) => ["Draft", "Released"].includes(p3.status) && p3.rows.some((r) => r.color === old)), "Colour is in an assembly component or active production plan.");
      const arr = a2.type === "rack" ? s.racks : s.colors;
      ensure(!arr.includes(name) || name === old, "Already exists");
      if (old) {
        ensure(arr.includes(old), "Master record not found");
        arr[arr.indexOf(old)] = name;
        if (a2.type === "rack") {
          s.stock.forEach((x) => {
            if (x.rack === old) x.rack = name;
          });
          for (const r of s.manufacturing.racks) if (r.rack === old) {
            r.rack = name;
            r.id = name;
          }
          for (const l of s.manufacturing.locations) if (l.rack === old) l.rack = name;
        } else {
          for (const p3 of s.products) {
            p3.colors = p3.colors.map((c) => c === old ? name : c);
            p3.minByColor = Object.fromEntries(Object.entries(p3.minByColor || {}).map(([c, n]) => [c === old ? name : c, n]));
            p3.minByColorBdl = Object.fromEntries(Object.entries(p3.minByColorBdl || {}).map(([c, n]) => [c === old ? name : c, n]));
            if (p3.innerStandard?.mix) p3.innerStandard.mix = Object.fromEntries(Object.entries(p3.innerStandard.mix).map(([c, n]) => [c === old ? name : c, n]));
          }
          for (const l of s.manufacturing.locations) if (l.color === old) {
            l.color = name;
            l.id = JSON.stringify([l.sku, name]);
          }
          for (const x of [...s.stock, ...s.loose, ...s.orders]) if (x.color === old) x.color = name;
        }
      } else arr.push(name);
      break;
    }
    case "production": {
      validate();
      ensure(typeof a2.qty === "number" || typeof a2.qty === "string" && /^\d+$/.test(a2.qty.trim()), "Enter a whole PCS production quantity.");
      const pcs = positive(a2.qty);
      ensure(pcs <= 1e8, "Actual production quantity too large");
      const metrics = productionMetrics(s, a2, p2, pcs);
      ensure(str3(a2.operator) && metrics.machine, "Operator and machine required");
      const planned = planProduction(s, a2, p2, color, pcs);
      if (planned.ready) {
        balance(s.loose, { code: a2.code, color }, pcs);
        if (planned.plan) syncExtraProductionPacking(s, planned.plan);
      }
      log("Production", { code: a2.code, color, pcs, team: str3(a2.operator), ...metrics, ...planned.plan ? { planId: planned.plan.id, awaitingAssembly: !planned.ready } : {} });
      break;
    }
    case "packing": {
      validate(a2.mixMode !== "combine" && s.loose.some((x) => x.code === a2.code && x.color === color && x.pcs > 0) || color !== MIXED && s.loose.some((x) => x.code === a2.code && x.color === color && x.pcs > 0));
      rk(rack);
      const pcs = qty();
      const materialsUsed = packingMaterialUsage(p2, pcs, s.materials, a2.materialActual ?? {});
      const contractor = a2.contractorPacking === true || !str3(a2.team) ? contractorSnapshot(s, p2) : void 0;
      let mix;
      const std = innerStandard(p2);
      ensure(!p2.innerStandard || std, "Review inner packing standard: saved recipe includes unavailable colour or invalid packing.");
      let batchStd = std;
      const adjusted = a2.adjustInnerMix === true;
      const adjustmentReason = str3(a2.adjustmentReason);
      if (adjusted) {
        ensure(std && color === MIXED && a2.mixMode === "combine", "Temporary ratio applies only to mixed inner packing.");
        batchStd = batchInnerStandard(p2, a2.batchMix);
        ensure(batchStd, "Temporary colour breakup must have two or more colours and equal fixed PCS per Inner.");
        ensure(adjustmentReason.length > 0 && adjustmentReason.length <= 250, "Enter a reason for changing the mixing ratio.");
      }
      if (std) {
        ensure(a2.unit === "BDL", "Inner packing items must be packed in complete master BDL.");
        if (color === MIXED && a2.mixMode !== "combine") ensure(a2.confirmInnerMix === true, "Confirm already mixed stock follows the fixed inner standard.");
      }
      if (color === MIXED && a2.mixMode === "combine") {
        ensure(a2.unit === "BDL", "Mixed bundles must be packed in BDL");
        const entries = Object.entries(a2.mix || {}).filter(([, v]) => Number(v) > 0);
        mix = batchStd ? fixedMix(batchStd, positive(a2.qty)) : entries.map(([c, v]) => ({ color: c, pcs: positive(v) }));
        if (std && a2.mix && Object.keys(a2.mix).length) ensure(entries.length === mix.length && mix.every((r) => Number(a2.mix[r.color]) === r.pcs), "Mixed colour must follow the fixed inner packing standard.");
        ensure(mix.length >= 2 && mix.every((x) => x.color !== MIXED && p2.colors.includes(x.color)), "Select at least two individual colours");
        ensure(mix.reduce((n, x) => n + x.pcs, 0) === pcs, "Mixed colour total must equal BDL \xD7 standard pack");
        if (!std) ensure(mix.every((r) => r.pcs % positive(a2.qty) === 0), "Direct master mixing requires whole colour PCS per BDL.");
        for (const row2 of mix) ensure((s.loose.find((x) => x.code === a2.code && x.color === row2.color)?.pcs || 0) >= row2.pcs, "Insufficient " + row2.color + " loose stock");
        validateLinkedPacking(s, a2, p2, color, pcs, mix);
        for (const row2 of mix) balance(s.loose, { code: a2.code, color: row2.color }, -row2.pcs);
      } else {
        validateLinkedPacking(s, a2, p2, color, pcs);
        balance(s.loose, { code: a2.code, color }, -pcs);
      }
      balance(s.stock, { code: a2.code, color, rack }, pcs);
      log("Packing", { ...a2.productionPackingPlanId ? { productionPackingPlanId: a2.productionPackingPlanId, packingRevisionId: a2.packingRevisionId } : {}, code: a2.code, color, rack, pcs, unit: a2.unit === "BDL" ? "BDL" : "PCS", packedAt: p2.pack, team: contractor?.contractorName || str3(a2.team), ...contractor ? { contractorPacking: contractor } : {}, ...mix ? { mix } : {}, ...materialsUsed.length ? { materialUsage: materialsUsed } : {}, ...std ? { innerPacking: { pcsPerInner: std.pcsPerInner, innersPerBdl: std.innersPerBdl, totalInners: positive(a2.qty) * std.innersPerBdl, standardMix: std.mix, ...adjusted ? { batchMix: batchStd.mix, adjustmentReason } : {}, source: color === MIXED ? a2.mixMode === "combine" ? adjusted ? "temporary recipe" : "fixed recipe" : "already mixed" : "single colour" } } : {} });
      break;
    }
    case "opening": {
      validate();
      rk(rack);
      const pcs = qty();
      balance(s.stock, { code: a2.code, color, rack }, pcs);
      log("Opening stock", { code: a2.code, color, rack, pcs, team: str3(a2.team) });
      break;
    }
    case "transfer": {
      validate(s.stock.some((x) => x.code === a2.code && x.color === color && x.rack === rack && x.pcs > 0));
      rk(rack);
      rk(a2.to);
      ensure(rack !== a2.to, "Choose different racks");
      const pcs = qty();
      balance(s.stock, { code: a2.code, color, rack }, -pcs);
      balance(s.stock, { code: a2.code, color, rack: a2.to }, pcs);
      log("Rack transfer", { code: a2.code, color, rack, to: a2.to, pcs });
      break;
    }
    case "orderBatch": {
      ensure(str3(a2.party), "Enter distributor / party");
      ensure(Array.isArray(a2.lines) && a2.lines.length >= 1 && a2.lines.length <= 100, "Add 1\u2013100 order items");
      const working = structuredClone(s), orderId = id(), keys = /* @__PURE__ */ new Set();
      const ref = str3(a2.ref) || allocateSalesOrderRef(working);
      ensure(!s.orders.some((x) => x.ref === ref && x.party === str3(a2.party)), "Order number already exists for this party");
      for (const line of a2.lines) {
        const key3 = JSON.stringify([line.code, line.color]);
        ensure(!keys.has(key3), "Duplicate product and colour. Combine the quantities.");
        keys.add(key3);
        apply(working, { type: "order", unit: "BDL", date: date2, party: a2.party, ref, contact: a2.contact, city: a2.city, address: a2.address, gstin: a2.gstin, remarks: a2.remarks, code: line.code, color: line.color, qty: line.qty, orderId });
      }
      Object.assign(s, working);
      break;
    }
    case "order": {
      validate();
      ensure(str3(a2.party), "Enter distributor / party");
      ensure(a2.unit === "BDL", "Sales orders must be in BDL only");
      const pcs = qty();
      ensure(p2.dealerRate > 0, "Set the dealer rate in Product Master before ordering");
      const pricing = priceLine(p2.dealerRate, pcs);
      const ref = str3(a2.ref) || allocateSalesOrderRef(s);
      s.orders.unshift({ id: id(), ref, date: date2, party: str3(a2.party), code: a2.code, color, pcs, packedAt: p2.pack, remaining: pcs, ...a2.orderId ? { orderId: a2.orderId } : {}, ...pricing, contact: str3(a2.contact), city: str3(a2.city), ...typeof a2.address === "string" ? { address: str3(a2.address) } : {}, ...typeof a2.gstin === "string" ? { gstin: str3(a2.gstin) } : {}, remarks: str3(a2.remarks) });
      log("Sales order", { code: a2.code, color, pcs, team: str3(a2.party), ref, ...a2.orderId ? { orderId: a2.orderId } : {} });
      break;
    }
    case "saveDispatchPlan":
    case "submitDispatchPlan":
    case "approveDispatchPlan":
    case "rejectDispatchPlan":
    case "cancelDispatchPlan":
    case "executeDispatchPlan": {
      dispatchPlanAction(s, a2);
      break;
    }
    case "dispatchBatch": {
      ensure(Array.isArray(a2.lines) && a2.lines.length >= 1 && a2.lines.length <= 100, "Select dispatch quantities");
      const working = structuredClone(s), seen = /* @__PURE__ */ new Set(), dispatchId = id();
      let count = 0;
      for (const line of a2.lines) {
        const q = Number(line.qty);
        ensure(Number.isSafeInteger(q) && q >= 0, "Invalid dispatch quantity");
        if (!q) continue;
        ensure(!seen.has(line.order), "Duplicate dispatch line");
        seen.add(line.order);
        const o = working.orders.find((x) => x.id === line.order);
        ensure(o && orderKey(o) === a2.orderKey, "Dispatch line does not belong to selected order");
        ensure(line.unit === "BDL" || line.unit === "PCS", "Choose BDL or PCS");
        apply(working, { type: "dispatch", date: date2, order: line.order, qty: q, unit: line.unit, rack: line.rack, invoice: a2.invoice, vehicle: a2.vehicle, dispatchId });
        count++;
      }
      ensure(count > 0, "Enter quantity for at least one item");
      Object.assign(s, working);
      break;
    }
    case "dispatch": {
      const o = s.orders.find((o2) => o2.id === a2.order);
      ensure(o && o.remaining > 0, "Choose pending order");
      const p3 = s.products.find((p4) => p4.code === o.code);
      rk(rack);
      const pcs = positive(a2.qty) * (a2.unit === "BDL" ? p3.pack : 1);
      ensure(pcs <= o.remaining, "Quantity exceeds pending order");
      balance(s.stock, { code: o.code, color: o.color, rack }, -pcs);
      o.remaining -= pcs;
      const deliveryNote = str3(a2.invoice) || "DN-" + (a2.dispatchId || id()).replace(/-/g, "").slice(0, 12).toUpperCase();
      const entry = { id: id(), date: date2, ref: o.ref, party: o.party, deliveryNote, orderLineId: o.id, orderKey: orderKey(o), ...a2.dispatchId ? { dispatchId: a2.dispatchId } : {}, code: o.code, color: o.color, rack, pcs, pack: p3.pack, invoice: str3(a2.invoice), vehicle: str3(a2.vehicle) };
      s.dispatch.unshift(entry);
      log("Dispatch", entry);
      break;
    }
    default:
      throw new Error("Unknown action");
  }
  if (a2.type === "color" && a2.old && str3(a2.old) !== str3(a2.name) && s.primaryDiscounts?.deadStock?.some((r) => r.color === str3(a2.old))) {
    s.primaryDiscounts = { ...s.primaryDiscounts, version: s.primaryDiscounts.version + 1, updatedAt: Date.now(), deadStock: s.primaryDiscounts.deadStock.map((r) => r.color === str3(a2.old) ? { ...r, color: str3(a2.name) } : r) };
  }
  return s;
}

// tests/primary-discounts.test.ts
var draft = emptyPrimaryDiscounts();
var products2 = [{ code: "C017" }, { code: "DSF461" }];
var settings = validatePrimaryDiscounts({ ...draft, enabled: true, distributorPercent: 15, freightPercent: 7, cashPercent: 3, items: { C017: { minPcs: 1e3, percent: 5 }, DSF461: { minPcs: 300, percent: 5 } }, overrides: { B: 10 } }, products2, ["A", "B"], draft);
var a = primaryPolicy(settings, "A");
var b = primaryPolicy(settings, "B");
var none = emptyDiscountChoices();
var lines = [{ code: "C017", color: "Blue", pcs: 500, rate: 100 }, { code: "C017", color: "Pink", pcs: 500, rate: 100 }];
var quote = quotePrimaryOrder(lines, a, none);
var totals = primaryTotals(quote);
assert.equal(totals.grossPaise, 8075e3);
assert.equal(quote[0].discount?.skuPcs, 1e3);
assert.equal(quote[0].discount?.itemPercent, 5);
assert.equal(quotePrimaryOrder([{ ...lines[0], pcs: 999 }], a, none)[0].discount?.itemPercent, 0);
assert.equal(quotePrimaryOrder([{ ...lines[0], code: "DSF461", pcs: 300 }], a, none)[0].discount?.itemPercent, 5);
assert.equal(primaryTotals(quotePrimaryOrder(lines, b, none)).grossPaise, 855e4);
assert.equal(primaryTotals(quotePrimaryOrder(lines, a, { destinationState: "Maharashtra", directTruck: true, advancePayment: true })).grossPaise, 7284458);
assert.throws(() => parseDiscountChoices({ destinationState: "Gujarat", directTruck: true, advancePayment: false }, a), /out-of-state/);
assert.throws(() => parseDiscountChoices({ ...none, advancePayment: "true" }, a));
assert.throws(() => validatePrimaryDiscounts({ ...settings, items: { INVALID: { minPcs: 10, percent: 5 } } }, products2, ["A", "B"], settings), /Unknown product/);
assert.throws(() => validatePrimaryDiscounts({ ...settings, cashPercent: 101 }, products2, ["A", "B"], settings));
assert.equal(primaryPolicy(settings).enabled, false);
assert.equal(primaryTotals(quotePrimaryOrder(lines, primaryPolicy(draft, "A"), none)).grossPaise, 1e7);
var state = initial();
var p = state.products.find((p2) => p2.code === "C017");
apply(state, { type: "order", unit: "BDL", code: p.code, color: p.colors[0], qty: 1, party: "Old order" });
var historical = structuredClone(state.orders[0]);
var fresh = { ...lines[0], ...priceLine(100, 500) };
assert.throws(() => priceNewPrimaryOrder([fresh], a, none, 0), /changed/);
priceNewPrimaryOrder([fresh], a, none, a.version);
assert.deepEqual(state.orders[0], historical);
console.log("Primary discounts: sequential rates, combined SKU colours, minimum threshold, overrides, freight/advance conditions, draft mode, stale version, validation and historical preservation passed.");
