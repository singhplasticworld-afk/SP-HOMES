// tests/fullpage-orders-browser.mts
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { randomBytes, pbkdf2Sync } from "node:crypto";
import { createServer } from "node:http";
import { spawn } from "node:child_process";
import { build } from "esbuild";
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

// tests/fullpage-orders-browser.mts
var base = process.env.preview_endpoint;
assert.ok(base);
var root = path.resolve("dist/server");
var files = ["index.js", ...fs.readdirSync(root, { recursive: true, encoding: "utf8" }).filter((f) => f !== "index.js" && /\.(m?js)$/.test(f))];
var salt = randomBytes(32).toString("hex");
var password = "TEST_" + randomBytes(12).toString("hex");
var hash = pbkdf2Sync(password, salt, 1e5, 32, "sha256").toString("hex");
var mf = new Miniflare({ modules: files.map((f) => ({ type: "ESModule", path: path.join(root, f) })), modulesRoot: root, compatibilityDate: "2026-05-15", compatibilityFlags: ["nodejs_compat"], d1Databases: ["DB"], r2Buckets: ["BUCKET"], bindings: { ADMIN_INITIAL_PASSWORD_HASH: salt + ":" + hash } });
var server;
try {
  const db = await mf.getD1Database("DB");
  for (const f of fs.readdirSync("drizzle").filter((f2) => f2.endsWith(".sql")).sort()) for (const sql of fs.readFileSync("drizzle/" + f, "utf8").split("--> statement-breakpoint")) if (sql.trim()) await db.prepare(sql).run();
  const state = initial();
  state.products = [{ code: "TEST_A", name: "TEST Bucket", category: "TEST", pack: 10, dealerRate: 100, colors: ["Blue", "Red"], colorApplicabilityConfirmed: true }, { code: "TEST_B", name: "TEST Stool", category: "TEST", pack: 20, dealerRate: 50, colors: ["Blue"], colorApplicabilityConfirmed: true }];
  state.stock = [{ code: "TEST_A", color: "Blue", rack: "A-01", pcs: 15 }];
  await db.prepare("INSERT INTO operations_state VALUES(1,42,?)").bind(JSON.stringify(initial())).run();
  await db.prepare("INSERT INTO distributors VALUES(?,?,?,?,?,?,?,?,?)").bind("TEST_DIST", "test_dist", "TEST Distributor", "000", "TEST City", salt, hash, "active", Date.now()).run();
  const api = async (p, body, cookie = "", extra = {}) => {
    const r = await mf.dispatchFetch(base + p, { headers: { Origin: base, ...extra, ...cookie ? { Cookie: cookie } : {}, ...body ? { "Content-Type": "application/json" } : {} }, ...body ? { method: "POST", body: JSON.stringify(body) } : {} });
    const d = await r.json();
    assert.equal(r.status, 200, JSON.stringify(d));
    return { d, cookie: r.headers.get("set-cookie")?.split(";")[0] || "" };
  };
  const admin = (await api("/api/admin-auth", { action: "login", username: "sphomes_admin", password })).cookie;
  const imported = (await api("/api/state", void 0, admin)).d.state;
  imported.products = state.products;
  imported.stock = state.stock;
  await db.prepare("UPDATE operations_state SET payload=? WHERE id=1").bind(JSON.stringify(imported)).run();
  const master = (await api("/api/primary-discounts", void 0, admin)).d;
  await api("/api/primary-discounts", { version: master.settings.version, settings: { ...master.settings, enabled: true, distributorPercent: 15, items: { TEST_A: { minPcs: 20, percent: 5 } } } }, admin);
  await api("/api/sfa", { action: "createSalesman", distributorId: "TEST_DIST", username: "test_secondary", name: "TEST Secondary", phone: "000", territory: "TEST", password }, admin);
  await api("/api/sfa", { action: "retailer", distributorId: "TEST_DIST", name: "TEST Secondary Shop", phone: "000", city: "TEST City", address: "TEST Street" }, admin);
  await api("/api/company-sales", { action: "saveEmployee", name: "TEST Company", phone: "000", territory: "TEST", username: "test_company", password, assignments: ["TEST_DIST"], policy: { salary: 500, perKm: 3, localDaily: 100, outDaily: 200, localFood: 50, outFood: 100, target: 1, incentive: 100, maxDiscount: 10, basis: "booked" } }, admin);
  const seller = (await api("/api/company-sales-auth", { action: "login", username: "test_company", password })).cookie;
  const employee = { "X-SP-Company-Sales": "employee" }, gps = { lat: 22.3, lon: 73.2, accuracy: 10 }, photo = "data:image/jpeg;base64," + fs.readFileSync("public/products/T507.jpeg").toString("base64");
  await api("/api/company-sales", { action: "start", consent: true, travel: "Local", odometer: 100, gps, photo }, seller, employee);
  await api("/api/company-sales", { action: "retailer", distributorId: "TEST_DIST", name: "TEST Company Shop", phone: "000", city: "TEST City", address: "TEST Street", gps, photo }, seller, employee);
  const shop = (await api("/api/company-sales", void 0, seller, employee)).d.records.find((r) => r.kind === "retailer" && r.name === "TEST Company Shop");
  assert.ok(shop);
  await api("/api/company-sales", { action: "checkin", retailerId: shop.id, gps }, seller, employee);
  const inventory = JSON.stringify((await api("/api/state", void 0, admin)).d.state.stock);
  const bundles = await build({ entryPoints: ["tests/fullpage-orders-fixture.tsx"], bundle: true, write: false, outdir: "fixture", format: "iife", jsx: "automatic", minify: true });
  const js = bundles.outputFiles.find((f) => f.path.endsWith(".js")).text, css = bundles.outputFiles.find((f) => f.path.endsWith(".css")).text;
  const html = `<!doctype html><meta name="viewport" content="width=device-width, initial-scale=1"><style>${css}</style><div id="root"></div><script>${js}</script>`;
  server = createServer(async (req, res) => {
    try {
      if (req.url?.startsWith("/api/")) {
        const chunks = [];
        for await (const c of req) chunks.push(Buffer.from(c));
        const body = Buffer.concat(chunks);
        const origin = "http://" + req.headers.host;
        const headers = new Headers();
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
        res.writeHead(200);
        res.end(fs.readFileSync(file));
      } else {
        res.writeHead(200, { "Content-Type": "text/html" });
        res.end(html);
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
  const code = await new Promise((resolve) => {
    const child = spawn("/usr/local/bin/python3", ["tests/e2e_fullpage_orders_iter14.py"], { stdio: "inherit", env: { ...process.env, FULLPAGE_FIXTURE_URL: url.toString(), FULLPAGE_TEST_PASSWORD: password, FULLPAGE_ADMIN_COOKIE: admin } });
    child.on("exit", resolve);
  });
  assert.equal(JSON.stringify((await api("/api/state", void 0, admin)).d.state.stock), inventory, "Order flows must preserve inventory");
  assert.equal(code, 0, "actual full-page browser checks failed");
  console.log("PASS actual saved full-page workflows and unchanged inventory; disposable D1 destroyed");
} finally {
  server?.close();
  await mf.dispose();
}
