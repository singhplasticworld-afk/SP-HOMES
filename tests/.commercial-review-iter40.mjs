// tests/commercial-review-iter40.mts
import assert from "node:assert/strict";
import fs from "node:fs";

// lib/commercial-pdf.ts
import { PDFDocument, StandardFonts, rgb } from "pdf-lib";

// lib/commercial-documents.ts
var bounded = (n) => {
  if (!Number.isSafeInteger(n) || n < 0) throw Error("Order amount exceeds supported limits.");
  return n;
};
function commercialTotals(lines) {
  const sum = (key) => bounded(lines.reduce((n, l) => n + Number(l[key] || 0), 0));
  const basic = sum("basicPaise"), tax = sum("taxPaise"), unrounded = bounded(basic + tax), rounded = Math.round(unrounded / 100) * 100;
  return { pcs: sum("pcs"), bundles: lines.reduce((n, l) => n + l.pcs / l.pack, 0), original: sum("originalBasicPaise"), side1: sum("side1Paise"), side2: sum("side2Paise"), deadStock: sum("deadStockPaise"), beforeQd: sum("beforeQdPaise"), qd: sum("qdPaise"), freight: sum("freightPaise"), cash: sum("cashPaise"), basic, tax, unrounded, roundOff: rounded - unrounded, rounded };
}

// lib/commercial-pdf.ts
var W = 841.89;
var H = 595.28;
var M = 28;
var blue = rgb(0.1, 0.23, 0.4);
var ink = rgb(0.14, 0.18, 0.23);
var light = rgb(0.93, 0.95, 0.97);
var line = rgb(0.77, 0.81, 0.85);
var red = rgb(0.65, 0.16, 0.15);
var money = (n) => Math.abs(n / 100).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
var signed = (n) => n < 0 ? "-" + money(n) : money(n);
var date = (d) => /^\d{4}-\d{2}-\d{2}$/.test(d) ? (/* @__PURE__ */ new Date(d + "T00:00:00Z")).toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric", timeZone: "UTC" }) : d;
var labels = (v) => v.replace(/\s+/g, " ").trim();
function words(value) {
  const one = ["", "One", "Two", "Three", "Four", "Five", "Six", "Seven", "Eight", "Nine", "Ten", "Eleven", "Twelve", "Thirteen", "Fourteen", "Fifteen", "Sixteen", "Seventeen", "Eighteen", "Nineteen"], tens = ["", "", "Twenty", "Thirty", "Forty", "Fifty", "Sixty", "Seventy", "Eighty", "Ninety"];
  const small = (n) => n < 20 ? one[n] : n < 100 ? `${tens[Math.floor(n / 10)]}${n % 10 ? "-" + one[n % 10] : ""}` : `${one[Math.floor(n / 100)]} Hundred${n % 100 ? " " + small(n % 100) : ""}`;
  if (value === 0) return "Zero";
  const parts = [];
  for (const [base, name] of [[1e7, "Crore"], [1e5, "Lakh"], [1e3, "Thousand"], [1, ""]]) {
    const n = Math.floor(value / base);
    if (n) parts.push(small(n) + (name ? " " + name : ""));
    value %= base;
  }
  return parts.join(" ");
}
var Painter = class _Painter {
  constructor() {
    this.top = 0;
  }
  static async create() {
    const p = new _Painter();
    p.doc = await PDFDocument.create();
    p.normal = await p.doc.embedFont(StandardFonts.Helvetica);
    p.bold = await p.doc.embedFont(StandardFonts.HelveticaBold);
    return p;
  }
  text(v, x, y, size = 8, bold = false, max = 0, color = ink) {
    const font = bold ? this.bold : this.normal;
    let s = labels(String(v ?? ""));
    try {
      if (max && font.widthOfTextAtSize(s, size) > max) {
        while (s && font.widthOfTextAtSize(s + "...", size) > max) s = s.slice(0, -1);
        s += "...";
      }
      this.page.drawText(s, { x, y: H - y - size, font, size, color });
    } catch {
      throw Error("A document field contains characters this PDF cannot render. Please use English text in the saved record.");
    }
  }
  wrap(v, width, size = 8, bold = false) {
    const font = bold ? this.bold : this.normal, lines = [];
    for (const part of String(v || "").split(/\n/)) {
      let current = "";
      for (const word of part.split(/\s+/)) {
        if (!word) continue;
        const next = current ? current + " " + word : word;
        if (font.widthOfTextAtSize(next, size) <= width) {
          current = next;
          continue;
        }
        if (current) lines.push(current);
        current = "";
        for (const char of word) {
          if (current && font.widthOfTextAtSize(current + char, size) > width) {
            lines.push(current);
            current = "";
          }
          current += char;
        }
      }
      lines.push(current);
    }
    return lines.filter(Boolean);
  }
  box(x, y, w, h, fill = light) {
    this.page.drawRectangle({ x, y: H - y - h, width: w, height: h, color: fill, borderColor: line, borderWidth: 0.5 });
  }
  rule(y, x = M, w = W - M * 2) {
    this.page.drawLine({ start: { x, y: H - y }, end: { x: x + w, y: H - y }, thickness: 0.6, color: line });
  }
  newPage(title, reference, index) {
    this.page = this.doc.addPage([W, H]);
    this.box(M, 25, W - 2 * M, 38, rgb(0.97, 0.98, 0.99));
    this.text("SP HOMES", M + 10, 30, 17, true, 200, blue);
    this.text(title, 345, 29, 17, true, 285, blue);
    this.text("SACHIN PLASTICS", M + 11, 53, 8, true);
    this.text(reference, W - M - 187, 53, 8, true, 180);
    if (index > 0) this.text("CONTINUED / " + reference, M, 73, 8, true, 420, blue);
  }
  async save(warehouse = false) {
    const pages = this.doc.getPages();
    pages.forEach((p, i) => {
      this.page = p;
      this.rule(H - 25);
      this.text(warehouse ? "WAREHOUSE COPY / NO FINANCIAL DETAILS" : "COMMERCIAL COPY / NOT A TAX INVOICE", M, H - 22, 7, true, 300, red);
      this.text(`Page ${i + 1} of ${pages.length}`, W - M - 68, H - 22, 7, false, 68);
    });
    return this.doc.save();
  }
};
var widths = [26, 182, 57, 52, 38, 48, 67, 30, 42, 42, 94, 108];
var headings = ["Sr.\nNo.", "Description of goods\nBatch / colour", "Part no.\nSKU", "HSN", "Alt.\nBDL", "Qty.\nPCS", "Basic\nrate", "Per", "Disc. 1\n%", "Disc. 2\n%", "Side disc.\namount", "Amount\nbefore QD"];
function tableHead(p, y) {
  let x = M;
  p.box(M, y, W - M * 2, 30);
  for (let i = 0; i < widths.length; i++) {
    headings[i].split("\n").forEach((text, j) => p.text(text, x + 3, y + 5 + j * 11, i === 1 ? 7.2 : 6.7, true, widths[i] - 6, blue));
    x += widths[i];
  }
  p.rule(y + 30);
  return y + 30;
}
function tableRow(p, l, i, y) {
  const detail = [l.name, `Batch: ${l.color}${l.rack ? " / Rack " + l.rack : ""}`, `${l.pack} PCS / BDL${l.qdPaise ? " / QD " + l.qdPercent + "%" : ""}`];
  const name = p.wrap(detail[0], widths[1] - 10, 7.5), height = Math.max(33, 10 + name.length * 9 + 13);
  if (i % 2 === 0) p.box(M, y, W - M * 2, height, rgb(0.985, 0.99, 1));
  let x = M;
  p.text(i + 1, x + 3, y + 8, 7.5);
  x += widths[0];
  name.forEach((t, n) => p.text(t, x + 3, y + 5 + n * 9, 7.5, n === 0, widths[1] - 8));
  p.text(detail[1], x + 3, y + 6 + name.length * 9, 6.5, false, widths[1] - 8);
  p.text(detail[2], x + 3, y + 15 + name.length * 9, 6.5, false, widths[1] - 8);
  x += widths[1];
  const cells = [l.code, l.hsn || "\u2014", String(l.pcs / l.pack), String(l.pcs), money(l.basicRatePaise), "PCS", l.discount1 ? l.discount1 + "%" : "\u2014", l.discount2 ? l.discount2 + "%" : "\u2014", money(l.side1Paise + l.side2Paise + l.deadStockPaise), money(l.beforeQdPaise)];
  cells.forEach((c, j) => {
    p.text(c, x + 3, y + 8, 7.4, j === 0, widths[j + 2] - 6);
    x += widths[j + 2];
  });
  p.rule(y + height);
  return y + height;
}
function meta(p, d) {
  p.text("R.S. 208/4, Opp. Reliance Petrol Pump", M + 2, 79, 7.5);
  p.text("Halol-Kalol Road, Madhvas, Kalol, Gujarat", M + 2, 90, 7.5);
  p.text("sphomes.sachin@gmail.com | www.sphomes.in", M + 2, 102, 7.5);
  p.text("BUYER / BILL TO & SHIP TO", M + 2, 126, 9, true, 370, blue);
  p.text(d.party, M + 2, 143, 11, true, 370);
  const address = p.wrap(d.address || d.city || "Address not recorded", 383, 7.5).slice(0, 2);
  address.forEach((s, i) => p.text(s, M + 2, 158 + i * 11, 7.5));
  if (d.gstin) p.text("GSTIN: " + d.gstin, M + 2, 179, 7.5, false, 370);
  const x = 440;
  const detail = d.kind === "order" ? [["Sales order no.", d.reference], ["Order date", date(d.date)], ["Price basis", "Basic rate / PCS"], ["Currency", "INR"]] : [["Dispatch note no.", d.reference], ["Dispatch date", date(d.date)], ["Sales order ref.", d.orderRef], ["Order date", date(d.orderDate)], ["Vehicle no.", d.vehicle || "Not recorded"], ["Delivery ref.", d.deliveryNote || "Not recorded"]];
  detail.forEach(([label, value], i) => {
    const col = i % 2, row = Math.floor(i / 2), xx = x + col * 195, yy = 79 + row * 32;
    p.text(label, xx, yy, 7, false, 185);
    p.text(value, xx, yy + 10, 8.5, true, 185);
  });
  p.rule(189);
}
function signatures(p, kind) {
  const sy = H - 50;
  p.rule(sy, M, 218);
  p.rule(sy, 311, 218);
  p.rule(sy, 594, 218);
  p.text(kind === "warehouse" ? "Picked by" : "Prepared by", M + 70, sy + 7, 8, true);
  p.text(kind === "warehouse" ? "Loaded by" : kind === "order" ? "Buyer confirmation" : "Received by", 370, sy + 7, 8, true);
  p.text(kind === "warehouse" ? "Checked by" : "For Sachin Plastics", 660, sy + 7, 8, true);
}
function summary(p, d, y) {
  const t = commercialTotals(d.lines), leftX = M, rightX = 440;
  p.text("DISCOUNT DETAILS", leftX, y + 2, 9, true, 370, blue);
  const left = [["Gross basic value", t.original], ["Less side discount 1", -t.side1], ["Less side discount 2", -t.side2]];
  if (t.deadStock) left.push(["Less extra colour discount", -t.deadStock]);
  const rates = [...new Set(d.lines.map((l) => l.gstRate))], gstRate = rates.length === 1 ? rates[0] : null, buyerState = /^\d{2}/.exec(d.gstin)?.[0];
  const taxLabel = gstRate === null ? "GST A/c (saved rates)" : buyerState && buyerState !== "24" ? `IGST A/c (${gstRate}%)` : buyerState === "24" ? `CGST + SGST (${gstRate}%)` : `GST A/c (${gstRate}%)`;
  const right = [];
  if (t.qd) right.push(["Less: QD DISCOUNT", -t.qd]);
  if (t.freight) right.push(["Less: FREIGHT DISCOUNT", -t.freight]);
  if (t.cash) right.push(["Less: CASH DISCOUNT", -t.cash]);
  right.push(["Taxable value", t.basic], [taxLabel, t.tax], ["Round off", t.roundOff]);
  left.forEach(([label, value], i) => {
    p.text(label, leftX, y + 21 + i * 17, 8);
    p.text(signed(value), leftX + 288, y + 21 + i * 17, 8, true, 78);
  });
  right.forEach(([label, value], i) => {
    p.text(label, rightX, y + 4 + i * 17, 8);
    p.text(signed(value), W - M - 87, y + 4 + i * 17, 8, true, 87);
  });
  p.rule(y + 113);
  p.text("AMOUNT IN WORDS", M, y + 121, 8.5, true, 150, blue);
  p.text(`INR ${words(t.rounded / 100)} Only`, M + 12, y + 137, 9, true, 492);
  p.box(565, y + 119, 249, 34, rgb(0.94, 0.96, 0.98));
  p.text("GRAND TOTAL / INR", 574, y + 128, 9, true, 125, blue);
  p.text(money(t.rounded), 702, y + 124, 14, true, 103, red);
  const note = d.kind === "order" ? d.remarks : d.partial ? "Partial dispatch: amounts allocated from the saved order. Confirm eligibility before invoicing." : "Received goods subject to remarks recorded below.";
  if (note) {
    const label = d.kind === "order" ? "ORDER REMARKS" : "DELIVERY ACKNOWLEDGEMENT", lines = p.wrap(note, W - 2 * M - 24, 7.5), space = Math.max(0, Math.floor((H - 62 - (y + 176)) / 10));
    p.text(label, M, y + 162, 8, true, 205, blue);
    if (lines.length > space) {
      p.text("See continued remarks on next page", M + 12, y + 176, 7.5);
      return lines;
    }
    lines.forEach((s, i) => p.text(s, M + 12, y + 176 + i * 10, 7.5));
  }
  signatures(p, d.kind);
  return [];
}
async function commercialPDF(d) {
  if (!d.lines.length || d.lines.length > 100) throw Error("Commercial PDF supports 1\u2013100 saved lines.");
  const p = await Painter.create(), title = d.kind === "order" ? "SALES ORDER" : "DISPATCH NOTE";
  p.newPage(title, d.reference, 0);
  meta(p, d);
  let y = tableHead(p, 190), page = 0;
  for (const [i, l] of d.lines.entries()) {
    const estimated = Math.max(33, 23 + p.wrap(l.name, widths[1] - 10, 7.5).length * 9);
    if (y + estimated > H - 45) {
      p.newPage(title, d.reference, ++page);
      y = tableHead(p, 92);
    }
    y = tableRow(p, l, i, y);
  }
  const t = commercialTotals(d.lines);
  if (y > H - 275) {
    p.newPage(title, d.reference, ++page);
    y = tableHead(p, 92);
  }
  p.box(M, y, W - 2 * M, 19);
  p.text("SUBTOTAL", M + 68, y + 5, 8, true);
  p.text(String(t.bundles), M + widths.slice(0, 4).reduce((a, b) => a + b, 0) + 3, y + 5, 8);
  p.text(String(t.pcs), M + widths.slice(0, 5).reduce((a, b) => a + b, 0) + 3, y + 5, 8);
  p.text(money(t.side1 + t.side2 + t.deadStock), M + widths.slice(0, 10).reduce((a, b) => a + b, 0) + 3, y + 5, 8);
  p.text(money(t.beforeQd), M + widths.slice(0, 11).reduce((a, b) => a + b, 0) + 3, y + 5, 8, true);
  y += 23;
  const overflow = summary(p, d, y);
  if (overflow.length) {
    p.newPage(title, d.reference, ++page);
    let top = 96;
    p.text("ORDER REMARKS / DELIVERY ACKNOWLEDGEMENT", M, top, 10, true, 480, blue);
    top += 23;
    for (const text of overflow) {
      if (top > H - 91) {
        p.newPage(title, d.reference, ++page);
        top = 96;
        p.text("REMARKS CONTINUED", M, top, 10, true, 480, blue);
        top += 23;
      }
      p.text(text, M + 8, top, 8);
      top += 12;
    }
    signatures(p, d.kind);
  }
  return p.save();
}
async function warehousePDF(d) {
  if (!d.lines.length) throw Error("No dispatched items were found.");
  const p = await Painter.create();
  p.newPage("WAREHOUSE DISPATCH NOTE", d.reference, 0);
  p.text("Dispatch note: " + d.reference, M, 84, 9, true);
  p.text("Date: " + date(d.date), 330, 84, 9);
  p.text("Order: " + d.orderRef, 555, 84, 9);
  p.text("Party: " + d.party, M, 104, 9, true, 350);
  p.text("Vehicle: " + (d.vehicle || "Not recorded"), 430, 104, 9, false, 380);
  const wh = [26, 225, 76, 112, 91, 66, 72, 118], names = ["Sr.", "Product / Item", "SKU", "Batch / colour", "Rack", "BDL", "PCS", "PCS / BDL"];
  const head = (y2) => {
    p.box(M, y2, W - 2 * M, 26);
    let x = M;
    names.forEach((name, i) => {
      p.text(name, x + 4, y2 + 8, 8, true, wh[i] - 8, blue);
      x += wh[i];
    });
    return y2 + 26;
  };
  let y = head(129), index = 0;
  for (const r of d.lines) {
    if (y + 27 > H - 97) {
      p.newPage("WAREHOUSE DISPATCH NOTE", d.reference, ++index);
      y = head(94);
    }
    p.box(M, y, W - 2 * M, 27, rgb(0.985, 0.99, 1));
    let x = M;
    [String(d.lines.indexOf(r) + 1), r.name, r.code, r.color, r.rack || "\u2014", String(r.pcs / r.pack), String(r.pcs), String(r.pack)].forEach((cell, i) => {
      p.text(cell, x + 4, y + 8, 8, i === 2, wh[i] - 8);
      x += wh[i];
    });
    y += 27;
  }
  if (y + 118 > H - 35) {
    p.newPage("WAREHOUSE DISPATCH NOTE", d.reference, ++index);
    y = head(94);
  }
  const pcs = d.lines.reduce((n, r) => n + r.pcs, 0), bdl = d.lines.reduce((n, r) => n + r.pcs / r.pack, 0);
  p.text(`TOTAL TO LOAD: ${bdl} BDL / ${pcs} PCS`, M, y + 13, 10, true, 490, blue);
  p.text("Picking quantity: __________ PCS     Loaded quantity: " + pcs + " PCS", M, y + 37, 8.5);
  p.text("Verify colour, rack and bundle count before loading.", M, y + 60, 8, false, W - 2 * M);
  signatures(p, "warehouse");
  return p.save(true);
}

// lib/pricing.ts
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
function validateDeadStockRules(raw, products2) {
  if (!Array.isArray(raw) || raw.length > 2e3) throw Error("Enter a valid list of up to 2,000 dead-stock offers.");
  const seen = /* @__PURE__ */ new Set();
  return raw.map((value) => {
    if (!value || typeof value !== "object" || Array.isArray(value)) throw Error("Invalid dead-stock offer.");
    const { code, color, percent: percent2, enabled } = value;
    const product = products2.find((p) => p.code === code);
    if (typeof code !== "string" || !product) throw Error("Select a valid product for the dead-stock offer.");
    if (typeof color !== "string" || !product.colors?.includes(color)) throw Error("Select an applicable colour for " + code + ".");
    const key = JSON.stringify([code, color]);
    if (seen.has(key)) throw Error("Only one dead-stock offer is allowed for " + code + " \xB7 " + color + ".");
    seen.add(key);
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
function validatePrimaryDiscounts(raw, products2, distributorIds, previous) {
  const a = record(raw, "discount master"), items = record(a.items, "item rules"), overrides = record(a.overrides, "distributor rules");
  check(typeof a.enabled === "boolean", "Select whether the discount scheme is enabled.");
  const codes = new Set(products2.map((p) => p.code)), ids = new Set(distributorIds);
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
  const rawQuantity = a.quantityRules === void 0 ? previous.quantityRules || [] : a.quantityRules;
  check(Array.isArray(rawQuantity) && rawQuantity.length <= 100, "Enter up to 100 SKU quantity slabs.");
  const seen = /* @__PURE__ */ new Set();
  const quantityRules = rawQuantity.map((value) => {
    const r = record(value, "quantity slab"), code = String(r.code || ""), minBdl = Number(r.minBdl);
    check(codes.has(code), "Choose a valid SKU for each quantity slab.");
    check(Number.isSafeInteger(minBdl) && minBdl >= 1 && minBdl <= 1e5, "Quantity threshold must be 1\u2013100,000 whole BDL.");
    const key = JSON.stringify([code, minBdl]);
    check(!seen.has(key), "Two quantity slabs for the same SKU cannot begin at the same BDL count.");
    seen.add(key);
    return { code, minBdl, percent: percent(r.percent, "Quantity discount for " + code) };
  });
  const deadStock = validateDeadStockRules(a.deadStock === void 0 ? previous.deadStock || [] : a.deadStock, products2);
  const settings2 = { version: previous.version + 1, enabled: a.enabled, distributorPercent: percent(a.distributorPercent, "Default distributor discount"), freightPercent: percent(a.freightPercent, "Freight discount"), cashPercent: percent(a.cashPercent, "Cash discount"), items: Object.fromEntries(itemRows), quantityRules, overrides: Object.fromEntries(distributorRows), deadStock, updatedAt: Date.now() };
  return settings2;
}
function primaryPolicy(settings2, distributorId) {
  const s = settings2 || emptyPrimaryDiscounts();
  const enabled = !!distributorId && s.enabled;
  return { version: s.version, enabled, distributorPercent: enabled ? Object.hasOwn(s.overrides, distributorId) ? s.overrides[distributorId] : s.distributorPercent : 0, freightPercent: enabled ? s.freightPercent : 0, cashPercent: enabled ? s.cashPercent : 0, items: enabled ? s.items : {}, quantityRules: enabled ? s.quantityRules || [] : [], deadStock: enabled ? (s.deadStock || []).filter((r) => r.enabled) : [] };
}
function quotePrimaryOrder(lines, policy2, choices) {
  const sku = /* @__PURE__ */ new Map(), skuBdl = /* @__PURE__ */ new Map();
  for (const l of lines) {
    check(Number.isSafeInteger(l.pcs) && l.pcs > 0, "Enter valid PCS.");
    sku.set(l.code, (sku.get(l.code) || 0) + l.pcs);
    if (l.pack) {
      check(Number.isSafeInteger(l.pack) && l.pack > 0 && l.pcs % l.pack === 0, "Quantity discount needs whole bundles.");
      skuBdl.set(l.code, (skuBdl.get(l.code) || 0) + l.pcs / l.pack);
    }
  }
  return lines.map((l) => {
    const original = priceLine(l.rate, l.pcs);
    if (!policy2.enabled) return { ...l, ...original, discount: void 0 };
    const skuPcs = sku.get(l.code), rule = Object.hasOwn(policy2.items, l.code) ? policy2.items[l.code] : void 0;
    const distributorPercent = policy2.distributorPercent, itemPercent = rule && skuPcs >= rule.minPcs ? rule.percent : 0;
    const deadStockPercent = policy2.deadStock?.find((r) => r.enabled && r.code === l.code && r.color === l.color)?.percent || 0;
    const quantityPercent = l.pack ? [...policy2.quantityRules || []].filter((r) => r.code === l.code && r.minBdl <= (skuBdl.get(l.code) || 0)).sort((a, b) => b.minBdl - a.minBdl)[0]?.percent || 0 : 0;
    const freightPercent = choices.directTruck && choices.destinationState && choices.destinationState !== "Gujarat" && shippingStates.includes(choices.destinationState) ? policy2.freightPercent : 0;
    const cashPercent = choices.advancePayment ? policy2.cashPercent : 0;
    const afterDistributor = original.grossPaise * (1 - distributorPercent / 100);
    const afterItem = afterDistributor * (1 - itemPercent / 100);
    const afterDeadStock = afterItem * (1 - deadStockPercent / 100);
    const afterQuantity = afterDeadStock * (1 - quantityPercent / 100);
    const afterFreight = afterQuantity * (1 - freightPercent / 100);
    const afterCash = afterFreight * (1 - cashPercent / 100);
    const b0 = original.basicPaise, b1 = Math.round(afterDistributor / 1.18), b2 = Math.round(afterItem / 1.18), bd = Math.round(afterDeadStock / 1.18), bq = Math.round(afterQuantity / 1.18), b3 = Math.round(afterFreight / 1.18), basicPaise = Math.round(afterCash / 1.18), grossPaise = Math.round(afterCash), taxPaise = grossPaise - basicPaise;
    const discount = { version: policy2.version, skuPcs, minPcs: rule?.minPcs || 0, distributorPercent, itemPercent, deadStockPercent, quantityPercent, freightPercent, cashPercent, originalBasicPaise: b0, distributorDiscountPaise: b0 - b1, itemDiscountPaise: b1 - b2, deadStockDiscountPaise: b2 - bd, quantityDiscountPaise: bd - bq, freightDiscountPaise: bq - b3, cashDiscountPaise: b3 - basicPaise, choices: { ...choices } };
    return { ...l, rate: original.rate, basicRate: afterCash / 1.18 / 100 / l.pcs, gstRate: original.gstRate, basicPaise, taxPaise, grossPaise, discount };
  });
}

// tests/commercial-review-iter40.mts
var line2 = { code: "TEST_SKU", name: "TEST Product", hsn: "3924", color: "Blue", rack: "A-01", pack: 25, pcs: 25, basicRatePaise: 400, discount1: 0, discount2: 0, deadStockPercent: 0, qdPercent: 0, originalBasicPaise: 1e4, side1Paise: 0, side2Paise: 0, deadStockPaise: 0, beforeQdPaise: 1e4, qdPaise: 0, freightPaise: 0, cashPaise: 0, basicPaise: 1e4, taxPaise: 1800, gstRate: 18 };
var doc = { kind: "order", reference: "TEST_REVIEW", date: "2026-12-31", orderRef: "TEST_REVIEW", orderDate: "2026-12-31", party: "TEST Buyer", address: "TEST Road", city: "TEST City", gstin: "03ABCDE1234F1Z5", remarks: "", vehicle: "", deliveryNote: "", lines: [line2], partial: false };
for (const n of [1, 15, 50]) {
  const d = { ...doc, lines: Array.from({ length: n }, (_, i) => ({ ...line2, code: `TEST_${i}`, name: `TEST Product ${i}` })) };
  fs.writeFileSync(`test_reports/review_${n}_items_iter40.pdf`, await commercialPDF(d));
  assert.equal(commercialTotals(d.lines).original, n * 1e4);
}
var initial = emptyPrimaryDiscounts();
var products = [{ code: "TEST_SKU", colors: ["Blue", "Red"] }];
var rules = [{ code: "TEST_SKU", minBdl: 2, percent: 5 }, { code: "TEST_SKU", minBdl: 5, percent: 3 }, { code: "TEST_SKU", minBdl: 10, percent: 0 }];
var settings = validatePrimaryDiscounts({ ...initial, enabled: true, quantityRules: rules }, products, [], initial);
var policy = primaryPolicy(settings, "TEST_BUYER");
var quote = (b) => quotePrimaryOrder([{ code: "TEST_SKU", color: "Blue", pcs: 25, pack: 25, rate: 118 }, { code: "TEST_SKU", color: "Red", pcs: (b - 1) * 25, pack: 25, rate: 118 }], policy, emptyDiscountChoices());
assert.ok(quote(2).every((l) => l.discount?.quantityPercent === 5));
assert.ok(quote(5).every((l) => l.discount?.quantityPercent === 3));
assert.ok(quote(10).every((l) => l.discount?.quantityPercent === 0));
for (const minBdl of [0, -1, 1.5, 100001]) assert.throws(() => validatePrimaryDiscounts({ ...settings, quantityRules: [{ code: "TEST_SKU", minBdl, percent: 5 }] }, products, [], settings));
for (const percent2 of [-1, 100.01, 3.001]) assert.throws(() => validatePrimaryDiscounts({ ...settings, quantityRules: [{ code: "TEST_SKU", minBdl: 1, percent: percent2 }] }, products, [], settings));
assert.throws(() => validatePrimaryDiscounts({ ...settings, quantityRules: [{ code: "MISSING", minBdl: 1, percent: 5 }] }, products, [], settings));
fs.writeFileSync("test_reports/review_all_discounts_iter40.pdf", await commercialPDF({ ...doc, remarks: "TEST Remarks", lines: [{ ...line2, originalBasicPaise: 15e3, side1Paise: 1e3, side2Paise: 1e3, deadStockPaise: 1e3, qdPaise: 1e3, freightPaise: 500, cashPaise: 500 }] }));
fs.writeFileSync("test_reports/review_warehouse_iter40.pdf", await warehousePDF({ kind: "warehouse", reference: "TEST_WH", date: doc.date, orderRef: doc.reference, party: doc.party, vehicle: "TEST_VEHICLE", deliveryNote: "TEST_WH", lines: [line2] }));
console.log("PASS independent QD thresholds/rates/0% tier/validation; generated 1/15/50-line and all-discount PDFs for geometric review.");
