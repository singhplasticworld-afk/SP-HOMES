import type {State,Entry} from "./operations";
import {allocatePaise} from "./commercial-documents";
import {normal,normalizeUnit,type TallyVoucher} from "./tally-invoices";
import {workflow,orderRows,stockAvailability,integer,inputText,event,now,type InvoicePosting} from "./primary-workflow-model";

type Source={voucher:TallyVoucher;company:string;receivedAt:number;ledger:string};
type RequestLine={noteLineId:string;sourceLineIndex:number;batch?:string;pcs:number};
type InvoiceInput={noteId:string;expectedVersion:number;guid:string;alterId:number;lines:RequestLine[];evidence:{reference:string;batch:string;amountPaise:number;taxPaise:number;supportingRef:string;remarks:string};final:boolean};
function ensure(ok:unknown,message:string):asserts ok{if(!ok)throw Error(message)}
const stockKey=(x:{code:string;color:string;rack:string})=>JSON.stringify([x.code,x.color,x.rack]);
export function verifyManagedInvoice(s:State,input:InvoiceInput,source:Source,actor:string){
 const w=workflow(s),n=w.notes.find(x=>x.id===input.noteId);
 ensure(n&&["Pending Invoice","Mismatch"].includes(n.status),"Only an issued DN awaiting a verified Tally invoice can be matched.");
 ensure(n.commercial&&!('missingCommercial' in n.commercial&&n.commercial.missingCommercial),"Saved commercial terms are missing; invoice matching is held for an authorized financial review.");
 ensure(n.version===input.expectedVersion,"The DN changed. Reload the latest balances.");
 ensure(n.company===source.company&&source.receivedAt>0,"Tally company or sync evidence does not match the DN.");
 const v=source.voucher;ensure(v.guid===input.guid&&v.alterId===input.alterId,"Invoice changed or was revised. Review the latest Tally snapshot.");
 ensure(!!source.ledger&&normal(v.party)===normal(source.ledger),"Invoice ledger conflicts with the verified distributor mapping. No stock was posted.");
 ensure(input.final===true||input.final===false,"Confirm whether another invoice for this DN is expected.");
 ensure(Array.isArray(input.lines)&&input.lines.length>0&&input.lines.length<=n.lines.length,"Select invoice lines from this DN.");
 const evidence=input.evidence;ensure(evidence&&integer(evidence.amountPaise)&&integer(evidence.taxPaise),"Record the verified invoice total and GST in paise.");
 const reference=inputText(evidence.reference,100,"invoice reference",true),batch=inputText(evidence.batch,120,"verified batch",true),supportingRef=inputText(evidence.supportingRef,200,"supporting invoice evidence",true),remarks=inputText(evidence.remarks,500,"invoice review remarks",true);
 ensure(normal(reference)===normal(v.number),"The documented invoice number must match the synchronized voucher.");
 const previously=w.postings.filter(p=>p.guid===v.guid&&p.company===n.company);ensure(!previously.some(p=>p.alterId!==v.alterId),"An already-posted voucher was revised. Follow the authorized reversal process; stock was not changed.");
 const matched=new Set<string>(),sourceUse=new Map<number,number>();let base=0,tax=0;
 ensure(n.commercial&&!("missingCommercial" in n.commercial)&&n.commercial.lines.length===n.lines.length,"Issued DN financial snapshot is unavailable or incomplete. Admin must review it before stock posting.");
 for(const row of input.lines){
  ensure(row&&typeof row.noteLineId==="string"&&!matched.has(row.noteLineId),"Invoice lines must be selected once.");matched.add(row.noteLineId);
  const l=n.lines.find(x=>x.id===row.noteLineId),index=row.sourceLineIndex;ensure(l&&integer(index)&&index<v.lines.length,"The selected invoice line is unavailable.");
  ensure(integer(row.pcs,1)&&row.pcs<=l.pcs-l.matchedPcs,"Invoice quantity exceeds the unbilled DN balance.");
  const order=s.orders.find(x=>x.id===l.orderLineId),src=v.lines[index];ensure(order,"Original saved order line is unavailable.");
  const mapping=w.tallyBatchMappings?.[JSON.stringify([n.company,l.code,l.color])],expectedBatch=mapping?.batch||l.color;
  ensure(mapping?normal(src.item)===normal(mapping.item):normal(src.item)===normal(l.code)||normal(src.item)===normal(s.products.find(p=>p.code===l.code)?.name),"Tally stock item does not match the verified SKU mapping.");
  if(src.colour)ensure(normal(src.colour)===normal(expectedBatch),"Tally colour batch conflicts with the DN mapping. Admin evidence cannot overwrite it.");
  else ensure(normal(inputText(row.batch,120,"line-specific invoice batch",true))===normal(expectedBatch),"Document the actual Tally colour batch from the invoice before matching.");
  if(src.deliveryNote)ensure(normal(src.deliveryNote)===normal(n.ref),"Tally DN reference conflicts with this note.");
  else ensure(normal(evidence.reference)===normal(v.number)&&!!supportingRef,"Document the missing DN reference from the invoice before matching.");
  if(src.orderRef)ensure(normal(src.orderRef)===normal(order.ref),"Tally sales order reference conflicts with the saved order.");
  const unit=normalizeUnit(src.unit),quantity=src.quantity;ensure(unit&&typeof quantity==="number"&&integer(quantity),"Tally quantity or unit is unavailable. No inventory was changed.");
  const sourcePcs=quantity*(unit==="BDL"?l.pack:1);ensure(Number.isSafeInteger(sourcePcs),"Tally billed quantity is too large.");
  sourceUse.set(index,(sourceUse.get(index)||0)+row.pcs);
  const already=previously.flatMap(p=>p.lines).filter(x=>x.sourceLineIndex===index).reduce((n,x)=>n+x.pcs,0);
  ensure((sourceUse.get(index)||0)+already<=sourcePcs,"Tally invoice quantity was already used on another DN.");
  const saved=n.commercial.lines[n.lines.findIndex(x=>x.id===l.id)];
  ensure(saved&&saved.code===l.code&&saved.color===l.color&&saved.rack===l.rack&&saved.pcs===l.pcs&&integer(saved.basicPaise)&&integer(saved.taxPaise),"Issued DN line snapshot differs from the stock allocation. Admin review is required.");
  // Use the issued per-rack DN snapshot, including its original cumulative GST/FD
  // allocation. Recomputing tax per invoice row can add a paise across split racks.
  base+=allocatePaise(saved.basicPaise,l.matchedPcs,row.pcs,l.pcs);
  tax+=allocatePaise(saved.taxPaise,l.matchedPcs,row.pcs,l.pcs);
 }
 const expectedTotal=Math.round((base+tax)/100)*100;
 ensure(evidence.taxPaise===tax&&evidence.amountPaise===expectedTotal,`Invoice value does not match saved DN terms. Expected GST ${tax} paise and rounded payable ${expectedTotal} paise. Review without posting.`);
 // Preflight every source lot and source order before mutating the state. The caller commits all changes via a single revision-checked D1 state update.
 const out:InvoicePosting["lines"]=[],stockUses=new Map<string,number>(),orderUses=new Map<string,number>(),available=stockAvailability(s);
 for(const row of input.lines){const l=n.lines.find(x=>x.id===row.noteLineId)!,stock=s.stock.find(x=>x.code===l.code&&x.color===l.color&&x.rack===l.rack),key=stockKey(l),amount=(stockUses.get(key)||0)+row.pcs,lot=available.find(x=>x.code===l.code&&x.color===l.color&&x.rack===l.rack);
  ensure(stock&&lot&&stock.pcs>=amount&&lot.physical-lot.blocked>=lot.reserved,"Physical finished stock or another reservation changed. No movement was posted.");stockUses.set(key,amount);
  const order=s.orders.find(x=>x.id===l.orderLineId)!,total=(orderUses.get(order.id)||0)+row.pcs;ensure(order.remaining>=total,"Order balance changed. No invoice movement was posted.");orderUses.set(order.id,total);
  out.push({noteLineId:l.id,orderLineId:l.orderLineId,sourceLineIndex:row.sourceLineIndex,batch:source.voucher.lines[row.sourceLineIndex].colour||l.color,pcs:row.pcs,stockId:key});}
 const posting:InvoicePosting={id:crypto.randomUUID(),dnId:n.id,guid:v.guid,alterId:v.alterId,number:v.number,company:n.company,matchedAt:now(),actor,lines:out,evidence:{reference,batch,amountPaise:evidence.amountPaise,taxPaise:evidence.taxPaise,supportingRef,remarks,sourceAt:source.receivedAt},final:input.final};
 for(const row of out){const l=n.lines.find(x=>x.id===row.noteLineId)!,order=s.orders.find(x=>x.id===row.orderLineId)!,stock=s.stock.find(x=>stockKey({code:String(x.code),color:String(x.color),rack:String(x.rack)})===row.stockId)!,reservation=w.reservations.find(r=>r.id===l.reservationId);
  ensure(reservation&&reservation.pcs>=row.pcs,"Reservation changed; review before posting.");stock.pcs-=row.pcs;reservation.pcs-=row.pcs;order.remaining-=row.pcs;l.matchedPcs+=row.pcs;
  const dispatch={id:crypto.randomUUID(),date:v.date,ref:order.ref,party:order.party,deliveryNote:n.ref,orderLineId:order.id,orderKey:n.orderKeys.find(key=>orderRows(s,key).some(x=>x.id===order.id)),dispatchId:n.id,dispatchPlanId:n.id,code:l.code,color:l.color,rack:l.rack,pcs:row.pcs,pack:l.pack,invoice:v.number,invoiceGuid:v.guid,invoiceAlterId:v.alterId,verifiedAt:posting.matchedAt,verifiedBy:actor};s.dispatch.unshift(dispatch);s.logs.unshift({...dispatch,id:crypto.randomUUID(),type:"Verified invoice stock movement",team:actor});
 }
 if(input.final){for(const l of n.lines){const unbilled=l.pcs-l.matchedPcs;if(unbilled){const r=w.reservations.find(r=>r.id===l.reservationId);ensure(r&&r.pcs>=unbilled,"The short-dispatch reservation changed; review before release.");r.pcs-=unbilled;}}}
 w.reservations=w.reservations.filter(r=>r.pcs>0);w.postings.unshift(posting);n.status=input.final||n.lines.every(l=>l.matchedPcs===l.pcs)?"Matched":"Mismatch";n.updatedAt=now();n.version++;
 event(w,actor,"Admin",input.final?"Invoice verified; short balance released":"Invoice verified; balance held for review",n.orderKeys,n.id,remarks,`${out.reduce((t,x)=>t+x.pcs,0)} PCS / ${v.number}`);
 for(const key of n.orderKeys){const managed=w.orders[key];if(managed?.status==="Approved"&&orderRows(s,key).every(l=>l.remaining===0)){managed.status="Completed";managed.updatedAt=now();managed.version++;for(const l of orderRows(s,key))l.workflowStatus="Completed";event(w,actor,"Admin","Order completed",[key],n.id)}}
 return {note:n,posting};
}