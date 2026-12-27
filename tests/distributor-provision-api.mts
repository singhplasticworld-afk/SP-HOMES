import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import {randomBytes,pbkdf2Sync,randomUUID} from "node:crypto";
import {Miniflare} from "miniflare";
import {initial} from "../lib/operations";
import {zeroPolicy} from "../lib/company-sales";
const password=randomBytes(16).toString("hex"),salt=randomBytes(32).toString("hex"),hash=pbkdf2Sync(password,salt,100000,32,"sha256").toString("hex");
const v={id:randomUUID(),username:"sanghvi_enterprise",firm:"SANGHAVI ENTERPRISE",code:"SPD-14",salt,hash,contact:"",city:""};
const root=path.resolve("dist/server"),moduleFiles=["index.js",...fs.readdirSync(root,{recursive:true,encoding:"utf8"}).filter(f=>f!=="index.js"&&/\.(m?js)$/.test(f))];
const mf=new Miniflare({modules:moduleFiles.map(f=>({type:"ESModule" as const,path:path.join(root,f)})),modulesRoot:root,compatibilityDate:"2026-05-15",compatibilityFlags:["nodejs_compat"],d1Databases:["DB"],r2Buckets:["BUCKET"],bindings:{DISTRIBUTOR_PROVISION:JSON.stringify(v)}});
try{
 const db=await mf.getD1Database("DB");
 for(const f of fs.readdirSync("drizzle").filter(f=>f.endsWith(".sql")).sort())for(const sql of fs.readFileSync("drizzle/"+f,"utf8").split("--> statement-breakpoint"))if(sql.trim())await db.prepare(sql).run();
 const state=JSON.stringify(initial());
 await db.prepare("INSERT INTO operations_state VALUES(1,42,?)").bind(state).run();
 await db.prepare("INSERT INTO distributors VALUES(?,?,?,?,?,?,?,?,?)").bind("unrelated","qa_existing","Existing","123","Halol",salt,hash,"active",1).run();
 await db.prepare("INSERT INTO company_salesmen VALUES(?,?,?,?,?,?,?,?,?,?,?)").bind("seller","speg01","Mahesh Gorle","","West",salt,hash,"active","[]",JSON.stringify(zeroPolicy),1).run();
 for(const [id,firm,code] of [["15","SANGHAVI ENTERPRISE","SPD-14"],["16","SANGHVI BROTHERS","SPD-15"]]){
  const outlet={outletId:"outlet-"+id,distributorId:id,distributor:firm,distributorCode:code,name:"Store "+id,status:"Active",approved:"Yes",beat:"B",beatId:"B"};
  await db.prepare("INSERT INTO bizom_history VALUES(?,?,?,?,?,?,?,?,?)").bind("outlet:"+id,"outlet","2026-12-27",id,"","",0,"QA",JSON.stringify(outlet)).run();
 }
 await db.prepare("INSERT INTO bizom_mapping VALUES('employee','15','seller',1)").run();
 await db.prepare("INSERT INTO bizom_mapping VALUES('distributor','16','unrelated',1)").run();
 const before=(await db.prepare("SELECT * FROM distributors WHERE id='unrelated'").first());
 const mappings=(await db.prepare("SELECT * FROM bizom_mapping ORDER BY kind,source_id").all()).results;
 const base="http://localhost";
 const r=await mf.dispatchFetch(base+"/api/distributor-auth");
 assert.equal(r.status,200);
 const login=await mf.dispatchFetch(base+"/api/distributor-auth",{method:"POST",headers:{Origin:base,"Content-Type":"application/json"},body:JSON.stringify({action:"login",username:v.username,password})});
 assert.equal(login.status,200);
 assert.equal((await login.json() as any).account.id,v.id);
 const cookie=login.headers.get("Set-Cookie")!.split(";")[0];
 const co=await mf.dispatchFetch(base+"/api/company-sales",{headers:{Cookie:cookie}});
 assert.equal(co.status,200);
 const d=await co.json() as any;
 assert.ok(d.records.some((x:any)=>x.id==="bizom:outlet-15"));
 assert.ok(!d.records.some((x:any)=>x.id==="bizom:outlet-16"));
 assert.deepEqual(await db.prepare("SELECT * FROM distributors WHERE id='unrelated'").first(),before);
 let newMappings=(await db.prepare("SELECT * FROM bizom_mapping ORDER BY kind,source_id").all()).results;
 for(const m of mappings)assert.ok(newMappings.some(n=>JSON.stringify(n)===JSON.stringify(m)));
 assert.equal(newMappings.length,3);
 await mf.dispatchFetch(base+"/api/distributor-auth");
 assert.deepEqual((await db.prepare("SELECT * FROM bizom_mapping ORDER BY kind,source_id").all()).results,newMappings);
 assert.equal((await db.prepare("SELECT payload FROM operations_state WHERE id=1").first())?.payload,state);
 console.log("Verified distributor login, SPD-14 retailer scope, separate SPD-15 account, existing data preservation and idempotent provisioning.");
}finally{await mf.dispose()}
