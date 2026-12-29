// Real Worker/D1 mapping regression in a disposable database. No public business writes.
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import {randomBytes,pbkdf2Sync} from "node:crypto";
import {Miniflare} from "miniflare";
import {initial,type State} from "../lib/operations";

const base=process.env.preview_endpoint!;assert.ok(base,"preview_endpoint required");
const root=path.resolve("dist/server"),files=["index.js",...fs.readdirSync(root,{recursive:true,encoding:"utf8"}).filter(f=>f!=="index.js"&&/\.(m?js)$/.test(f))];
const salt=randomBytes(32).toString("hex"),password="TEST_"+randomBytes(12).toString("hex"),hash=pbkdf2Sync(password,salt,100000,32,"sha256").toString("hex");
const mf=new Miniflare({modules:files.map(f=>({type:"ESModule" as const,path:path.join(root,f)})),modulesRoot:root,compatibilityDate:"2026-05-15",compatibilityFlags:["nodejs_compat"],d1Databases:["DB"],r2Buckets:["BUCKET"],bindings:{ADMIN_INITIAL_PASSWORD_HASH:salt+":"+hash}});
try{
 const db=await mf.getD1Database("DB");
 for(const f of fs.readdirSync("drizzle").filter(f=>f.endsWith(".sql")).sort())for(const sql of fs.readFileSync("drizzle/"+f,"utf8").split("--> statement-breakpoint"))if(sql.trim())await db.prepare(sql).run();
 await db.prepare("INSERT INTO operations_state VALUES(1,42,?)").bind(JSON.stringify(initial())).run();
 const call=async(route:string,body?:unknown,cookie="",expected=200)=>{const res=await mf.dispatchFetch(base+route,{headers:{Origin:base,...(cookie?{Cookie:cookie}:{}),...(body!==undefined?{"Content-Type":"application/json"}:{})},...(body!==undefined?{method:"POST",body:JSON.stringify(body)}:{})});const data=await res.json() as {state?:State;revision:number;error?:string};assert.equal(res.status,expected,route+": "+JSON.stringify(data).slice(0,450));return {data,cookie:res.headers.get("set-cookie")?.split(";")[0]||""}};
 const admin=(await call("/api/admin-auth",{action:"login",username:"sphomes_admin",password})).cookie;
 const read=async()=>{const data=(await call("/api/state",undefined,admin)).data;assert.ok(data.state);return data as {state:State;revision:number}};
 const send=async(action:Record<string,unknown>,cookie=admin,expected=200)=>call("/api/state",{...action,revision:(await read()).revision},cookie,expected);
 const master=async(kind:string,record:Record<string,unknown>,status=200)=>send({type:"manufacturingMaster",kind,record},admin,status);
 const unchanged=async(action:Record<string,unknown>,cookie=admin,status=400)=>{const before=await read();await send(action,cookie,status);assert.deepEqual(await read(),before)};
 const sku="G513",other=(await read()).state.products.find(p=>p.code!==sku)!.code;
 for(const id of ["TEST_M1","TEST_M2","TEST_M3"])await master("machines",{id,name:id,tonnage:150});
 for(const id of ["TEST_MO1","TEST_MO2"])await master("moulds",{id,name:id});
 await unchanged({type:"manufacturingMaster",kind:"itemMoulds",record:{sku,mouldId:"UNKNOWN"}});
 await master("itemMoulds",{sku,mouldId:"TEST_MO1"});
 await master("itemMoulds",{sku:other,mouldId:"TEST_MO1"});
 assert.equal((await read()).state.manufacturing!.itemMoulds?.length,2);
 await unchanged({type:"productionPlan",code:sku,date:"2026-12-29",singles:{Blue:1}});
 await unchanged({type:"production",code:sku,color:"Blue",qty:2,operator:"TEST",machine:"TEST_M1",shift:"Day",processReason:"No settings"});
 for(const invalid of [["TEST_M1","TEST_M1"],["UNKNOWN"],"TEST_M1",null])await unchanged({type:"manufacturingMaster",kind:"mouldMachines",record:{mouldId:"TEST_MO1",machineIds:invalid,approved:true}});
 await unchanged({type:"manufacturingMaster",kind:"mouldMachines",record:{mouldId:"TEST_MO1",machineIds:["TEST_M1"],approved:false}});
 await master("mouldMachines",{mouldId:"TEST_MO1",machineIds:["TEST_M1","TEST_M2"],preferredMachineId:"TEST_M2",approved:true});
 let state=(await read()).state;const first=state.manufacturing!.mouldMachines![0];assert.deepEqual(first.machineIds,["TEST_M1","TEST_M2"]);assert.equal(first.preferredMachineId,"TEST_M2");
 await unchanged({type:"manufacturingMaster",kind:"mouldMachines",record:{mouldId:"TEST_MO1",machineIds:["TEST_M1"],preferredMachineId:"TEST_M2",approved:true}});
 // Old clients may still send a combination; they cannot assign a second mould to this item.
 await unchanged({type:"manufacturingMaster",kind:"mappings",record:{sku,mouldId:"TEST_MO2",machineId:"TEST_M3",approved:true}});
 const mappingId=JSON.stringify([sku,"TEST_M2","TEST_MO1"]);
 await send({type:"productionPlan",code:sku,date:"2026-12-29",singles:{Blue:1},mappingId});
 let plan=(await read()).state.productionPlans![0];assert.equal(plan.machineId,"TEST_M2");assert.equal(plan.mouldId,"TEST_MO1");
 await unchanged({type:"manufacturingMaster",kind:"itemMoulds",record:{sku,mouldId:"TEST_MO2"}});
 await master("itemMoulds",{sku,mouldId:"TEST_MO2",replace:true});
 await unchanged({type:"productionPlan",code:sku,date:"2026-12-29",singles:{Blue:1},mappingId});
 await master("mouldMachines",{mouldId:"TEST_MO2",machineIds:["TEST_M3"],approved:true});
 await send({type:"productionPlan",code:sku,date:"2026-12-29",singles:{Blue:1},mappingId:JSON.stringify([sku,"TEST_M3","TEST_MO2"])});
 state=(await read()).state;assert.equal(state.manufacturing!.itemMoulds!.find(x=>x.sku===other)!.mouldId,"TEST_MO1");assert.equal(state.productionPlans![0].mouldId,"TEST_MO2");
 // Removing a machine only affects new assignments, never already released plans or logs.
 await master("mouldMachines",{mouldId:"TEST_MO1",machineIds:["TEST_M1"],approved:true});
 await unchanged({type:"productionPlan",code:other,date:"2026-12-29",singles:{[(await read()).state.products.find(p=>p.code===other)!.colors.find((c:string)=>c!=="Mixed Color")!]:1},mappingId:JSON.stringify([other,"TEST_M2","TEST_MO1"])});
 plan=state.productionPlans![1];await send({type:"releaseProductionPlan",planId:plan.id});
 await send({type:"production",code:sku,color:"Blue",qty:2,planId:plan.id,operator:"TEST",shift:"Day",processReason:"No settings"});
 state=(await read()).state;assert.equal(state.logs[0].mouldId,"TEST_MO1");assert.equal(state.logs[0].machine,"TEST_M2");assert.equal(state.productionPlans![1].mouldId,"TEST_MO1");
 for(const role of ["Production","Packing","Dispatch"]){const username="test_mapping_"+role.toLowerCase();await call("/api/staff-admin",{action:"save",role,username,password},admin);const staff=(await call("/api/staff-auth",{action:"login",username,password})).cookie;await unchanged({type:"manufacturingMaster",kind:"itemMoulds",record:{sku,mouldId:"TEST_MO1",replace:true},erpActor:{role:"Admin"}},staff,403);await unchanged({type:"manufacturingMaster",kind:"mouldMachines",record:{mouldId:"TEST_MO1",machineIds:[],approved:true},erpActor:{role:"Admin"}},staff,403);}
 await unchanged({type:"manufacturingMaster",kind:"itemMoulds",record:{sku,mouldId:"TEST_MO1",replace:true}},"",403);
 const before=await read();await call("/api/state",{type:"manufacturingMaster",kind:"itemMoulds",record:{sku,mouldId:"TEST_MO1",replace:true},revision:before.revision-1},admin,409);assert.deepEqual(await read(),before);
 console.log("PASS Worker/D1 one mould per SKU, many machines per mould, plan/history stability, invalid input, permissions and revision");
}finally{await mf.dispose();}