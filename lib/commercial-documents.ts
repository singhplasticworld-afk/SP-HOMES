import type {Entry,State} from "./operations";
import {orderItems,type DispatchPlan} from "./dispatch-plans";
import {NEW_PRIMARY_PRICE_VERSION} from "./new-primary-pricing";
import {DISCOUNT_ENGINE_VERSION} from "./discount-v2";

export type CommercialLine={code:string;name:string;hsn:string;color:string;batchRef?:string;rack:string;pack:number;pcs:number;basicRatePaise:number;discount1:number;discount2:number;deadStockPercent:number;qdPercent:number;originalBasicPaise:number;side1Paise:number;side2Paise:number;deadStockPaise:number;beforeQdPaise:number;qdPaise:number;freightPaise:number;cashPaise:number;basicPaise:number;taxPaise:number;gstRate:number;v2?:boolean;photoId?:string|null};
export type CommercialDocument={kind:"order"|"dispatch";reference:string;date:string;orderRef:string;orderDate:string;party:string;address:string;city:string;gstin:string;remarks:string;vehicle:string;deliveryNote:string;lines:CommercialLine[];partial:boolean;clean?:boolean;v2?:boolean;fdPercent?:number;so4?:boolean;company?:string;transporter?:string;lr?:string;preparedBy?:string};
export type WarehouseLine={code:string;name:string;color:string;rack:string;pack:number;pcs:number};
export type WarehouseDocument={kind:"warehouse";reference:string;date:string;orderRef:string;party:string;vehicle:string;deliveryNote:string;lines:WarehouseLine[]};

const integer=(n:unknown)=>typeof n==="number"&&Number.isSafeInteger(n)&&n>=0;
const safe=(n:unknown,label:string)=>{if(!integer(n))throw Error("Saved "+label+" is unavailable; review the source order before preparing a commercial PDF.");return n as number};
const bounded=(n:number)=>{if(!Number.isSafeInteger(n)||n<0)throw Error("Order amount exceeds supported limits.");return n};
const proportion=(paise:number,pcs:number,total:number)=>{const amount=(BigInt(paise)*BigInt(pcs)+BigInt(Math.floor(total/2)))/BigInt(total);if(amount>BigInt(Number.MAX_SAFE_INTEGER))throw Error("Order amount exceeds supported limits.");return Number(amount);};
// Allocate cumulative amounts so multiple partial dispatches add back to the saved order exactly.
export function allocatePaise(paise:number,priorPcs:number,shippedPcs:number,totalPcs:number){
 if(!integer(paise)||!integer(priorPcs)||!Number.isSafeInteger(shippedPcs)||shippedPcs<=0||!Number.isSafeInteger(totalPcs)||totalPcs<=0||priorPcs+shippedPcs>totalPcs)throw Error("Dispatch quantity or saved price needs review.");
 return proportion(paise,priorPcs+shippedPcs,totalPcs)-proportion(paise,priorPcs,totalPcs);
}

export function pricedLine(state:State,order:Entry,prior=0,shipped=order.pcs,rack="",fdSnapshot?:{freightPaise:number;taxPaise:number}):CommercialLine{
 const pcs=safe(order.pcs,"order quantity"),pack=safe(order.packedAt,"packing"),basic=safe(order.basicPaise,"basic price"),tax=safe(order.taxPaise,"tax"),gross=safe(order.grossPaise,"total");
 if(!pcs||!pack||!shipped||basic+tax!==gross)throw Error("Saved order quantities or totals need review before printing.");
 const d=order.discount;
 if(order.pricingVersion===DISCOUNT_ENGINE_VERSION){
  const v=order.discountV2;if(!v||v.version!==DISCOUNT_ENGINE_VERSION)throw Error("Saved new-engine pricing snapshot needs review.");
  const sums=[v.ddPaise,v.sidPaise,v.skuPaise,v.qdPaise].map((n,i)=>safe(n,`new discount ${i+1}`));
  const original=safe(v.originalBasicPaise,"new original basic");if(original-sums.reduce((a,b)=>a+b,0)!==basic)throw Error("Saved new-engine amounts do not reconcile.");
  const alloc=(n:number)=>allocatePaise(n,prior,shipped,pcs),allocatedOriginal=alloc(original),afterDD=alloc(original-sums[0]),afterSID=alloc(original-sums[0]-sums[1]),before=alloc(v.beforeQdPaise),afterQD=alloc(v.afterQdPaise);
  const dd=allocatedOriginal-afterDD,sid=afterDD-afterSID,sku=afterSID-before,qd=before-afterQD,fd=fdSnapshot?.freightPaise||0,net=afterQD-fd;
  if(net<0)throw Error("Saved freight deduction exceeds the dispatch taxable amount.");
  const product=state.products.find(p=>p.code===order.code);
  return {code:String(order.code),name:String(product?.name||order.code),hsn:String(order.hsn||product?.hsn||""),color:String(order.color||""),batchRef:String(order.batchRef||""),rack,pack,pcs:shipped,basicRatePaise:Math.round(original/pcs),discount1:v.dd,discount2:v.sid,deadStockPercent:v.sku,qdPercent:v.qd,originalBasicPaise:allocatedOriginal,side1Paise:dd,side2Paise:sid,deadStockPaise:sku,beforeQdPaise:before,qdPaise:qd,freightPaise:fd,cashPaise:0,basicPaise:net,taxPaise:fdSnapshot?fdSnapshot.taxPaise:alloc(tax),gstRate:order.gstRate===0?0:Number(order.gstRate||18),v2:true,photoId:v.photoId};
 }
 const original=safe(d?.originalBasicPaise??basic,"original basic price");
 const amounts=[d?.distributorDiscountPaise??0,d?.itemDiscountPaise??0,d?.deadStockDiscountPaise??0,d?.quantityDiscountPaise??0,d?.freightDiscountPaise??0,d?.cashDiscountPaise??0].map((v,i)=>safe(v,`discount ${i+1}`));
 if(bounded(original-amounts.reduce((n,v)=>n+v,0))!==basic)throw Error("Saved order discount and tax totals do not reconcile; no PDF was issued.");
 const alloc=(n:number)=>allocatePaise(n,prior,shipped,pcs),[side1,side2,dead,qd,freight,cash]=amounts.map(alloc),before=alloc(original)-side1-side2-dead;
 const taxable=before-qd-freight-cash,taxableTax=alloc(tax);
 if(taxable<0)throw Error("Saved order discount exceeds its basic price.");
 const product=state.products.find(p=>p.code===order.code);
 return {code:String(order.code),name:String(product?.name||order.code),hsn:String(order.hsn||product?.hsn||""),color:String(order.color||""),batchRef:String(order.batchRef||""),rack,pack,pcs:shipped,basicRatePaise:Math.round(original/pcs),discount1:Number(d?.distributorPercent||0),discount2:Number(d?.itemPercent||0),deadStockPercent:Number(d?.deadStockPercent||0),qdPercent:Number(d?.quantityPercent||0),originalBasicPaise:alloc(original),side1Paise:side1,side2Paise:side2,deadStockPaise:dead,beforeQdPaise:before,qdPaise:qd,freightPaise:freight,cashPaise:cash,basicPaise:taxable,taxPaise:taxableTax,gstRate:Number(order.gstRate||18)};
}

export function salesOrderDocument(state:State,key:string):CommercialDocument{
 const orders=orderItems(state,key).slice().reverse();if(!orders.length)throw Error("Sales order not found.");
 const first=orders[0];return {kind:"order",reference:String(first.ref),date:String(first.date),orderRef:String(first.ref),orderDate:String(first.date),party:String(first.party||""),address:String(first.address||""),city:String(first.city||""),gstin:String(first.gstin||""),remarks:String(first.remarks||""),vehicle:"",deliveryNote:"",lines:orders.map(o=>pricedLine(state,o)),partial:false,clean:orders.every(o=>o.pricingVersion===NEW_PRIMARY_PRICE_VERSION),v2:orders.every(o=>o.pricingVersion===DISCOUNT_ENGINE_VERSION)};
}

function dispatchedRows(state:State,plan:DispatchPlan){
 if(plan.status!=="Dispatched"||!plan.dispatchId)throw Error("Confirm the approved dispatch before preparing its note.");
 const rows=state.dispatch.filter(r=>r.dispatchPlanId===plan.id&&r.dispatchId===plan.dispatchId);
 if(!rows.length||rows.some(r=>r.orderKey!==plan.orderKey))throw Error("Confirmed dispatch records could not be reconciled.");
 return rows;
}

export function dispatchDocument(state:State,plan:DispatchPlan):CommercialDocument{
 const rows=dispatchedRows(state,plan),orders=orderItems(state,plan.orderKey),first=orders[0];
 if(!first)throw Error("The linked sales order is unavailable.");
 if(rows.some(r=>r.extra||!r.orderLineId))throw Error("Additional or substituted items have no approved saved price. Use the warehouse note until Admin reviews their commercial price.");
 const lines:CommercialLine[]=[];
 for(const order of orders.slice().reverse()){
  const own=rows.filter(r=>r.orderLineId===order.id);if(!own.length)continue;
  const shipped=own.reduce((n,r)=>n+safe(r.pcs,"dispatch quantity"),0);
  const firstIndex=state.dispatch.findIndex(r=>r.id===own[0].id);
  const prior=state.dispatch.slice(firstIndex+1).filter(r=>r.orderLineId===order.id&&r.dispatchId!==plan.dispatchId).reduce((n,r)=>n+safe(r.pcs,"previous dispatch quantity"),0);
  const savedFreight=plan.freightV2?.byOrderLine[order.id],fd=savedFreight?{freightPaise:savedFreight.freightPaise,taxPaise:savedFreight.taxPaise}:undefined;
  lines.push(pricedLine(state,order,prior,shipped,[...new Set(own.map(r=>String(r.rack||"")))].filter(Boolean).join(", "),fd));
 }
 if(!lines.length||lines.reduce((n,l)=>n+l.pcs,0)!==rows.reduce((n,r)=>n+r.pcs,0))throw Error("Dispatch lines do not reconcile with the linked order.");
 return {kind:"dispatch",reference:String(rows[0].deliveryNote||plan.deliveryNote||plan.ref),date:String(rows[0].date),orderRef:String(first.ref),orderDate:String(first.date),party:String(first.party||""),address:String(first.address||""),city:String(first.city||""),gstin:String(first.gstin||""),remarks:"",vehicle:String(plan.vehicle||""),deliveryNote:String(rows[0].deliveryNote||""),lines,partial:lines.reduce((n,l)=>n+l.pcs,0)<orders.reduce((n,o)=>n+o.pcs,0),clean:orders.every(o=>o.pricingVersion===NEW_PRIMARY_PRICE_VERSION),v2:orders.every(o=>o.pricingVersion===DISCOUNT_ENGINE_VERSION),fdPercent:plan.freightV2?.percent||0};
}

// Deliberately separate type and projection: warehouse documents never read financial fields.
export function warehouseDocument(state:State,plan:DispatchPlan):WarehouseDocument{
 const rows=dispatchedRows(state,plan),lines:WarehouseLine[]=[];
 for(const r of rows){const product=state.products.find(p=>p.code===r.code),pack=safe(r.pack||product?.pack,"packing"),pcs=safe(r.pcs,"dispatch quantity");if(!pack||!pcs)throw Error("Dispatch quantity or packing needs review.");
  const found=lines.find(l=>l.code===r.code&&l.color===r.color&&l.rack===r.rack&&l.pack===pack);
  if(found)found.pcs+=pcs;else lines.push({code:String(r.code),name:String(product?.name||r.code),color:String(r.color||""),rack:String(r.rack||""),pack,pcs});
 }
 // Plan notes are free text and can contain a quoted price. Never copy them to warehouse copies.
 return {kind:"warehouse",reference:String(rows[0].deliveryNote||plan.ref),date:String(rows[0].date),orderRef:String(plan.orderRef),party:String(plan.party),vehicle:String(plan.vehicle||""),deliveryNote:String(rows[0].deliveryNote||""),lines};
}

export const savedOrderPayable=(grossPaise:number)=>Math.round(bounded(grossPaise)/100)*100;
export function commercialTotals(lines:CommercialLine[]){
 const sum=(key:keyof CommercialLine)=>bounded(lines.reduce((n,l)=>n+Number(l[key]||0),0));
 const basic=sum("basicPaise"),tax=sum("taxPaise"),unrounded=bounded(basic+tax),rounded=savedOrderPayable(unrounded);
 return {pcs:sum("pcs"),bundles:lines.reduce((n,l)=>n+l.pcs/l.pack,0),original:sum("originalBasicPaise"),side1:sum("side1Paise"),side2:sum("side2Paise"),deadStock:sum("deadStockPaise"),beforeQd:sum("beforeQdPaise"),qd:sum("qdPaise"),freight:sum("freightPaise"),cash:sum("cashPaise"),basic,tax,unrounded,roundOff:rounded-unrounded,rounded};
}