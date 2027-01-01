import type {Entry,State} from "./operations";
import type {ProductionPlan} from "./production-planning";
import {orderKey} from "./order-groups";
import {dispatchReadiness} from "./dispatch-plans";
export type ProductionSuggestion={code:string;name:string;color:string;pack:number;demand:number;finished:number;loose:number;planned:number;short:number;suggestedBdl:number;orderKeys:string[];orderRefs:string[];dispatchPlanIds:string[];kind:"production"|"packing"};
export function productionSuggestions(state:State,excludePlanId?:string):ProductionSuggestion[]{
 const sourceKeys=new Map<string,string>();for(const o of [...state.orders].sort((a,b)=>String(a.id).localeCompare(String(b.id))))if(!sourceKeys.has(orderKey(o)))sourceKeys.set(orderKey(o),"line:"+o.id);
 const map=new Map<string,{code:string;color:string;pcs:number;explicitPcs:number;keys:Set<string>;refs:Set<string>;plans:Set<string>}>();
 const demand=(code:string,color:string,pcs:number,key:string,ref:string,planId?:string,explicit=false)=>{if(!(pcs>0))return;const id=JSON.stringify([code,color]),row=map.get(id)||{code,color,pcs:0,explicitPcs:0,keys:new Set<string>(),refs:new Set<string>(),plans:new Set<string>()};if(explicit)row.explicitPcs+=pcs;else row.pcs+=pcs;row.keys.add(key);row.refs.add(ref);if(planId)row.plans.add(planId);map.set(id,row);};
 for(const order of state.orders){if(order.workflowVersion===1){const approved=state.primaryWorkflow?.orders[orderKey(order)]?.status==="Approved",request=state.primaryWorkflow?.productionRequests.find(r=>r.orderLineId===order.id&&r.status==="Sent");if(!approved||!request)continue;demand(order.code,order.color,request.pcs,sourceKeys.get(orderKey(order))!,order.ref,undefined,true);}else demand(order.code,order.color,order.remaining,sourceKeys.get(orderKey(order))!,order.ref);}
 // Original pending quantities are already included. Add only approved extras;
 // drafts/rejections and stale approvals must not create production demand.
 for(const plan of state.dispatchPlans||[]){if(plan.status!=="Approved")continue;const ready=dispatchReadiness(state,plan);if(ready.changed||ready.lines.some(l=>l.invalid))continue;for(const line of ready.lines)demand(line.code,line.color,line.extra,sourceKeys.get(plan.orderKey)!,plan.orderRef,plan.id);}
 return [...map.values()].flatMap(row=>{
  const p=state.products.find(p=>p.code===row.code);if(!p||!p.colors.includes(row.color))return [];
  const finished=state.stock.filter(s=>s.code===row.code&&s.color===row.color).reduce((n,s)=>n+Math.max(0,s.pcs),0),mixed=row.color==="Mixed Color";
  const loose=mixed?0:state.loose.filter(s=>s.code===row.code&&s.color===row.color).reduce((n,s)=>n+Math.max(0,s.pcs),0);
  const planned=mixed?0:(state.productionPlans||[]).filter(p=>p.id!==excludePlanId&&p.code===row.code&&["Draft","Released"].includes(p.status)).reduce((n,p)=>n+p.rows.filter(r=>r.color===row.color).reduce((sum,r)=>sum+Math.max(0,r.target-r.assembled),0),0);
  const short=Math.max(0,Math.max(0,row.pcs-finished-loose)+row.explicitPcs-planned);
  return [{code:p.code,name:p.name,color:row.color,pack:p.pack,demand:row.pcs+row.explicitPcs,finished,loose,planned,short,suggestedBdl:Math.ceil(short/p.pack),orderKeys:[...row.keys],orderRefs:[...row.refs],dispatchPlanIds:[...row.plans],kind:mixed?"packing" as const:"production" as const}];
 }).sort((a,b)=>a.code.localeCompare(b.code)||a.color.localeCompare(b.color));
}
export function productionLinks(state:State,action:Entry,plan:Pick<ProductionPlan,"code"|"rows"|"mixedBdl">,old?:ProductionPlan){
 const mode=action.sourceMode??old?.sourceMode;if(mode!=="shortage")return {sourceMode:undefined,sourceOrderKeys:undefined,sourceOrderRefs:undefined,sourceDispatchPlanIds:undefined};
 if(plan.mixedBdl)throw Error("Mixed-colour shortages require packing/recipe review, not automatic manufacturing targets.");
 const suggestions=productionSuggestions(state,old?.id).filter(s=>s.code===plan.code&&s.kind==="production");
 const keys=action.sourceOrderKeys??old?.sourceOrderKeys;
 if(!Array.isArray(keys)||!keys.length||keys.length>2000||keys.some(k=>typeof k!=="string"||!suggestions.some(s=>s.orderKeys.includes(k))))throw Error("Linked demand changed. Refresh the sales-order suggestions.");
 for(const row of plan.rows){const need=suggestions.find(s=>s.color===row.color);if(!need||need.short<=0||row.target>need.suggestedBdl*(state.products.find(p=>p.code===plan.code)?.pack||0))throw Error("Shortage changed or is already planned. Refresh suggestions, or create a separate manual plan.");}
 return {sourceMode:"shortage" as const,sourceOrderKeys:[...new Set<string>(keys)],sourceOrderRefs:[...new Set<string>(keys.map(k=>state.orders.find(o=>"line:"+o.id===k)?.ref).filter(Boolean))],sourceDispatchPlanIds:[...new Set(suggestions.filter(s=>plan.rows.some(r=>r.color===s.color)&&s.orderKeys.some(k=>keys.includes(k))).flatMap(s=>s.dispatchPlanIds))]};
}