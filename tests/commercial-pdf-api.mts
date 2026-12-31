// Isolated Worker/D1 PDF regression: no production records, accounts or Tally connections.
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import {createHash} from "node:crypto";
import {execFileSync} from "node:child_process";
import {Miniflare} from "miniflare";
import {initial,type State} from "../lib/operations";
import type {DispatchPlan} from "../lib/dispatch-plans";
import {allocatePaise,commercialTotals,salesOrderDocument,dispatchDocument} from "../lib/commercial-documents";

const root=path.resolve("dist/server"),base="http://localhost:8788";
const files=["index.js",...fs.readdirSync(root,{recursive:true,encoding:"utf8"}).filter(f=>f!=="index.js"&&/\.(m?js)$/.test(f))];
const mf=new Miniflare({modules:files.map(f=>({type:"ESModule" as const,path:path.join(root,f)})),modulesRoot:root,compatibilityDate:"2026-05-15",compatibilityFlags:["nodejs_compat"],d1Databases:["DB"],r2Buckets:["BUCKET"]});
const hash=(v:string)=>createHash("sha256").update(v).digest("hex"),token=(char:string)=>char.repeat(64);
const admin=token("a"),staff=token("b"),buyer=token("c"),other=token("d");
const out=(bytes:Uint8Array)=>execFileSync("pdftotext",["-layout","-","-"],{input:Buffer.from(bytes),encoding:"utf8"});

try{
 const db=await mf.getD1Database("DB");
 for(const f of fs.readdirSync("drizzle").filter(f=>f.endsWith(".sql")).sort())for(const sql of fs.readFileSync("drizzle/"+f,"utf8").split("--> statement-breakpoint"))if(sql.trim())await db.prepare(sql).run();
 await db.prepare("INSERT INTO admin_accounts(username,salt,password_hash,updated_at) VALUES(?,?,?,?)").bind("sphomes_admin","TEST_SALT","TEST_HASH",Date.now()).run();
 await db.prepare("INSERT INTO admin_sessions(token_hash,username,expires_at) VALUES(?,?,?)").bind(hash(admin),"sphomes_admin",Date.now()+60000).run();
 await db.prepare("INSERT INTO staff_accounts(role,username,salt,password_hash,status,updated_at) VALUES(?,?,?,?,?,?)").bind("Dispatch","test_dispatch","TEST_SALT","TEST_HASH","active",Date.now()).run();
 await db.prepare("INSERT INTO staff_sessions(token_hash,role,expires_at) VALUES(?,?,?)").bind(hash(staff),"Dispatch",Date.now()+60000).run();
 for(const [id,t] of [["buyerA",buyer],["buyerB",other]]){
  await db.prepare("INSERT INTO distributors(id,username,firm,contact,city,salt,password_hash,status,created_at) VALUES(?,?,?,?,?,?,?,?,?)").bind(id,id,"Test buyer","000","Punjab","TEST_SALT","TEST_HASH","active",Date.now()).run();
  await db.prepare("INSERT INTO distributor_sessions(token_hash,distributor_id,expires_at) VALUES(?,?,?)").bind(hash(t),id,Date.now()+60000).run();
 }
 const sampleProducts=[{code:"BC700",name:"Moon Baby Chair",category:"Chair",pack:25,colors:["Mixed Color"],dealerRate:147},{code:"R506",name:"Five-Leg Patla",category:"Stool",pack:20,colors:["Dark Blue"],dealerRate:71},{code:"S262",name:"Shiv Tub",category:"Tub",pack:15,colors:["Orange"],dealerRate:210}];
 const products=initial().products.map(p=>sampleProducts.find(s=>s.code===p.code)??p);
 const values=[
  {code:"BC700",color:"Mixed Color",pcs:50,packedAt:25,original:622900,side1:31145,side2:11835,qd:17398,fd:11250,basic:551272,tax:99229,basicRate:124.58},
  {code:"R506",color:"Dark Blue",pcs:60,packedAt:20,original:360000,side1:18000,side2:6840,qd:10055,fd:6502,basic:318603,tax:57349,basicRate:60},
  {code:"S262",color:"Orange",pcs:30,packedAt:15,original:540000,side1:27000,side2:10260,qd:0,fd:10055,basic:492685,tax:88683,basicRate:180},
 ];
 const orders=values.map((v,i)=>({id:"L"+i,orderId:"SAMPLE_ORDER",requestId:"SAMPLE_REQUEST",submitter:"distributor:buyerA",source:"Distributor",ref:"TEST_SO125",date:"2026-12-30",party:"Test Buyer",city:"Doraha, Punjab",address:"Test Road, Doraha, Punjab",gstin:"03ABCDE1234F1Z5",contact:"000",remaining:0,rate:v.basicRate*1.18,grossPaise:v.basic+v.tax,basicPaise:v.basic,taxPaise:v.tax,gstRate:18,code:v.code,color:v.color,pcs:v.pcs,packedAt:v.packedAt,discount:{version:1,distributorPercent:5,itemPercent:2,quantityPercent:v.qd?3:0,freightPercent:2,originalBasicPaise:v.original,distributorDiscountPaise:v.side1,itemDiscountPaise:v.side2,quantityDiscountPaise:v.qd,freightDiscountPaise:v.fd,cashDiscountPaise:0}}));
 const dispatched=orders.map((o,i)=>({id:"D"+i,orderKey:"order:SAMPLE_ORDER",dispatchId:"DISPATCH1",dispatchPlanId:"PLAN1",orderLineId:o.id,date:"2026-12-31",deliveryNote:"TEST_DN125",vehicle:"TEST_VEHICLE",code:o.code,color:o.color,rack:"A-0"+(i+1),pcs:o.pcs,pack:o.packedAt}));
 const plan:DispatchPlan={id:"PLAN1",ref:"TEST_DP1",orderKey:"order:SAMPLE_ORDER",orderRef:"TEST_SO125",party:"Test Buyer",date:"2026-12-31",vehicle:"TEST_VEHICLE",deliveryNote:"TEST_DN125",notes:"TEST_INTERNAL_NOTE",lines:[],status:"Dispatched",version:4,createdAt:"",updatedAt:"",history:[],dispatchId:"DISPATCH1"};
 const state:State={...initial(),products,orders:orders.slice().reverse(),dispatch:dispatched.slice().reverse(),dispatchPlans:[plan]};
 const save=async(s:State=state)=>db.prepare("INSERT INTO operations_state(id,revision,payload) VALUES(1,0,?) ON CONFLICT(id) DO UPDATE SET payload=excluded.payload,revision=revision+1").bind(JSON.stringify(s)).run();
 await save();
 const request=async(query:string,cookie="",status=200)=>{const r=await mf.dispatchFetch(base+"/api/commercial-pdf?"+query,{headers:cookie?{Cookie:cookie}:{}});assert.equal(r.status,status,query+" "+r.status+" "+(r.status!==status?await r.clone().text():""));return r;};
 const ca="sp_admin="+admin,cs="sp_staff="+staff,cb="sp_distributor="+buyer,co="sp_distributor="+other;
 // Supplemental independent review: complete anonymous/department matrix and confirmation gate.
 for(const kind of ["dispatch","warehouse"])await request("kind="+kind+"&planId=PLAN1","",403);
 for(const role of ["Production","Packing"]){
  const t=(role==="Production"?"e":"f").repeat(64);
  await db.prepare("INSERT INTO staff_accounts(role,username,salt,password_hash,status,updated_at) VALUES(?,?,?,?,?,?)").bind(role,"TEST_"+role,"TEST_SALT","TEST_HASH","active",Date.now()).run();
  await db.prepare("INSERT INTO staff_sessions(token_hash,role,expires_at) VALUES(?,?,?)").bind(hash(t),role,Date.now()+60000).run();
  for(const kind of ["order","dispatch","warehouse"])await request("kind="+kind+"&ref=TEST_SO125&planId=PLAN1","sp_staff="+t,403);
 }
 for(const status of ["Draft","Submitted","Approved","Cancelled"] as const){
  await save({...state,dispatchPlans:[{...plan,status}]});
  for(const kind of ["dispatch","warehouse"]){const r=await request("kind="+kind+"&planId=PLAN1",kind==="warehouse"?cs:ca,409);assert.match((await r.json() as {error:string}).error,/Confirm the approved dispatch/);}
 }
 await save();
 assert.equal((await request("kind=order&ref=TEST_SO125","",403)).headers.get("content-type")?.includes("json"),true);
 for(const kind of ["order","dispatch"]){await request("kind="+kind+"&"+(kind==="order"?"ref=TEST_SO125":"planId=PLAN1"),cs,403);await request("kind="+kind+"&"+(kind==="order"?"ref=TEST_SO125":"planId=PLAN1"),co,404);}
 await request("kind=warehouse&planId=PLAN1",cb,403);
 const receipt=await request("kind=order&ref=TEST_SO125",cb),orderPdf=new Uint8Array(await receipt.arrayBuffer());
 assert.match(receipt.headers.get("content-type")||"",/application\/pdf/);assert.match(receipt.headers.get("cache-control")||"",/private, no-store/);
 const text=out(orderPdf);for(const v of ["SP HOMES","SALES ORDER","TEST_SO125","Test Buyer","BC700","R506","S262","14,178.20","274.53","278.07","13,625.60","2,452.61","16,078.00","IGST A/c (18%)","AMOUNT IN WORDS","Prepared by","Buyer confirmation"])assert.ok(text.includes(v),"PDF omitted "+v+"; tax rows: "+JSON.stringify(text.match(/.{0,25}GST.{0,35}/g)));
 const totals=commercialTotals(salesOrderDocument(state,"order:SAMPLE_ORDER").lines);assert.deepEqual([totals.original,totals.side1+totals.side2,totals.beforeQd,totals.qd,totals.freight,totals.basic,totals.tax,totals.rounded],[1522900,105080,1417820,27453,27807,1362560,245261,1607800]);
 fs.mkdirSync("test_reports",{recursive:true});fs.writeFileSync("test_reports/commercial_sample_sales_order.pdf",orderPdf);
 const dispatchPdf=new Uint8Array(await (await request("kind=dispatch&planId=PLAN1",ca)).arrayBuffer()),dispatchText=out(dispatchPdf);
 for(const v of ["DISPATCH NOTE","TEST_DN125","TEST_SO125","TEST_VEHICLE","A-01","16,078.00"])assert.ok(dispatchText.includes(v),"Dispatch omitted "+v);
 fs.writeFileSync("test_reports/commercial_sample_dispatch_note.pdf",dispatchPdf);
 const warehousePdf=new Uint8Array(await (await request("kind=warehouse&planId=PLAN1",cs)).arrayBuffer()),warehouseText=out(warehousePdf);
 for(const v of ["WAREHOUSE DISPATCH NOTE","A-01","A-02","A-03","140 PCS"])assert.ok(warehouseText.includes(v),"Warehouse omitted "+v);
 for(const secret of ["124.58","16,078.00","GST","Basic rate","DISC.","274.53","TEST_INTERNAL_NOTE"])assert.equal(warehouseText.includes(secret),false,"Warehouse exposed "+secret);
 fs.writeFileSync("test_reports/commercial_sample_warehouse_note.pdf",warehousePdf);
 // A completed order and all three PDFs are read-only. This fixture's first read may initialize approved masters.
 const before=await db.prepare("SELECT revision,payload FROM operations_state WHERE id=1").first();
 await request("kind=order&key=order%3ASAMPLE_ORDER",ca);await request("kind=dispatch&planId=PLAN1",cb);await request("kind=warehouse&planId=PLAN1",cs);
 assert.deepEqual(await db.prepare("SELECT revision,payload FROM operations_state WHERE id=1").first(),before);
 assert.equal(allocatePaise(100,0,1,3)+allocatePaise(100,1,2,3),100);
 const half=orders[0].pcs/2,firstDispatch={...dispatched[0],id:"PART1",dispatchId:"PART1",dispatchPlanId:"PLAN1",pcs:half},nextDispatch={...firstDispatch,id:"PART2",dispatchId:"PART2",dispatchPlanId:"PLAN2"};
 const partial:State={...state,orders:[orders[0]],dispatch:[nextDispatch,firstDispatch],dispatchPlans:[{...plan,dispatchId:"PART2",id:"PLAN2"},{...plan,dispatchId:"PART1",id:"PLAN1"}]};
 const firstPart=dispatchDocument(partial,partial.dispatchPlans![1]),lastPart=dispatchDocument(partial,partial.dispatchPlans![0]);
 assert.equal(firstPart.partial,true);assert.equal(lastPart.partial,true);
 for(const key of ["originalBasicPaise","side1Paise","side2Paise","qdPaise","freightPaise","basicPaise","taxPaise"] as const)assert.equal(firstPart.lines[0][key]+lastPart.lines[0][key],salesOrderDocument(partial,"order:SAMPLE_ORDER").lines[0][key],"Partial allocation: "+key);
 const one={...orders[0],pcs:25,remaining:25,packedAt:25,orderId:"TALLY",ref:"TEST_TALLY",basicPaise:287002,taxPaise:51660,grossPaise:338662,discount:{...orders[0].discount,originalBasicPaise:311450,distributorDiscountPaise:15572,itemDiscountPaise:0,quantityDiscountPaise:8876,freightDiscountPaise:0}};
 await save({...state,orders:[one],dispatch:[],dispatchPlans:[]});
 const tallyText=out(new Uint8Array(await (await request("kind=order&ref=TEST_TALLY",cb)).arrayBuffer()));
 for(const v of ["2,958.78","88.76","516.60","3,387.00"])assert.ok(tallyText.includes(v),"Tally example omitted "+v);
 for(const count of [1,15,50]){
  const many=Array.from({length:count},(_,i)=>({...orders[0],id:"ITEM_"+i,code:"CODE"+i,color:"Colour"+i,orderId:"MANY",ref:"TEST_MANY",discount:undefined,basicPaise:10000,taxPaise:1800,grossPaise:11800,pcs:25,remaining:25}));
  await save({...state,orders:many,dispatch:[],dispatchPlans:[],products:[...products,...many.map(o=>({code:o.code,name:"Product number "+o.id,category:"Test",pack:25,colors:[o.color],dealerRate:118}))]});
  const pdf=new Uint8Array(await (await request("kind=order&ref=TEST_MANY",cb)).arrayBuffer()),extracted=out(pdf);
  const pages=(extracted.match(/Page \d+ of \d+/g)||[]).length;
  assert.ok(pages>=1,"Page count missing");assert.equal((extracted.match(/GRAND TOTAL \/ INR/g)||[]).length,1);
  assert.equal((extracted.match(/Description of goods/g)||[]).length,pages,"Table header should repeat");
  if(count>1)assert.ok(pages>1,"Large order should use multiple A4 pages");
  for(const i of [0,count-1])assert.ok(extracted.includes("CODE"+i),"Missing item "+i);
  if(count===50)fs.writeFileSync("test_reports/commercial_50_line_sample.pdf",pdf);
 }
 await save({...state,dispatch:[{...dispatched[0],extra:true,orderLineId:undefined}],dispatchPlans:[plan]});
 const error=await request("kind=dispatch&planId=PLAN1",ca,409);assert.match((await error.json() as {error:string}).error,/Additional or substituted/);
 await request("kind=warehouse&planId=PLAN1",cs,200);
 await save({...state,dispatch:[{...dispatched[0],pcs:-1}],dispatchPlans:[plan]});
 const warehouseError=await request("kind=warehouse&planId=PLAN1",cs,409);
 const warehouseErrorText=await warehouseError.text();assert.match(warehouseErrorText,/quantity|review/);assert.doesNotMatch(warehouseErrorText,/124\.58|16078|274\.53|basicPaise|discount|dealerRate/);
 await save({...state,orders:[{...orders[0],basicPaise:1}],dispatch:[],dispatchPlans:[]});
 await request("kind=order&ref=TEST_SO125",ca,409);
 console.log("PASS: sample totals; Tally single-line; 1/15/50 pages; commercial and warehouse permissions; read-only; substitution/malformed pricing guards.");
}finally{await mf.dispose();}