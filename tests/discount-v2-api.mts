// Isolated Miniflare/D1 and pure pricing tests. Never touches the staging or live DB.
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import {randomBytes,pbkdf2Sync} from "node:crypto";
import {Miniflare} from "miniflare";
import {initial,type State} from "../lib/operations";
import {emptyDiscountConfig,indiaDate,validateRule,ruleStatus,registeredState,DISCOUNT_ENGINE_VERSION,type DiscountRule,type RuleType} from "../lib/discount-v2";
import {quoteV2,freightQuote,pricePrimaryV2,publicV2} from "../lib/discount-v2-pricing";
import {salesOrderDocument,commercialTotals} from "../lib/commercial-documents";
import {orderKey} from "../lib/order-groups";
import {commercialPDF} from "../lib/commercial-pdf";
import {randomUUID} from "node:crypto";

const state=initial(),today=indiaDate();
const p={id:"qa-c310",code:"QA_C310",name:"Fixture Item",category:"Fixture",colors:["Silver","Blue","Mixed Color"],pack:10,dealerRate:118};
state.products.push(p,{...p,code:"QA_BC700",name:"Other SKU"});
state.discountV2={...emptyDiscountConfig(),enabled:true,activationAt:"2020-01-01T00:00:00Z"};
const rules=state.discountV2.rules;
const add=(type:RuleType,percent:number,target:Partial<DiscountRule>={})=>{const r=validateRule({...{type,percent,name:`TEST ${type} ${rules.length}`,start:"2020-01-01",noExpiry:true,status:"active",code:"",color:"",state:"",distributorId:""},...target},state,["A","B"],"QA Admin");rules.push(r);return r};
const line=(code="QA_C310",color="Silver",pcs=100)=>({code,color,pcs,pack:10,rate:118});
const quote=(code="QA_C310",color="Silver",pcs=100,id="A")=>quoteV2(state,[line(code,color,pcs)],id,today)[0];

const defaultDD=add("DD",15);assert.equal(quote().discountV2.afterQdPaise,850000,"Test 1: default 15% of ₹100 × 100");
const override=add("DD",20,{distributorId:"A"});assert.equal(quote().discountV2.afterQdPaise,800000,"Test 2: override replaces default");
override.percent=0;assert.equal(quote().discountV2.afterQdPaise,1000000,"Test 3: explicit zero override");override.percent=20;
const sid=add("SID",3,{code:"QA_C310"});assert.equal(quote().discountV2.afterQdPaise,776000,"Test 4: DD then SID");
const sku=add("SKU",10,{code:"QA_C310",color:"Silver"});assert.equal(quote().discountV2.afterQdPaise,698400,"Test 5: DD then SID then SKU");assert.equal(quote("QA_C310","Blue").discountV2.sku,0,"Test 12: only the selected colour qualifies");
const qd=add("QD",8,{code:"QA_C310",threshold:9,thresholdType:">"});assert.equal(quote().discountV2.afterQdPaise,642528,"Test 6: all item discounts");assert.equal(quote().discountV2.qdPaise,55872);assert.equal(quote("QA_C310","Silver",90).discountV2.qd,0,"Above 9 BDL excludes 9");assert.equal(quote("QA_C310","Silver",100).discountV2.qd,8,"Above 9 includes 10");
const split=quoteV2(state,[line("QA_C310","Silver",30),line("QA_C310","Blue",70),line("QA_BC700","Silver",100)],"A",today);assert.equal(split[0].discountV2.qd,8);assert.equal(split[1].discountV2.qd,8);assert.equal(split[2].discountV2.qd,0,"Test 13: same SKU combines, different SKU does not");
assert.equal(split[0].discountV2.sku,10);assert.equal(split[1].discountV2.sku,0);
const mix=quote("QA_C310","Mixed Color",100);assert.equal(mix.discountV2.sku,0,"Mixed colour has no implicit colour discount");
const wrongTarget={...state,discountV2:{...state.discountV2,rules:[]}};assert.throws(()=>validateRule({type:"SKU",percent:5,code:p.code,color:"Nonexistent",start:"2020-01-01",noExpiry:true,status:"active"},wrongTarget,["A"],"QA"),/existing SKU/);
assert.throws(()=>validateRule({...sid,percent:5,id:"other"},state,["A"],"QA"),/Overlapping/,"Conflicting schemes rejected");
const scheduled=add("SID",7,{code:"QA_BC700",start:"2100-01-01",noExpiry:false,end:"2100-12-31"});assert.equal(ruleStatus(scheduled),"scheduled");assert.equal(registeredState("Jaipur, Rajasthan"),"Rajasthan");assert.equal(registeredState("Jaipur"),"","City alone is never guessed as a state");
const o={...quote(),id:"QA-order-line",ref:"SO-QA-01",date:today,party:"Fixture Buyer",packedAt:10,remaining:100,submitter:"distributor:A",pricingVersion:DISCOUNT_ENGINE_VERSION};
state.orders=[o];
const before=JSON.stringify(state.orders);assert.equal(pricePrimaryV2(state,[{...o}],"A",today)[0].discountV2.afterQdPaise,642528);assert.equal(JSON.stringify(state.orders),before,"Confirmed order snapshot not mutated by new quote");
const stateFD=add("FD",6,{state:"Rajasthan"});const a=freightQuote(state,[{order:o,pcs:100}],"A","Rajasthan","Jaipur, Rajasthan",undefined,"QA");assert.equal(a.stateDefault,6);assert.equal(a.discountPaise,38552,"Test 7: state FD on discounted order amount");
const overrideFD=add("FD",8,{distributorId:"A"});const b=freightQuote(state,[{order:o,pcs:100}],"A","Rajasthan","Jaipur, Rajasthan",undefined,"QA");assert.equal(b.percent,8);assert.equal(b.ruleSource,"distributor");assert.equal(b.discountPaise,51402,"Test 8: individual override replaces state");
overrideFD.percent=0;assert.equal(freightQuote(state,[{order:o,pcs:100}],"A","Rajasthan","Jaipur, Rajasthan",undefined,"QA").percent,0,"Test 9: zero FD override");overrideFD.percent=8;
const declined=freightQuote(state,[{order:o,pcs:100}],"A","Rajasthan","Jaipur, Rajasthan",false,"QA");assert.equal(declined.discountPaise,0,"Test 10: dispatcher opt-out");
overrideFD.status="inactive";stateFD.percent=7;const full=freightQuote(state,[{order:o,pcs:100}],"A","Rajasthan","Jaipur, Rajasthan",undefined,"QA");assert.equal(full.discountPaise,44977,"Test 11: freight 7%");assert.equal(full.taxablePaise,597551);assert.equal(full.taxPaise,107559);assert.equal(full.grossPaise,705110);
const half=freightQuote(state,[{order:o,pcs:50}],"A","Rajasthan","Jaipur, Rajasthan",undefined,"QA");assert.equal(half.eligiblePaise,321264,"Test 14: only actual dispatch is eligible");assert.equal(o.discountV2.qd,8,"Partial dispatch retains approved QD");
assert.equal(freightQuote(state,[{order:o,pcs:100}],"A","","Jaipur",undefined,"QA").eligible,false,"No guessed state");
const inactive={...state.discountV2,enabled:false};state.discountV2=inactive;const beforeOrder=JSON.stringify(state.orders);defaultDD.percent=0;sid.percent=99;sku.percent=0;qd.percent=0;stateFD.percent=0;assert.equal(JSON.stringify(state.orders),beforeOrder,"Test 15: history remains immutable when rules change or engine is disabled");
const pub=publicV2(o.discountV2);assert.equal("overrideDD" in pub,false,"Distributor projection does not expose default/override");assert.equal("rules" in pub,false);
const doc=salesOrderDocument(state,orderKey(o)),totals=commercialTotals(doc.lines);assert.equal(doc.v2,true);assert.equal(totals.basic,642528);const pdf=await commercialPDF(doc);assert.ok(pdf.byteLength>1000,"A4 landscape commercial PDF generated for saved snapshot");
const photoPdf=await commercialPDF(doc,{QA_C310:new Uint8Array(fs.readFileSync("public/brand/sp-homes-logo.png"))});assert.ok(photoPdf.byteLength>pdf.byteLength,"V2 PDF embeds available PNG product photographs without repricing");
console.log("PASS: 15 financial examples and edge cases (GST-inclusive Item Master rate ₹118 → basic ₹100), partial dispatch, RBAC projection, historical snapshot, PDF");

const salt=randomBytes(32).toString("hex"),password="QA-"+randomBytes(12).toString("hex"),hash=pbkdf2Sync(password,salt,100000,32,"sha256").toString("hex");
const root=path.resolve("dist/server"),moduleFiles=["index.js",...fs.readdirSync(root,{recursive:true,encoding:"utf8"}).filter(f=>f!=="index.js"&&/\.(m?js)$/.test(f))];
const mf=new Miniflare({modules:moduleFiles.map(f=>({type:"ESModule" as const,path:path.join(root,f)})),modulesRoot:root,compatibilityDate:"2026-05-15",compatibilityFlags:["nodejs_compat"],d1Databases:["DB"],r2Buckets:["BUCKET"],bindings:{ADMIN_INITIAL_PASSWORD_HASH:salt+":"+hash}});
try{
 const db=await mf.getD1Database("DB");for(const f of fs.readdirSync("drizzle").filter(f=>f.endsWith(".sql")).sort())for(const sql of fs.readFileSync("drizzle/"+f,"utf8").split("--> statement-breakpoint"))if(sql.trim())await db.prepare(sql).run();
 const fixture=initial(),p2={...p,code:"QA_API_PRODUCT"};fixture.products.push(p2);await db.prepare("INSERT INTO operations_state VALUES(1,70,?)").bind(JSON.stringify(fixture)).run();await db.prepare("INSERT INTO distributors VALUES(?,?,?,?,?,?,?,?,?)").bind("A","qa_a","Fixture Buyer","9876543210","Jaipur, Rajasthan",salt,hash,"active",Date.now()).run();
 const base="http://localhost",api=async(uri:string,body?:unknown,cookie="",expected=200)=>{const r=await mf.dispatchFetch(base+uri,{headers:{Origin:base,...(cookie?{Cookie:cookie}:{}),...(body!==undefined?{"Content-Type":"application/json"}:{})},...(body!==undefined?{method:"POST",body:JSON.stringify(body)}:{})});const d=await r.json() as {error?:string;[k:string]:any};assert.equal(r.status,expected,uri+" "+JSON.stringify(d).slice(0,250));return {d,cookie:r.headers.get("set-cookie")?.split(";")[0]||""}};
 const admin=(await api("/api/admin-auth",{action:"login",username:"sphomes_admin",password})).cookie,distributor=(await api("/api/distributor-auth",{action:"login",username:"qa_a",password})).cookie;assert.ok(admin&&distributor);
 await api("/api/discount-management",undefined,"",403);await api("/api/discount-management",undefined,distributor,403);
 const initialState=(await api("/api/discount-management",undefined,admin)).d,rev=initialState.revision;assert.ok(rev>=70);assert.equal(initialState.settings.enabled,false);
 await api("/api/discount-management",{action:"saveRule",revision:rev,rule:{...emptyRuleForApi(),percent:15}},distributor,403);
 await api("/api/discount-management",{action:"activation",revision:rev,enabled:true,activationAt:new Date().toISOString()},admin,400);
 const saved=(await api("/api/discount-management",{action:"saveRule",revision:rev,rule:{...emptyRuleForApi(),percent:15}},admin)).d;assert.equal(saved.revision,rev+1);
 const preview=(await api("/api/discount-management",{action:"validateImport",revision:rev+1,rules:[{...emptyRuleForApi(),percent:19}]},admin)).d;assert.equal(preview.rejected,1,"Overlapping import rejected");assert.equal((await api("/api/discount-management",undefined,admin)).d.revision,rev+1,"Preview never writes");
 const own=(await api("/api/discount-management/quote",{distributorId:"A",lines:[{code:p2.code,color:p2.colors[0],pcs:p2.pack}]},distributor)).d;assert.equal(own.lines[0].discountV2.dd,0,"Unactivated rules must never be offered to distributors");assert.equal(own.lines[0].discountV2.overrideDD,undefined);await api("/api/discount-management/quote",{distributorId:"B",lines:[{code:p2.code,color:p2.colors[0],pcs:p2.pack}]},distributor,400);
 assert.equal((await api("/api/discount-management/catalogue?distributorId=A",undefined,distributor)).d.offers.length,0,"Inactive offers remain private");await api("/api/discount-management/catalogue?distributorId=B",undefined,distributor,403);
 const after=await db.prepare("SELECT revision,payload FROM operations_state WHERE id=1").first<{revision:number;payload:string}>();assert.equal(after!.revision,rev+1);assert.equal(JSON.parse(after!.payload).orders.length,0);assert.equal(JSON.parse(after!.payload).stock.length,fixture.stock.length);
 console.log("PASS: isolated API admin-only CRUD, activation gate, atomic import preview, distributor-only price projection, unchanged stock/orders");

 // Hypothetical approved activation exists ONLY in this disposable database; real activation remains blocked.
 const working=JSON.parse(after!.payload) as State,oldStock=structuredClone(working.stock),oldOrders=structuredClone(working.orders);working.discountV2!.enabled=true;working.discountV2!.activationAt="2020-01-01T00:00:00Z";
 working.racks.push("QA-RACK");working.stock.push({id:"QA-stock",code:p2.code,color:p2.colors[0],rack:"QA-RACK",pcs:100,pack:10});
 await db.prepare("UPDATE operations_state SET revision=revision+1,payload=? WHERE id=1").bind(JSON.stringify(working)).run();
 const activatedQuote=(await api("/api/discount-management/quote",{distributorId:"A",lines:[{code:p2.code,color:p2.colors[0],pcs:p2.pack}]},distributor)).d;assert.equal(activatedQuote.lines[0].discountV2.dd,15);assert.equal(activatedQuote.lines[0].discountV2.overrideDD,undefined);
 const catalogue=(await api("/api/discount-management/catalogue?distributorId=A",undefined,distributor)).d,offer=catalogue.offers.find((x:{code:string;color:string})=>x.code===p2.code&&x.color===p2.colors[0]);assert.equal(offer.dd,15);assert.equal(offer.netBasicPaise,8500);assert.equal(offer.overrideDD,undefined,"Catalogue never reveals default versus override");
 const placed=(await api("/api/distributor-order",{pricingVersion:DISCOUNT_ENGINE_VERSION,lines:[{code:p2.code,color:p2.colors[0],qty:"10",dealerRate:p2.dealerRate,pack:p2.pack}],requestId:randomUUID()},distributor)).d;
 assert.equal(placed.lines[0].discountV2.dd,15);assert.equal(placed.lines[0].discountV2.overrideDD,undefined);assert.equal(placed.lines[0].basicPaise,850000);
 const get=async()=>{const d=(await api("/api/state",undefined,admin)).d;return {state:d.state as State,revision:d.revision as number}};
 const send=async(action:Record<string,unknown>)=>{const {revision}=await get();return (await api("/api/state",{...action,revision},admin)).d};
 const created=(await get()).state.orders.find(o=>o.ref===placed.ref)!;assert.ok(created);assert.equal(created.discountV2.version,DISCOUNT_ENGINE_VERSION);assert.equal(created.remaining,100);
 const key=orderKey(created),draft={type:"saveDispatchPlan",orderKey:key,date:today,vehicle:"QA Truck",deliveryNote:"QA-DN",shipToState:"Rajasthan",truckLoad:"all",notes:"QA isolated",lines:[{code:p2.code,color:p2.colors[0],qty:5,unit:"BDL",rack:"QA-RACK"}]};
 await send(draft);const plan=async()=>{const x=await get();return x.state.dispatchPlans!.find(v=>v.orderKey===key)!};let planRow=await plan();
 await send({type:"submitDispatchPlan",planId:planRow.id,expectedVersion:planRow.version});planRow=await plan();await send({type:"approveDispatchPlan",planId:planRow.id,expectedVersion:planRow.version});planRow=await plan();
 const freightPreview=(await api("/api/discount-management/freight?planId="+planRow.id,undefined,admin)).d;assert.equal(freightPreview.freight.eligible,false,"No freight rule means zero FD by default");
 // Update only the isolated test state with a real rule to exercise dispatch re-evaluation.
 const snapshot=await db.prepare("SELECT revision,payload FROM operations_state WHERE id=1").first<{revision:number;payload:string}>(),dispatchState=JSON.parse(snapshot!.payload) as State;
 const freightRule=validateRule({type:"FD",percent:7,state:"Rajasthan",start:"2020-01-01",noExpiry:true,status:"active"},dispatchState,["A"],"QA Admin");dispatchState.discountV2!.rules.push(freightRule);
 await db.prepare("UPDATE operations_state SET revision=revision+1,payload=? WHERE id=1").bind(JSON.stringify(dispatchState)).run();
 const eligible=(await api("/api/discount-management/freight?planId="+planRow.id,undefined,admin)).d;assert.equal(eligible.freight.eligible,true);assert.equal(eligible.freight.discountPaise,29750,"FD only on 50 dispatched PCS after frozen DD");
 await send({type:"executeDispatchPlan",planId:planRow.id,expectedVersion:planRow.version,date:today});planRow=await plan();assert.equal(planRow.status,"Dispatched");assert.equal(planRow.freightV2?.discountPaise,29750);assert.equal(planRow.freightV2?.taxablePaise,395250);
 const dispatchDoc=(await mf.dispatchFetch(base+"/api/commercial-pdf?kind=dispatch&planId="+planRow.id,{headers:{Cookie:admin}}));assert.equal(dispatchDoc.status,200,"Partial Dispatch Note PDF is generated");const pdfBytes=await dispatchDoc.arrayBuffer();assert.ok(pdfBytes.byteLength>1000);
 const final=(await get()).state;assert.equal(final.orders.find(o=>o.id===created.id)?.remaining,50,"Partial fulfilment only");assert.equal(final.orders.find(o=>o.id===created.id)?.discountV2.qd,0,"QD entitlement remains frozen");assert.equal(final.stock.find(x=>x.id==="QA-stock")?.pcs,50,"Only dispatched stock deducted");assert.deepEqual(oldOrders,fixture.orders);assert.deepEqual(oldStock,fixture.stock);
 console.log("PASS: disposable new-engine order→approved partial dispatch→automatic FD→frozen snapshot→PDF; unchanged baseline stock and legacy orders");
 const master=(await api("/api/discount-management",undefined,admin)).d,originalRule=master.settings.rules.find((r:DiscountRule)=>r.type==="DD"&&!r.distributorId),beforeSnapshot=JSON.stringify(final.orders.find(o=>o.id===created.id)?.discountV2);
 const updated={...originalRule,percent:17,operation:"update"};const updatePreview=(await api("/api/discount-management",{action:"validateImport",revision:master.revision,rules:[updated]},admin)).d;
 assert.equal(updatePreview.updated,1);assert.equal(updatePreview.accepted,0);assert.equal(updatePreview.rejected,0);
 const applied=(await api("/api/discount-management",{action:"importRules",revision:master.revision,rules:[updated],reason:"QA isolated explicit update"},admin)).d;
 assert.equal(applied.updated,1);assert.equal(applied.settings.rules.find((r:DiscountRule)=>r.id===originalRule.id).version,originalRule.version+1);
 const afterUpdate=await get();assert.equal(JSON.stringify(afterUpdate.state.orders.find(o=>o.id===created.id)?.discountV2),beforeSnapshot,"Existing order snapshot remains immutable after rule update");
 assert.equal((await api("/api/discount-management/quote",{distributorId:"A",lines:[{code:p2.code,color:p2.colors[0],pcs:p2.pack}]},distributor)).d.lines[0].discountV2.dd,17,"New quote receives updated rule only");
 const stale=await api("/api/discount-management",{action:"validateImport",revision:afterUpdate.revision,rules:[updated]},admin);assert.equal(stale.d.rejected,1,"Stale spreadsheet version is rejected");
 console.log("PASS: explicit spreadsheet update, audit version, stale-version guard and unchanged confirmed snapshot");
}finally{await mf.dispose()}

function emptyRuleForApi(){return {type:"DD",name:"QA default",start:"2020-01-01",noExpiry:true,status:"active",distributorId:"",state:"",code:"",color:"",threshold:0,thresholdType:">",remarks:""}}