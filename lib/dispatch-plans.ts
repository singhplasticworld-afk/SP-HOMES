import type {Entry,State} from "./operations";
import {orderKey} from "./order-groups";
export type DispatchPlanLine={id:string;code:string;color:string;pcs:number;pack:number;rack:string};
export type DispatchPlanStatus="Draft"|"Submitted"|"Approved"|"Rejected"|"Dispatched"|"Cancelled";
export type DispatchAudit={at:string;actor:string;role:string;event:string;version:number;status:DispatchPlanStatus;notes:string;lines:DispatchPlanLine[];date:string;vehicle:string;deliveryNote:string;reason?:string};
export type DispatchPlan={id:string;ref:string;orderKey:string;orderRef:string;party:string;date:string;vehicle:string;deliveryNote:string;notes:string;lines:DispatchPlanLine[];status:DispatchPlanStatus;version:number;createdAt:string;updatedAt:string;history:DispatchAudit[];approvedAt?:string;approvedBy?:string;orderSignature?:string;rejectionReason?:string;dispatchId?:string;dispatchedAt?:string;actualDate?:string;fulfilledPcs?:number;extraPcs?:number;freightV2?:import("./discount-v2-pricing").FreightSnapshot;shipToState?:string;truckLoad?:"all"|"full"|"part"};
export const dispatchPlanActions=["saveDispatchPlan","submitDispatchPlan","approveDispatchPlan","rejectDispatchPlan","cancelDispatchPlan","executeDispatchPlan"];
export const orderItems=(state:State,key:string)=>state.orders.filter(o=>orderKey(o)===key);
export function orderSignature(state:State,key:string){return JSON.stringify(orderItems(state,key).map(o=>[o.id,o.code,o.color,o.pcs,o.remaining,o.packedAt]).sort((a,b)=>String(a[0]).localeCompare(String(b[0]))));}
export function dispatchText(value:unknown,max:number,label:string){if(typeof value!=="string"&&value!==undefined)throw Error("Invalid "+label+".");const text=String(value??"").trim();if(text.length>max)throw Error(label+" is too long.");return text;}
export function dispatchDate(value:unknown){const d=String(value??"");if(!/^\d{4}-\d{2}-\d{2}$/.test(d)||Number(d.slice(0,4))<1||!Number.isFinite(Date.parse(d))||new Date(d).toISOString().slice(0,10)!==d)throw Error("Choose a valid date.");return d;}
export function parseDispatchLines(state:State,raw:unknown):DispatchPlanLine[]{
 if(!Array.isArray(raw)||!raw.length||raw.length>100)throw Error("Add 1–100 SKU/colour lines to the dispatch plan.");
 const seen=new Set<string>();
 return raw.map(input=>{
  if(!input||typeof input!=="object")throw Error("Invalid dispatch line.");
  const p=state.products.find(p=>p.code===input.code),color=String(input.color||""),unit=input.unit;
  if(!p||!p.colors.includes(color))throw Error("Select an applicable SKU and colour.");
  if(unit!=="BDL")throw Error("Dispatch plans accept whole BDL only. Adjust any partial PCS first.");
  if(!["string","number"].includes(typeof input.qty)||!/^\d+$/.test(String(input.qty))||!Number.isSafeInteger(Number(input.qty))||Number(input.qty)<=0)throw Error("Dispatch quantities must be positive whole numbers.");
  const pcs=Number(input.qty)*p.pack;
  if(!Number.isSafeInteger(pcs)||pcs>1e9||!Number.isSafeInteger(p.pack)||p.pack<1)throw Error("Dispatch quantity is too large or packing is invalid.");
  const rack=String(input.rack||"");if(rack&&!state.racks.includes(rack))throw Error("Select a valid rack or automatic allocation.");
  const key=JSON.stringify([p.code,color]);if(seen.has(key))throw Error("Each SKU and colour must appear only once. Edit its existing quantity.");seen.add(key);
  return {id:crypto.randomUUID(),code:p.code,color,pcs,pack:p.pack,rack};
 });
}
export function dispatchReadiness(state:State,plan:DispatchPlan){
 const items=orderItems(state,plan.orderKey),changed=plan.status==="Approved"&&plan.orderSignature!==orderSignature(state,plan.orderKey);
 const lines=plan.lines.map(line=>{
  const product=state.products.find(p=>p.code===line.code),available=state.stock.filter(s=>s.code===line.code&&s.color===line.color&&(!line.rack||s.rack===line.rack)).reduce((n,s)=>n+Math.max(0,s.pcs),0),pending=items.filter(o=>o.code===line.code&&o.color===line.color).reduce((n,o)=>n+o.remaining,0);
  const partial=!Number.isSafeInteger(line.pack)||line.pack<1||line.pcs%line.pack!==0;
  return {...line,available,pending,short:Math.max(0,line.pcs-available),extra:Math.max(0,line.pcs-pending),partial,invalid:partial||!product||!product.colors.includes(line.color)||product.pack!==line.pack||!!line.rack&&!state.racks.includes(line.rack)};
 });
 return {lines,changed,ready:!changed&&lines.length>0&&lines.every(l=>!l.short&&!l.invalid),originalPending:items.reduce((n,o)=>n+o.remaining,0)};
}
export function draftLinesFromOrder(state:State,key:string){const by=new Map<string,Entry>();for(const o of orderItems(state,key)){if(!(o.remaining>0))continue;const k=JSON.stringify([o.code,o.color]),row=by.get(k)||{code:o.code,color:o.color,pcs:0,rack:""};row.pcs+=o.remaining;by.set(k,row);}return [...by.values()].map(row=>{const pack=state.products.find(p=>p.code===row.code)?.pack,whole=pack>0&&row.pcs%pack===0;return {code:row.code,color:row.color,qty:whole?String(row.pcs/pack):"",unit:"BDL",rack:row.rack,...(!whole?{legacyPcs:row.pcs}:{})};});}