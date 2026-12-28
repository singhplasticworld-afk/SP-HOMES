import type {Entry,State} from "./operations";
import type {ProductionPlan} from "./production-planning";
import {innerStandard,batchInnerStandard} from "./inner-packing";
import type {InnerPackingProduct} from "./inner-packing";
import {calculatePlan,validRecipe,MIXED_COLOR,type Recipe} from "./packing-planner";
export type PackingRevision={id:string,date:string,reason:string,mix:Recipe,mixedBdl:number,singles:Recipe,basePacked:Recipe};
const clean=(r:Recipe)=>Object.fromEntries(Object.entries(r).filter(([,v])=>v>0));
export const sameRecipe=(a:Recipe,b:Recipe)=>JSON.stringify(Object.entries(clean(a)).sort())===JSON.stringify(Object.entries(clean(b)).sort());
export function planPackingStatus(s:State,plan:ProductionPlan){
 const packed:Recipe={},used:Recipe={},available:Recipe={};
 for(const l of s.logs.filter(l=>l.type==="Packing"&&l.productionPackingPlanId===plan.id)){packed[l.color]=(packed[l.color]||0)+l.pcs/plan.pack;for(const r of l.mix||[{color:l.color,pcs:l.pcs}])used[r.color]=(used[r.color]||0)+r.pcs;}
 for(const r of plan.rows)available[r.color]=Math.max(0,Math.min(r.assembled-(used[r.color]||0),s.loose.find(l=>l.code===plan.code&&l.color===r.color)?.pcs||0));
 const revision=plan.packingRevisions?.at(-1);
 const remain=(c:string,target:number)=>Math.max(0,target-(packed[c]||0)+(revision?.basePacked[c]||0));
 const singles=Object.fromEntries(plan.rows.map(r=>[r.color,revision?remain(r.color,revision.singles[r.color]||0):Math.max(0,r.singleBdl-(packed[r.color]||0))]));
 return {packed,used,available,revision,singles,mixed:revision?remain(MIXED_COLOR,revision.mixedBdl):Math.max(0,plan.mixedBdl-(packed[MIXED_COLOR]||0))};
}
export function recipeAllowed(p:Entry,mix:Recipe){if(!p.colors.includes(MIXED_COLOR)||!validRecipe(p.pack,p.colors,mix))return false;const std=innerStandard(p as InnerPackingProduct);return !std||!!batchInnerStandard(p as InnerPackingProduct,Object.fromEntries(Object.entries(mix).map(([c,v])=>[c,v/std.innersPerBdl])));}
export function savePackingRevision(s:State,a:Entry){
 const plan=s.productionPlans?.find(p=>p.id===a.planId),p=s.products.find(p=>p.code===plan?.code);
 if(!plan||plan.status==="Draft"||!p||p.pack!==plan.pack)throw Error("Select released plan with matching master packing.");
 const status=planPackingStatus(s,plan),colors=p.colors.filter((c:string)=>c!==MIXED_COLOR),reason=String(a.reason||"").trim(),mixed=Number(a.mixedBdl),singles=a.singles as Recipe,mix=a.mix as Recipe;
 if(!reason||reason.length>250||!Number.isSafeInteger(mixed)||mixed<0||!singles||!mix||[...Object.entries(mix),...Object.entries(singles)].some(([c,v])=>!colors.includes(c)||!Number.isSafeInteger(v)||v<0))throw Error("Enter valid quantities and adjustment reason.");
 if(mixed&&!recipeAllowed(p,mix))throw Error("Mixed recipe must match master PCS and fixed inner size.");
 const result=calculatePlan(p,status.available,mix,mixed,{...Object.fromEntries(colors.map((c:string)=>[c,0])),...singles,[MIXED_COLOR]:0});
 if(result.mixed!==mixed||result.rows.some(r=>r.bdl!==(singles[r.color]||0)))throw Error("Packing plan exceeds actual available PCS. Adjust quantities.");
 const revision:PackingRevision={id:crypto.randomUUID(),date:new Date().toISOString(),reason,mix:clean(mix),mixedBdl:mixed,singles:clean(singles),basePacked:status.packed};
 (plan.packingRevisions??=[]).push(revision);
}
// Add only feasible whole BDL to a linked packing revision; leave incomplete colour mixes for staff review.
export function syncExtraProductionPacking(s:State,plan:ProductionPlan){
 const p=s.products.find(x=>x.code===plan.code);if(!p||p.pack!==plan.pack)return false;
 const st=planPackingStatus(s,plan),mix=st.revision?.mix||plan.mix||{},colors=p.colors.filter((c:string)=>c!==MIXED_COLOR),mixed=st.mixed;
 const baseline=Object.fromEntries(colors.map((c:string)=>[c,st.singles[c]||0]));
 const added=Object.fromEntries(colors.map((c:string)=>[c,Math.min(plan.autoPackingPending?.[c]||0,Math.floor(Math.max(0,(st.available[c]||0)-mixed*(mix[c]||0)-(baseline[c]||0)*p.pack)/p.pack))]));
 const singles=Object.fromEntries(colors.map((c:string)=>[c,(baseline[c]||0)+(added[c]||0)]));
 if(!colors.some((c:string)=>added[c]>0))return false;
 try{const result=calculatePlan(p,st.available,mix,mixed,{...singles,[MIXED_COLOR]:0});
  if(result.mixed!==mixed||result.rows.some(r=>r.color!==MIXED_COLOR&&r.bdl!==(singles[r.color]||0)))return false;
  savePackingRevision(s,{planId:plan.id,reason:"Extra actual production ready for packing",mixedBdl:mixed,singles,mix});
  for(const c of colors)if(added[c]>0)plan.autoPackingPending![c]-=added[c];return true;
 }catch{return false}
}
export function validateLinkedPacking(s:State,a:Entry,p:Entry,color:string,pcs:number,mix?:Entry[]){
 if(!a.productionPackingPlanId)return;
 const plan=s.productionPlans?.find(p=>p.id===a.productionPackingPlanId);
 if(!plan||plan.code!==p.code||plan.pack!==p.pack||a.unit!=="BDL")throw Error("Invalid linked packing plan or master packing changed.");
 const st=planPackingStatus(s,plan);
 if(!st.revision||st.revision.id!==a.packingRevisionId)throw Error("Packing plan changed. Open current revision.");
 const bdl=pcs/p.pack;
 if(bdl>(color===MIXED_COLOR?st.mixed:st.singles[color]||0))throw Error("Quantity exceeds remaining revised packing plan.");
 if(color===MIXED_COLOR&&(!mix||!sameRecipe(st.revision.mix,Object.fromEntries(mix.map(r=>[r.color,r.pcs/bdl])))))throw Error("Mixed colour ratio must match saved packing plan.");
 for(const r of mix||[{color,pcs}])if(r.pcs>(st.available[r.color]||0))throw Error("Insufficient plan-ready "+r.color+" PCS. Revise packing plan.");
}
