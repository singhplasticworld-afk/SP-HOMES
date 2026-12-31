// Uses an isolated, in-memory database. Never connects to production.
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import {randomBytes,pbkdf2Sync,randomUUID} from "node:crypto";
import {Miniflare} from "miniflare";
import {initial,apply} from "../lib/operations";
import {NEW_PRIMARY_PRICE_VERSION} from "../lib/new-primary-pricing";
const salt=randomBytes(32).toString("hex"),password="QA-"+randomBytes(12).toString("hex"),hash=pbkdf2Sync(password,salt,100000,32,"sha256").toString("hex");
const root=path.resolve("dist/server"),moduleFiles=["index.js",...fs.readdirSync(root,{recursive:true,encoding:"utf8"}).filter(f=>f!=="index.js"&&/\.(m?js)$/.test(f))];
const mf=new Miniflare({modules:moduleFiles.map(f=>({type:"ESModule" as const,path:path.join(root,f)})),modulesRoot:root,compatibilityDate:"2026-05-15",compatibilityFlags:["nodejs_compat"],d1Databases:["DB"],r2Buckets:["BUCKET"],bindings:{ADMIN_INITIAL_PASSWORD_HASH:salt+":"+hash}});
try{
 const db=await mf.getD1Database("DB");
 for(const f of fs.readdirSync("drizzle").filter(f=>f.endsWith(".sql")).sort())for(const sql of fs.readFileSync("drizzle/"+f,"utf8").split("--> statement-breakpoint"))if(sql.trim())await db.prepare(sql).run();
 const seeded=initial();
 apply(seeded,{type:"order",party:"Historic test firm",ref:"SO.000009",code:"G513",color:"Blue",unit:"BDL",qty:1,date:"2026-12-25"});
 apply(seeded,{type:"order",party:"Historic manual ref",ref:"SO-OLD-1234",code:"G513",color:"Blue",unit:"BDL",qty:1,date:"2026-12-25"});
 const history=structuredClone(seeded.orders);
 await db.prepare("INSERT INTO operations_state VALUES(1,42,?)").bind(JSON.stringify(seeded)).run();
 for(const [id,firm,status] of [["B","Beta","active"],["A","Alpha","active"],["P","Pending","pending"],["D","Disabled","disabled"]])await db.prepare("INSERT INTO distributors VALUES(?,?,?,?,?,?,?,?,?)").bind(id,"qa_"+id.toLowerCase(),firm,"9876543210","Halol",salt,hash,status,Date.now()).run();
 const base="http://localhost",api=async(p:string,body?:any,cookie="",expected=200)=>{const r=await mf.dispatchFetch(base+p,{headers:{Origin:base,...(cookie?{Cookie:cookie}:{}),...(body!==undefined?{"Content-Type":"application/json"}:{})},...(body!==undefined?{method:"POST",body:JSON.stringify(body)}:{})});const d=await r.json() as any;assert.equal(r.status,expected,JSON.stringify(d).slice(0,500));return {d,cookie:r.headers.get("set-cookie")?.split(";")[0]||""}};
 const admin=(await api("/api/admin-auth",{action:"login",username:"sphomes_admin",password})).cookie;
 const dist=(await api("/api/distributor-auth",{action:"login",username:"qa_a",password})).cookie;
 assert.ok(admin&&dist);
 await api("/api/active-distributors",undefined,"",403);await api("/api/active-distributors",undefined,dist,403);
 const before=(await db.prepare("SELECT * FROM distributors ORDER BY id").all()).results;
 const choices=(await api("/api/active-distributors",undefined,admin)).d.distributors;
 assert.deepEqual(choices.map((a:any)=>a.id),["A","B"]);assert.deepEqual(Object.keys(choices[0]).sort(),["address","city","firm","gstin","id"]);
 let current=(await api("/api/state",undefined,admin)).d;
 const p=current.state.products.find((p:any)=>p.dealerRate>0&&p.colors.length);
 assert.ok(p);
 const lines=[{code:p.code,color:p.colors[0],qty:1,pack:p.pack,dealerRate:p.dealerRate}];
 const entry={type:"orderBatch",date:"2026-12-26",lines,ref:"MANUAL-REF",party:"Fake name",contact:"Fake number",city:"Fake city",pricingVersion:NEW_PRIMARY_PRICE_VERSION};
 await api("/api/state",{...entry,distributorId:"P",revision:current.revision},admin,400);
 current=(await api("/api/state",{...entry,distributorId:"A",revision:current.revision},admin)).d;
 assert.equal(current.orderRef,"SO10");
 assert.equal(current.state.lastSalesOrderSerial,10);
 const order=current.state.orders[0];assert.equal(order.party,"Alpha");assert.equal(order.contact,"9876543210");assert.equal(order.city,"Halol");assert.equal(order.submitter,"distributor:A");
 const portal={...entry,requestId:randomUUID(),distributorId:"B"};
 await api("/api/distributor-order",{...portal,distributorId:"D"},admin,400);
 await api("/api/distributor-order",portal,dist,400);
 const booked=(await api("/api/distributor-order",portal,admin)).d;
 assert.equal(booked.ref,"SO11");
 const retry=(await api("/api/distributor-order",portal,admin)).d;
 assert.equal(retry.ref,booked.ref);
 const direct={...entry,requestId:randomUUID()};
 delete (direct as any).distributorId;
 const directBooked=(await api("/api/distributor-order",direct,dist)).d;
 assert.equal(directBooked.ref,"SO12");
 // Simultaneous independently submitted orders either both commit distinct serials
 // or one receives an optimistic concurrency conflict and can safely retry.
 const send=async()=>{const payload={...direct,requestId:randomUUID()};const r=await mf.dispatchFetch(base+"/api/distributor-order",{method:"POST",headers:{Origin:base,Cookie:dist,"Content-Type":"application/json"},body:JSON.stringify(payload)});return {r,payload,d:await r.json() as any}};
 const results=await Promise.all([send(),send()]);
 const refs=[];
 for(const result of results){
  if(result.r.status===409){refs.push((await api("/api/distributor-order",result.payload,dist)).d.ref);}
  else{assert.equal(result.r.status,200);refs.push(result.d.ref);}
 }
 assert.deepEqual(refs.sort(),["SO13","SO14"]);

 const state=(await api("/api/state",undefined,admin)).d.state;
 assert.equal(state.lastSalesOrderSerial,14);
 assert.deepEqual(state.orders.filter((o:any)=>history.some(h=>h.id===o.id)),history);
const saved=state.orders.find((o:any)=>o.ref===booked.ref);assert.equal(saved.party,"Beta");assert.equal(saved.submitter,"distributor:B");
 const own=(await api("/api/distributor-order",undefined,dist)).d.history;assert.ok(own.some((o:any)=>o.ref===order.ref));assert.ok(!own.some((o:any)=>o.ref===booked.ref));
 assert.deepEqual((await db.prepare("SELECT * FROM distributors ORDER BY id").all()).results,before);
 // Current status is checked on every list request, not a hard-coded collection.
 await db.prepare("UPDATE distributors SET status='disabled' WHERE id='B'").run();
 assert.deepEqual((await api("/api/active-distributors",undefined,admin)).d.distributors.map((a:any)=>a.id),["A"]);
 console.log("Serial-number API: existing records preserved, server-issued serials across Admin and distributor logins, repeat submission returns original reference, concurrent writes produce unique consecutive numbers, rejected orders do not consume serials.");
}finally{await mf.dispose()}
