import type {Entry,State} from "./operations";
export type Department="Production"|"Packing";
export const departments:Department[]=["Production","Packing"];
export function isDepartment(x:unknown):x is Department{return typeof x==="string"&&departments.includes(x as Department)}
const actions:Record<Department,string[]>={Production:["production","productionPlan","componentEntry","assemblyComplete","attendanceSave","packingRevision"],Packing:["packing","packingRevision","stockTakeStart","stockTakeAdd","stockTakeSync","stockTakeSave","stockTakeFinish","stockTakeRemove"]};
export function allowedStaffAction(role:Department,action:Entry){
 // Staff may create draft plans, production/assembly output and packing revisions, but cannot release, cancel, amend masters or enter opening stock.
 return actions[role].includes(action.type)&&!(action.type==="componentEntry"&&action.kind!=="Production");
}
export function departmentState(s:State,role:Department):State{
 const orders=new Map<string,Entry>();
 for(const o of s.orders){if(!(o.remaining>0))continue;const key=JSON.stringify([o.code,o.color]),p=s.products.find(p=>p.code===o.code),r=orders.get(key)||{id:key,ref:"Production demand",party:"",date:"",code:o.code,color:o.color,pcs:0,remaining:0,packedAt:p?.pack||1};r.pcs+=o.remaining;r.remaining+=o.remaining;orders.set(key,r)}
 const products=s.products.map(p=>{const {dealerRate,...rest}=p;return rest});
 const logs=s.logs.filter(l=>["Production","Packing","Component Production","Assembly Complete"].includes(l.type)).map(l=>{
  const {contractorPacking,processActual,processStandard,processMonitor,processReason,processDeviationKeys,actualMaterial,...rest}=l;
  return {...rest,...(contractorPacking?{contractorPacking:{contractorName:contractorPacking.contractorName,stdWeightG:contractorPacking.stdWeightG}}:{}),...(role==="Production"?{processActual,processStandard,processMonitor,processReason,processDeviationKeys,actualMaterial}:{})}
 });
 const manufacturing=s.manufacturing?{...s.manufacturing,machines:s.manufacturing.machines.map(({hourlyCost,...m})=>m),...(role==="Packing"?{standards:[]}: {})}:undefined;
 const productionPlans=s.productionPlans?.map(p=>role==="Packing"?{...p,processStandard:undefined}:p);
 const {primaryDiscounts,...departmentData}=s;
 return {...departmentData,products,logs,manufacturing,productionPlans,orders:[...orders.values()],dispatch:[],attendanceEmployees:role==="Production"?s.attendanceEmployees:[],attendanceRecords:role==="Production"?s.attendanceRecords:[],stockTakes:role==="Packing"?s.stockTakes:[],packingContractor:s.packingContractor?{name:s.packingContractor.name}:undefined};
}
