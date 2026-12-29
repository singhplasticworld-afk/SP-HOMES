import {readParameters,captureRun} from "./process-parameters";
import type {Entry,State} from "./operations";
import type {ProductionPlan} from "./production-planning";
import {optionalDecimal} from "./contractor-packing";
import {planPackingStatus} from "./production-packing";
import {mouldStatus} from "./mould-repairs";
export type Manufacturing={machines:Entry[],moulds:Entry[],items:Entry[],mappings:Entry[],itemMoulds?:Entry[],mouldMachines?:Entry[],racks:Entry[],locations:Entry[],standards:Entry[]};
export const emptyManufacturing=():Manufacturing=>({machines:[],moulds:[],items:[],mappings:[],itemMoulds:[],mouldMachines:[],racks:[],locations:[],standards:[]});
export const manufacturing=(s:State)=>s.manufacturing||emptyManufacturing();
const str=(v:unknown)=>String(v??"").trim();
const required=(v:unknown,label:string)=>{const t=str(v);if(!t||t.length>100)throw Error("Enter "+label);return t};
const number=(v:unknown,label:string,required=false,whole=false)=>{if(v===""||v==null){if(required)throw Error("Enter "+label);return undefined}const n=Number(v);if(!Number.isFinite(n)||n<0||(required&&n<=0)||(whole&&!Number.isSafeInteger(n))||n>1e9)throw Error("Invalid "+label);return n};
const dimensions=(r:Entry,keys:string[])=>Object.fromEntries(keys.map(k=>[k,number(r[k],k)]));
const fields=(r:Entry,keys:string[])=>Object.fromEntries(keys.map(k=>[k,str(r[k]).slice(0,300)]));
export const machineFields=["platenL","platenW","tieL","tieW","screwMm","shotG","minMouldMm","maxMouldMm","hourlyCost"];
export const mouldFields=["length","width","height","weightKg","cavities"];
export const itemFields=["productL","productW","productH","bundleL","bundleW","bundleH","grossBundleKg"];
export const rackFields=["length","width","height","maxKg"];
export const processFields=["cycleSec","cavities","runnerG","productG","coolingSec","holdingSec"];
export const processNotes=["material","injectionPressure","injectionSpeed","holdingPressure","barrelZones","otherSettings","remarks"];
const idFor=(...parts:string[])=>JSON.stringify(parts);
export function legacyMoulds(s:State,sku:string){return [...new Set(manufacturing(s).mappings.filter(x=>x.sku===sku&&x.approved).map(x=>x.mouldId))]}
export function mouldForSku(s:State,sku:string){return manufacturing(s).itemMoulds?.find(x=>x.sku===sku)?.mouldId||((ids:string[])=>ids.length===1?ids[0]:"")(legacyMoulds(s,sku))}
export function machinesForMould(s:State,mouldId:string){const m=manufacturing(s),saved=m.mouldMachines?.find(x=>x.mouldId===mouldId);return saved?{machineIds:saved.machineIds as string[],preferredMachineId:saved.preferredMachineId as string||""}:{machineIds:[...new Set(m.mappings.filter(x=>x.mouldId===mouldId&&x.approved).map(x=>x.machineId))],preferredMachineId:m.mappings.find(x=>x.mouldId===mouldId&&x.approved&&x.preferred)?.machineId||""}}
export function saveManufacturing(s:State,a:Entry){
 const m=s.manufacturing??=emptyManufacturing(),r=a.record||{},kind=a.kind as keyof Manufacturing;let v:Entry;
 const sku=()=>{const p=s.products.find(p=>p.code===r.sku);if(!p)throw Error("Select item code.");return p};
 const mapping=()=>{const x=m.mappings.find(x=>x.id===r.mappingId);if(!x)throw Error("Select approved machine/mould mapping.");return x};
 switch(kind){
 case "machines":{const id=required(r.id,"machine ID").toUpperCase();v={id,name:required(r.name,"machine name"),tonnage:number(r.tonnage,"tonnage",true),...dimensions(r,machineFields),...fields(r,["make","model","notes"])};if(v.minMouldMm&&v.maxMouldMm&&v.minMouldMm>v.maxMouldMm)throw Error("Mould height range invalid.");break;}
 case "moulds":{const id=required(r.id,"mould ID").toUpperCase();v={id,name:required(r.name,"mould name"),...dimensions(r,mouldFields),...fields(r,["notes"]),status:mouldStatus(s,id)};if(v.cavities!==undefined&&(!Number.isSafeInteger(v.cavities)||v.cavities<1))throw Error("Cavities must be a positive whole number.");break;}
 case "items":{const p=sku();v={id:p.code,sku:p.code,...dimensions(r,itemFields)};if(Object.hasOwn(r,"stdWeightG")){const weight=optionalDecimal(r.stdWeightG,"Standard item weight (g/PCS)");if(weight===undefined)delete p.stdWeightG;else p.stdWeightG=weight;}break;}
 case "racks":{if(!s.racks.includes(r.rack))throw Error("Select an existing rack.");v={id:r.rack,rack:r.rack,...dimensions(r,rackFields),...fields(r,["godown","notes"])};break;}
 case "locations":{const p=sku();if(!p.colors.includes(r.color)||!s.racks.includes(r.rack))throw Error("Select valid colour and rack.");v={id:idFor(p.code,r.color),sku:p.code,color:r.color,rack:r.rack};break;}
 case "itemMoulds":{const p=sku(),mouldId=str(r.mouldId);if(!m.moulds.some(x=>x.id===mouldId))throw Error("Select an existing mould.");const previous=mouldForSku(s,p.code);if(previous&&previous!==mouldId&&r.replace!==true)throw Error("Confirm replacement of the existing item mould.");v={id:p.code,sku:p.code,mouldId};break;}
 case "mouldMachines":{const mouldId=str(r.mouldId);if(!m.moulds.some(x=>x.id===mouldId))throw Error("Select an existing mould.");if(!Array.isArray(r.machineIds)||r.approved!==true)throw Error("Select machines and confirm technical approval.");const ids=r.machineIds;if(ids.length>m.machines.length||new Set(ids).size!==ids.length||ids.some((x:unknown)=>typeof x!=="string"||!m.machines.some(machine=>machine.id===x)))throw Error("Select valid, unique machines.");const preferredMachineId=str(r.preferredMachineId);if(preferredMachineId&&!ids.includes(preferredMachineId))throw Error("Preferred machine must be in the approved list.");v={id:mouldId,mouldId,machineIds:ids,preferredMachineId};break;}
 case "mappings":{const p=sku(),mouldId=str(r.mouldId),machineId=str(r.machineId);if(!m.machines.some(x=>x.id===machineId)||!m.moulds.some(x=>x.id===mouldId)||r.approved!==true)throw Error("Select machine and mould and confirm technical approval.");const existing=mouldForSku(s,p.code);if(existing&&existing!==mouldId)throw Error("Item already has a mould. Use Item → Mould to change it.");v={id:idFor(p.code,machineId,mouldId),sku:p.code,machineId,mouldId,preferred:r.preferred===true,approved:true,notes:str(r.notes).slice(0,300)};if(v.preferred)for(const x of m.mappings)if(x.sku===p.code)x.preferred=false;m.itemMoulds??=[];if(!m.itemMoulds.some(x=>x.sku===p.code))m.itemMoulds.push({id:p.code,sku:p.code,mouldId});const current=m.mouldMachines?.find(x=>x.mouldId===mouldId);const choices=machinesForMould(s,mouldId);if(!choices.machineIds.includes(machineId))choices.machineIds.push(machineId);if(v.preferred)choices.preferredMachineId=machineId;if(current)Object.assign(current,choices);else(m.mouldMachines??=[]).push({id:mouldId,mouldId,...choices});break;}
 case "standards":{const x=mapping();v={id:x.id,mappingId:x.id,...dimensions(r,processFields),...fields(r,processNotes)};v.cycleSec=number(r.cycleSec,"cycle seconds",true);v.cavities=number(r.cavities,"cavities",true,true);const old=m.standards.find(t=>t.id===x.id);v.parameters=readParameters(r.parameters??old?.parameters);v.referenceSource=str(r.referenceSource??old?.referenceSource).slice(0,150);if(v.parameters.coolingSec!==undefined)v.coolingSec=v.parameters.coolingSec;if(v.parameters.holdingSec!==undefined)v.holdingSec=v.parameters.holdingSec;v.version=(Number(old?.version)||0)+1;v.updatedAt=new Date().toISOString();break;}
 default:throw Error("Unknown master.");
 }
 const records=m[kind]??(m[kind]=[]),old=records.find(x=>x.id===v.id);if(old)Object.assign(old,v);else records.push(v);
}
export function approvedMappings(s:State,code:string){const m=manufacturing(s),mouldId=mouldForSku(s,code);if(!mouldId||mouldStatus(s,mouldId)==="Repair")return [];const setting=machinesForMould(s,mouldId);return setting.machineIds.filter(id=>m.machines.some(x=>x.id===id)).map(machineId=>{const old=m.mappings.find(x=>x.sku===code&&x.machineId===machineId&&x.mouldId===mouldId&&x.approved);return {id:old?.id||idFor(code,machineId,mouldId),sku:code,machineId,mouldId,preferred:machineId===setting.preferredMachineId,approved:true}}).sort((a,b)=>Number(b.preferred)-Number(a.preferred))}
export function mappingLabel(s:State,id?:string){if(!id)return "Not assigned";const m=manufacturing(s),x=m.mappings.find(x=>x.id===id)||s.products.flatMap(p=>approvedMappings(s,p.code)).find(x=>x.id===id)||s.productionPlans?.find(p=>p.mappingId===id&&p.machineId&&p.mouldId);return x?x.machineId+" · "+x.mouldId+("preferred" in x&&x.preferred?" (Preferred)":""):"Not assigned"}
export function planMachine(s:State,product:Entry,id:unknown){const mouldId=mouldForSku(s,product.code);if(mouldId&&mouldStatus(s,mouldId)==="Repair")throw Error(mouldId+" is under repair. Return it to Active before planning production.");const choices=approvedMappings(s,product.code);if(!choices.length&&!id&&!mouldId&&!legacyMoulds(s,product.code).length)return {};const x=choices.find(x=>x.id===id);if(!x)throw Error("Select an approved machine for this item's mould in Manufacturing Masters.");const standard=manufacturing(s).standards.find(t=>t.mappingId===x.id);return {mappingId:x.id,machineId:x.machineId,mouldId:x.mouldId,processStandard:standard?structuredClone(standard):undefined}}
export function productionMetrics(s:State,a:Entry,p:Entry,good:number){
 const plan=s.productionPlans?.find(x=>x.id===a.planId),options=approvedMappings(s,p.code),id=plan?.mappingId||a.mappingId;
 const choice=options.find(x=>x.id===id)|| (plan&&plan.mappingId===id?manufacturing(s).mappings.find(x=>x.id===id&&x.sku===p.code):undefined) || (plan&&plan.mappingId===id&&plan.machineId&&plan.mouldId?{id,machineId:plan.machineId,mouldId:plan.mouldId}:undefined);
 const runningMould=choice?.mouldId||plan?.mouldId||mouldForSku(s,p.code);if(runningMould&&mouldStatus(s,runningMould)==="Repair")throw Error(runningMould+" is under repair. Return it to Active before production.");
 if((options.length||id||mouldForSku(s,p.code)||legacyMoulds(s,p.code).length)&&!choice)throw Error("Select approved machine / mould.");
 if(plan?.mappingId&&a.mappingId&&a.mappingId!==plan.mappingId)throw Error("Use machine and mould assigned to production plan.");
 const std=plan?.processStandard||manufacturing(s).standards.find(t=>t.mappingId===id);
 const reported=!(a.shiftMinutes===""||a.shiftMinutes==null);
 const shift=number(a.shiftMinutes,"shift minutes",reported),down=number(a.downtimeMinutes,"downtime minutes")||0,reject=number(a.rejectedPcs,"rejected PCS",false,true)||0;
 if((down>0&&!reported)||(reported&&down>=shift!))throw Error("Downtime must be less than shift minutes.");
 const productive=reported?shift!-down:undefined,expected=productive&&std?.cycleSec&&std?.cavities?productive*60/std.cycleSec*std.cavities:undefined;
 return {...captureRun(a,std),machine:choice?.machineId||str(a.machine),...(choice?{mappingId:choice.id,mouldId:choice.mouldId}:{}),...(std?{processStandard:structuredClone(std)}:{}),...(reported?{shiftMinutes:shift,downtimeMinutes:down,productiveMinutes:productive}:{}),rejectedPcs:reject,...(expected?{expectedPcs:expected,efficiency:good/expected*100}:{}),...(reported&&productive?{actualPcsHr:good*60/productive}:{}),actualCycleSec:number(a.actualCycleSec,"actual cycle seconds"),actualWeightG:number(a.actualWeightG,"actual weight g"),downtimeReason:str(a.downtimeReason).slice(0,250)};
}
export function mappedRack(s:State,sku:string,color:string){return manufacturing(s).locations.find(x=>x.sku===sku&&x.color===color)?.rack||""}
export function bundleCapacity(s:State,rack:string,sku:string){
 const m=manufacturing(s),r=m.racks.find(x=>x.id===rack),i=m.items.find(x=>x.sku===sku);
 if(!r||!i||![r.length,r.width,r.height,i.bundleL,i.bundleW,i.bundleH].every(x=>Number(x)>0))return null;
 const dim=Math.max(Math.floor(r.length/i.bundleL)*Math.floor(r.width/i.bundleW),Math.floor(r.length/i.bundleW)*Math.floor(r.width/i.bundleL))*Math.floor(r.height/i.bundleH);
 if(r.maxKg>0&&!(i.grossBundleKg>0))return null;
 const weight=r.maxKg>0?Math.floor(r.maxKg/i.grossBundleKg):Infinity;
 return Math.min(dim,weight);
}
type Allocation={sku:string,color:string,bdl:number,rack:string};
// Draft/released planned outputs and completed-but-unpacked linked targets. Do not also count their already-produced loose PCS.
export function projectedAllocations(s:State,excludeId?:string):Allocation[]{
 const rows:Allocation[]=[],covered=new Map<string,number>();
 const add=(sku:string,color:string,bdl:number)=>{if(bdl>0)rows.push({sku,color,bdl,rack:mappedRack(s,sku,color)})};
 for(const p of s.productionPlans||[]){
  if(p.status==="Cancelled")continue;
  const st=planPackingStatus(s,p);
  const active=p.status==="Draft"||p.status==="Released";
  const mixBdl=active?Math.max(st.mixed,p.mixedBdl-(st.packed["Mixed Color"]||0)):st.mixed;
  const singles=Object.fromEntries(p.rows.map(r=>[r.color,active?Math.max(st.singles[r.color]||0,r.singleBdl-(st.packed[r.color]||0)):st.singles[r.color]||0]));
  if(p.id!==excludeId){for(const [c,v] of Object.entries(singles))add(p.code,c,v);add(p.code,"Mixed Color",mixBdl);}
  const recipe=st.revision?.mix||p.mix;
  for(const r of p.rows){const k=idFor(p.code,r.color),accounted=(singles[r.color]||0)*p.pack+mixBdl*Math.max(recipe[r.color]||0,active?p.mix[r.color]||0:0);covered.set(k,(covered.get(k)||0)+Math.min(accounted,Math.max(0,r.assembled-(st.used[r.color]||0))));}
 }
 for(const l of s.loose){const p=s.products.find(p=>p.code===l.code);if(p)add(l.code,l.color,Math.ceil(Math.max(0,l.pcs-(covered.get(idFor(l.code,l.color))||0))/p.pack));}
 return rows;
}
export function rackCapacity(s:State,rack:string,sku:string,excludePlanId?:string){
 const current:Allocation[]=s.stock.filter(l=>l.rack===rack&&l.pcs>0).map(l=>({sku:l.code,color:l.color,rack,bdl:Math.ceil(l.pcs/(s.products.find(p=>p.code===l.code)?.pack||1))}));
 const pending=projectedAllocations(s,excludePlanId).filter(a=>a.rack===rack),capacity=bundleCapacity(s,rack,sku);
 const fraction=(rows:Allocation[])=>{let sum=0;for(const x of rows){const c=bundleCapacity(s,rack,x.sku);if(!c)return null;sum+=x.bdl/c;}return sum};
 const occupied=fraction(current),reserved=fraction(pending);
 const remaining=capacity===null||occupied===null||reserved===null?null:Math.max(0,Math.floor(capacity*Math.max(0,1-occupied-reserved)+1e-8));
 return {capacity,occupied,reserved,remaining,currentBdl:current.reduce((n,x)=>n+x.bdl,0),plannedBdl:pending.reduce((n,x)=>n+x.bdl,0)};
}
export function planStorage(s:State,plan:Pick<ProductionPlan,"code"|"mixedBdl"|"rows">,excludePlanId?:string){
 const reqs=[...plan.rows.filter(r=>r.singleBdl>0).map(r=>({color:r.color,bdl:r.singleBdl})),...(plan.mixedBdl?[{color:"Mixed Color",bdl:plan.mixedBdl}]:[])];
 const grouped=new Map<string,{rack:string,colors:string[],bdl:number}>();
 for(const r of reqs){const rack=mappedRack(s,plan.code,r.color),key=rack||"unmapped:"+r.color;const g=grouped.get(key)||{rack,colors:[] as string[],bdl:0};g.colors.push(r.color);g.bdl+=r.bdl;grouped.set(key,g)}
 return [...grouped.values()].map(g=>({...g,...(g.rack?rackCapacity(s,g.rack,plan.code,excludePlanId):{capacity:null,occupied:null,reserved:null,remaining:null,currentBdl:0,plannedBdl:0})}));
}
