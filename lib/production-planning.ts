import {planMachine} from "./manufacturing";
import {mouldStatus} from "./mould-repairs";
import type {PackingRevision} from "./production-packing";
import type {Entry,State} from "./operations";
import {innerStandard,fixedMix} from "./inner-packing";
import type {InnerPackingProduct} from "./inner-packing";
export type Component={code:string,name:string,colors:string[]};
export type AssemblyLine={componentCode:string,qty:number,colorMode:"same"|"fixed",fixedColor?:string};
export type ComponentQty={code:string,color:string,pcs:number};
export type PlanRow={color:string,singleBdl:number,mixedPcs:number,target:number,produced:number,assembled:number};
export type ProductionPlan={id:string,date:string,code:string,name:string,pack:number,mixedBdl:number,mix:Record<string,number>,rows:PlanRow[],bom:AssemblyLine[],requirements:ComponentQty[],reserved:ComponentQty[],status:"Draft"|"Released"|"Completed"|"Cancelled",remarks:string,mappingId?:string,machineId?:string,mouldId?:string,processStandard?:Entry,packingRevisions?:PackingRevision[],autoPackingPending?:Record<string,number>,sourceMode?:"shortage",sourceOrderKeys?:string[],sourceOrderRefs?:string[],sourceDispatchPlanIds?:string[]};
const str=(x:unknown)=>String(x??"").trim();
const whole=(x:unknown,max=100000000)=>{const n=Number(x);if(!Number.isSafeInteger(n)||n<0||n>max)throw Error("Enter valid whole quantities.");return n};
const key=(r:{code:string,color:string})=>JSON.stringify([r.code,r.color]);
export function componentName(s:State,code:string){return s.components?.find(c=>c.code===code)?.name||code}
export function componentAvailable(s:State,code:string,color:string){return s.componentStock?.find(r=>r.code===code&&r.color===color)?.pcs||0}
export function validateComponent(s:State,a:Entry):Component{
 const code=str(a.code).toUpperCase(),name=str(a.name),colors=Array.isArray(a.colors)?[...new Set<string>(a.colors.map(str))]:[];
 if(!/^[A-Z0-9][A-Z0-9_.-]{0,39}$/.test(code)||!name||name.length>100||!colors.length||colors.some(c=>c!=="Common"&&(!s.colors.includes(c)||c==="Mixed Color")))throw Error("Enter component code, name and valid colours.");
 return {code,name,colors};
}
export function validateBom(s:State,p:Entry,input:unknown):AssemblyLine[]{
 if(!Array.isArray(input)||input.length>50)throw Error("Enter up to 50 assembly components.");
 const seen=new Set<string>();
 return input.map(l=>{
  const c=s.components?.find(c=>c.code===l.componentCode),qty=whole(l.qty,10000),colorMode=l.colorMode,fixedColor=str(l.fixedColor);
  if(!c||qty<1||!["same","fixed"].includes(colorMode))throw Error("Select valid component and PCS per finished item.");
  if(colorMode==="same"&&p.colors.filter((x:string)=>x!=="Mixed Color").some((x:string)=>!c.colors.includes(x)))throw Error(c.code+" must support every individual body colour, or choose fixed colour.");
  if(colorMode==="fixed"&&!c.colors.includes(fixedColor))throw Error("Select component fixed colour.");
  const k=JSON.stringify([c.code,colorMode,colorMode==="fixed"?fixedColor:""]);if(seen.has(k))throw Error("Duplicate assembly component rule.");seen.add(k);
  return {componentCode:c.code,qty,colorMode,...(colorMode==="fixed"?{fixedColor}:{})};
 });
}
export function requirementsFor(bom:AssemblyLine[],rows:{color:string,target:number}[]){
 const result=new Map<string,ComponentQty>();
 for(const row of rows)for(const b of bom){const r={code:b.componentCode,color:b.colorMode==="same"?row.color:b.fixedColor!,pcs:row.target*b.qty};if(!Number.isSafeInteger(r.pcs)||r.pcs>1e12)throw Error("Component requirement too large.");const k=key(r),old=result.get(k);if(old)old.pcs+=r.pcs;else result.set(k,r);}
 return [...result.values()];
}
export function buildPlan(s:State,a:Entry):Omit<ProductionPlan,"id"|"status"|"reserved">{
 const p=s.products.find(p=>p.code===a.code);if(!p)throw Error("Select valid item.");
 const date=str(a.date);if(!/^\d{4}-\d{2}-\d{2}$/.test(date)||Number.isNaN(Date.parse(date)))throw Error("Select plan date.");
 const colors=p.colors.filter((c:string)=>c!=="Mixed Color"),mixedBdl=whole(a.mixedBdl||0,1000000),singles=a.singles||{},inputMix=a.mix||{};
 if(!singles||typeof singles!=="object"||Array.isArray(singles)||Object.keys(singles).some(c=>!colors.includes(c)))throw Error("Invalid single colour quantities.");
 const std=innerStandard(p as InnerPackingProduct);
 if(mixedBdl&&!p.colors.includes("Mixed Color"))throw Error("Mixed Color is not applicable to this item.");
 if(mixedBdl&&p.innerStandard&&!std)throw Error("Review the inner packing colour recipe before planning mixed bundles.");
 let mix:Record<string,number>={};
 if(mixedBdl){if(std)mix=Object.fromEntries(fixedMix(std,1).map(r=>[r.color,r.pcs]));else{
  if(typeof inputMix!=="object"||Array.isArray(inputMix)||Object.keys(inputMix).some(c=>!colors.includes(c)))throw Error("Select valid mixed colours.");
  mix=Object.fromEntries(Object.entries(inputMix).map(([c,v])=>[c,whole(v,p.pack)]).filter(([,v])=>Number(v)>0));
  if(Object.keys(mix).length<2||Object.values(mix).reduce((n,v)=>n+v,0)!==p.pack)throw Error("Mixed PCS/BDL must equal "+p.pack+" and include at least 2 colours.");
 }}
 const rows:PlanRow[]=colors.map((color:string)=>{const singleBdl=whole(singles[color]||0,1000000),mixedPcs=mixedBdl*(mix[color]||0),target=singleBdl*p.pack+mixedPcs;return {color,singleBdl,mixedPcs,target,produced:0,assembled:0}}).filter((r:PlanRow)=>r.target>0);
 if(!rows.length||rows.some(r=>!Number.isSafeInteger(r.target)||r.target>100000000))throw Error("Enter positive BDL targets within quantity limits.");
 const bom=validateBom(s,p,p.assemblyBom||[]),remarks=str(a.remarks);if(remarks.length>500)throw Error("Remarks too long.");
 return {date,code:p.code,name:p.name,pack:p.pack,mixedBdl,mix,rows,bom,requirements:requirementsFor(bom,rows),remarks,...planMachine(s,p,a.mappingId)};
}
export function activePlans(s:State,code:string){return (s.productionPlans||[]).filter(p=>p.code===code&&["Draft","Released"].includes(p.status))}
function stockChange(s:State,rows:ComponentQty[],sign:number){for(const r of rows){const old=s.componentStock!.find(x=>key(x)===key(r));if(old)old.pcs+=r.pcs*sign;else s.componentStock!.push({...r,pcs:r.pcs*sign})}}
export function planReadiness(s:State,p:Pick<ProductionPlan,"requirements"|"reserved"|"status">){return p.requirements.map(r=>{const available=componentAvailable(s,r.code,r.color),reserved=p.reserved.find(x=>key(x)===key(r))?.pcs||0;return {...r,available,reserved,short:p.status==="Draft"?Math.max(0,r.pcs-available):0}})}
function getPlan(s:State,id:unknown){const p=s.productionPlans!.find(p=>p.id===id);if(!p)throw Error("Production plan not found.");return p}
export function releasePlan(s:State,id:unknown){const p=getPlan(s,id);if(p.status!=="Draft")throw Error("Only draft plans can be released.");if(p.mouldId&&mouldStatus(s,p.mouldId)==="Repair")throw Error(p.mouldId+" is under repair. Return it to Active before releasing the plan.");const product=s.products.find(x=>x.code===p.code);if(!product||p.rows.some(r=>!product.colors.includes(r.color))||p.mixedBdl>0&&!product.colors.includes("Mixed Color"))throw Error("Review the draft: item colour applicability has changed.");const short=planReadiness(s,p).filter(r=>r.short);if(short.length)throw Error("Assembly items short: "+short.map(r=>r.code+" "+r.color+" "+r.short+" PCS").join(", "));stockChange(s,p.requirements,-1);p.reserved=structuredClone(p.requirements);p.status="Released";}
export function cancelPlan(s:State,id:unknown){const p=getPlan(s,id);if(!["Draft","Released"].includes(p.status))throw Error("Plan is not active.");if(p.rows.some(r=>r.produced>r.assembled))throw Error("Complete pending assembly before cancelling remaining plan.");stockChange(s,p.reserved,1);p.reserved=[];p.status="Cancelled";}
function done(p:ProductionPlan){if(p.rows.every(r=>r.produced>=r.target&&r.assembled>=r.produced))p.status="Completed"}
function queueExtraPacking(p:ProductionPlan,row:PlanRow,previous:number){const before=Math.floor(Math.max(0,previous-row.target)/p.pack),after=Math.floor(Math.max(0,row.assembled-row.target)/p.pack);if(after>before)(p.autoPackingPending??={})[row.color]=(p.autoPackingPending?.[row.color]||0)+after-before}
function reserveExtra(s:State,p:ProductionPlan,color:string,pcs:number){if(!p.bom.length)return;
 const extra=requirementsFor(p.bom,[{color,target:pcs}]),short=extra.filter(r=>componentAvailable(s,r.code,r.color)<r.pcs);
 if(short.length)throw Error("Assembly parts short for actual production: "+short.map(r=>r.code+" "+r.color+" "+(r.pcs-componentAvailable(s,r.code,r.color))+" PCS").join(", "));
 stockChange(s,extra,-1);
 for(const r of extra)for(const list of [p.requirements,p.reserved]){const old=list.find(x=>key(x)===key(r));if(old)old.pcs+=r.pcs;else list.push({...r})}
}
export function planProduction(s:State,a:Entry,product:Entry,color:string,pcs:number){
 if(!a.planId){
  const bom=validateBom(s,product,product.assemblyBom||[]);
  if(!bom.length)return {plan:undefined,ready:true};
  const p:ProductionPlan={id:crypto.randomUUID(),date:String(a.date||new Date().toISOString().slice(0,10)),code:product.code,name:product.name,pack:product.pack,mixedBdl:0,mix:{},rows:[{color,singleBdl:0,mixedPcs:0,target:0,produced:0,assembled:0}],bom,requirements:[],reserved:[],status:"Released",remarks:"Automatic assembly record for plan-free production",...(a.mappingId?{mappingId:String(a.mappingId)}:{})};
  reserveExtra(s,p,color,pcs);p.rows[0].produced=pcs;s.productionPlans!.unshift(p);return {plan:p,ready:false};
 }
 const p=getPlan(s,a.planId);if(!["Released","Completed"].includes(p.status)||p.code!==product.code)throw Error("Select a released or completed plan for this item.");
 if(p.pack!==product.pack||!product.colors.includes(color))throw Error("Review current product colour and packing before recording production.");
 if(!Number.isSafeInteger(pcs)||pcs<1||pcs>100000000||p.rows.some(r=>r.color===color&&r.produced+pcs>100000000))throw Error("Actual production quantity is too large.");
 const row=p.rows.find(r=>r.color===color),extra=Math.max(0,pcs-Math.max(0,(row?.target||0)-(row?.produced||0)));
 reserveExtra(s,p,color,extra);
 const target=row||{color,singleBdl:0,mixedPcs:0,target:0,produced:0,assembled:0};if(!row)p.rows.push(target);
 target.produced+=pcs;if(!p.bom.length){const previous=target.assembled;target.assembled+=pcs;queueExtraPacking(p,target,previous)}
 p.status="Released";done(p);return {plan:p,ready:!p.bom.length};
}
export function completeAssembly(s:State,a:Entry){
 const p=getPlan(s,a.planId),color=str(a.color),pcs=whole(a.qty);
 if(p.status!=="Released"||!p.bom.length||pcs<1)throw Error("Select released assembly plan and valid quantity.");
 const row=p.rows.find(r=>r.color===color);
 if(!row||pcs>row.produced-row.assembled)throw Error("Assembly quantity exceeds unassembled main body stock.");
 const use=requirementsFor(p.bom,[{color,target:pcs}]);if(use.some(r=>(p.reserved.find(x=>key(x)===key(r))?.pcs||0)<r.pcs))throw Error("Reserved parts insufficient.");
 for(const r of use)p.reserved.find(x=>key(x)===key(r))!.pcs-=r.pcs;
 const previous=row.assembled;row.assembled+=pcs;queueExtraPacking(p,row,previous);done(p);return {plan:p,color,pcs,used:use};
}
export function recordComponent(s:State,a:Entry){
 const c=s.components!.find(c=>c.code===a.code),color=str(a.color),pcs=whole(a.qty),kind=str(a.kind);
 if(!c||!c.colors.includes(color)||pcs<1||!["Production","Opening Stock"].includes(kind))throw Error("Select component, colour, quantity and entry type.");
 if(kind==="Production"&&(!str(a.operator)||!str(a.machine)))throw Error("Enter component operator and machine.");
 stockChange(s,[{code:c.code,color,pcs}],1);return {code:c.code,color,pcs,kind};
}
