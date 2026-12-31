// tests/bizom-team-bootstrap-api.mts
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { randomBytes, pbkdf2Sync, randomUUID } from "node:crypto";
import { Miniflare } from "miniflare";

// lib/bizom-team.ts
var firms = {
  3: "Aadesh Traders",
  4: "CHANDNI ENTERPRISE",
  5: "DEV ENTERPRISE",
  6: "KUBER STORE",
  7: "MANISH SALES AGENCY",
  8: "MNP INTERNATIONAL",
  10: "NISARG MARKETING (BHARUCH)",
  12: "PATVA SALES CORPORATION",
  13: "R K & SONS",
  14: "SANGHAVI ENTERPRISE",
  15: "SANGHVI BROTHERS",
  16: "SANTOSHI AGENCY",
  17: "SHREE GOPAL ENTERPRISE",
  18: "SHREE MAHAKALI TRADERS",
  19: "SHREE NANDKISHOR PLASTIC",
  20: "SIDDHARTH SALES CORPORATION",
  21: "SUCHI ENTERPRISE",
  22: "ZULELAL PLASTIC STORE",
  50: "ACTION HOME WORLD",
  52: "DIPAK SCRAP",
  58: "SHRI BHAWANI VASAN BHANDAR",
  61: "VIHALKRUPA CUTTER CENTRE",
  27: "AAYAT TEX",
  28: "BHUVIK HARDWARE",
  29: "GALAXY MARKETING",
  30: "NEELKANTH TRADERS",
  31: "NITIN TRADING COMPANY AND HARDWARE",
  32: "OMSAI ENTERPRISES",
  33: "RELAIBLE TRADING COMPANY",
  34: "SHAYADRI SERVICES",
  35: "SHRI SHARADA AGENCY",
  36: "SUPREME SALES DIVISION",
  37: "VINAYAK DISTRIBUTORS",
  38: "VRUDDHI SALES CORPORATION",
  57: "SHREE RADHEY PIPE FITTING & SANITARY",
  62: "ARIHANT TRADERS",
  63: "RAJENDRA SALES",
  64: "SAAD TRADERS",
  69: "AMOGH ENTERPRISES",
  88: "JIT ENTERPRISES",
  73: "Omkar Agencies",
  65: "Baldev Marketing",
  68: "SP TRADERS",
  71: "R S ENTERPRISE"
};
var team = [
  [4, "MAHESH GORLE", [3, 4, 5, 6, 7, 8, 10, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21, 22, 50, 52, 58, 61]],
  [5, "HARSHAL DESHPANDE", [27, 28, 29, 30, 31, 32, 33, 34, 35, 36, 37, 38, 57, 62, 63, 64, 69]],
  [6, "GIRISH JAIN", [62, 88, 73, 64, 36, 38]],
  [8, "SANTOSH CHOUDHRY", [31, 32, 63, 64, 65, 68, 71, 27]],
  [16, "GANESH BIDWAI", [30], "AHMEDNAGAR"]
];
var norm = (s) => (s || "").trim().toUpperCase().replace(/\s+/g, " ");
function bizomTeam(groups) {
  return team.map(([id, name, ids, area]) => ({ id, name, username: teamLogins[id], area, role: area ? "Distributor salesman" : "Distributor sales manager", firms: ids.map((n) => {
    const code = n === 71 ? "SPD71" : "SPD-" + String(n).padStart(2, "0");
    const matches = groups.filter((g2) => norm(g2.code) === code || norm(g2.name) === norm(firms[n]));
    const g = matches.length === 1 && norm(matches[0].name) === norm(firms[n]) && (!norm(matches[0].code) || norm(matches[0].code) === code) ? matches[0] : void 0;
    return { code, firm: firms[n], groupId: g?.id };
  }) }));
}
var teamLogins = { 4: "SPEG01", 5: "SPEM02", 6: "SPEM03", 8: "SPEM05", 16: "SPEM09" };
function includeTeamGroups(groups) {
  const all = [...groups];
  for (const [key, name] of Object.entries(firms)) {
    const code = key === "71" ? "SPD71" : "SPD-" + key.padStart(2, "0");
    if (!all.some((g) => norm(g.code) === code || norm(g.name) === norm(name)))
      all.push({ id: "team-" + code, code, name, count: 0, beats: [], salesmen: [] });
  }
  return all;
}

// lib/company-sales.ts
var zeroPolicy = { salary: 0, perKm: 0, localDaily: 0, outDaily: 0, localFood: 0, outFood: 0, target: 0, incentive: 0, maxDiscount: 0, basis: "booked" };

// tests/bizom-team-bootstrap-api.mts
var manifest = /* @__PURE__ */ Object.create(null);
var passwords = {};
var team2 = bizomTeam(includeTeamGroups([]));
for (const p of team2) {
  const id = p.username.toLowerCase(), pw = randomBytes(16).toString("hex"), salt = randomBytes(32).toString("hex");
  passwords[id] = pw;
  manifest[id] = { id: randomUUID(), salt, hash: pbkdf2Sync(pw, salt, 1e5, 32, "sha256").toString("hex") };
}
var root = path.resolve("dist/server");
var moduleFiles = ["index.js", ...fs.readdirSync(root, { recursive: true, encoding: "utf8" }).filter((f) => f !== "index.js" && /\.(m?js)$/.test(f))];
var mf = new Miniflare({ modules: moduleFiles.map((f) => ({ type: "ESModule", path: path.join(root, f) })), modulesRoot: root, compatibilityDate: "2026-05-15", compatibilityFlags: ["nodejs_compat"], d1Databases: ["DB"], r2Buckets: ["BUCKET"], bindings: { BIZOM_TEAM_PROVISION: JSON.stringify(manifest) } });
try {
  const db = await mf.getD1Database("DB");
  for (const f of fs.readdirSync("drizzle").filter((f2) => f2.endsWith(".sql")).sort()) for (const sql of fs.readFileSync("drizzle/" + f, "utf8").split("--> statement-breakpoint")) if (sql.trim()) await db.prepare(sql).run();
  await db.prepare("INSERT INTO company_salesmen VALUES(?,?,?,?,?,?,?,?,?,?,?)").bind("trial", "test_killer", "Existing trial", "", "", "salt", "hash", "active", "[]", JSON.stringify(zeroPolicy), 1).run();
  const outlet = { outletId: "sample", distributorId: "7", distributor: "KUBER STORE", distributorCode: "SPD-06", name: "Example Outlet", status: "Active", approved: "Yes", beat: "B", beatId: "B" };
  await db.prepare("INSERT INTO bizom_history VALUES(?,?,?,?,?,?,?,?,?)").bind("outlet:sample", "outlet", "2026-12-26", "sample", "", "", 0, "QA", JSON.stringify(outlet)).run();
  await db.prepare("INSERT INTO bizom_mapping VALUES('employee','7','trial',1)").run();
  const before = await db.prepare("SELECT * FROM company_salesmen WHERE id='trial'").first();
  const base = "http://localhost", url = base + "/api/company-sales-auth";
  assert.equal((await mf.dispatchFetch(url)).status, 200);
  for (const p of team2) {
    const id = p.username.toLowerCase();
    const r = await mf.dispatchFetch(url, { method: "POST", headers: { Origin: base, "Content-Type": "application/json" }, body: JSON.stringify({ action: "login", username: p.username, password: passwords[id] }) });
    assert.equal(r.status, 200);
    const a = await db.prepare("SELECT source_id FROM bizom_mapping WHERE kind='employee' AND target_id=?").bind(manifest[id].id).all();
    assert.equal(a.results.length, p.firms.length);
    assert.ok(a.results.every((x) => x.source_id === "7" || p.firms.some((f) => x.source_id === f.groupId)));
  }
  assert.deepEqual(await db.prepare("SELECT * FROM company_salesmen WHERE id='trial'").first(), before);
  const count = await db.prepare("SELECT COUNT(*) AS n FROM bizom_mapping").first();
  assert.equal(count?.n, 55);
  assert.equal((await mf.dispatchFetch(url)).status, 200);
  assert.deepEqual(await db.prepare("SELECT COUNT(*) AS n FROM bizom_mapping").first(), count);
  console.log("Verified all five real HTTP logins, 54 Bizom assignments, trial preservation and idempotent provisioning.");
} finally {
  await mf.dispose();
}
