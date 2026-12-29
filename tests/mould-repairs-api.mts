// Repair status, photo authorization and production safety against disposable real Worker/D1.
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import {randomBytes,pbkdf2Sync} from "node:crypto";
import {Miniflare} from "miniflare";
type MfBody=NonNullable<Parameters<Miniflare["dispatchFetch"]>[1]>["body"];
import {initial,type State} from "../lib/operations";

const base=process.env.preview_endpoint!;assert.ok(base,"preview_endpoint required");
const root=path.resolve("dist/server"),files=["index.js",...fs.readdirSync(root,{recursive:true,encoding:"utf8"}).filter(f=>f!=="index.js"&&/\.(m?js)$/.test(f))];
const salt=randomBytes(32).toString("hex"),password="TEST_"+randomBytes(12).toString("hex"),hash=pbkdf2Sync(password,salt,100000,32,"sha256").toString("hex");
const mf=new Miniflare({modules:files.map(f=>({type:"ESModule" as const,path:path.join(root,f)})),modulesRoot:root,compatibilityDate:"2026-05-15",compatibilityFlags:["nodejs_compat"],d1Databases:["DB"],r2Buckets:["BUCKET"],bindings:{ADMIN_INITIAL_PASSWORD_HASH:salt+":"+hash}});
try{
 const db=await mf.getD1Database("DB");for(const f of fs.readdirSync("drizzle").filter(f=>f.endsWith(".sql")).sort())for(const sql of fs.readFileSync("drizzle/"+f,"utf8").split("--> statement-breakpoint"))if(sql.trim())await db.prepare(sql).run();
 await db.prepare("INSERT INTO operations_state VALUES(1,42,?)").bind(JSON.stringify(initial())).run();
 const call=async(route:string,body?:unknown,cookie="",expected=200,staff=false)=>{const res=await mf.dispatchFetch(base+route,{headers:{Origin:base,...(cookie?{Cookie:cookie}:{}),...(staff?{"X-SP-Portal":"staff"}:{}),...(body!==undefined?{"Content-Type":"application/json"}:{})},...(body!==undefined?{method:"POST",body:JSON.stringify(body)}:{})});const data=await res.json() as {state?:State;revision:number;error?:string};assert.equal(res.status,expected,route+": "+JSON.stringify(data).slice(0,240));return {data,cookie:res.headers.get("set-cookie")?.split(";")[0]||""}};
 const admin=(await call("/api/admin-auth",{action:"login",username:"sphomes_admin",password})).cookie;
 const read=async()=>{const data=(await call("/api/state",undefined,admin)).data;assert.ok(data.state);return data as {state:State;revision:number}};
 const write=async(action:Record<string,unknown>,cookie=admin,status=200,staff=false)=>call("/api/state",{...action,revision:(await read()).revision},cookie,status,staff);
 const unchanged=async(action:Record<string,unknown>,cookie=admin,status=400,staff=false)=>{const before=await read();await write(action,cookie,status,staff);assert.deepEqual(await read(),before)};
 const master=async(kind:string,record:Record<string,unknown>)=>write({type:"manufacturingMaster",kind,record});
 await master("moulds",{id:"MOULD_TEST",name:"C310 body mould",status:"Repair"});await master("machines",{id:"MACHINE_TEST",name:"Machine",tonnage:150});await master("itemMoulds",{sku:"C310",mouldId:"MOULD_TEST"});await master("mouldMachines",{mouldId:"MOULD_TEST",machineIds:["MACHINE_TEST"],approved:true});
 assert.equal((await read()).state.manufacturing!.moulds[0].status,"Active","Master cannot forge status");
 const mappingId=JSON.stringify(["C310","MACHINE_TEST","MOULD_TEST"]),plan={type:"productionPlan",code:"C310",date:"2026-12-29",singles:{Blue:1},mappingId};
 const color=(await read()).state.products.find(p=>p.code==="C310")!.colors.find((c:string)=>c!=="Mixed Color")!;
 const createPlan={...plan,singles:{[color]:1}};
 await write(createPlan);const planId=(await read()).state.productionPlans![0].id;
 await unchanged({type:"mouldRepairStart",mouldId:"MOULD_TEST",problem:"Worn ejector pins",photoIds:[]},"",403);
 for(const role of ["Packing","Dispatch","Production"]){const username="repair_"+role.toLowerCase();await call("/api/staff-admin",{action:"save",role,username,password},admin);const staff=(await call("/api/staff-auth",{action:"login",username,password})).cookie;if(role==="Production"){
  await unchanged({type:"mouldRepairStart",mouldId:"MOULD_TEST",problem:"a",photoIds:[]},staff,400,true);
  await unchanged({type:"mouldRepairStart",mouldId:"MOULD_TEST",problem:"Broken ejector",photoIds:["not-a-uuid"]},staff,400,true);
  await write({type:"mouldRepairStart",mouldId:"MOULD_TEST",problem:"Worn ejector pins",photoIds:[],erpActor:{name:"Fake Admin",role:"Admin"}},staff,200,true);
  const state=(await read()).state;assert.equal(state.manufacturing!.moulds[0].status,"Repair");assert.equal(state.mouldRepairs![0].openedBy,username);assert.equal(state.mouldRepairs![0].problem,"Worn ejector pins");assert.equal(state.mouldRepairs![0].photoIds.length,0);
  await unchanged({type:"mouldRepairStart",mouldId:"MOULD_TEST",problem:"Different issue",photoIds:[]},staff,400,true);
  await unchanged({type:"manufacturingMaster",kind:"moulds",record:{id:"MOULD_TEST",name:"Changed",status:"Active"}},staff,403,true);
  await unchanged(createPlan);await unchanged({type:"releaseProductionPlan",planId});
  await unchanged({type:"production",code:"C310",color,qty:2,operator:"Tester",machine:"MACHINE_TEST",mappingId,planId,shift:"Day",processReason:"none"});
  await write({type:"manufacturingMaster",kind:"moulds",record:{id:"MOULD_TEST",name:"Updated",status:"Active"}});assert.equal((await read()).state.manufacturing!.moulds[0].status,"Repair");
  await write({type:"mouldRepairFinish",mouldId:"MOULD_TEST",erpActor:{name:"Fake Admin",role:"Admin"}},staff,200,true);
  const finished=(await read()).state.mouldRepairs![0];assert.ok(finished.closedAt);assert.equal(finished.closedBy,username);assert.equal((await read()).state.manufacturing!.moulds[0].status,"Active");await unchanged({type:"mouldRepairFinish",mouldId:"MOULD_TEST"},staff,400,true);
  await write({type:"releaseProductionPlan",planId});
  await write({type:"mouldRepairStart",mouldId:"MOULD_TEST",problem:"Second problem",photoIds:[]},staff,200,true);
  assert.equal((await read()).state.mouldRepairs!.length,2);assert.ok((await read()).state.mouldRepairs![1].closedAt);
 }else{
  await unchanged({type:"mouldRepairStart",mouldId:"MOULD_TEST",problem:"Try fake",photoIds:[],erpActor:{role:"Production",name:"Fake"}},staff,403,true);
  await unchanged({type:"mouldRepairFinish",mouldId:"MOULD_TEST",erpActor:{role:"Admin",name:"Fake"}},staff,403,true);
 }}
 const imageId=crypto.randomUUID();await mf.dispatchFetch(base+"/api/mould-repair-photos/"+imageId,{headers:{Origin:base}}).then(res=>assert.equal(res.status,403));
 const boundary="----mouldTest"+randomBytes(8).toString("hex"),multipart=Buffer.concat([Buffer.from(`--${boundary}\r\nContent-Disposition: form-data; name="file"; filename="fake.jpg"\r\nContent-Type: image/jpeg\r\n\r\n`),Buffer.from("not an image"),Buffer.from(`\r\n--${boundary}--\r\n`)]),headers={"Content-Type":"multipart/form-data; boundary="+boundary};
 await mf.dispatchFetch(base+"/api/mould-repair-photos?mouldId=MOULD_TEST",{method:"POST",headers:{Origin:base,...headers},body:multipart as unknown as MfBody}).then(res=>assert.equal(res.status,403));
 await mf.dispatchFetch(base+"/api/mould-repair-photos?mouldId=MOULD_TEST",{method:"POST",headers:{Origin:"https://evil.example",Cookie:admin,...headers},body:multipart as unknown as MfBody}).then(res=>assert.equal(res.status,403));
 await mf.dispatchFetch(base+"/api/mould-repair-photos?mouldId=MOULD_TEST",{method:"POST",headers:{Origin:base,Cookie:admin,...headers},body:multipart as unknown as MfBody}).then(res=>assert.equal(res.status,415));
 await unchanged({type:"mouldRepairStart",mouldId:"MOULD_TEST",problem:"Problem needing image",photoIds:[imageId]});
 // An unlinked photo can never be read, even by the owner.
 await mf.dispatchFetch(base+"/api/mould-repair-photos/"+imageId,{headers:{Origin:base,Cookie:admin}}).then(res=>assert.equal(res.status,404));
 await unchanged({type:"mouldRepairStart",mouldId:"UNKNOWN",problem:"Problem",photoIds:[]});
 assert.equal((await read()).state.orders.length,0);assert.equal((await read()).state.logs.length,0);
 console.log("PASS repair lifecycle, Production/Admin-only access, historical issues, production pause, non-forgeable status and protected photos on real isolated Worker/D1");
}finally{await mf.dispose()}