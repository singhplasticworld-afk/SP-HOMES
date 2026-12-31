// Real isolated D1 routes: archived discounts cannot block product edits or price new orders.
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import {randomBytes,pbkdf2Sync,randomUUID} from "node:crypto";
import {Miniflare} from "miniflare";
import {initial} from "../lib/operations";
import {NEW_PRIMARY_PRICE_VERSION} from "../lib/new-primary-pricing";

const salt=randomBytes(32).toString("hex"),password="TEST_"+randomBytes(12).toString("hex"),hash=pbkdf2Sync(password,salt,100000,32,"sha256").toString("hex");
const root=path.resolve("dist/server"),files=["index.js",...fs.readdirSync(root,{recursive:true,encoding:"utf8"}).filter(f=>f!=="index.js"&&/\.(m?js)$/.test(f))],base=process.env.preview_endpoint||"http://localhost";
const mf=new Miniflare({modules:files.map(f=>({type:"ESModule" as const,path:path.join(root,f)})),modulesRoot:root,compatibilityDate:"2026-05-15",compatibilityFlags:["nodejs_compat"],d1Databases:["DB"],r2Buckets:["BUCKET"],bindings:{ADMIN_INITIAL_PASSWORD_HASH:salt+":"+hash}});
try{
 const db=await mf.getD1Database("DB");for(const f of fs.readdirSync("drizzle").filter(f=>f.endsWith(".sql")).sort())for(const sql of fs.readFileSync("drizzle/"+f,"utf8").split("--> statement-breakpoint"))if(sql.trim())await db.prepare(sql).run();
 await db.prepare("INSERT INTO operations_state VALUES(1,42,?)").bind(JSON.stringify(initial())).run();
 await db.prepare("INSERT INTO distributors VALUES(?,?,?,?,?,?,?,?,?)").bind("TEST_D","test_dist","TEST Distributor","9876543210","TEST City",salt,hash,"active",Date.now()).run();
 await db.prepare("INSERT INTO staff_accounts(role,username,salt,password_hash,status,updated_at) VALUES(?,?,?,?,?,?)").bind("Production","test_staff",salt,hash,"active",Date.now()).run();
 await db.prepare("INSERT INTO staff_accounts(role,username,salt,password_hash,status,updated_at) VALUES(?,?,?,?,?,?)").bind("Packing","test_packing",salt,hash,"active",Date.now()).run();
 const api=async(p:string,body?:unknown,cookie="",expected=200)=>{const r=await mf.dispatchFetch(base+p,{headers:{Origin:base,...(cookie?{Cookie:cookie}:{}),...(body!==undefined?{"Content-Type":"application/json"}:{})},...(body!==undefined?{method:"POST",body:JSON.stringify(body)}:{})});const d=await r.json() as {state?:any;revision?:number;error?:string;[key:string]:any};assert.equal(r.status,expected,p+": "+JSON.stringify(d).slice(0,250));return {d,cookie:r.headers.get("set-cookie")?.split(";")[0]||""}};
 const admin=(await api("/api/admin-auth",{action:"login",username:"sphomes_admin",password})).cookie;
 const dist=(await api("/api/distributor-auth",{action:"login",username:"test_dist",password})).cookie;
 const staff=(await api("/api/staff-auth",{action:"login",username:"test_staff",password})).cookie;
 const packing=(await api("/api/staff-auth",{action:"login",username:"test_packing",password})).cookie;
 assert.ok(admin&&dist&&staff&&packing);const read=async()=>(await api("/api/state",undefined,admin)).d;
 let current=await read();const colors=current.state.colors.filter((c:string)=>c!=="Mixed Color").slice(0,2);
 const product={type:"product",code:"TEST_PRODUCT",name:"TEST Product",category:"TEST",pack:1,dealerRate:118,colors,colorApplicabilityConfirmed:true};
 for(const cookie of ["",staff,packing,dist]){await api("/api/state",{...product,revision:current.revision},cookie,403);await api("/api/primary-discounts",undefined,cookie,403);await api("/api/primary-discounts",{version:0,settings:{}},cookie,403);}
 await api("/api/state",{...product,revision:current.revision},admin);current=await read();
 assert.equal(current.state.products.find((p:{code:string})=>p.code===product.code).dealerRate,118);
 await api("/api/state",{...product,code:"TEST_MISSING",editing:true,revision:current.revision},admin,400);
 current.state.primaryDiscounts={version:7,enabled:true,distributorPercent:15,freightPercent:7,cashPercent:3,items:{[product.code]:{minPcs:2,percent:5}},overrides:{TEST_D:20},deadStock:[{code:product.code,color:colors[0],percent:12,enabled:true}],quantityRules:[{code:product.code,minBdl:2,percent:9}]};
 const original=structuredClone(current.state.primaryDiscounts);
 await db.prepare("UPDATE operations_state SET payload=?,revision=revision+1 WHERE id=1").bind(JSON.stringify(current.state)).run();current=await read();
 await api("/api/primary-discounts",undefined,admin,410);await api("/api/primary-discounts",{version:7,settings:{...original,distributorPercent:100}},admin,410);
 assert.deepEqual((await read()).state.primaryDiscounts,original);
 await api("/api/state",{...product,editing:true,colors:[colors[1]],revision:current.revision},admin);
 current=await read();assert.equal(current.state.products.find((p:{code:string})=>p.code===product.code).dealerRate,118);
 assert.deepEqual(current.state.primaryDiscounts,original,"Archived historical rule must survive Product Master edit");
 const catalog=(await api("/api/distributor-order",undefined,dist)).d;
 assert.equal(catalog.pricingVersion,NEW_PRIMARY_PRICE_VERSION);assert.ok(!Object.hasOwn(catalog,"discountPolicy"));
 const line={code:product.code,color:colors[1],qty:1,pack:1,dealerRate:118};
 const request={requestId:randomUUID(),party:"TEST Distributor",lines:[line],pricingVersion:NEW_PRIMARY_PRICE_VERSION};
 await api("/api/distributor-order",{...request,discountChoices:{directTruck:true}},dist,400);
 await api("/api/distributor-order",{...request,lines:[{...line,discountPercent:12}]},dist,400);
 const receipt=(await api("/api/distributor-order",request,dist)).d;
 assert.equal(receipt.lines[0].grossPaise,11800);assert.equal(receipt.lines[0].discount,undefined);
 assert.deepEqual((await read()).state.primaryDiscounts,original);
 const archived=(await api("/api/primary-discounts/archive",{},admin)).d;assert.equal(archived.archived,true);
 assert.deepEqual((await api("/api/primary-discounts/archive",undefined,admin)).d.archive.settings,original);
 await api("/api/primary-discounts/archive",undefined,staff,403);
 const staffState=(await api("/api/state",undefined,staff)).d.state;
 assert.equal(staffState.discountArchive,undefined,"Production /api/state must not expose Admin-only archived distributor overrides and discount rules");
 await api("/api/primary-discounts/archive",undefined,packing,403);
 const packingState=(await api("/api/state",undefined,packing)).d.state;
 assert.equal(packingState.discountArchive,undefined,"Packing /api/state must not expose archived commercial rules");
 assert.equal(packingState.primaryDiscounts,undefined,"Packing /api/state must not expose retired active commercial settings");
 console.log("PASS product master pricing, account permissions, immutable retired offers, inactive old APIs and new distributor zero-discount quote.");
}finally{await mf.dispose();}