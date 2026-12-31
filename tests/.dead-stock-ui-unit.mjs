// tests/dead-stock-ui.test.tsx
import assert from "node:assert/strict";
import { renderToStaticMarkup } from "react-dom/server";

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
var money = (paise) => new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(paise / 100);
var rateText = (rate) => "\u20B9" + rate.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 4 });

// lib/primary-discounts.ts
var emptyPrimaryDiscounts = () => ({ version: 0, enabled: false, distributorPercent: 0, freightPercent: 0, cashPercent: 0, items: {}, quantityRules: [], overrides: {}, deadStock: [] });
var emptyDiscountChoices = () => ({ destinationState: "", directTruck: false, advancePayment: false });
var shippingStates = ["Andaman and Nicobar Islands", "Andhra Pradesh", "Arunachal Pradesh", "Assam", "Bihar", "Chandigarh", "Chhattisgarh", "Dadra and Nagar Haveli and Daman and Diu", "Delhi", "Goa", "Gujarat", "Haryana", "Himachal Pradesh", "Jammu and Kashmir", "Jharkhand", "Karnataka", "Kerala", "Ladakh", "Lakshadweep", "Madhya Pradesh", "Maharashtra", "Manipur", "Meghalaya", "Mizoram", "Nagaland", "Odisha", "Puducherry", "Punjab", "Rajasthan", "Sikkim", "Tamil Nadu", "Telangana", "Tripura", "Uttar Pradesh", "Uttarakhand", "West Bengal"];
function check(ok, msg) {
  if (!ok) throw Error(msg);
}
function primaryPolicy(settings2, distributorId) {
  const s = settings2 || emptyPrimaryDiscounts();
  const enabled = !!distributorId && s.enabled;
  return { version: s.version, enabled, distributorPercent: enabled ? Object.hasOwn(s.overrides, distributorId) ? s.overrides[distributorId] : s.distributorPercent : 0, freightPercent: enabled ? s.freightPercent : 0, cashPercent: enabled ? s.cashPercent : 0, items: enabled ? s.items : {}, quantityRules: enabled ? s.quantityRules || [] : [], deadStock: enabled ? (s.deadStock || []).filter((r) => r.enabled) : [] };
}
function quotePrimaryOrder(lines2, policy2, choices) {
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
function primaryTotals(lines2) {
  return lines2.reduce((a, l) => {
    const d = l.discount;
    return { originalBasicPaise: a.originalBasicPaise + (d?.originalBasicPaise ?? l.basicPaise ?? 0), distributorDiscountPaise: a.distributorDiscountPaise + (d?.distributorDiscountPaise || 0), itemDiscountPaise: a.itemDiscountPaise + (d?.itemDiscountPaise || 0), deadStockDiscountPaise: a.deadStockDiscountPaise + (d?.deadStockDiscountPaise || 0), quantityDiscountPaise: a.quantityDiscountPaise + (d?.quantityDiscountPaise || 0), freightDiscountPaise: a.freightDiscountPaise + (d?.freightDiscountPaise || 0), cashDiscountPaise: a.cashDiscountPaise + (d?.cashDiscountPaise || 0), basicPaise: a.basicPaise + (l.basicPaise || 0), taxPaise: a.taxPaise + (l.taxPaise || 0), grossPaise: a.grossPaise + (l.grossPaise || 0) };
  }, { originalBasicPaise: 0, distributorDiscountPaise: 0, itemDiscountPaise: 0, deadStockDiscountPaise: 0, quantityDiscountPaise: 0, freightDiscountPaise: 0, cashDiscountPaise: 0, basicPaise: 0, taxPaise: 0, grossPaise: 0 });
}

// app/product-management.module.css
var product_management_default = {
  controls: "product_management_controls",
  controlButtons: "product_management_controlButtons",
  fields: "product_management_fields",
  offers: "product_management_offers",
  colors: "product_management_colors",
  check: "product_management_check",
  muted: "product_management_muted",
  offerForm: "product_management_offerForm",
  offerCard: "product_management_offerCard",
  offerSavings: "product_management_offerSavings",
  batchColors: "product_management_batchColors",
  scopeButtons: "product_management_scopeButtons",
  selectionActions: "product_management_selectionActions",
  colorSelection: "product_management_colorSelection",
  batchColorGrid: "product_management_batchColorGrid",
  photoField: "product_management_photoField",
  photoPreview: "product_management_photoPreview",
  photoActions: "product_management_photoActions"
};

// app/historical-discount-summary.tsx
import { Fragment, jsx, jsxs } from "react/jsx-runtime";
var n = (value) => value.toLocaleString("en-IN");
function DeadStockSavings({ lines: lines2 }) {
  const discounted = lines2.filter((l) => (l.discount?.deadStockPercent || 0) > 0);
  if (!discounted.length) return null;
  return /* @__PURE__ */ jsxs("div", { className: product_management_default.offerSavings, "data-testid": "dead-stock-savings", children: [
    /* @__PURE__ */ jsx("b", { children: "Historical extra colour discounts" }),
    discounted.map((l, i) => /* @__PURE__ */ jsxs("p", { "data-testid": `dead-stock-saving-${i}`, children: [
      l.code,
      " \xB7 ",
      l.color,
      ": extra ",
      l.discount.deadStockPercent,
      "% \xB7 \u2212 ",
      money(l.discount.deadStockDiscountPaise || 0)
    ] }, i))
  ] });
}
function PrimaryDiscountSummary({ lines: lines2, showRuleTable = true }) {
  const withDiscount = lines2.some((l) => l.discount), t = primaryTotals(lines2);
  if (!withDiscount) return /* @__PURE__ */ jsxs("div", { className: "priceSummary", children: [
    /* @__PURE__ */ jsxs("span", { children: [
      "Taxable value ",
      /* @__PURE__ */ jsx("b", { children: money(t.basicPaise) })
    ] }),
    /* @__PURE__ */ jsxs("span", { children: [
      "GST @ 18% ",
      /* @__PURE__ */ jsx("b", { children: money(t.taxPaise) })
    ] }),
    /* @__PURE__ */ jsxs("span", { className: "total", children: [
      "Grand total incl. GST ",
      /* @__PURE__ */ jsx("b", { children: money(t.grossPaise) })
    ] })
  ] });
  const items = /* @__PURE__ */ new Map();
  for (const l of lines2) {
    const d = l.discount;
    if (!d) continue;
    const existing = items.get(l.code) || { code: l.code, skuPcs: d.skuPcs, minPcs: d.minPcs, percent: d.itemPercent, amount: 0 };
    existing.amount += d.itemDiscountPaise;
    items.set(l.code, existing);
  }
  const first = lines2.find((l) => l.discount)?.discount;
  return /* @__PURE__ */ jsxs("div", { className: "discountSummary", "data-testid": "historic-discount-summary", children: [
    showRuleTable && items.size > 0 && /* @__PURE__ */ jsxs("div", { className: "discountRuleTable", children: [
      /* @__PURE__ */ jsx("h3", { children: "Agreed item discount by SKU" }),
      /* @__PURE__ */ jsx("div", { className: "tablewrap", children: /* @__PURE__ */ jsxs("table", { children: [
        /* @__PURE__ */ jsx("thead", { children: /* @__PURE__ */ jsxs("tr", { children: [
          /* @__PURE__ */ jsx("th", { children: "Product" }),
          /* @__PURE__ */ jsx("th", { children: "Total PCS" }),
          /* @__PURE__ */ jsx("th", { children: "Minimum PCS" }),
          /* @__PURE__ */ jsx("th", { children: "Saved item discount" })
        ] }) }),
        /* @__PURE__ */ jsx("tbody", { children: [...items.values()].map((r) => /* @__PURE__ */ jsxs("tr", { children: [
          /* @__PURE__ */ jsx("td", { children: /* @__PURE__ */ jsx("b", { children: r.code }) }),
          /* @__PURE__ */ jsx("td", { children: n(r.skuPcs) }),
          /* @__PURE__ */ jsx("td", { children: r.minPcs ? n(r.minPcs) : "\u2014" }),
          /* @__PURE__ */ jsx("td", { children: r.percent ? /* @__PURE__ */ jsxs(Fragment, { children: [
            /* @__PURE__ */ jsxs("b", { children: [
              r.percent,
              "%"
            ] }),
            " \xB7 ",
            money(r.amount)
          ] }) : r.minPcs && r.skuPcs < r.minPcs ? "Not qualified" : "\u2014" })
        ] }, r.code)) })
      ] }) })
    ] }),
    /* @__PURE__ */ jsxs("div", { className: "priceSummary", children: [
      /* @__PURE__ */ jsxs("span", { children: [
        "Basic before discounts ",
        /* @__PURE__ */ jsx("b", { children: money(t.originalBasicPaise) })
      ] }),
      /* @__PURE__ */ jsxs("span", { children: [
        "Distributor discount ",
        first?.distributorPercent ?? 0,
        "% ",
        /* @__PURE__ */ jsxs("b", { children: [
          "\u2212 ",
          money(t.distributorDiscountPaise)
        ] })
      ] }),
      /* @__PURE__ */ jsxs("span", { children: [
        "Item discount ",
        /* @__PURE__ */ jsxs("b", { children: [
          "\u2212 ",
          money(t.itemDiscountPaise)
        ] })
      ] }),
      lines2.some((l) => (l.discount?.deadStockPercent || 0) > 0) && /* @__PURE__ */ jsxs("span", { "data-testid": "dead-stock-total", children: [
        "Extra colour discount ",
        /* @__PURE__ */ jsxs("b", { children: [
          "\u2212 ",
          money(t.deadStockDiscountPaise)
        ] })
      ] }),
      t.quantityDiscountPaise > 0 && /* @__PURE__ */ jsxs("span", { "data-testid": "quantity-discount-total", children: [
        "Quantity discount ",
        /* @__PURE__ */ jsxs("b", { children: [
          "\u2212 ",
          money(t.quantityDiscountPaise)
        ] })
      ] }),
      /* @__PURE__ */ jsxs("span", { children: [
        "Freight discount ",
        first?.freightPercent ?? 0,
        "% ",
        /* @__PURE__ */ jsxs("b", { children: [
          "\u2212 ",
          money(t.freightDiscountPaise)
        ] })
      ] }),
      /* @__PURE__ */ jsxs("span", { children: [
        "Cash discount ",
        first?.cashPercent ?? 0,
        "% ",
        /* @__PURE__ */ jsxs("b", { children: [
          "\u2212 ",
          money(t.cashDiscountPaise)
        ] })
      ] }),
      /* @__PURE__ */ jsxs("span", { children: [
        "Net taxable value ",
        /* @__PURE__ */ jsx("b", { children: money(t.basicPaise) })
      ] }),
      /* @__PURE__ */ jsxs("span", { children: [
        "GST @ 18% ",
        /* @__PURE__ */ jsx("b", { children: money(t.taxPaise) })
      ] }),
      /* @__PURE__ */ jsxs("span", { className: "total", children: [
        "Grand total incl. GST ",
        /* @__PURE__ */ jsx("b", { children: money(t.grossPaise) })
      ] })
    ] }),
    /* @__PURE__ */ jsx(DeadStockSavings, { lines: lines2 }),
    first && (first.choices?.directTruck || first.choices?.advancePayment) && /* @__PURE__ */ jsxs("p", { className: "hint", children: [
      first.choices.directTruck ? "Out-of-state direct full truck: " + first.choices.destinationState + ". " : "",
      first.choices.advancePayment ? "Advance payment selected." : ""
    ] })
  ] });
}

// app/sales-order-items.tsx
import { useRef, useState as useState2 } from "react";
import { Plus as Plus2, Pencil, Trash2 as Trash22 } from "lucide-react";

// app/order-items.tsx
import { useEffect, useState } from "react";
import { Package, Plus, Trash2 } from "lucide-react";

// lib/order-draft.ts
var blankOrderGroup = () => ({ id: crypto.randomUUID(), code: "", quantities: {} });
function orderDraft(groups, products2) {
  const lines2 = [];
  let error = "";
  const codes = /* @__PURE__ */ new Set();
  for (const g of groups) {
    const p = products2.find((p2) => p2.code === g.code);
    if (!p) {
      error ||= "Select a product for every item.";
      continue;
    }
    if (codes.has(p.code)) error ||= "Select each product only once.";
    codes.add(p.code);
    let count = 0;
    for (const [color, raw] of Object.entries(g.quantities)) {
      if (!raw.trim() || Number(raw) === 0) continue;
      const q = Number(raw);
      if (!p.colors.includes(color) || !Number.isSafeInteger(q) || q < 1 || q > 1e5) {
        error ||= "Enter whole BDL quantities from 1 to 100,000.";
        continue;
      }
      count++;
      lines2.push({ code: p.code, color, qty: String(q) });
    }
    if (!count) error ||= "Enter BDL for at least one colour of every selected product.";
    if (!p.dealerRate || p.dealerRate <= 0) error ||= "Dealer rate is not configured for " + p.code + ".";
  }
  if (!lines2.length) error ||= "Add at least one colour quantity.";
  if (lines2.length > 100) error ||= "Maximum 100 product-colour lines per order.";
  return { lines: lines2, error };
}
function commitDistributorItem(groups, entry2, products2) {
  const next = groups.some((g) => g.id === entry2.id) ? groups.map((g) => g.id === entry2.id ? entry2 : g) : [...groups, entry2];
  const { error } = orderDraft(next, products2);
  return { groups: error ? groups : next, error };
}

// lib/catalogue-colours.ts
var CATALOGUE_ORANGE = "#f04e05";
var CATALOGUE_FIROZA_GREEN = "#078a7e";
var CATALOGUE_ICE_GREEN = "#10c4c8";
var CATALOGUE_BABY_BLUE = "#73adf4";
var CATALOGUE_DARK_BLUE = "#365fce";
var catalogueHexes = [CATALOGUE_ORANGE, CATALOGUE_FIROZA_GREEN, CATALOGUE_ICE_GREEN, CATALOGUE_BABY_BLUE, CATALOGUE_DARK_BLUE];
function normaliseShade(colour) {
  const n5 = colour.trim().toLowerCase().replace(/[-_]+/g, " ").replace(/\s+/g, " ");
  if (/^(firoza|firozi|feroza|firoza green|firozi green|feroza green|firozagreen)$/.test(n5)) return "firoza green";
  if (/^(ice|icegreen|ice green)$/.test(n5)) return "ice green";
  if (/^(babyblue|baby blue)$/.test(n5)) return "baby blue";
  if (/^(darkblue|dark blue)$/.test(n5)) return "dark blue";
  return n5;
}
var variantPhotos = {
  G504: { orange: "G504-orange" },
  B220: { orange: "B220-orange" },
  B223: { orange: "B223-orange" },
  S262: { "firoza green": "S262-green", green: "S262-green" },
  PB015: { "firoza green": "PB015-green", green: "PB015-green" },
  S60: { "firoza green": "S60-green", green: "S60-green" },
  C307: { "baby blue": "C307-baby-blue" },
  P007: { "dark blue": "P007-dark-blue" },
  B010: { "dark blue": "B010-dark-blue" },
  S275: { "dark blue": "S275-dark-blue" }
};
function catalogueVariantPhoto(code, colour) {
  const file = variantPhotos[code]?.[normaliseShade(colour)];
  return file ? "/catalogue-colours/" + file + ".png" : void 0;
}

// lib/colour-preview.ts
var palette = { blue: "#2976c8", orange: CATALOGUE_ORANGE, green: CATALOGUE_FIROZA_GREEN, "firoza green": CATALOGUE_FIROZA_GREEN, "ice green": CATALOGUE_ICE_GREEN, "baby blue": CATALOGUE_BABY_BLUE, "dark blue": CATALOGUE_DARK_BLUE, pink: "#e36b9f", silver: "#a4adb8", "marble b": "#7c9db6", black: "#20242c", white: "#e9edf2", red: "#d64b49", yellow: "#e6bd23", purple: "#8e63b8", brown: "#8c5b3f", grey: "#89929b", gray: "#89929b", navy: "#233e70", teal: "#238f90", cream: "#f3e2bf", beige: "#cfb898", violet: "#7955ae", maroon: "#822941" };
function colourHex(colour) {
  const name = normaliseShade(colour);
  if (palette[name]) return palette[name];
  if (name.startsWith("dark ")) return colourHex(name.slice(5)) && shade(colourHex(name.slice(5)), 0.65);
  if (name.startsWith("light ")) return colourHex(name.slice(6)) && shade(colourHex(name.slice(6)), 1.28);
  if (/^royal blue$/.test(name)) return "#2558b9";
  if (/^sky blue$/.test(name)) return "#79bce6";
  if (/^blood red$/.test(name)) return "#b91e32";
  return void 0;
}
function shade(hex, scale) {
  return "#" + [1, 3, 5].map((i) => Math.min(255, Math.round(parseInt(hex.slice(i, i + 2), 16) * scale)).toString(16).padStart(2, "0")).join("");
}
function colourSwatch(colour) {
  return /mixed/i.test(colour) ? `conic-gradient(#2976c8 0 33%,${CATALOGUE_ORANGE} 33% 66%,${CATALOGUE_FIROZA_GREEN} 66%)` : colourHex(colour) || "#b8c2ce";
}
function recolourPixels(data, hex) {
  const target = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
  let coloured = 0, foreground = 0;
  const catalogueMatch = catalogueHexes.includes(hex);
  const histogram = new Uint32Array(256);
  let samples = 0;
  for (let i = 0; i < data.length; i += 4) {
    const hi = Math.max(data[i], data[i + 1], data[i + 2]), lo = Math.min(data[i], data[i + 1], data[i + 2]);
    if (data[i + 3] > 100 && hi < 246 && hi > 25) {
      foreground++;
      if (hi - lo > 22 && (hi - lo) / hi > 0.16) coloured++;
    }
    if (catalogueMatch && data[i + 3] > 100 && hi > 45 && hi - lo > 35 && (hi - lo) / hi > 0.23) {
      histogram[hi]++;
      samples++;
    }
  }
  const neutralSource = coloured < foreground * 0.12;
  let midpoint = 220;
  if (catalogueMatch && samples > 0) {
    let sum = 0;
    for (let i = 0; i < 256; i++) {
      sum += histogram[i];
      if (sum >= samples / 2) {
        midpoint = Math.max(90, i);
        break;
      }
    }
  }
  for (let i = 0; i < data.length; i += 4) {
    if (!data[i + 3]) continue;
    const r = data[i], g = data[i + 1], b = data[i + 2], hi = Math.max(r, g, b), lo = Math.min(r, g, b), delta = hi - lo;
    if (hi < 23 || lo > 239) continue;
    const chromaWeight = Math.min(1, Math.max(0, (delta - 12) / 28)) * Math.min(1, Math.max(0, (delta / hi - 0.09) / 0.15));
    const neutralWeight = neutralSource ? Math.min(1, (239 - hi) / 48) * Math.min(1, (hi - 23) / 35) : 0;
    const weight = Math.max(chromaWeight, neutralWeight);
    if (weight <= 0) continue;
    const luminance = 0.299 * r + 0.587 * g + 0.114 * b;
    const light = Math.pow(Math.min(1.12, hi / midpoint), 0.85);
    const highlight = Math.max(0, (lo - 120) / 135) * 0.55;
    const darken = hi < 80 ? Math.max(0.38, luminance / 80) : 1;
    for (let j = 0; j < 3; j++) {
      const tinted = Math.min(255, target[j] * light * darken * (1 - highlight) + 255 * highlight);
      data[i + j] = Math.round(data[i + j] * (1 - weight) + tinted * weight);
    }
  }
  return data;
}

// app/order-items.tsx
import { Fragment as Fragment2, jsx as jsx2, jsxs as jsxs2 } from "react/jsx-runtime";
var n2 = (v) => v.toLocaleString("en-IN");
function ColourPhoto({ product, colour }) {
  const [result, setResult] = useState(null);
  const hex = colourHex(colour), key = product.photo + "|" + colour, actual = catalogueVariantPhoto(product.code, colour);
  useEffect(() => {
    if (actual || !product.photo || !hex) return;
    let cancelled = false;
    const img = new Image();
    img.onload = () => {
      if (cancelled) return;
      try {
        const canvas = document.createElement("canvas"), scale = Math.min(1, 640 / Math.max(img.naturalWidth, img.naturalHeight));
        canvas.width = Math.max(1, Math.round(img.naturalWidth * scale));
        canvas.height = Math.max(1, Math.round(img.naturalHeight * scale));
        const ctx = canvas.getContext("2d");
        if (!ctx) return;
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        const pixels = ctx.getImageData(0, 0, canvas.width, canvas.height);
        recolourPixels(pixels.data, hex);
        ctx.putImageData(pixels, 0, 0);
        if (!cancelled) setResult({ key, url: canvas.toDataURL("image/jpeg", 0.92) });
      } catch {
      }
    };
    img.src = product.photo;
    return () => {
      cancelled = true;
      img.onload = null;
    };
  }, [product.photo, hex, key, actual]);
  const simulated = !actual && !!hex && result?.key === key;
  const preview = actual || (simulated ? result.url : product.photo);
  return /* @__PURE__ */ jsxs2("div", { className: "orderPhoto colourOrderPhoto", children: [
    preview ? /* @__PURE__ */ jsx2("img", { src: preview, alt: product.name + (actual ? " in " + colour : simulated ? " in approximate " + colour : " catalogue photo") }) : /* @__PURE__ */ jsx2("div", { className: "orderPhotoPlaceholder", children: /* @__PURE__ */ jsx2(Package, { size: 36 }) }),
    /* @__PURE__ */ jsxs2("div", { children: [
      /* @__PURE__ */ jsx2("b", { children: product.name }),
      /* @__PURE__ */ jsxs2("small", { children: [
        product.code,
        " \xB7 ",
        product.pack,
        " PCS/BDL"
      ] }),
      colour && /* @__PURE__ */ jsxs2("div", { className: "orderPreviewColour", children: [
        /* @__PURE__ */ jsx2("i", { style: { background: colourSwatch(colour) } }),
        colour
      ] }),
      /* @__PURE__ */ jsx2("small", { children: actual ? "Catalogue photo \xB7 closest colour" : simulated ? "Colour preview \u2014 actual shade may vary" : colour ? /mixed/i.test(colour) ? "Mixed colour \xB7 original catalogue photo" : hex && product.photo ? "Loading preview / original photo" : "Selected colour \xB7 actual variant photo unavailable" : product.photoNote || "Select a colour to preview" })
    ] })
  ] });
}
function ItemGroup({ group, products: products2, chosen, onChange, onRemove, canRemove, stock, requiredProduct = true, lockProduct = false, disabled = false, unit = "BDL", testPrefix = "order-entry", extra, showValue = true, rate, rateLabel = "Dealer" }) {
  const [active, setActive] = useState("");
  const p = products2.find((p2) => p2.code === group.code);
  const colour = p?.colors.includes(active) ? active : "";
  const entries = p?.colors.map((c) => ({ c, q: Number(group.quantities[c] || 0) })).filter((x) => Number.isSafeInteger(x.q) && x.q > 0 && x.q <= 1e5) || [];
  const qty = entries.reduce((s, x) => s + x.q, 0), pcs = qty * (unit === "BDL" ? p?.pack || 0 : 1), price = rate ?? p?.dealerRate;
  let gross = null;
  try {
    if (price && Number.isFinite(price) && price > 0) gross = priceLine(price, pcs).grossPaise;
  } catch {
  }
  return /* @__PURE__ */ jsxs2("div", { className: "distLine colourOrderGroup", id: "order-item-" + group.id, children: [
    /* @__PURE__ */ jsxs2("div", { className: "distLineHead", children: [
      /* @__PURE__ */ jsxs2("b", { "data-testid": `${testPrefix}-current-product`, children: [
        /* @__PURE__ */ jsx2(Package, { size: 17 }),
        p ? p.code + " \xB7 " + p.name : "Select item"
      ] }),
      /* @__PURE__ */ jsx2("button", { type: "button", className: "iconButton", "data-testid": `${testPrefix}-clear-product`, "aria-label": "Remove product", disabled: disabled || !canRemove, onClick: onRemove, children: /* @__PURE__ */ jsx2(Trash2, { size: 17 }) })
    ] }),
    /* @__PURE__ */ jsxs2("label", { children: [
      "Product / Item code",
      /* @__PURE__ */ jsxs2("select", { "data-testid": `${testPrefix}-sku`, required: requiredProduct, disabled: disabled || lockProduct, value: group.code, onChange: (e) => {
        setActive("");
        onChange({ ...group, code: e.target.value, quantities: {} });
      }, children: [
        /* @__PURE__ */ jsx2("option", { value: "", children: "Select product code" }),
        products2.map((p2) => /* @__PURE__ */ jsxs2("option", { value: p2.code, disabled: p2.code !== group.code && chosen.has(p2.code), children: [
          p2.code,
          " \u2014 ",
          p2.name
        ] }, p2.code))
      ] })
    ] }),
    p && /* @__PURE__ */ jsxs2(Fragment2, { children: [
      /* @__PURE__ */ jsx2(ColourPhoto, { product: p, colour }),
      extra,
      /* @__PURE__ */ jsxs2("div", { className: "colourOrderHeading" + (unit === "PCS" ? " pcsOnly" : ""), children: [
        /* @__PURE__ */ jsx2("span", { children: "Colour" }),
        /* @__PURE__ */ jsxs2("span", { children: [
          "Quantity (",
          unit,
          ")"
        ] }),
        unit === "BDL" && /* @__PURE__ */ jsx2("span", { children: "PCS" })
      ] }),
      /* @__PURE__ */ jsx2("div", { className: "colourOrderRows", children: p.colors.map((c, i) => {
        const raw = group.quantities[c] ?? "", q = Number(raw) || 0;
        return /* @__PURE__ */ jsxs2("div", { className: "colourOrderRow" + (unit === "PCS" ? " pcsOnly" : "") + (c === colour ? " active" : ""), children: [
          /* @__PURE__ */ jsxs2("button", { type: "button", className: "colourOrderLabel", "data-testid": `${testPrefix}-colour-${i}`, disabled, "aria-pressed": c === colour, onClick: () => setActive(c), children: [
            /* @__PURE__ */ jsx2("i", { style: { background: colourSwatch(c) } }),
            /* @__PURE__ */ jsxs2("span", { children: [
              /* @__PURE__ */ jsx2("b", { children: c }),
              stock && /* @__PURE__ */ jsxs2("small", { children: [
                "Stock: ",
                n2(Math.floor(stock(p.code, c) / p.pack)),
                " BDL + ",
                n2(stock(p.code, c) % p.pack),
                " PCS"
              ] })
            ] })
          ] }),
          /* @__PURE__ */ jsx2("input", { "data-testid": `${testPrefix}-quantity-${i}`, "aria-label": p.code + " " + c + " quantity " + unit, disabled, type: "number", inputMode: "numeric", min: "0", max: "100000", step: "1", placeholder: "0", value: raw, onFocus: () => setActive(c), onChange: (e) => {
            setActive(c);
            onChange({ ...group, quantities: { ...group.quantities, [c]: e.target.value } });
          } }),
          unit === "BDL" && /* @__PURE__ */ jsx2("span", { className: "colourOrderPCS", "data-testid": `${testPrefix}-pcs-${i}`, children: n2(q * p.pack) })
        ] }, c);
      }) }),
      /* @__PURE__ */ jsxs2("div", { className: "distCalc", "data-testid": `${testPrefix}-current-total`, children: [
        /* @__PURE__ */ jsx2("span", { children: /* @__PURE__ */ jsxs2("b", { children: [
          n2(qty),
          " ",
          unit,
          unit === "BDL" ? ` \xB7 ${n2(pcs)} PCS` : ""
        ] }) }),
        showValue && (gross !== null && price ? /* @__PURE__ */ jsxs2("span", { children: [
          rateLabel,
          " ",
          rateText(price),
          "/PCS \xB7 ",
          /* @__PURE__ */ jsx2("b", { children: money(gross) }),
          " incl. GST"
        ] }) : /* @__PURE__ */ jsx2("span", { className: "redText", children: "Check rate and quantity" }))
      ] })
    ] })
  ] });
}

// app/sales-order-items.tsx
import { Fragment as Fragment3, jsx as jsx3, jsxs as jsxs3 } from "react/jsx-runtime";
var n3 = (value) => value.toLocaleString("en-IN");
function SalesOrderItems({ products: products2, groups, entry: entry2, onGroups, onEntry, newEntry, commit, prefix, unit = "BDL", busy = false, loading = false, error = "", retry, stock, renderFields: fields, renderInfo: info, renderSummary: summary, catalogRate, showValue = true, rate, rateLabel }) {
  const top = useRef(null), [search, setSearch] = useState2(""), [limit, setLimit] = useState2(12), [notice, setNotice] = useState2("");
  const editing = groups.some((g) => g.id === entry2.id), chosen = new Set(groups.filter((g) => g.id !== entry2.id).map((g) => g.code));
  const quantities = Object.values(entry2.quantities).some((q) => q.trim() !== "" && Number(q) !== 0), locked = busy || loading;
  const result = entry2.code ? commit(groups, entry2) : null, current = products2.find((p) => p.code === entry2.code);
  const catalog = products2.filter((p) => [p.code, p.name, p.category].join(" ").toLowerCase().includes(search.trim().toLowerCase()));
  const scroll = () => requestAnimationFrame(() => top.current?.scrollIntoView({ block: "start", behavior: "smooth" }));
  const clear = () => {
    onEntry(newEntry());
    setNotice("");
  };
  const choose = (code) => {
    if (locked || entry2.code !== code && (quantities || editing)) return;
    const old = groups.find((g) => g.code === code);
    onEntry(old ? { ...old, quantities: { ...old.quantities } } : { ...newEntry(), code });
    setNotice("");
    scroll();
  };
  const add = () => {
    if (locked || !result || result.error) return;
    onGroups(result.groups);
    onEntry(newEntry());
    setNotice(entry2.code + (editing ? " updated." : " added to order."));
    setSearch("");
    setLimit(12);
    scroll();
  };
  return /* @__PURE__ */ jsxs3("div", { className: "unifiedOrderItems", "data-testid": `${prefix}-composer`, "aria-busy": locked, children: [
    /* @__PURE__ */ jsxs3("section", { className: "panel distAddProduct", ref: top, "data-testid": `${prefix}-entry-panel`, children: [
      /* @__PURE__ */ jsx3("div", { className: "panelHeading", children: /* @__PURE__ */ jsxs3("div", { children: [
        /* @__PURE__ */ jsx3("h2", { "data-testid": `${prefix}-entry-title`, children: editing ? "Edit Product" : "Add New Product" }),
        /* @__PURE__ */ jsxs3("p", { children: [
          "Select a SKU, enter ",
          unit,
          " for its colours, then add it to the order."
        ] })
      ] }) }),
      notice && /* @__PURE__ */ jsx3("p", { role: "status", className: "distItemNotice", "data-testid": `${prefix}-notice`, children: notice }),
      loading ? /* @__PURE__ */ jsx3("p", { "data-testid": `${prefix}-loading`, children: "Loading product master\u2026" }) : error && !products2.length ? /* @__PURE__ */ jsxs3(Fragment3, { children: [
        /* @__PURE__ */ jsx3("p", { role: "alert", className: "warning", "data-testid": `${prefix}-load-error`, children: error }),
        retry && /* @__PURE__ */ jsx3("button", { type: "button", className: "secondary", "data-testid": `${prefix}-retry`, onClick: retry, children: "Retry product list" })
      ] }) : /* @__PURE__ */ jsxs3(Fragment3, { children: [
        /* @__PURE__ */ jsx3(ItemGroup, { group: entry2, products: products2, chosen, onChange: (g) => {
          onEntry(g.code === entry2.code ? g : { ...newEntry(), code: g.code });
          setNotice("");
        }, onRemove: clear, canRemove: !!entry2.code && !locked, requiredProduct: false, lockProduct: locked || quantities || editing, disabled: locked, unit, stock, testPrefix: prefix, extra: current && fields?.(entry2, current), showValue, rate: current && rate ? rate(entry2, current) : void 0, rateLabel }, entry2.id),
        current && info?.(entry2, current, "draft"),
        /* @__PURE__ */ jsxs3("div", { className: "distItemActions", children: [
          /* @__PURE__ */ jsxs3("button", { type: "button", className: "primary wide", "data-testid": `${prefix}-add-product`, disabled: locked || !result || !!result.error, onClick: add, children: [
            /* @__PURE__ */ jsx3(Plus2, { size: 18 }),
            editing ? "Save Changes" : "Add Product to Order"
          ] }),
          entry2.code && /* @__PURE__ */ jsx3("button", { type: "button", className: "secondary", "data-testid": `${prefix}-cancel-entry`, disabled: locked, onClick: clear, children: "Cancel" })
        ] }),
        entry2.code && result?.error && /* @__PURE__ */ jsx3("p", { className: "hint", role: "status", "data-testid": `${prefix}-entry-error`, children: result.error }),
        /* @__PURE__ */ jsxs3("details", { className: "distCatalogueBrowse", children: [
          /* @__PURE__ */ jsx3("summary", { "data-testid": `${prefix}-catalogue-toggle`, children: "Browse Product Catalogue" }),
          /* @__PURE__ */ jsx3("input", { "aria-label": "Search products", "data-testid": `${prefix}-catalogue-search`, placeholder: "Search product code or name", value: search, disabled: locked, onChange: (e) => {
            setSearch(e.target.value);
            setLimit(12);
          }, onKeyDown: (e) => {
            if (e.key === "Enter") e.preventDefault();
          } }),
          /* @__PURE__ */ jsxs3("p", { className: "hint", "data-testid": `${prefix}-catalogue-count`, children: [
            catalog.length,
            " products"
          ] }),
          /* @__PURE__ */ jsx3("div", { className: "catalogGrid", children: catalog.slice(0, limit).map((p, i) => /* @__PURE__ */ jsxs3("button", { type: "button", "data-testid": `${prefix}-catalogue-product-${i}`, className: "catalogCard", disabled: locked || !!entry2.code && entry2.code !== p.code && (quantities || editing) || groups.length >= 100 && !groups.some((g) => g.code === p.code), onClick: () => choose(p.code), children: [
            p.photo && /* @__PURE__ */ jsx3("img", { src: p.photo, alt: p.name, loading: "lazy" }),
            /* @__PURE__ */ jsxs3("b", { children: [
              p.code,
              " \xB7 ",
              p.name
            ] }),
            /* @__PURE__ */ jsxs3("small", { children: [
              p.pack,
              " PCS/BDL"
            ] }),
            /* @__PURE__ */ jsx3("strong", { children: catalogRate(p) }),
            /* @__PURE__ */ jsx3("span", { children: groups.some((g) => g.code === p.code) ? "Edit quantities" : "+ Select product" })
          ] }, p.code)) }),
          catalog.length > limit && /* @__PURE__ */ jsx3("button", { type: "button", className: "secondary wide", "data-testid": `${prefix}-catalogue-more`, disabled: locked, onClick: () => setLimit((v) => v + 24), children: "Show more products" })
        ] })
      ] })
    ] }),
    /* @__PURE__ */ jsxs3("section", { className: "panel distAddedProducts", "data-testid": `${prefix}-order-items`, children: [
      /* @__PURE__ */ jsxs3("div", { className: "panelHeading", children: [
        /* @__PURE__ */ jsxs3("div", { children: [
          /* @__PURE__ */ jsx3("h2", { children: "Order Items" }),
          /* @__PURE__ */ jsxs3("p", { "data-testid": `${prefix}-item-count`, children: [
            groups.length,
            " ",
            groups.length === 1 ? "product" : "products",
            " added"
          ] })
        ] }),
        /* @__PURE__ */ jsxs3("button", { type: "button", className: "secondary", "data-testid": `${prefix}-add-another`, disabled: locked, onClick: scroll, children: [
          /* @__PURE__ */ jsx3(Plus2, { size: 17 }),
          " Add New Product"
        ] })
      ] }),
      !groups.length ? /* @__PURE__ */ jsx3("p", { className: "hint", "data-testid": `${prefix}-empty`, children: "Added products will appear here." }) : groups.map((g, index) => {
        const p = products2.find((p2) => p2.code === g.code);
        if (!p) return /* @__PURE__ */ jsxs3("p", { className: "warning", "data-testid": `${prefix}-missing-${index}`, children: [
          g.code,
          " is no longer available. Reload the product list before submitting."
        ] }, g.id);
        return /* @__PURE__ */ jsxs3("article", { className: "distAddedItem", "data-testid": `${prefix}-item-${index}`, children: [
          /* @__PURE__ */ jsxs3("div", { className: "distAddedHeader", children: [
            /* @__PURE__ */ jsxs3("div", { children: [
              p.photo && /* @__PURE__ */ jsx3("img", { src: p.photo, alt: "", loading: "lazy" }),
              /* @__PURE__ */ jsxs3("div", { children: [
                /* @__PURE__ */ jsxs3("b", { "data-testid": `${prefix}-item-title-${index}`, children: [
                  p.code,
                  " \xB7 ",
                  p.name
                ] }),
                /* @__PURE__ */ jsxs3("small", { children: [
                  p.pack,
                  " PCS/BDL"
                ] })
              ] })
            ] }),
            /* @__PURE__ */ jsxs3("div", { className: "distAddedActions", children: [
              /* @__PURE__ */ jsxs3("button", { type: "button", className: "secondary", "data-testid": `${prefix}-edit-${index}`, "aria-label": `Edit ${p.code}`, disabled: locked || !!entry2.code && entry2.id !== g.id, onClick: () => {
                onEntry({ ...g, quantities: { ...g.quantities } });
                setNotice("");
                scroll();
              }, children: [
                /* @__PURE__ */ jsx3(Pencil, { size: 16 }),
                " Edit"
              ] }),
              /* @__PURE__ */ jsx3("button", { type: "button", className: "iconButton", "data-testid": `${prefix}-remove-${index}`, "aria-label": `Remove ${p.code}`, disabled: locked, onClick: () => {
                onGroups(groups.filter((x) => x.id !== g.id));
                if (entry2.id === g.id) clear();
                setNotice("");
              }, children: /* @__PURE__ */ jsx3(Trash22, { size: 17 }) })
            ] })
          ] }),
          /* @__PURE__ */ jsx3("div", { className: "distAddedColours", children: Object.entries(g.quantities).filter(([, q]) => Number(q) > 0).map(([color, q], i) => /* @__PURE__ */ jsxs3("div", { "data-testid": `${prefix}-item-${index}-colour-${i}`, children: [
            /* @__PURE__ */ jsxs3("span", { children: [
              /* @__PURE__ */ jsx3("i", { style: { background: colourSwatch(color) } }),
              color
            ] }),
            /* @__PURE__ */ jsxs3("b", { children: [
              n3(Number(q)),
              " ",
              unit,
              unit === "BDL" ? ` \xB7 ${n3(Number(q) * p.pack)} PCS` : ""
            ] })
          ] }, color)) }),
          info?.(g, p, "saved"),
          /* @__PURE__ */ jsx3("div", { className: "distAddedTotal", "data-testid": `${prefix}-item-total-${index}`, children: summary(g, p) })
        ] }, g.id);
      })
    ] })
  ] });
}

// app/distributor-order-editor.tsx
import { Fragment as Fragment4, jsx as jsx4, jsxs as jsxs4 } from "react/jsx-runtime";
var n4 = (v) => v.toLocaleString("en-IN");
function DistributorOrderEditor({ products: products2, groups, entry: entry2, onGroups, onEntry, loading, error, retry, busy = false, prefix = "distributor-order", stock }) {
  return /* @__PURE__ */ jsx4(
    SalesOrderItems,
    {
      products: products2,
      groups,
      entry: entry2,
      onGroups,
      onEntry,
      newEntry: blankOrderGroup,
      commit: (g, e) => commitDistributorItem(g, e, products2),
      prefix,
      busy,
      loading,
      error,
      retry,
      stock,
      catalogRate: (p) => p.dealerRate ? rateText(p.dealerRate) + " / PCS incl. GST" : "Rate unavailable",
      renderSummary: (g, p) => {
        const bdl = orderDraft([g], products2).lines.reduce((sum, l) => sum + Number(l.qty), 0);
        let amount = "Check rate and quantity";
        try {
          if (p.dealerRate) amount = money(priceLine(p.dealerRate, bdl * p.pack).grossPaise);
        } catch {
        }
        return /* @__PURE__ */ jsxs4(Fragment4, { children: [
          /* @__PURE__ */ jsxs4("b", { children: [
            n4(bdl),
            " BDL \xB7 ",
            n4(bdl * p.pack),
            " PCS"
          ] }),
          /* @__PURE__ */ jsxs4("b", { children: [
            amount,
            " incl. GST"
          ] })
        ] });
      }
    }
  );
}

// tests/dead-stock-ui.test.tsx
import { jsx as jsx5 } from "react/jsx-runtime";
var settings = { ...emptyPrimaryDiscounts(), enabled: true, deadStock: [{ code: "TEST_SKU", color: "Blue", percent: 20, enabled: true }] };
var policy = primaryPolicy(settings, "TEST_D");
var lines = quotePrimaryOrder([{ code: "TEST_SKU", color: "Blue", pcs: 1, rate: 118 }], policy, emptyDiscountChoices());
var html = renderToStaticMarkup(/* @__PURE__ */ jsx5(PrimaryDiscountSummary, { lines }));
assert.match(html, /data-testid="dead-stock-total"/);
assert.match(html, /TEST_SKU · Blue: extra 20%/);
assert.match(html, /20\.00/);
var products = [{ code: "TEST_SKU", name: "TEST", category: "TEST", pack: 1, colors: ["Blue"], dealerRate: 118 }];
var entry = { id: "TEST_ENTRY", code: "TEST_SKU", quantities: { Blue: "1" } };
var composer = renderToStaticMarkup(/* @__PURE__ */ jsx5(DistributorOrderEditor, { products, groups: [], entry, onGroups: () => {
}, onEntry: () => {
}, loading: false, error: "", retry: () => {
} }));
assert.doesNotMatch(composer, /Blue extra 20%|Extra colour offers|discount qualified|discount eligibility/i);
assert.match(composer, /incl\. GST/);
console.log("PASS legacy savings remain readable; new primary order editor has no retired offers");
