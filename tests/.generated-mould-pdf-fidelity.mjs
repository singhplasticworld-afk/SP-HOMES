// tests/mould-repair-pdf-review.mts
import fs from "node:fs";

// src/utils/mould-repair-pdf.ts
var fontLatin = "https://cdn.jsdelivr.net/npm/@expo-google-fonts/noto-sans@0.4.2/400Regular/NotoSans_400Regular.ttf";
var fontDevanagari = "https://cdn.jsdelivr.net/npm/@expo-google-fonts/noto-sans-devanagari@0.4.2/400Regular/NotoSansDevanagari_400Regular.ttf";
var time = (value) => new Date(value).toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Kolkata" });
async function photoData(id) {
  const response = await fetch(`/api/mould-repair-photos/${id}`, { credentials: "same-origin", cache: "no-store" });
  if (!response.ok) throw Error(`A repair photo could not be loaded (${response.status}). The PDF was not prepared.`);
  const url = URL.createObjectURL(await response.blob()), image = new Image();
  try {
    image.src = url;
    await image.decode();
    const scale = Math.min(1, 1200 / Math.max(image.naturalWidth, image.naturalHeight));
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(image.naturalWidth * scale));
    canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
    const ctx = canvas.getContext("2d");
    if (!ctx) throw Error("Could not prepare a repair photo for the PDF.");
    ctx.fillStyle = "#fff";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(image, 0, 0, canvas.width, canvas.height);
    return new Uint8Array(await (await fetch(canvas.toDataURL("image/jpeg", 0.8))).arrayBuffer());
  } finally {
    URL.revokeObjectURL(url);
  }
}
async function mouldRepairPDF(repairs, moulds, items) {
  if (!repairs.length) throw Error("No moulds currently need repair.");
  const { PDFDocument, StandardFonts, rgb } = await import("pdf-lib"), doc = await PDFDocument.create();
  const english = await doc.embedFont(StandardFonts.Helvetica), allText = repairs.map((r) => r.problem + r.mouldId + (moulds.find((m) => m.id === r.mouldId)?.name || "") + r.openedBy + items(r.mouldId).join(" ")).join(" ");
  let latin = english, devanagari = english;
  if (/[^\x20-\x7e]/.test(allText)) {
    await import("regenerator-runtime/runtime.js");
    const fontkit = (await import("@pdf-lib/fontkit")).default;
    doc.registerFontkit(fontkit);
    const load = async (url) => {
      const r = await fetch(url);
      if (!r.ok) throw Error("Could not load the PDF text font. Please reconnect and retry.");
      return new Uint8Array(await r.arrayBuffer());
    };
    const [latinBytes, devanagariBytes] = await Promise.all([load(fontLatin), load(fontDevanagari)]);
    latin = await doc.embedFont(latinBytes, { subset: false });
    devanagari = await doc.embedFont(devanagariBytes, { subset: true });
  }
  const fontFor = (s) => /[\u0900-\u097f]/.test(s) ? devanagari : latin;
  const graphemes = (s) => Array.from(new Intl.Segmenter("en", { granularity: "grapheme" }).segment(s), (v) => v.segment);
  const textWidth = (s, size) => {
    let width = 0, part = "", font = fontFor(s[0] || " ");
    for (const g of graphemes(s)) {
      const next = fontFor(g);
      if (next !== font) {
        width += font.widthOfTextAtSize(part, size);
        part = "";
        font = next;
      }
      part += g;
    }
    return width + font.widthOfTextAtSize(part, size);
  };
  const linesFor = (s, maxWidth, size) => {
    const lines = [];
    let line = "";
    for (const token of s.match(/\S+|\s+/gu) || []) {
      if (/^\s+$/.test(token) && !line) continue;
      const candidate = line + token;
      if (textWidth(candidate, size) <= maxWidth) {
        line = candidate;
        continue;
      }
      if (line.trim()) {
        lines.push(line.trimEnd());
        line = "";
      }
      if (textWidth(token, size) <= maxWidth) {
        line = token.trimStart();
        continue;
      }
      for (const g of graphemes(token)) {
        if (line && textWidth(line + g, size) > maxWidth) {
          lines.push(line);
          line = "";
        }
        line += g;
      }
    }
    if (line.trim()) lines.push(line.trimEnd());
    return lines.length ? lines : [""];
  };
  const W = 595.28, H = 841.89, margin = 38, maxY = H - 42, wide = W - margin * 2;
  let page = doc.addPage([W, H]), y = 0;
  const newPage = (continued = false) => {
    page = doc.addPage([W, H]);
    y = 84;
    drawLine("SP HOMES - MOULD REPAIR LIST", margin, 42, 15, english);
    drawLine(`Prepared ${time((/* @__PURE__ */ new Date()).toISOString())}${continued ? " (continued)" : ""}`, margin, 61, 9, english);
  };
  const drawLine = (text, x, top, size, force) => {
    let pos = x, run = "", font = force || fontFor(graphemes(text)[0] || " ");
    for (const g of graphemes(text)) {
      const next = force || fontFor(g);
      if (next !== font) {
        if (run) {
          page.drawText(run, { x: pos, y: H - top, font, size, color: rgb(0.17, 0.18, 0.19) });
          pos += font.widthOfTextAtSize(run, size);
        }
        run = "";
        font = next;
      }
      run += g;
    }
    if (run) page.drawText(run, { x: pos, y: H - top, font, size, color: rgb(0.17, 0.18, 0.19) });
  };
  const drawWrapped = (text, size = 10, x = margin + 6, width = wide - 12) => {
    const lines = linesFor(text, width, size);
    for (const line of lines) {
      if (y + size + 5 > maxY) newPage(true);
      drawLine(line, x, y, size);
      y += size + 5;
    }
    return lines.length;
  };
  y = 84;
  drawLine("SP HOMES - MOULD REPAIR LIST", margin, 42, 15, english);
  drawLine(`Prepared ${time((/* @__PURE__ */ new Date()).toISOString())}`, margin, 61, 9, english);
  for (const repair of repairs) {
    const mould = moulds.find((x) => x.id === repair.mouldId);
    if (y + 110 > maxY) newPage(true);
    page.drawRectangle({ x: margin, y: H - y - 8, width: wide, height: 19, color: rgb(0.98, 0.95, 0.87) });
    y += 7;
    drawWrapped(`${repair.mouldId} - ${mould?.name || "Mould"}`, 12);
    y += 4;
    drawWrapped(`Reported ${time(repair.openedAt)} by ${repair.openedBy}`, 9);
    const skuList = items(repair.mouldId);
    if (skuList.length) drawWrapped(`Items: ${skuList.join(", ")}`, 9);
    y += 5;
    drawWrapped("Problem faced:", 10);
    drawWrapped(repair.problem, 10);
    y += 12;
    for (const id of repair.photoIds) {
      const embedded = await doc.embedJpg(await photoData(id)), scaled = embedded.scaleToFit(Math.min(wide - 12, 390), 205);
      if (y + scaled.height + 20 > maxY) newPage(true);
      page.drawImage(embedded, { x: margin + 6, y: H - y - scaled.height, width: scaled.width, height: scaled.height });
      y += scaled.height + 18;
    }
    y += 15;
  }
  for (let n = 0; n < doc.getPageCount(); n++) {
    const p = doc.getPage(n);
    p.drawText(`Page ${n + 1} of ${doc.getPageCount()}`, { x: W - margin - 83, y: 20, font: english, size: 9, color: rgb(0.4, 0.4, 0.4) });
  }
  const bytes = await doc.save();
  return new File([bytes], `SP_HOMES_Mould_Repairs_${(/* @__PURE__ */ new Date()).toISOString().slice(0, 10)}.pdf`, { type: "application/pdf" });
}

// tests/mould-repair-pdf-review.mts
var mouldId = "TEST_" + "C".repeat(95);
var problem = "TEST broken pin \u2014 \u091F\u0942\u0932 \u0930\u0942\u092E \u092E\u0947\u0902 \u092E\u0930\u092E\u094D\u092E\u0924 \u0915\u0930\u0947\u0902";
var pdf = await mouldRepairPDF([{ id: crypto.randomUUID(), mouldId, problem, photoIds: [], openedAt: (/* @__PURE__ */ new Date()).toISOString(), openedBy: "TEST_Production" }], [{ id: mouldId, name: "TEST mould" }], () => ["C310"]);
fs.writeFileSync("test_reports/mould_pdf_fidelity_iter32.pdf", Buffer.from(await pdf.arrayBuffer()));
fs.writeFileSync("test_reports/mould_pdf_expected_iter32.json", JSON.stringify({ mouldId, problem }, null, 2));
console.log("Generated real PDF from permitted long ID and Hindi problem");
