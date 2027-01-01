import type {Entry,State} from "./operations";
import {dispatchDate,dispatchReadiness,dispatchText,orderItems,orderSignature,parseDispatchLines,type DispatchPlan} from "./dispatch-plans";
import {freightQuote} from "./discount-v2-pricing";
import {DISCOUNT_ENGINE_VERSION} from "./discount-v2";
type Actor={name:string;role:string};
const actorOf=(a:Entry):Actor=>{const actor=a.erpActor;if(!actor||typeof actor.name!=="string"||!["Admin","Dispatch"].includes(actor.role))throw Error("Authenticated dispatch access is required.");return actor;};
function audit(plan:DispatchPlan,event:string,actor:Actor,reason?:string){const at=new Date().toISOString();plan.updatedAt=at;plan.history.push({at,actor:actor.name,role:actor.role,event,version:plan.version,status:plan.status,notes:plan.notes,lines:structuredClone(plan.lines),date:plan.date,vehicle:plan.vehicle,deliveryNote:plan.deliveryNote,...(reason?{reason}:{})});}
function validateCurrent(state:State,p:DispatchPlan){if(!orderItems(state,p.orderKey).length)throw Error("Linked sales order no longer exists.");const lines=dispatchReadiness(state,p).lines;if(lines.some(l=>l.partial))throw Error("Saved plan contains partial PCS. Edit it to whole BDL and resubmit for approval.");if(lines.some(l=>l.invalid))throw Error("Product, colour, pack size or rack changed. Edit and resubmit this plan.");}
export function dispatchPlanAction(state:State,a:Entry){
 const actor=actorOf(a),plans=state.dispatchPlans??=[],old=plans.find(p=>p.id===a.planId);
 if(a.type==="saveDispatchPlan"){
  if(a.planId&&!old)throw Error("Dispatch plan not found.");
  if(old&&(!["Draft","Submitted","Approved","Rejected"].includes(old.status)||a.expectedVersion!==old.version))throw Error("Plan changed or is locked. Reload before editing.");
  const key=old?.orderKey||dispatchText(a.orderKey,1000,"sales order reference"),items=orderItems(state,key);if(!items.length)throw Error("Select a sales order reference.");
  if(items.some(o=>o.workflowVersion===1))throw Error("This Primary Sales order uses invoice-verified dispatch. Open its managed order workspace instead.");
  if(plans.some(p=>p.id!==old?.id&&p.orderKey===key&&!["Dispatched","Cancelled"].includes(p.status)))throw Error("An active dispatch plan already exists for this order. Open it to edit.");
  const lines=parseDispatchLines(state,a.lines),date=dispatchDate(a.date),notes=dispatchText(a.notes,2000,"Dispatch notes"),vehicle=dispatchText(a.vehicle,100,"Vehicle"),deliveryNote=dispatchText(a.deliveryNote,100,"Delivery reference"),now=new Date().toISOString();
  const shipToState=dispatchText(a.shipToState,80,"Ship To state"),truckLoad=a.truckLoad||"all";if(!["all","full","part"].includes(truckLoad))throw Error("Choose a valid truck load.");
  const id=old?.id||crypto.randomUUID();
  const p:DispatchPlan={id,ref:old?.ref||"DP-"+id.slice(0,8).toUpperCase(),orderKey:key,orderRef:items[0].ref,party:items[0].party,date,vehicle,deliveryNote,notes,shipToState,truckLoad,lines,status:"Draft",version:(old?.version||0)+1,createdAt:old?.createdAt||now,updatedAt:now,history:old?structuredClone(old.history):[]};
  audit(p,old?"Saved changes; approval reset":"Created",actor);if(old)plans[plans.indexOf(old)]=p;else plans.unshift(p);return;
 }
 if(!old)throw Error("Dispatch plan not found.");
 if(a.type==="executeDispatchPlan"&&old.status==="Dispatched")return;
 if(a.expectedVersion!==old.version)throw Error("Dispatch plan changed. Reload and review the latest version.");
 if(["Dispatched","Cancelled"].includes(old.status))throw Error("Completed or cancelled dispatch plans cannot be changed.");
 if(a.type==="submitDispatchPlan"){
  if(!["Draft","Rejected"].includes(old.status))throw Error("Only draft or rejected plans can be submitted.");validateCurrent(state,old);old.status="Submitted";old.version++;delete old.rejectionReason;audit(old,"Submitted for admin approval",actor);return;
 }
 if(a.type==="approveDispatchPlan"||a.type==="rejectDispatchPlan"){
  if(actor.role!=="Admin")throw Error("Admin approval is required.");if(old.status!=="Submitted")throw Error("Submit the plan before approval or rejection.");
  if(a.type==="rejectDispatchPlan"){const reason=dispatchText(a.reason,500,"Rejection reason");if(!reason)throw Error("Enter a reason for the dispatch team.");old.rejectionReason=reason;old.status="Rejected";old.version++;audit(old,"Rejected",actor,reason);return;}
  validateCurrent(state,old);old.status="Approved";old.approvedAt=new Date().toISOString();old.approvedBy=actor.name;old.orderSignature=orderSignature(state,old.orderKey);old.version++;audit(old,"Approved",actor);return;
 }
 if(a.type==="cancelDispatchPlan"){old.status="Cancelled";old.version++;audit(old,"Cancelled before dispatch",actor);return;}
 if(a.type!=="executeDispatchPlan")throw Error("Unknown dispatch plan action.");
 if(old.status!=="Approved")throw Error("Admin must approve this exact plan before dispatch.");
 if(orderItems(state,old.orderKey).some(o=>o.workflowVersion===1))throw Error("Invoice-verified Primary Sales orders cannot use the legacy dispatch path.");
 validateCurrent(state,old);const readiness=dispatchReadiness(state,old);
 if(readiness.changed)throw Error("Sales order fulfilment changed since approval. Edit and resubmit the plan.");
 if(!readiness.ready)throw Error("Insufficient stock: "+readiness.lines.filter(l=>l.short).map(l=>`${l.code} ${l.color}: ${l.short} PCS short`).join(", "));
 const date=dispatchDate(a.date),today=new Intl.DateTimeFormat("en-CA",{timeZone:"Asia/Kolkata",year:"numeric",month:"2-digit",day:"2-digit"}).format(new Date());if(date>today)throw Error("Actual dispatch date cannot be in the future.");
 // Stage all rack allocations first. No stock or order mutation on a failed plan.
 const allocations:{stock:Entry;pcs:number;line:DispatchPlan["lines"][number]}[]=[];
 for(const line of old.lines){let remaining=line.pcs;for(const stock of state.stock.filter(s=>s.code===line.code&&s.color===line.color&&(!line.rack||s.rack===line.rack)&&s.pcs>0).sort((a,b)=>a.rack.localeCompare(b.rack))){const pcs=Math.min(remaining,stock.pcs);if(pcs)allocations.push({stock,pcs,line});remaining-=pcs;if(!remaining)break;}if(remaining)throw Error("Stock changed; review rack availability.");}
 const dispatchId=crypto.randomUUID(),deliveryNote=old.deliveryNote||"DN-"+dispatchId.slice(0,12).toUpperCase(),items=orderItems(state,old.orderKey);let fulfilled=0,extra=0;
 const v2=items.length>0&&items.every(o=>o.pricingVersion===DISCOUNT_ENGINE_VERSION);
 const freightRows:{order:Entry;pcs:number}[]=[];if(v2)for(const line of old.lines){let left=line.pcs;for(const order of items.filter(o=>o.code===line.code&&o.color===line.color&&o.remaining>0)){const pcs=Math.min(left,order.remaining);if(pcs){freightRows.push({order,pcs});left-=pcs;}if(!left)break;}}
 if(a.applyFreight!==undefined&&typeof a.applyFreight!=="boolean")throw Error("Choose whether freight discount applies.");
 if(a.freightPercent!==undefined||a.freightAmount!==undefined)throw Error("Freight rates and amounts are set by Admin rules only.");
 const distributorId=v2?String(items[0].submitter||"").replace(/^distributor:/,""):"";
 const freight=v2?freightQuote(state,freightRows,distributorId,old.shipToState||"",String(items[0].city||""),a.applyFreight,actor.name,old.truckLoad||"all",date):undefined;
 for(const allocation of allocations){allocation.stock.pcs-=allocation.pcs;let left=allocation.pcs;
  const record=(pcs:number,order?:Entry)=>{const row={id:crypto.randomUUID(),date,ref:old.orderRef,party:old.party,orderKey:old.orderKey,...(order?{orderLineId:order.id}:{extra:true}),dispatchId,dispatchPlanId:old.id,deliveryNote,invoice:old.deliveryNote,vehicle:old.vehicle,notes:old.notes,code:allocation.line.code,color:allocation.line.color,pack:allocation.line.pack,rack:allocation.stock.rack,pcs,enteredBy:actor.name};state.dispatch.unshift(row);state.logs.unshift({...row,id:crypto.randomUUID(),type:"Dispatch",team:actor.name});};
  for(const order of items.filter(o=>o.code===allocation.line.code&&o.color===allocation.line.color&&o.remaining>0)){const pcs=Math.min(left,order.remaining);if(pcs){order.remaining-=pcs;left-=pcs;fulfilled+=pcs;record(pcs,order);}if(!left)break;}
  if(left){extra+=left;record(left);}
 }
 old.status="Dispatched";old.dispatchId=dispatchId;old.fulfilledPcs=fulfilled;old.extraPcs=extra;old.actualDate=date;old.dispatchedAt=new Date().toISOString();if(freight)old.freightV2=freight;old.version++;audit(old,"Dispatch confirmed",actor);
}