import type {Entry,State} from "./operations";
import {productionSuggestions} from "./production-demand";
export type Department="Production"|"Packing"|"Dispatch";
export const departments:Department[]=["Production","Packing","Dispatch"];
export function isDepartment(x:unknown):x is Department{return typeof x==="string"&&departments.includes(x as Department)}
const actions:Record<Department,string[]>={Dispatch:["saveDispatchPlan","submitDispatchPlan","cancelDispatchPlan","executeDispatchPlan"],Production:["production","productionPlan","componentEntry","assemblyComplete","attendanceSave","packingRevision","mouldRepairStart","mouldRepairFinish"],Packing:["packing","packingRevision","stockTakeStart","stockTakeAdd","stockTakeSync","stockTakeSave","stockTakeFinish","stockTakeRemove"]};
export function allowedStaffAction(role:Department,action:Entry){
 // Staff may create draft plans, production/assembly output and packing revisions, but cannot release, cancel, amend masters or enter opening stock.
 return !!actions[role]?.includes(action?.type)&&!(action.type==="componentEntry"&&action.kind!=="Production");
}
export function departmentState(s:State,role:Department):State{
 if(role==="Dispatch")return {
  products:s.products.map(({code,name,category,pack,colors,photoId})=>({code,name,category,pack,colors,photoId})),colors:s.colors,racks:s.racks,
  stock:s.stock.map(({code,color,rack,pcs})=>({code,color,rack,pcs})),loose:[],logs:[],
  orders:s.orders.map(({id,orderId,requestId,submitter,ref,party,date,code,color,pcs,remaining,packedAt,contact,city,address})=>({id,orderId,requestId,submitter,ref,party,date,code,color,pcs,remaining,packedAt,contact,city,address})),
  dispatch:s.dispatch.map(({id,date,ref,party,orderKey,orderLineId,dispatchId,dispatchPlanId,deliveryNote,vehicle,code,color,rack,pcs,pack,extra,notes})=>({id,date,ref,party,orderKey,orderLineId,dispatchId,dispatchPlanId,deliveryNote,vehicle,code,color,rack,pcs,pack,extra,notes})),
  dispatchPlans:s.dispatchPlans||[],productionPlans:[],components:[],componentStock:[],stockTakes:[],attendanceEmployees:[],attendanceRecords:[]
 };
 const orders=new Map<string,Entry>();
 for(const o of s.orders){if(!(o.remaining>0))continue;const key=JSON.stringify([o.code,o.color]),p=s.products.find(p=>p.code===o.code),r=orders.get(key)||{id:key,ref:"Production demand",party:"",date:"",code:o.code,color:o.color,pcs:0,remaining:0,packedAt:p?.pack||1};r.pcs+=o.remaining;r.remaining+=o.remaining;orders.set(key,r)}
 const products=s.products.map(p=>{const result={...p};delete result.dealerRate;return result});
 const logs=s.logs.filter(l=>["Production","Packing","Component Production","Assembly Complete"].includes(l.type)).map(l=>{
  const {contractorPacking,processActual,processStandard,processMonitor,processReason,processDeviationKeys,actualMaterial,...rest}=l;
  return {...rest,...(contractorPacking?{contractorPacking:{contractorName:contractorPacking.contractorName,stdWeightG:contractorPacking.stdWeightG}}:{}),...(role==="Production"?{processActual,processStandard,processMonitor,processReason,processDeviationKeys,actualMaterial}:{})}
 });
 const manufacturing=s.manufacturing?{...s.manufacturing,machines:s.manufacturing.machines.map(machine=>{const result={...machine};delete result.hourlyCost;return result;}),...(role==="Packing"?{standards:[]}: {})}:undefined;
 const productionPlans=s.productionPlans?.map(p=>role==="Packing"?{...p,processStandard:undefined}:p);
 // Historical commercial settings are Admin-only, including the original archived snapshot.
 const departmentData={...s} as typeof s&{distributorPortal?:unknown};delete departmentData.distributorPortal;delete departmentData.primaryWorkflow;delete departmentData.primaryDiscounts;delete departmentData.discountArchive;delete departmentData.discountV2;delete departmentData.dispatchPlans;if(role!=="Production")delete departmentData.mouldRepairs;
 return {...departmentData,products,logs,manufacturing,productionPlans,productionSuggestions:productionSuggestions(s),orders:[...orders.values()],dispatch:[],attendanceEmployees:role==="Production"?s.attendanceEmployees:[],attendanceRecords:role==="Production"?s.attendanceRecords:[],stockTakes:role==="Packing"?s.stockTakes:[],packingContractor:s.packingContractor?{name:s.packingContractor.name}:undefined};
}
