import {apply,type State,type Entry} from "./operations";
import {orderKey} from "./order-groups";
import {freightQuote,primaryDiscountGate} from "./discount-v2-pricing";
import {DISCOUNT_ENGINE_VERSION,pricingVersion} from "./discount-v2";
import {managedNoteDocument} from "./primary-workflow-documents";
import {commercialTotals} from "./commercial-documents";
import {evaluateCredit} from "./primary-workflow-credit";
import {blankManagedNote,requiresCommercialReview} from "./primary-workflow-blank-document";
import {preserveOrderVersion,scaleSavedOrderLine} from "./primary-workflow-amendments";
import {priceNewPrimaryOrder} from "./new-primary-pricing";
import {cartSignature} from "./primary-sales-cart";
import {policyKey,validatePolicy} from "./primary-workflow-policy";
import {workflow,existingWorkflow,orderRows,stockAvailability,integer,inputText,event,now,openNote,pendingPcs,type ManagedWorkflow,type ManagedNote,type ManagedOrder,type NoteLine,type Reservation} from "./primary-workflow-model";

type Action=Record<string,unknown>;
type Actor={name:string;role:"Admin"|"Distributor";distributorId?:string};
function required(ok:unknown,message:string):asserts ok{if(!ok)throw Error(message)}
const number=(n:unknown,label:string,min=1)=>{if(!integer(n,min))throw Error(`Enter a valid ${label} in PCS.`);return n as number};
const actorName=(a:Actor)=>a.role==="Admin"?"Admin":`distributor:${a.distributorId}`;
function admin(a:Actor){if(a.role!=="Admin")throw Error("Admin confirmation is required for this action.");}
function order(s:State,a:Action,who:Actor){const key=inputText(a.key,1500,"sales order reference",true),o=workflow(s).orders[key];if(!o||who.role==="Distributor"&&o.distributorId!==who.distributorId)throw Error("Sales order not found.");return o;}
function note(s:State,a:Action){const n=workflow(s).notes.find(n=>n.id===a.noteId);if(!n)throw Error("Dispatch note not found.");if(a.expectedVersion!==n.version)throw Error("Dispatch note changed. Reload and review it.");return n;}
function mutateOrder(s:State,o:ManagedOrder,status:ManagedOrder["status"],actor:Actor,reason=""){
 o.status=status;o.updatedAt=now();o.version++;o.reason=reason;
 for(const row of orderRows(s,o.key))row.workflowStatus=status;
 event(workflow(s),actorName(actor),actor.role,`Order ${status}`,[o.key],undefined,reason);
}
function availableFor(s:State,line:Entry){return stockAvailability(s).filter(r=>r.code===line.code&&r.color===line.color&&r.pack===line.packedAt);}
function lineOf(s:State,lineId:unknown){const row=s.orders.find(x=>x.id===lineId);if(!row||row.workflowVersion!==1)throw Error("Managed sales order line not found.");return row;}
function reserve(s:State,o:ManagedOrder,line:Entry,qty:number,rack:string,actor:Actor){
 const w=workflow(s),previous=w.reservations.filter(r=>r.orderLineId===line.id).reduce((n,r)=>n+r.pcs,0);
 if(qty>pendingPcs(line)-previous)throw Error("Reservation exceeds the pending order balance.");
 if(line.batchRef){const lot=s.logs.find(l=>l.type==="Packing"&&l.id===line.batchRef&&l.code===line.code&&l.color===line.color);if(!lot||lot.rack!==rack)throw Error("Selected rack does not match the saved Packing lot. Verify the physical batch before reserving.");const held=w.reservations.filter(r=>s.orders.some(x=>x.id===r.orderLineId&&x.batchRef===line.batchRef)).reduce((n,r)=>n+r.pcs,0),issued=w.postings.flatMap(p=>p.lines).filter(r=>s.orders.some(x=>x.id===r.orderLineId&&x.batchRef===line.batchRef)).reduce((n,r)=>n+r.pcs,0);if(held+issued+qty>lot.pcs)throw Error("This Packing lot has insufficient uncommitted PCS. Confirm the physical batch before reserving.");}
 const stock=availableFor(s,line).find(x=>x.rack===rack);if(!stock||stock.free<qty)throw Error("Stock changed or is already reserved. Reload before confirming.");
 w.reservations.push({id:crypto.randomUUID(),orderLineId:line.id,code:line.code,color:line.color,rack,pack:line.packedAt,pcs:qty,createdAt:now(),createdBy:actorName(actor)});
}
function reservedForNote(w:ReturnType<typeof workflow>,id:string){return w.notes.filter(openNote).flatMap(n=>n.lines).filter(l=>l.reservationId===id).reduce((n,l)=>n+l.pcs-l.matchedPcs,0);}
const today=()=>new Intl.DateTimeFormat("en-CA",{timeZone:"Asia/Kolkata",year:"numeric",month:"2-digit",day:"2-digit"}).format(new Date());
function proposedCredit(s:State,n:ManagedNote){
 const sources=n.lines.map(l=>({order:lineOf(s,l.orderLineId),pcs:l.pcs}));
 if(sources.some(({order})=>requiresCommercialReview(order).length))return {payable:null,freight:undefined};
 const freight=sources.every(({order})=>order.pricingVersion===DISCOUNT_ENGINE_VERSION)?freightQuote(s,sources,n.distributorId,n.shipToState,String(sources[0].order.city||""),undefined,"Admin","all",n.date):undefined;
 const commercial=managedNoteDocument(s,{...n,freight});return {payable:commercialTotals(commercial.lines).rounded,freight};
}
function creditReview(s:State,n:ManagedNote,payable:number|null){
 const w=existingWorkflow(s),source=w.creditSources?.[n.distributorId]?.at(-1)||null;
 const decision=evaluateCredit(source,w.credit[n.distributorId],payable??0,today());
 return {source,decision:payable===null?{...decision,status:"Requires review" as const,reason:"Saved commercial terms are missing; the DN payable amount cannot be verified."}:decision};
}
const sourceIdentity=(source:ReturnType<typeof creditReview>["source"])=>source?.id|| (source?JSON.stringify(source):"");
const settingsIdentity=(settings:ManagedWorkflow["credit"][string]|undefined)=>settings?.id|| (settings?JSON.stringify(settings):"");
export function primaryAction(s:State,a:Action,who:Actor){
 const w=workflow(s),action=inputText(a.action,60,"action",true);
 if(action==="submitOrder"||action==="requestAmendment"||action==="requestCancellation"){
  const o=order(s,a,who);if(action==="submitOrder"){required(o.status==="Draft","Only a saved draft can be submitted.");const rows=orderRows(s,o.key);required(rows.length>0&&rows.every(l=>l.pricingVersion===pricingVersion(s)),"Primary discount activation or pricing changed after this draft was saved. Reopen and reprice it before final submission.");if(o.source==="Admin")required(!!o.cartQuoteSignature&&o.cartQuoteSignature===cartSignature(s,rows,o.distributorId),"Pricing or Item Master changed. Reopen this Admin draft, review current totals and save it before final submission.");const gate=primaryDiscountGate(s,rows.map(l=>({code:l.code,color:l.color,pcs:l.pcs,pack:l.packedAt,rate:l.rate})),o.distributorId,today());required(!gate.blocked,gate.reason);mutateOrder(s,o,"Submitted",who);return {order:o};}
  required(["Submitted","Approved"].includes(o.status),"This order is closed for requests.");const reason=inputText(a.reason,500,"request reason",true);event(w,actorName(who),who.role,action==="requestAmendment"?"Amendment requested":"Cancellation requested",[o.key],undefined,reason);return {order:o};
 }
 admin(who);
 if(action==="approveOrder"||action==="rejectOrder"){
  const o=order(s,a,who);required(o.status==="Submitted","Only submitted orders can be reviewed.");
  const reason=action==="rejectOrder"?inputText(a.reason,500,"rejection reason",true):"";
  mutateOrder(s,o,action==="approveOrder"?"Approved":"Rejected",who,reason);
  return {order:o,stock:action==="approveOrder"?orderRows(s,o.key).map(l=>({id:l.id,code:l.code,color:l.color,ordered:l.pcs,physical:availableFor(s,l).reduce((n,x)=>n+x.physical,0),free:availableFor(s,l).reduce((n,x)=>n+x.free,0)})):[]};
 }
 if(action==="amendQuantity"){
  const o=order(s,a,who),l=lineOf(s,a.orderLineId),direction=a.direction,pcs=number(a.pcs,"amendment quantity"),reason=inputText(a.reason,500,"amendment reason",true);
  required(["Submitted","Approved"].includes(o.status)&&orderKey(l)===o.key,"Select a line from an open submitted or approved sales order.");
  required(a.expectedVersion===o.version,"The SO changed. Reload it before recording an amendment.");
  required(direction==="increase"||direction==="decrease","Choose an increase or decrease of ordered quantity.");
  required(pcs%l.packedAt===0||a.allowLoose===true,"The change includes loose PCS; explicitly confirm the non-BDL balance.");
  if(direction==="decrease"){
   const held=w.reservations.filter(r=>r.orderLineId===l.id).reduce((n,r)=>n+r.pcs,0);
   required(pcs<=l.remaining-held,"Release uncommitted reservations before reducing this line; an open DN cannot be changed.");
   required(l.pcs-Number(l.amendedReductionPcs||0)>pcs||orderRows(s,o.key).some(row=>row.id!==l.id&&row.pcs>Number(row.amendedReductionPcs||0)),"To remove the final ordered item, use the recorded cancellation or short-closure flow.");
  }else required(!requiresCommercialReview(l).length,"Original saved pricing is incomplete; do not reprice the existing item.");
  preserveOrderVersion(s,o,who.name,reason);
  if(direction==="decrease"){l.amendedReductionPcs=Number(l.amendedReductionPcs||0)+pcs;l.shortClosedPcs=Number(l.shortClosedPcs||0)+pcs;l.remaining-=pcs;}
  else{const added=scaleSavedOrderLine(l,pcs);Object.assign(added,{id:crypto.randomUUID(),source:"Admin",createdBy:who.name,workflowVersion:1,workflowStatus:o.status,amendmentOf:l.id,amendmentAt:now(),amendedReductionPcs:0,shortClosedPcs:0});s.orders.unshift(added);}
  o.updatedAt=now();o.version++;o.reason=reason;event(w,who.name,who.role,"Order amended",[o.key],undefined,reason,`${direction} ${pcs} PCS · original line ${l.id} · original commercial snapshot retained · version ${o.version}`);
  return {order:o,originalLineId:l.id,changePcs:pcs,direction};
 }
 if(action==="addAmendmentLine"){
  const o=order(s,a,who),reason=inputText(a.reason,500,"new item amendment review",true),code=inputText(a.code,100,"new SKU",true),color=inputText(a.color,100,"new colour",true),qty=number(a.qty,"new item BDL"),original=orderRows(s,o.key)[0];
  required(["Submitted","Approved"].includes(o.status)&&a.expectedVersion===o.version,"The SO changed or is closed. Reload before adding a new item.");
  required(a.reviewedNewTerms===true,"Admin must explicitly review and accept current terms for a genuinely new SKU or colour.");
  required(!!original&&!!original.orderId&&!!original.submitter,"Original SO linkage is missing. Do not create an unlinked amendment.");
  required(!orderRows(s,o.key).some(l=>l.code===code&&l.color===color),"This SKU and colour already exists on the SO. Amend its original saved quantity instead.");
  const product=s.products.find(p=>p.code===code);required(product&&product.colors.includes(color)&&product.pack===a.confirmedPack&&product.dealerRate===a.confirmedDealerRate,"The Item Master colour, pack or dealer rate changed; review current pricing before adding the new line.");
  const preview=structuredClone(s),beforeLogs=preview.logs.length;
  apply(preview,{type:"order",unit:"BDL",code,color,qty,ref:o.ref,date:original.date,party:original.party,contact:original.contact,city:original.city,address:original.address,gstin:original.gstin,remarks:original.remarks,orderId:original.orderId});
  const fresh=preview.orders[0];priceNewPrimaryOrder(preview,[fresh],{pricingVersion:a.pricingVersion} as Entry,o.distributorId);
  const gate=primaryDiscountGate(preview,[{code,color,pcs:fresh.pcs,pack:fresh.packedAt,rate:fresh.rate}],o.distributorId,today());required(!gate.blocked,gate.reason);
  preserveOrderVersion(s,o,who.name,reason);
  Object.assign(fresh,{submitter:original.submitter,source:"Admin",createdBy:who.name,workflowVersion:1,workflowStatus:o.status,amendmentAt:now(),newTermsReviewedBy:who.name,newTermsReviewedAt:now(),requestId:original.requestId});
  s.orders.unshift(fresh);if(preview.logs.length>beforeLogs)s.logs.unshift(preview.logs[0]);
  o.updatedAt=now();o.version++;o.reason=reason;event(w,who.name,who.role,"Order amended",[o.key],undefined,reason,`New SKU/colour ${code}/${color} · ${qty} BDL · current terms independently reviewed · original lines unchanged · version ${o.version}`);
  if(!product.hsn)event(w,who.name,who.role,"Commercial document review required",[o.key],undefined,`HSN blank for ${code}; issued PDF will display an intentional blank.`);
  return {order:o,lineId:fresh.id,reviewedCurrentPricingVersion:fresh.pricingVersion};
 }
 if(action==="reserveAll"||action==="reserveSelected"){
  const o=order(s,a,who);required(o.status==="Approved","Approve the sales order before reserving stock.");
  let count=0;if(action==="reserveAll")for(const l of orderRows(s,o.key)){
   let need=pendingPcs(l)-w.reservations.filter(r=>r.orderLineId===l.id).reduce((n,r)=>n+r.pcs,0);
   for(const r of availableFor(s,l).filter(r=>!l.batchRef||s.logs.some(log=>log.type==="Packing"&&log.id===l.batchRef&&log.rack===r.rack))){const lot=l.batchRef?s.logs.find(log=>log.type==="Packing"&&log.id===l.batchRef):null,held=lot?w.reservations.filter(x=>s.orders.some(row=>row.id===x.orderLineId&&row.batchRef===lot.id)).reduce((n,x)=>n+x.pcs,0):0,issued=lot?w.postings.flatMap(p=>p.lines).filter(x=>s.orders.some(row=>row.id===x.orderLineId&&row.batchRef===lot.id)).reduce((n,x)=>n+x.pcs,0):0,pcs=Math.max(0,Math.min(need,r.free,lot?lot.pcs-held-issued:need));if(pcs>0){reserve(s,o,l,pcs,r.rack,who);count+=pcs;need-=pcs;}if(!need)break;}
  }else{
   required(Array.isArray(a.lines)&&a.lines.length>0&&a.lines.length<=100,"Select reservations to confirm.");
   for(const input of a.lines){const l=lineOf(s,input.orderLineId);required(orderKey(l)===o.key,"Selected line belongs to another sales order.");const pcs=number(input.pcs,"reservation");reserve(s,o,l,pcs,input.rack,who);count+=pcs;}
  }
  required(count>0,"No unreserved finished stock is available for this order.");event(w,who.name,who.role,"Stock reserved",[o.key],undefined,undefined,`${count} PCS`);return {order:o,reservedPcs:count};
 }
 if(action==="releaseReservation"||action==="reallocateReservation"){
  const r=w.reservations.find(r=>r.id===a.reservationId);required(r,"Reservation not found.");const l=lineOf(s,r.orderLineId),o=w.orders[orderKey(l)];required(o&&o.status==="Approved","The linked order is not available for reservation changes.");
  const qty=number(a.pcs,"release");required(qty<=r.pcs-reservedForNote(w,r.id),"A dispatch note holds this stock. Cancel or settle the note first.");
  r.pcs-=qty;if(!r.pcs)w.reservations=w.reservations.filter(x=>x.id!==r.id);
  if(action==="reallocateReservation")reserve(s,o,l,qty,inputText(a.rack,100,"new rack",true),who);
  event(w,who.name,who.role,action==="reallocateReservation"?"Reservation reallocated":"Reservation released",[o.key],undefined,undefined,`${qty} PCS`);return {order:o};
 }
 if(action==="confirmAllocation"){
  const proposal=w.allocationProposals?.find(p=>p.id===a.proposalId);required(proposal?.status==="Review","Packing proposal already handled or missing.");
  required(Array.isArray(a.lines)&&a.lines.length<=proposal.candidates.length,"Select proposed order lines or leave all stock free.");
  const ids=new Set<string>();let count=0;for(const input of a.lines){const candidate=proposal.candidates.find(c=>c.orderLineId===input.orderLineId);required(candidate&&!ids.has(candidate.orderLineId),"Select each eligible SO line once.");ids.add(candidate.orderLineId);
   const pcs=number(input.pcs,"packing allocation");required(count+pcs<=proposal.pcs,"Allocation exceeds actual packed PCS.");const l=lineOf(s,candidate.orderLineId),o=w.orders[orderKey(l)];required(o?.status==="Approved","Order changed; review packing allocation.");required(!l.batchRef||l.batchRef===proposal.packingLogId,"This packing entry is a different batch from the one saved on the SO. Review the batch before allocation.");reserve(s,o,l,pcs,proposal.rack,who);count+=pcs;}
  proposal.status="Confirmed";proposal.actor=who.name;proposal.allocated=a.lines.map(line=>({orderLineId:line.orderLineId,pcs:line.pcs}));event(w,who.name,who.role,"Packing allocation confirmed",[...new Set(proposal.candidates.filter(c=>ids.has(c.orderLineId)).map(c=>orderKey(lineOf(s,c.orderLineId))))],undefined,undefined,`${count} PCS reserved by Admin; ${proposal.pcs-count} PCS stays free.`);return {reservedPcs:count,freePcs:proposal.pcs-count};
 }
 if(action==="pushProduction"){
  const o=order(s,a,who),l=lineOf(s,a.orderLineId);required(o.status==="Approved"&&orderKey(l)===o.key,"Select an approved sales order line.");
  const pcs=number(a.pcs,"production request"),free=availableFor(s,l).reduce((n,r)=>n+r.free,0),committed=w.reservations.filter(r=>r.orderLineId===l.id).reduce((n,r)=>n+r.pcs,0),fresh=Math.max(0,pendingPcs(l)-committed-free);
  required(!w.productionRequests.some(p=>p.orderLineId===l.id&&p.status!=="Cancelled"),"An active production request already exists. Edit it instead of pushing twice.");
  const reason=inputText(a.reason??"",500,"production note"),extraPcs=Math.max(0,pcs-fresh);w.productionRequests.push({id:crypto.randomUUID(),orderLineId:l.id,code:l.code,color:l.color,pack:l.packedAt,pcs,freshPcs:fresh,extraPcs,status:"Sent",reason,createdAt:now(),createdBy:who.name,version:1});
  event(w,who.name,who.role,"Production request sent",[o.key],undefined,reason,`${pcs} PCS requested; ${fresh} PCS physically short; ${free} PCS free and uncommitted; ${extraPcs} PCS intentional extra stock`);return {freshPcs:fresh,freePcs:free,requestedPcs:pcs,extraPcs};
 }
 if(action==="editProductionRequest"){
  const request=w.productionRequests.find(p=>p.id===a.requestId);required(request&&request.version===a.expectedVersion&&request.status==="Sent","Production request changed. Reload before editing.");
  const l=lineOf(s,request.orderLineId),o=w.orders[orderKey(l)];required(o?.status==="Approved","The linked order needs review.");
  required(!s.productionPlans?.some(p=>["Released","Completed"].includes(p.status)&&p.sourceOrderKeys?.some(key=>key===o.key||orderRows(s,o.key).some(row=>key==="line:"+row.id))),"A released plan already covers this order; Production Manager review is required.");
  required(integer(a.pcs),"Choose zero to skip, or a positive whole PCS quantity.");const pcs=a.pcs as number,free=availableFor(s,l).reduce((n,r)=>n+r.free,0),reserved=w.reservations.filter(r=>r.orderLineId===l.id).reduce((n,r)=>n+r.pcs,0);
  request.pcs=pcs;request.freshPcs=Math.max(0,pendingPcs(l)-reserved-free);request.extraPcs=Math.max(0,pcs-request.freshPcs);request.status=pcs?"Sent":"Cancelled";request.version++;
  event(w,who.name,who.role,pcs?"Production request edited":"Production request skipped",[o.key],undefined,inputText(a.reason??"",500,"planning reason"),`${pcs} PCS requested, ${request.extraPcs} PCS intentional extra`);return {request};
 }
 if(action==="saveCreditSettings"){
  const id=inputText(a.distributorId,100,"distributor",true);required(w.orders&&Object.values(w.orders).some(o=>o.distributorId===id),"Select a known distributor order.");
  for(const [k,v] of [["limitPaise",a.limitPaise],["periodDays",a.periodDays],["graceDays",a.graceDays],["tolerancePaise",a.tolerancePaise]] as const)required(integer(v),`Enter non-negative ${k} explicitly.`);
  required((a.periodDays as number)+(a.graceDays as number)<=36500,"Credit period plus grace must not exceed 100 years. Review the intended due dates.");
  w.credit[id]={id:crypto.randomUUID(),limitPaise:a.limitPaise as number,periodDays:a.periodDays as number,graceDays:a.graceDays as number,tolerancePaise:a.tolerancePaise as number,updatedAt:now(),updatedBy:who.name};event(w,who.name,who.role,"Credit settings updated",[],undefined,id);return {credit:w.credit[id]};
 }
 if(action==="saveCreditSource"){
  const id=inputText(a.distributorId,100,"distributor",true),company=inputText(a.company,120,"Tally company",true),ledger=inputText(a.ledger,180,"Tally ledger",true),mapped=inputText(a.linkedLedger,180,"verified linked ledger",true),evidenceRef=inputText(a.evidenceRef,200,"Tally statement evidence reference",true);
  required(Object.values(w.orders).some(o=>o.distributorId===id&&o.company===company)&&ledger.trim().toLowerCase()===mapped.trim().toLowerCase(),"Tally statement must match the order's linked company and distributor ledger.");
  required(integer(a.outstandingPaise)&&integer(a.receivedAt,1)&&(a.receivedAt as number)<=Date.now()+60_000,"Record the actual Tally outstanding in paise and statement timestamp; no balance is assumed.");
  required(Array.isArray(a.bills)&&a.bills.length<=500,"Review every open bill or explicitly confirm none are open.");
  const ids=new Set<string>();const bills=a.bills.map((b:Record<string,unknown>)=>{const billId=inputText(b.id,100,"open bill reference",true),invoiceDate=inputText(b.invoiceDate,10,"open bill date",true);required(!ids.has(billId)&&/^\d{4}-\d\d-\d\d$/.test(invoiceDate)&&!Number.isNaN(Date.parse(invoiceDate)),"Bill IDs must be unique and dates valid.");required(integer(b.balancePaise),"Enter each open bill balance in paise.");ids.add(billId);return {id:billId,invoiceDate,balancePaise:b.balancePaise as number}});
  w.creditSources??={};w.creditSources[id]??=[];required(w.creditSources[id].length<200,"Archive reviewed credit evidence before saving more snapshots.");
  const source={id:crypto.randomUUID(),company,ledger,outstandingPaise:a.outstandingPaise as number,bills,receivedAt:a.receivedAt as number,evidenceRef,reviewedAt:now(),reviewedBy:who.name};w.creditSources[id].push(source);
  event(w,who.name,who.role,"Tally credit statement recorded",[],undefined,evidenceRef,`${id} · ${company}/${ledger} · ${source.outstandingPaise} paise outstanding · ${bills.length} open bills · source ${source.receivedAt}`);return {source};
 }
 if(action==="saveProductionPolicy"){
  const policy=validatePolicy(s,a,who.name);w.productionPolicies??={};w.productionPolicies[policyKey(policy.code,policy.color)]=policy;
  event(w,who.name,who.role,"SKU-colour production policy updated",[],undefined,undefined,`${policy.code} / ${policy.color} · auto ${policy.auto?"on":"off"}`);return {policy};
 }
 if(action==="saveTallyBatchMapping"){
  const company=inputText(a.company,120,"Tally company",true),code=inputText(a.code,100,"SKU",true),color=inputText(a.color,100,"Item Master colour",true),item=inputText(a.item,180,"exact Tally stock item",true),batch=inputText(a.batch,120,"exact Tally batch",true),reason=inputText(a.reason,500,"mapping evidence",true);
  required(Object.values(w.orders).some(o=>o.company===company)&&s.products.some(p=>p.code===code&&p.colors.includes(color)),"Choose a verified order company and existing SKU-colour combination.");
  w.tallyBatchMappings??={};w.tallyBatchMappings[JSON.stringify([company,code,color])]={company,code,color,item,batch,updatedAt:now(),updatedBy:who.name,reason};
  event(w,who.name,who.role,"Tally item/batch mapping reviewed",[],undefined,reason,`${company} · ${code}/${color} → ${item}/${batch}`);return {mapping:w.tallyBatchMappings[JSON.stringify([company,code,color])]};
 }
 if(action==="saveNote"){
  const orderKeys=a.orderKeys;required(Array.isArray(orderKeys)&&orderKeys.length>0&&orderKeys.length<=30,"Select 1–30 approved sales orders.");
  const linked=orderKeys.map(key=>order(s,{key},who));required(linked.every(o=>o.status==="Approved"),"Approve every selected sales order first.");
  const first=linked[0];required(!!first.distributorId&&!!first.company&&linked.every(o=>o.distributorId===first.distributorId&&o.company===first.company),"Orders must share a verified distributor and company before one DN can be issued.");
  const delivery=orderRows(s,first.key)[0];required(!!delivery&&linked.every(o=>{const row=orderRows(s,o.key)[0];return row&&row.party===delivery.party&&row.address===delivery.address&&row.city===delivery.city&&row.gstin===delivery.gstin}),"Orders with different buyer, ship-to or GST details need separate DNs.");
  required(Array.isArray(a.lines)&&a.lines.length>0&&a.lines.length<=100,"Select reserved lines for dispatch.");
  const lines:NoteLine[]=[];for(const row of a.lines){const r=w.reservations.find(x=>x.id===row.reservationId);required(r,"Reservation changed. Reload.");const l=lineOf(s,r.orderLineId);required(orderKeys.includes(orderKey(l)),"Reservation belongs to a different order.");const pcs=number(row.pcs,"DN quantity");required(pcs<=r.pcs-reservedForNote(w,r.id)-lines.filter(x=>x.reservationId===r.id).reduce((n,x)=>n+x.pcs,0),"DN exceeds uncommitted reserved stock.");lines.push({id:crypto.randomUUID(),orderLineId:l.id,reservationId:r.id,code:r.code,color:r.color,batchRef:l.batchRef||"",rack:r.rack,pack:r.pack,pcs,matchedPcs:0});}
  const terms=new Map<string,string>();for(const l of lines){const source=lineOf(s,l.orderLineId),key=JSON.stringify([source.code,source.color,source.packedAt]),value=JSON.stringify([source.pricingVersion,source.basicPaise/source.pcs,source.taxPaise/source.pcs,source.gstRate,source.discountV2?.dd,source.discountV2?.sid,source.discountV2?.sku,source.discountV2?.qd]);if(terms.has(key)&&terms.get(key)!==value)throw Error("Same SKU and colour has different saved prices or tax terms. Split these DNs.");terms.set(key,value);}
  const id=crypto.randomUUID(),date=inputText(a.date,10,"dispatch date",true);required(/^\d{4}-\d{2}-\d{2}$/.test(date)&&!Number.isNaN(Date.parse(date)),"Choose a valid dispatch date.");
  const n:ManagedNote={id,ref:`DN-${id.replace(/-/g,"").slice(0,12).toUpperCase()}`,orderKeys:[...new Set(orderKeys)],distributorId:first.distributorId,company:first.company,status:"Draft",lines,shipToState:inputText(a.shipToState??"",80,"delivery state"),transporter:inputText(a.transporter??"",100,"transporter"),vehicle:inputText(a.vehicle??"",50,"vehicle number"),lr:inputText(a.lr??"",100,"LR number"),date,deliveryContext:inputText(a.deliveryContext??"",200,"delivery context"),version:1,createdAt:now(),updatedAt:now()};
  w.notes.unshift(n);event(w,who.name,who.role,"DN draft created",n.orderKeys,n.id);return {note:n};
 }
 if(["submitNote","approveNote","issueNote","cancelNote","overrideCredit"].includes(action)){
  const n=note(s,a),previous=n.status;
  if(action==="submitNote")required(previous==="Draft","Only draft DNs can be submitted.");
  else if(action==="approveNote")required(previous==="Submitted","Submit the DN before approval.");
  else if(action==="issueNote"){
   required(previous==="Approved","An approved DN is required before issue.");required(!!n.company,"Tally company is unavailable; review the linked distributor ledger.");
   const quote=proposedCredit(s,n),{source:creditSource,decision}=creditReview(s,n,quote.payable),settings=w.credit[n.distributorId],settingsAt=settings?.updatedAt||"",sourceId=sourceIdentity(creditSource),settingsId=settingsIdentity(settings);
   if(decision.status==="Clear")n.creditDecision={result:"clear",reason:decision.reason,actor:"Tally credit check",at:now(),sourceAt:creditSource?.receivedAt||0,sourceId,settingsAt,settingsId,proposedPaise:quote.payable,reviewStatus:decision.status};
   else required(n.creditDecision?.result==="override"&&!!n.creditDecision.payment&&n.creditDecision.sourceAt===(creditSource?.receivedAt||0)&&n.creditDecision.sourceId===sourceId&&n.creditDecision.settingsAt===settingsAt&&n.creditDecision.settingsId===settingsId&&n.creditDecision.proposedPaise===quote.payable&&n.creditDecision.reviewStatus===decision.status&&Date.now()-Date.parse(n.creditDecision.at)<=86400000,`Dispatch credit: ${decision.status}. ${decision.reason} Revalidate this DN and its payment evidence before issue.`);
   n.freight=quote.freight;
   for(const l of n.lines){const r=w.reservations.find(r=>r.id===l.reservationId);required(r&&l.pcs-l.matchedPcs<=r.pcs,"Reservation changed. Reload before issuing.");const stock=s.stock.find(x=>x.code===l.code&&x.color===l.color&&x.rack===l.rack);required(stock&&stock.pcs>=l.pcs,"Finished stock changed. Reload before issuing.");}
   const source=n.lines.map(l=>({order:lineOf(s,l.orderLineId),pcs:l.pcs}));
   if(source.some(({order})=>requiresCommercialReview(order).length)){
    n.commercial=blankManagedNote(s,n);event(w,who.name,who.role,"Commercial document review required",n.orderKeys,n.id,"Saved pricing fields unavailable; issued DN monetary fields remain visibly blank. Invoice posting will stay blocked until verified.");
   }else{
    n.commercial=managedNoteDocument(s,n);
   }
  }else if(action==="cancelNote")required(["Draft","Submitted","Approved"].includes(previous),"Issued DNs cannot be cancelled without invoice review.");
  else if(action==="overrideCredit"){
   required(["Draft","Submitted","Approved"].includes(previous),"Issue a new DN if the issued note changed.");const reason=inputText(a.reason,500,"credit override reason",true);
   required(a.payment&&typeof a.payment==="object"&&!Array.isArray(a.payment),"A verified payment amount, date, UTR and remarks are mandatory for a DN-specific exception.");const p=a.payment as Record<string,unknown>;
   const payment={amountPaise:number(p.amountPaise,"verified payment",1),date:inputText(p.date,10,"payment date",true),utr:inputText(p.utr,100,"UTR / transaction reference",true),remarks:inputText(p.remarks,500,"payment remarks",true)};
   required(/^\d{4}-\d\d-\d\d$/.test(payment.date)&&!Number.isNaN(Date.parse(payment.date))&&payment.date<=today(),"Payment date must be a valid date not in the future.");
   const key=payment.utr.trim().toLowerCase();required(!/[;\r\n]/.test(payment.utr),"Payment reference cannot contain line breaks or semicolons.");
   const reused=w.creditPayments?.some(use=>use.noteId!==n.id&&use.utr.trim().toLowerCase()===key)||w.notes.some(other=>other.id!==n.id&&other.creditDecision?.payment?.utr.trim().toLowerCase()===key)||w.events.some(e=>e.action==="Credit override"&&e.noteId!==n.id&&e.details?.match(/ paise · \d{4}-\d\d-\d\d · ([^;]+);/)?.[1]?.trim().toLowerCase()===key);
   required(!reused,"This payment reference was already used for another DN exception.");
   const quote=proposedCredit(s,n),{source,decision}=creditReview(s,n,quote.payable);required(decision.status!=="Clear","The verified credit source already clears this DN; no payment exception is needed.");
   const settings=w.credit[n.distributorId];n.creditDecision={result:"override",reason,actor:who.name,at:now(),sourceAt:source?.receivedAt||0,sourceId:sourceIdentity(source),settingsAt:settings?.updatedAt||"",settingsId:settingsIdentity(settings),proposedPaise:quote.payable,reviewStatus:decision.status,payment};n.version++;n.updatedAt=now();w.creditPayments??=[];w.creditPayments.push({id:crypto.randomUUID(),noteId:n.id,utr:payment.utr,amountPaise:payment.amountPaise,date:payment.date,actor:who.name,at:n.creditDecision.at,reason});event(w,who.name,who.role,"Credit override",n.orderKeys,n.id,reason,`${payment.amountPaise} paise · ${payment.date} · ${payment.utr}; ${payment.remarks}; ${decision.reason}`);return {note:n,creditReview:decision};
  }
  n.status=action==="submitNote"?"Submitted":action==="approveNote"?"Approved":action==="issueNote"?"Pending Invoice":"Cancelled";n.updatedAt=now();n.version++;
  event(w,who.name,who.role,`DN ${n.status}`,n.orderKeys,n.id);return {note:n};
 }
 if(action==="shortClose"||action==="cancelOrder"){
  const o=order(s,a,who);required(action==="shortClose"?o.status==="Approved":["Submitted","Approved"].includes(o.status),"Only open orders can be closed by Admin.");const reason=inputText(a.reason,500,"closure reason",true);
  const rows=orderRows(s,o.key);required(rows.every(l=>!w.notes.filter(openNote).some(n=>n.lines.some(x=>x.orderLineId===l.id))),"A DN still holds this order. Resolve it first.");
  if(action==="cancelOrder")required(rows.every(l=>l.remaining+Number(l.shortClosedPcs||0)===l.pcs),"An invoiced order cannot be cancelled; short-close only its eligible balance.");
  for(const l of rows){l.shortClosedPcs=(l.shortClosedPcs||0)+pendingPcs(l);l.remaining=0;w.reservations=w.reservations.filter(r=>r.orderLineId!==l.id);}mutateOrder(s,o,action==="cancelOrder"?"Cancelled":"Short closed",who,reason);return {order:o};
 }
 throw Error("Unknown Primary Sales action.");
}