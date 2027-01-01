import {allocateSalesOrderRef} from "./sales-order-number";
import {stockTakeActions,type StockTake} from "./stock-taking";
import {attendanceActions,type Employee,type Attendance} from "./attendance";
import {emptyManufacturing,saveManufacturing,productionMetrics,type Manufacturing} from "./manufacturing";
import {mouldRepairAction,type MouldRepair} from "./mould-repairs";
import {legacyMinimumBdl,overallMinimumBdl} from "./stock-minimums";
import {savePackingRevision,syncExtraProductionPacking,validateLinkedPacking} from "./production-packing";
import {products,colors} from "./catalog";
import {catalogueShades,normaliseShade} from "./catalogue-colours";
import {dealerRates,priceLine} from "./pricing";
import {orderKey} from "./order-groups";
import {validateInnerStandard,innerStandard,fixedMix,batchInnerStandard} from "./inner-packing";
import type {InnerPackingProduct} from "./inner-packing";
import {type Material,validateMaterial,validateMaterialLines,packingMaterialUsage} from "./packing-materials";
import {type PackingContractor,contractorSnapshot,optionalDecimal} from "./contractor-packing";
import {type Component,type ComponentQty,type ProductionPlan,validateComponent,validateBom,buildPlan,activePlans,releasePlan,cancelPlan,planProduction,completeAssembly,recordComponent} from "./production-planning";
import {dispatchPlanAction} from "./dispatch-plan-actions";
import {DISCOUNT_ENGINE_VERSION} from "./discount-v2";
import {productionLinks} from "./production-demand";
import {deleteMasterColour} from "./colour-master";
// Existing persisted operations include many heterogeneous entry shapes.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type Entry={ [key:string]:any };
export type State={
 primaryWorkflow?:import("./primary-workflow-model").ManagedWorkflow;
 discountV2?:import("./discount-v2").DiscountConfig;
 dispatchPlans?:import("./dispatch-plans").DispatchPlan[];
 productionSuggestions?:import("./production-demand").ProductionSuggestion[];
 primaryDiscounts?:import("./primary-discounts").PrimaryDiscountSettings;
 discountArchive?:{version:1;archivedAt:string;settings:import("./primary-discounts").PrimaryDiscountSettings};
 lastSalesOrderSerial?:number;
 colourMappingImport?:import("./colour-import").ColourMappingImport;
 weightMappingImport?:import("./weight-import").WeightMappingImport;
 rackMappingImport?:import("./rack-import").RackMappingImport;
 catalogueShadeMasterVersion?:number;
 products:Entry[];colors:string[];racks:string[];loose:Entry[];stock:Entry[];orders:Entry[];logs:Entry[];dispatch:Entry[];
 materials?:Material[];materialPlan?:Record<string,number>;packingContractor?:PackingContractor;
 components?:Component[];componentStock?:ComponentQty[];productionPlans?:ProductionPlan[];
 manufacturing?:Manufacturing;mouldRepairs?:MouldRepair[];stockTakes?:StockTake[];
 attendanceEmployees?:Employee[];attendanceRecords?:Attendance[];
};
export const MIXED = "Mixed Color";
export const initial=():State=>({products:structuredClone(products),colors:[...colors],racks:["A-01","A-02","A-03","B-01","B-02","B-03","C-01","C-02"],loose:[],stock:[],orders:[],logs:[],dispatch:[],materials:[],materialPlan:{}});
// Adapt existing persisted state without dropping stock or duplicating balances.
export function normalize(s:State):State{
 s.dispatchPlans??=[];s.stockTakes??=[];s.attendanceEmployees??=[];s.attendanceRecords??=[];s.manufacturing??=emptyManufacturing();s.mouldRepairs??=[];s.materials??=[];s.materialPlan??={};s.components??=[];s.componentStock??=[];s.productionPlans??=[];
 const canonical=(c:string)=>c==="Mixed"?MIXED:c;
 s.colors=[...new Set([...s.colors.map(canonical),MIXED])];
 // Register shades once without relabelling existing inventory or enabling unconfirmed SKUs.
 if(!s.catalogueShadeMasterVersion){
  for(const shade of catalogueShades)if(!s.colors.some(c=>normaliseShade(c)===normaliseShade(shade)))s.colors.push(shade);
  s.catalogueShadeMasterVersion=1;
 }
 for(const p of s.products){
  p.colors=[...new Set([...p.colors.map(canonical),...(p.colorApplicabilityConfirmed?[]:[MIXED])])];
  const levels=new Map<string,number>();
  for(const [color,value] of Object.entries(p.minByColorBdl??p.minByColor??{})){
   const c=canonical(color),n=p.minByColorBdl===undefined?legacyMinimumBdl(value,p.pack):Number(value);
   if(p.colors.includes(c)&&Number.isSafeInteger(n)&&n>0)levels.set(c,Math.max(levels.get(c)||0,n));
  }
  p.minByColorBdl=Object.fromEntries(levels);
  p.minByColor=Object.fromEntries([...levels].map(([c,n])=>[c,n*p.pack]));
  p.minBdl=overallMinimumBdl(p);p.min=p.minBdl*p.pack;
  if(p.dealerRate===undefined&&dealerRates[p.code]!==undefined)p.dealerRate=dealerRates[p.code];
 }
 for(const e of [...s.loose,...s.stock,...s.orders,...s.logs,...s.dispatch])if(e.color)e.color=canonical(e.color);
 for(const key of ["loose","stock"] as const){
  const rows:Entry[]=[];
  for(const e of s[key]){
   const existing=rows.find(x=>x.code===e.code&&x.color===e.color&&(key==="loose"||x.rack===e.rack));
   if(existing)existing.pcs+=e.pcs;else rows.push(e);
  }s[key]=rows;
 }
 return s;
}
export function apply(s:State,a:Entry){
 normalize(s);
 const ensure=(ok:unknown,msg:string)=>{if(!ok)throw new Error(msg)};
 const str=(x:unknown)=>String(x??"").trim();
 const positive=(x:unknown)=>{const n=Number(x);ensure(Number.isSafeInteger(n)&&n>0,"Quantity must be a positive whole number");return n};
 const id=()=>crypto.randomUUID();
 const date=str(a.date)||new Date().toISOString().slice(0,10);
 const log=(type:string,extra:Entry)=>s.logs.unshift({id:id(),date,type,...extra});
 const p=s.products.find(p=>p.code===a.code);
 const color=str(a.color)==="Mixed"?MIXED:str(a.color), rack=str(a.rack);
 const validate=(allowExisting=false)=>{ensure(p,"Select valid product");ensure(p!.colors.includes(color)||allowExisting,"Select applicable product colour");};
 const balance=(arr:Entry[],key:Entry,delta:number)=>{const r=arr.find(v=>Object.keys(key).every(k=>v[k]===key[k]));const n=(r?.pcs||0)+delta;ensure(n>=0,"Insufficient stock");if(r)r.pcs=n;else arr.push({...key,pcs:n});};
 const qty=()=>{const q=positive(a.qty);return a.unit==="BDL"?q*p!.pack:q};
 const rk=(r:string)=>ensure(s.racks.includes(r),"Select valid rack");
 switch(a.type){
 case "stockTakeStart":case "stockTakeAdd":case "stockTakeSync":case "stockTakeSave":case "stockTakeFinish":case "stockTakeRemove":{stockTakeActions(s,a);break;}
 case "attendanceEmployee":case "attendanceSave":{attendanceActions(s,a);break;}
 case "product": {
  const code=str(a.code).toUpperCase(),name=str(a.name),category=str(a.category),pack=positive(a.pack),minBdl=a.minBdl!==undefined?Number(a.minBdl||0):legacyMinimumBdl(a.min,pack),min=minBdl*pack;
  const enteredWeight=Object.hasOwn(a,"stdWeightG")?optionalDecimal(a.stdWeightG,"Standard weight (g/PCS)"):undefined;
  const dealerRate=a.dealerRate===""||a.dealerRate==null?undefined:Number(a.dealerRate);
  ensure(dealerRate===undefined||(Number.isFinite(dealerRate)&&dealerRate>0&&dealerRate<=10000000&&Math.abs(dealerRate*100-Math.round(dealerRate*100))<1e-6),"Enter a valid dealer rate (GST inclusive)");
  const old=s.products.find(x=>x.code===code);
  ensure(!Object.hasOwn(a,"photoId")||a.photoId===null||(typeof a.photoId==="string"&&/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(a.photoId)),"Upload a valid product photo.");
  ensure(a.editing===true?!!old:!old,a.editing===true?"Product no longer exists. Reload the product list.":"Product code already exists. Use Edit to change it.");
  ensure(code.length<=60&&name.length<=150&&category.length<=100,"Product code, name or category is too long.");
  const confirmed=old?.colorApplicabilityConfirmed===true||a.colorApplicabilityConfirmed===true;
  const c=[...new Set<string>([...(Array.isArray(a.colors)?a.colors.map(str).map((c:string)=>c==="Mixed"?MIXED:c):[]),...(confirmed?[]:[MIXED])])];
  ensure(code&&name&&category&&c.length&&c.every(x=>s.colors.includes(x))&&Number.isSafeInteger(minBdl)&&minBdl>=0&&Number.isSafeInteger(min)&&min>=0,"Product details invalid");
  // Retired discount rules remain in the archive and cannot block current product edits.
  if(old){if(activePlans(s,code).length)ensure(old.pack===pack&&old.colors.every((x:string)=>c.includes(x)),"Complete or cancel active production plans before changing pack size or removing colours");if(old.assemblyBom?.length)validateBom(s,{...old,colors:c},old.assemblyBom);if(old.innerStandard)validateInnerStandard(pack,c,old.innerStandard);const used=[...s.stock,...s.loose,...s.orders].filter(x=>x.code===code);ensure(used.every(x=>!old.colors.includes(x.color)||c.includes(x.color)),"Cannot remove a colour with stock/order history");Object.assign(old,{name,category,pack,min,minBdl,colors:c,minByColorBdl:Object.fromEntries(Object.entries(old.minByColorBdl||{}).filter(([color])=>c.includes(color))),minByColor:Object.fromEntries(Object.entries(old.minByColorBdl||{}).filter(([color])=>c.includes(color)).map(([color,n])=>[color,Number(n)*pack])),verified:true,...(confirmed?{colorApplicabilityConfirmed:true}:{}),...(dealerRate!==undefined?{dealerRate}:{})})}else s.products.push({code,name,category,pack,min,minBdl,minByColorBdl:{},minByColor:{},colors:c,verified:true,...(confirmed?{colorApplicabilityConfirmed:true}:{}),...(dealerRate!==undefined?{dealerRate}:{})});
  if(Object.hasOwn(a,"stdWeightG")){const weight=enteredWeight;const product=s.products.find(x=>x.code===code)!;if(weight===undefined)delete product.stdWeightG;else product.stdWeightG=weight;}
  if(Object.hasOwn(a,"photoId"))s.products.find(x=>x.code===code)!.photoId=a.photoId;
  break;
 }
 case "manufacturingMaster":{saveManufacturing(s,a);break;}
 case "mouldRepairStart":case "mouldRepairFinish":{mouldRepairAction(s,a);break;}
 case "component":{
  const component=validateComponent(s,a.component||{}),old=s.components!.find(x=>x.code===component.code);
  if(old){ensure(a.editing===true,"Component code already exists.");ensure(old.colors.every(c=>component.colors.includes(c)),"Existing component colours cannot be removed.");Object.assign(old,component)}else s.components!.push(component);break;
 }
 case "assemblyBom":{
  ensure(p,"Select product");ensure(!activePlans(s,p!.code).length,"Complete or cancel active plans before editing assembly standard.");p!.assemblyBom=validateBom(s,p!,a.lines);break;
 }
 case "componentEntry":{
  const r=recordComponent(s,a);log("Component "+r.kind,{code:r.code,color:r.color,pcs:r.pcs,team:str(a.operator),machine:str(a.machine),component:true});break;
 }
 case "productionPlan":{
  const v=buildPlan(s,a),old=s.productionPlans!.find(p=>p.id===a.planId),links=productionLinks(s,a,v,old);if(a.planId){ensure(old?.status==="Draft","Only draft plans can be edited.");Object.assign(old!,v,links)}else s.productionPlans!.unshift({...v,...links,id:id(),status:"Draft",reserved:[]});break;
 }
 case "packingRevision":{savePackingRevision(s,a);const plan=s.productionPlans?.find(p=>p.id===a.planId);if(plan)plan.autoPackingPending={};break;}
 case "releaseProductionPlan":{releasePlan(s,a.planId);break;}
 case "cancelProductionPlan":{cancelPlan(s,a.planId);break;}
 case "assemblyComplete":{
  ensure(str(a.operator),"Assembly operator required");const r=completeAssembly(s,a);balance(s.loose,{code:r.plan.code,color:r.color},r.pcs);syncExtraProductionPacking(s,r.plan);log("Assembly Complete",{code:r.plan.code,color:r.color,pcs:r.pcs,team:str(a.operator),planId:r.plan.id,partsUsed:r.used});break;
 }
 case "productWeights":{
  ensure(Array.isArray(a.weights)&&a.weights.length>0&&a.weights.length<=s.products.length,"Select product weights to update");
  const seen=new Set<string>();const updates=a.weights.map((r:Entry)=>{const product=s.products.find(p=>p.code===r.code);ensure(product&&!seen.has(r.code),"Unknown or duplicate product code");seen.add(r.code);return {product:product!,weight:optionalDecimal(r.stdWeightG,"Standard weight (g/PCS)")};});
  for(const {product,weight} of updates){if(weight===undefined)delete product.stdWeightG;else product.stdWeightG=weight;}break;
 }
 case "packingContractor":{
  const name=str(a.name);ensure(name.length>0&&name.length<=100,"Enter contractor name");s.packingContractor={name,ratePerKg:optionalDecimal(a.ratePerKg,"Contract rate (₹/kg)",100000,2)};break;
 }
 case "material": {
  const m=validateMaterial(a.material||{}),old=s.materials!.find(x=>x.code===m.code);
  ensure(!old||a.editing===true,"Material code already exists. Edit the existing material.");
  if(old){if(old.type!==m.type)ensure(!s.products.some(p=>(p.materialLines||[]).some((l:Entry)=>l.materialCode===m.code)),"Cannot change type of material assigned to products.");Object.assign(old,m)}else s.materials!.push(m);
  break;
 }
 case "materialLines": {
  ensure(p,"Select valid product");p!.materialLines=validateMaterialLines(p!,s.materials!,a.lines);break;
 }
 case "materialPlan": {
  ensure(a.plan&&typeof a.plan==="object"&&!Array.isArray(a.plan),"Invalid plan.");
  const plan:Record<string,number>={};for(const [code,raw] of Object.entries(a.plan)){const q=Number(raw);ensure(s.products.some(p=>p.code===code)&&Number.isSafeInteger(q)&&q>=0&&q<=10000000,"Plan must be valid whole BDL quantities.");if(q>0)plan[code]=q;}s.materialPlan=plan;break;
 }
 case "innerStandard":{
  ensure(p,"Select valid product");
  if(a.enabled===false){ensure(!(p!.materialLines||[]).some((l:Entry)=>l.stage==="inner"),"Remove inner packing material assignment before disabling inner packing standard.");delete p!.innerStandard;break;}
  p!.innerStandard=validateInnerStandard(p!.pack,p!.colors,a.standard);break;
 }
 case "minimums":{
  ensure(p,"Select valid product");
  ensure(Array.isArray(a.levels)&&a.levels.length===p!.colors.length,"Enter minimum stock for every configured colour");
  const seen=new Set<string>(),levels:[string,number][]=[];
  for(const level of a.levels){
   const c=str(level.color),q=Number(level.qty),unit=str(level.unit);
   ensure(p!.colors.includes(c)&&!seen.has(c),"Invalid or duplicate colour");seen.add(c);
   ensure(unit==="BDL"&&Number.isSafeInteger(q)&&q>=0,"Minimum stock must be a whole number in BDL (0 = not set)");
   const pcs=q*p!.pack;
   ensure(Number.isSafeInteger(pcs)&&pcs>=0,"Minimum stock quantity too large");
   if(q>0)levels.push([c,q]);
  }
  p!.minByColorBdl=Object.fromEntries(levels);
  p!.minByColor=Object.fromEntries(levels.map(([c,n])=>[c,n*p!.pack]));
  break;
 }
 case "deleteColor":{deleteMasterColour(s,str(a.color));break;}
 case "rack":case "color":{const name=str(a.name),old=str(a.old);ensure(name.length>0&&name.length<60,"Enter name");ensure(a.type!=="color"||old!==MIXED||name===MIXED,"Mixed Color cannot be renamed");ensure(a.type!=="color"||name!=="Mixed","Use Mixed Color");if(a.type==="color"&&old&&name!==old)ensure(!s.components!.some(c=>c.colors.includes(old))&&!s.productionPlans!.some(p=>["Draft","Released"].includes(p.status)&&p.rows.some(r=>r.color===old)),"Colour is in an assembly component or active production plan.");const arr=a.type==="rack"?s.racks:s.colors;ensure(!arr.includes(name)||name===old,"Already exists");if(old){ensure(arr.includes(old),"Master record not found");arr[arr.indexOf(old)]=name;if(a.type==="rack"){s.stock.forEach(x=>{if(x.rack===old)x.rack=name});for(const r of s.manufacturing!.racks)if(r.rack===old){r.rack=name;r.id=name}for(const l of s.manufacturing!.locations)if(l.rack===old)l.rack=name}else{for(const p of s.products){p.colors=p.colors.map((c:string)=>c===old?name:c);p.minByColor=Object.fromEntries(Object.entries(p.minByColor||{}).map(([c,n])=>[c===old?name:c,n]));p.minByColorBdl=Object.fromEntries(Object.entries(p.minByColorBdl||{}).map(([c,n])=>[c===old?name:c,n]));if(p.innerStandard?.mix)p.innerStandard.mix=Object.fromEntries(Object.entries(p.innerStandard.mix).map(([c,n])=>[c===old?name:c,n]));}for(const l of s.manufacturing!.locations)if(l.color===old){l.color=name;l.id=JSON.stringify([l.sku,name])}for(const x of [...s.stock,...s.loose,...s.orders])if(x.color===old)x.color=name}}else arr.push(name);break;}
 case "production":{validate();ensure(typeof a.qty==="number"||typeof a.qty==="string"&&/^\d+$/.test(a.qty.trim()),"Enter a whole PCS production quantity.");const pcs=positive(a.qty);ensure(pcs<=100000000,"Actual production quantity too large");const metrics=productionMetrics(s,a,p!,pcs);ensure(str(a.operator)&&metrics.machine,"Operator and machine required");const planned=planProduction(s,a,p!,color,pcs);if(planned.ready){balance(s.loose,{code:a.code,color},pcs);if(planned.plan)syncExtraProductionPacking(s,planned.plan)}log("Production",{code:a.code,color,pcs,team:str(a.operator),...metrics,...(planned.plan?{planId:planned.plan.id,awaitingAssembly:!planned.ready}:{})});break;}
 case "packing":{validate(a.mixMode!=="combine"&&s.loose.some(x=>x.code===a.code&&x.color===color&&x.pcs>0)||color!==MIXED&&s.loose.some(x=>x.code===a.code&&x.color===color&&x.pcs>0));rk(rack);const pcs=qty();const materialsUsed=packingMaterialUsage(p!,pcs,s.materials!,a.materialActual??{});const contractor=a.contractorPacking===true||!str(a.team)?contractorSnapshot(s,p!):undefined;let mix:Entry[]|undefined;const std=innerStandard(p as InnerPackingProduct|undefined);ensure(!p!.innerStandard||std,"Review inner packing standard: saved recipe includes unavailable colour or invalid packing.");let batchStd=std;const adjusted=a.adjustInnerMix===true;const adjustmentReason=str(a.adjustmentReason);
 if(adjusted){ensure(std&&color===MIXED&&a.mixMode==="combine","Temporary ratio applies only to mixed inner packing.");batchStd=batchInnerStandard(p as InnerPackingProduct|undefined,a.batchMix);ensure(batchStd,"Temporary colour breakup must have two or more colours and equal fixed PCS per Inner.");ensure(adjustmentReason.length>0&&adjustmentReason.length<=250,"Enter a reason for changing the mixing ratio.");}
 if(std){ensure(a.unit==="BDL","Inner packing items must be packed in complete master BDL.");if(color===MIXED&&a.mixMode!=="combine")ensure(a.confirmInnerMix===true,"Confirm already mixed stock follows the fixed inner standard.");}
 if(color===MIXED&&a.mixMode==="combine"){
  ensure(a.unit==="BDL","Mixed bundles must be packed in BDL");
  const entries=Object.entries(a.mix||{}).filter(([,v])=>Number(v)>0);
  mix=batchStd?fixedMix(batchStd,positive(a.qty)):entries.map(([c,v])=>({color:c,pcs:positive(v)}));
  if(std&&a.mix&&Object.keys(a.mix).length)ensure(entries.length===mix.length&&mix.every(r=>Number(a.mix[r.color])===r.pcs),"Mixed colour must follow the fixed inner packing standard.");
  ensure(mix.length>=2&&mix.every(x=>x.color!==MIXED&&p!.colors.includes(x.color)),"Select at least two individual colours");
  ensure(mix.reduce((n,x)=>n+x.pcs,0)===pcs,"Mixed colour total must equal BDL × standard pack");
  if(!std)ensure(mix.every(r=>r.pcs%positive(a.qty)===0),"Direct master mixing requires whole colour PCS per BDL.");
  for(const row of mix)ensure((s.loose.find(x=>x.code===a.code&&x.color===row.color)?.pcs||0)>=row.pcs,"Insufficient "+row.color+" loose stock");
  validateLinkedPacking(s,a,p!,color,pcs,mix);
  for(const row of mix)balance(s.loose,{code:a.code,color:row.color},-row.pcs);
 }else {validateLinkedPacking(s,a,p!,color,pcs);balance(s.loose,{code:a.code,color},-pcs);}
 balance(s.stock,{code:a.code,color,rack},pcs);log("Packing",{...(a.productionPackingPlanId?{productionPackingPlanId:a.productionPackingPlanId,packingRevisionId:a.packingRevisionId}:{}),code:a.code,color,rack,pcs,unit:a.unit==="BDL"?"BDL":"PCS",packedAt:p!.pack,team:contractor?.contractorName||str(a.team),...(contractor?{contractorPacking:contractor}:{}),...(mix?{mix}:{}),...(materialsUsed.length?{materialUsage:materialsUsed}:{}),...(std?{innerPacking:{pcsPerInner:std.pcsPerInner,innersPerBdl:std.innersPerBdl,totalInners:positive(a.qty)*std.innersPerBdl,standardMix:std.mix,...(adjusted?{batchMix:batchStd!.mix,adjustmentReason}:{}),source:color===MIXED?(a.mixMode==="combine"?(adjusted?"temporary recipe":"fixed recipe"):"already mixed"):"single colour"}}:{})});break;}
 case "opening":{validate();rk(rack);const pcs=qty();balance(s.stock,{code:a.code,color,rack},pcs);log("Opening stock",{code:a.code,color,rack,pcs,team:str(a.team)});break;}
 case "transfer":{validate(s.stock.some(x=>x.code===a.code&&x.color===color&&x.rack===rack&&x.pcs>0));rk(rack);rk(a.to);ensure(rack!==a.to,"Choose different racks");const pcs=qty();balance(s.stock,{code:a.code,color,rack},-pcs);balance(s.stock,{code:a.code,color,rack:a.to},pcs);log("Rack transfer",{code:a.code,color,rack,to:a.to,pcs});break;}
 case "orderBatch":{
  ensure(str(a.party),"Enter distributor / party");
  ensure(Array.isArray(a.lines)&&a.lines.length>=1&&a.lines.length<=100,"Add 1–100 order items");
  const working=structuredClone(s),orderId=id(),keys=new Set<string>();
  const ref=str(a.ref)||allocateSalesOrderRef(working);
  ensure(!s.orders.some(x=>x.ref===ref&&x.party===str(a.party)),"Order number already exists for this party");
  for(const line of a.lines){
   const key=JSON.stringify([line.code,line.color]);ensure(!keys.has(key),"Duplicate product and colour. Combine the quantities.");keys.add(key);
   apply(working,{type:"order",unit:"BDL",date,party:a.party,ref,contact:a.contact,city:a.city,address:a.address,gstin:a.gstin,remarks:a.remarks,code:line.code,color:line.color,qty:line.qty,orderId});
  }
  Object.assign(s,working);break;
 }
 case "order":{validate();ensure(str(a.party),"Enter distributor / party");ensure(a.unit==="BDL","Sales orders must be in BDL only");const pcs=qty();ensure(p!.dealerRate>0,"Set the dealer rate in Product Master before ordering");const pricing=priceLine(p!.dealerRate,pcs);const ref=str(a.ref)||allocateSalesOrderRef(s);s.orders.unshift({id:id(),ref,date,party:str(a.party),code:a.code,color,pcs,packedAt:p!.pack,remaining:pcs,...(a.orderId?{orderId:a.orderId}:{}),...pricing,contact:str(a.contact),city:str(a.city),...(typeof a.address==="string"?{address:str(a.address)}:{}),...(typeof a.gstin==="string"?{gstin:str(a.gstin)}:{}),remarks:str(a.remarks)});log("Sales order",{code:a.code,color,pcs,team:str(a.party),ref,...(a.orderId?{orderId:a.orderId}:{})});break;}
 case "saveDispatchPlan":case "submitDispatchPlan":case "approveDispatchPlan":case "rejectDispatchPlan":case "cancelDispatchPlan":case "executeDispatchPlan":{dispatchPlanAction(s,a);break;}
 case "dispatchBatch":{
  ensure(Array.isArray(a.lines)&&a.lines.length>=1&&a.lines.length<=100,"Select dispatch quantities");
  ensure(!s.orders.some(o=>orderKey(o)===a.orderKey&&o.workflowVersion===1),"This Primary Sales order requires invoice-verified dispatch from its managed workspace.");
  ensure(!s.orders.some(o=>orderKey(o)===a.orderKey&&o.pricingVersion===DISCOUNT_ENGINE_VERSION),"New-engine orders must use the approved Dispatch Plan for freight.");
  const working=structuredClone(s),seen=new Set<string>(),dispatchId=id();let count=0;
  for(const line of a.lines){
   const q=Number(line.qty);ensure(Number.isSafeInteger(q)&&q>=0,"Invalid dispatch quantity");if(!q)continue;
   ensure(!seen.has(line.order),"Duplicate dispatch line");seen.add(line.order);
   const o=working.orders.find(x=>x.id===line.order);
   ensure(o&&orderKey(o)===a.orderKey,"Dispatch line does not belong to selected order");
   ensure(line.unit==="BDL"||line.unit==="PCS","Choose BDL or PCS");
   apply(working,{type:"dispatch",date,order:line.order,qty:q,unit:line.unit,rack:line.rack,invoice:a.invoice,vehicle:a.vehicle,dispatchId});count++;
  }
  ensure(count>0,"Enter quantity for at least one item");Object.assign(s,working);break;
 }
 case "dispatch":{const o=s.orders.find(o=>o.id===a.order);ensure(o&&o.remaining>0,"Choose pending order");ensure(o?.workflowVersion!==1,"Managed Primary Sales orders require invoice-verified dispatch.");ensure(o?.pricingVersion!==DISCOUNT_ENGINE_VERSION,"New-engine orders must use the approved Dispatch Plan.");const p=s.products.find(p=>p.code===o!.code)!;rk(rack);const pcs=positive(a.qty)*(a.unit==="BDL"?p.pack:1);ensure(pcs<=o!.remaining,"Quantity exceeds pending order");balance(s.stock,{code:o!.code,color:o!.color,rack},-pcs);o!.remaining-=pcs;const deliveryNote=str(a.invoice)||"DN-"+(a.dispatchId||id()).replace(/-/g,"").slice(0,12).toUpperCase();const entry={id:id(),date,ref:o!.ref,party:o!.party,deliveryNote,orderLineId:o!.id,orderKey:orderKey(o!),...(a.dispatchId?{dispatchId:a.dispatchId}:{}),code:o!.code,color:o!.color,rack,pcs,pack:p.pack,invoice:str(a.invoice),vehicle:str(a.vehicle)};s.dispatch.unshift(entry);log("Dispatch",entry);break;}
 default:throw new Error("Unknown action");
 }
 // Archived discount settings are immutable; master-colour changes never rewrite historical rules.
 return s;
}
