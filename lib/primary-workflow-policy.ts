import type {State} from "./operations";
import {existingWorkflow,stockAvailability,type ProductionPolicy} from "./primary-workflow-model";
export const policyKey=(code:string,color:string)=>JSON.stringify([code,color]);
export function minimumSuggestions(s:State){const w=existingWorkflow(s),physical=stockAvailability(s);return Object.values(w.productionPolicies||{}).map(p=>{
 const item=s.products.find(i=>i.code===p.code),pack=item?.pack||0,stock=physical.filter(r=>r.code===p.code&&r.color===p.color).reduce((n,r)=>n+r.physical-r.blocked,0),trigger=p.auto&&stock<p.minimumBdl*pack,gross=trigger?Math.max(0,p.targetBdl*pack-stock):0;
 const incoming=trigger?(s.productionPlans||[]).filter(plan=>plan.code===p.code&&plan.status==="Released").reduce((sum,plan)=>{
  const target=plan.rows.filter(row=>row.color===p.color).reduce((n,row)=>n+Math.max(row.target,row.produced),0),packed=s.logs.filter(log=>log.type==="Packing"&&log.planId===plan.id&&log.code===p.code&&log.color===p.color).reduce((n,log)=>n+log.pcs,0);return sum+Math.max(0,target-packed);
 },0):0;
 const uncovered=Math.max(0,gross-incoming),batch=p.batchBdl*pack,suggested=!uncovered?0:p.batchRule==="Minimum Only"?Math.max(uncovered,batch):Math.ceil(uncovered/batch)*batch;
 return {code:p.code,color:p.color,pack,physicalPcs:stock,minimumPcs:p.minimumBdl*pack,targetPcs:p.targetBdl*pack,trigger,grossGapPcs:gross,incomingPcs:incoming,uncoveredPcs:uncovered,suggestedPcs:suggested,surplusPcs:Math.max(0,suggested-uncovered),policy:p};
}).filter(row=>row.trigger)}
export function validatePolicy(s:State,input:Record<string,unknown>,actor:string):ProductionPolicy{
 const code=input.code,color=input.color,item=s.products.find(p=>p.code===code);if(typeof code!=="string"||!item||typeof color!=="string"||!item.colors.includes(color))throw Error("Choose an existing SKU and exact Item Master colour.");
 for(const name of ["minimumBdl","targetBdl","batchBdl"] as const)if(typeof input[name]!=="number"||!Number.isSafeInteger(input[name])||input[name]<0)throw Error(`Enter a non-negative whole ${name}.`);
 if((input.targetBdl as number)<(input.minimumBdl as number))throw Error("Target finished stock must be at least the minimum.");
 if(typeof input.auto!=="boolean"||!["Minimum Only","Batch Multiples"].includes(String(input.batchRule)))throw Error("Choose auto-suggestion and a supported batch rule.");
 if(input.auto&&!(input.batchBdl as number))throw Error("An enabled suggestion requires a positive production batch size.");
 return {code,color,minimumBdl:input.minimumBdl as number,targetBdl:input.targetBdl as number,auto:input.auto,batchBdl:input.batchBdl as number,batchRule:input.batchRule as ProductionPolicy["batchRule"],updatedAt:new Date().toISOString(),updatedBy:actor};
}