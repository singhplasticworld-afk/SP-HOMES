import assert from "node:assert/strict";
import {apply,initial} from "../lib/operations";
import {componentAvailable} from "../lib/production-planning";
import {planPackingStatus} from "../lib/production-packing";

const base={code:"G513",color:"Blue",date:"2026-12-28",operator:"TEST",machine:"TEST_MACHINE"};
const simple=initial();apply(simple,{type:"productionPlan",code:base.code,date:base.date,singles:{Blue:1}});
const plan=simple.productionPlans![0];apply(simple,{type:"releaseProductionPlan",planId:plan.id});
apply(simple,{...base,type:"production",qty:30,planId:plan.id});
assert.equal(plan.rows[0].target,20);assert.equal(plan.rows[0].produced,30);assert.equal(plan.status,"Completed");assert.equal(simple.loose.find(r=>r.color==="Blue")?.pcs,30);
assert.equal(plan.packingRevisions?.length||0,0,"partial extra BDL must stay as loose PCS");
apply(simple,{...base,type:"production",qty:10,planId:plan.id});
assert.equal(plan.rows[0].target,20,"original planned quantity remains unchanged");assert.equal(plan.rows[0].produced,40);
assert.equal(plan.packingRevisions?.length,1);assert.equal(planPackingStatus(simple,plan).singles.Blue,2);
apply(simple,{...base,type:"packing",qty:2,unit:"BDL",rack:"A-01",productionPackingPlanId:plan.id,packingRevisionId:plan.packingRevisions![0].id});
assert.equal(simple.stock.find(r=>r.code===base.code&&r.color==="Blue")?.pcs,40);assert.equal(simple.loose.find(r=>r.color==="Blue")?.pcs,0);

const unplanned=initial();apply(unplanned,{type:"productionPlan",code:base.code,date:base.date,singles:{Blue:1}});
const other=unplanned.productionPlans![0];apply(unplanned,{type:"releaseProductionPlan",planId:other.id});
apply(unplanned,{...base,type:"production",qty:7});
assert.equal(other.rows[0].produced,0,"unlinked production does not silently fulfil an active plan");
assert.equal(unplanned.loose.find(r=>r.color==="Blue")?.pcs,7,"unlinked output is available to stock-based packing");
assert.equal(unplanned.logs[0].planId,undefined);

const assembly=initial();apply(assembly,{type:"component",component:{code:"HANDLE",name:"Handle",colors:["Common"]}});
apply(assembly,{type:"assemblyBom",code:base.code,lines:[{componentCode:"HANDLE",colorMode:"fixed",fixedColor:"Common",qty:1}]});
apply(assembly,{type:"componentEntry",kind:"Opening Stock",code:"HANDLE",color:"Common",qty:20});
assert.throws(()=>apply(assembly,{...base,type:"production",qty:21}),/Assembly parts short/);
assert.equal(componentAvailable(assembly,"HANDLE","Common"),20);assert.equal(assembly.productionPlans?.length||0,0);
apply(assembly,{...base,type:"production",qty:20});const generated=assembly.productionPlans![0];
assert.equal(generated.rows[0].target,0);assert.equal(generated.rows[0].produced,20);assert.equal(generated.status,"Released");
assert.equal(componentAvailable(assembly,"HANDLE","Common"),0);assert.equal(assembly.loose.length,0,"BOM output waits for assembly");
apply(assembly,{...base,type:"assemblyComplete",qty:20,planId:generated.id});
assert.equal(generated.status,"Completed");assert.equal(assembly.loose[0].pcs,20);
assert.equal(generated.packingRevisions?.length,1);assert.equal(planPackingStatus(assembly,generated).singles.Blue,1);

const bom=initial();apply(bom,{type:"component",component:{code:"HANDLE",name:"Handle",colors:["Common"]}});
apply(bom,{type:"assemblyBom",code:base.code,lines:[{componentCode:"HANDLE",colorMode:"fixed",fixedColor:"Common",qty:1}]});
apply(bom,{type:"componentEntry",kind:"Opening Stock",code:"HANDLE",color:"Common",qty:40});
apply(bom,{type:"productionPlan",code:base.code,date:base.date,singles:{Blue:1}});const bomPlan=bom.productionPlans![0];
apply(bom,{type:"releaseProductionPlan",planId:bomPlan.id});
apply(bom,{...base,type:"production",qty:40,planId:bomPlan.id});
assert.equal(componentAvailable(bom,"HANDLE","Common"),0);assert.equal(bomPlan.reserved[0].pcs,40);assert.equal(bom.loose.length,0);
apply(bom,{...base,type:"assemblyComplete",qty:40,planId:bomPlan.id});
assert.equal(bomPlan.status,"Completed");assert.equal(bomPlan.rows[0].target,20);assert.equal(bomPlan.rows[0].assembled,40);
assert.equal(planPackingStatus(bom,bomPlan).singles.Blue,2);assert.equal(bomPlan.reserved[0].pcs,0);

const mixed=initial();apply(mixed,{type:"productionPlan",code:base.code,date:base.date,mixedBdl:2,mix:{Blue:10,Orange:10},singles:{}});
const mixPlan=mixed.productionPlans![0];apply(mixed,{type:"releaseProductionPlan",planId:mixPlan.id});
apply(mixed,{...base,type:"production",qty:40,planId:mixPlan.id});
assert.equal(mixPlan.packingRevisions?.length||0,0,"incomplete mixed recipes must not be overwritten");
assert.equal(mixPlan.autoPackingPending?.Blue,1);
apply(mixed,{...base,color:"Orange",type:"production",qty:20,planId:mixPlan.id});
assert.equal(mixPlan.packingRevisions?.length,1);assert.equal(planPackingStatus(mixed,mixPlan).mixed,2);
assert.equal(planPackingStatus(mixed,mixPlan).singles.Blue,1);assert.equal(mixPlan.autoPackingPending?.Blue,0);

const manual=initial();apply(manual,{type:"productionPlan",code:base.code,date:base.date,singles:{Blue:1,Orange:1}});
const manualPlan=manual.productionPlans![0];apply(manual,{type:"releaseProductionPlan",planId:manualPlan.id});
apply(manual,{...base,type:"production",qty:20,planId:manualPlan.id});
apply(manual,{type:"packingRevision",planId:manualPlan.id,reason:"Wait for Orange",mixedBdl:0,mix:{},singles:{Blue:1}});
apply(manual,{...base,color:"Orange",type:"production",qty:20,planId:manualPlan.id});
assert.equal(manualPlan.packingRevisions?.length,1,"normal production must not override staff's manual packing decision");
apply(manual,{...base,color:"Orange",type:"production",qty:20,planId:manualPlan.id});
assert.equal(manualPlan.packingRevisions?.length,2);assert.equal(planPackingStatus(manual,manualPlan).singles.Orange,1,"only the extra bundle is added");
console.log("PASS over-plan and plan-free production, BOM safety, auto packing of extra bundles, deferred mixed readiness and manual packing decisions");