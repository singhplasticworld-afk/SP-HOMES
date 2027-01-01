import type {State,Entry} from "./operations";
import {orderKey} from "./order-groups";
export type OrderStage="Draft"|"Submitted"|"Approved"|"Rejected"|"Cancelled"|"Short closed"|"Completed";
export type NoteStage="Draft"|"Submitted"|"Approved"|"Pending Invoice"|"Mismatch"|"Matched"|"Cancelled";
export type ManagedOrder={key:string;ref:string;distributorId:string;company:string;source:"Admin"|"Distributor";creator:string;status:OrderStage;priority:string;committedDate:string;createdAt:string;updatedAt:string;reason:string;version:number;documents?:{version:number;document:import("./commercial-documents").CommercialDocument|import("./primary-workflow-blank-document").BlankCommercial;at:string;actor:string;reason:string}[]};
export type Reservation={id:string;orderLineId:string;code:string;color:string;rack:string;pack:number;pcs:number;createdAt:string;createdBy:string};
export type NoteLine={id:string;orderLineId:string;reservationId:string;code:string;color:string;rack:string;pack:number;pcs:number;matchedPcs:number};
export type ManagedNote={id:string;ref:string;orderKeys:string[];distributorId:string;company:string;status:NoteStage;lines:NoteLine[];shipToState:string;transporter:string;vehicle:string;lr:string;date:string;deliveryContext:string;creditDecision?:{result:"override"|"clear";reason:string;actor:string;at:string;sourceAt:number;sourceId?:string;settingsAt:string;settingsId?:string;proposedPaise:number|null;reviewStatus:string;payment?:{amountPaise:number;date:string;utr:string;remarks:string}};freight?:import("./discount-v2-pricing").FreightSnapshot;commercial?:import("./commercial-documents").CommercialDocument|import("./primary-workflow-blank-document").BlankCommercial;version:number;createdAt:string;updatedAt:string};
export type InvoicePosting={id:string;dnId:string;guid:string;alterId:number;number:string;company:string;matchedAt:string;actor:string;lines:{noteLineId:string;orderLineId:string;sourceLineIndex:number;batch:string;pcs:number;stockId:string}[];evidence:{reference:string;batch:string;amountPaise:number;taxPaise:number;supportingRef:string;remarks:string;sourceAt:number};final:boolean};
export type OrderEvent={id:string;at:string;actor:string;role:string;action:string;orderKeys:string[];noteId?:string;reason?:string;details?:string};
export type CreditSettings={limitPaise:number;periodDays:number;graceDays:number;tolerancePaise:number;updatedAt:string;updatedBy:string;id?:string};
export type CreditEvidence=import("./primary-workflow-credit").VerifiedCreditSource&{id?:string;evidenceRef:string;reviewedAt:string;reviewedBy:string};
export type CreditPaymentUse={id:string;noteId:string;utr:string;amountPaise:number;date:string;actor:string;at:string;reason:string};
export type ProductionRequest={id:string;orderLineId:string;code:string;color:string;pack:number;pcs:number;freshPcs:number;extraPcs:number;status:"Proposed"|"Sent"|"Cancelled";reason:string;createdAt:string;createdBy:string;version:number};
export type AllocationProposal={id:string;packingLogId:string;code:string;color:string;rack:string;pack:number;pcs:number;status:"Review"|"Confirmed";candidates:{orderLineId:string;orderRef:string;pendingPcs:number;reservedPcs:number;suggestedPcs:number}[];allocated?:{orderLineId:string;pcs:number}[];createdAt:string;actor?:string};
export type ProductionPolicy={code:string;color:string;minimumBdl:number;targetBdl:number;auto:boolean;batchBdl:number;batchRule:"Minimum Only"|"Batch Multiples";updatedAt:string;updatedBy:string};
export type TallyBatchMapping={company:string;code:string;color:string;item:string;batch:string;updatedAt:string;updatedBy:string;reason:string};
export type ManagedWorkflow={version:1;orders:Record<string,ManagedOrder>;reservations:Reservation[];notes:ManagedNote[];postings:InvoicePosting[];productionRequests:ProductionRequest[];allocationProposals?:AllocationProposal[];productionPolicies?:Record<string,ProductionPolicy>;tallyBatchMappings?:Record<string,TallyBatchMapping>;credit:Record<string,CreditSettings>;creditSources?:Record<string,CreditEvidence[]>;creditPayments?:CreditPaymentUse[];events:OrderEvent[];readNotifications:Record<string,string[]>;savedReportFilters?:Record<string,Record<string,string>>};
export const workflow=(s:State):ManagedWorkflow=>s.primaryWorkflow??={version:1,orders:{},reservations:[],notes:[],postings:[],productionRequests:[],credit:{},events:[],readNotifications:{}};
export const existingWorkflow=(s:State):ManagedWorkflow=>s.primaryWorkflow||{version:1,orders:{},reservations:[],notes:[],postings:[],productionRequests:[],credit:{},events:[],readNotifications:{}};
export const now=()=>new Date().toISOString();
export const integer=(n:unknown,min=0)=>typeof n==="number"&&Number.isSafeInteger(n)&&n>=min;
export const inputText=(v:unknown,max:number,label:string,required=false)=>{if(typeof v!=="string"||v.length>max||/[\u0000-\u001f]/.test(v)||required&&!v.trim())throw Error(`Enter valid ${label}.`);return v.trim()};
export const orderRows=(s:State,key:string)=>s.orders.filter(o=>orderKey(o)===key);
export function event(w:ManagedWorkflow,actor:string,role:string,action:string,orderKeys:string[],noteId?:string,reason?:string,details?:string){w.events.unshift({id:crypto.randomUUID(),at:now(),actor,role,action,orderKeys,...(noteId?{noteId}:{}),...(reason?{reason}:{}),...(details?{details}:{})});}
export function registerOrder(s:State,created:Entry[],details:{distributorId:string;company?:string;source:"Admin"|"Distributor";creator:string;status?:OrderStage;priority?:string;committedDate?:string}){
 if(!created.length)throw Error("No order lines were saved.");const key=orderKey(created[0]),w=workflow(s),time=now();if(w.orders[key])throw Error("This order was already registered.");
 const status=details.status||"Submitted";w.orders[key]={key,ref:String(created[0].ref),distributorId:details.distributorId,company:details.company||"",source:details.source,creator:details.creator,status,priority:details.priority||"Normal",committedDate:details.committedDate||"",createdAt:time,updatedAt:time,reason:"",version:1};
 for(const row of created)Object.assign(row,{workflowVersion:1,workflowStatus:status,source:details.source,createdBy:details.creator,distributorId:details.distributorId});
 event(w,details.creator,details.source,"Order "+status,[key]);
 const missing=created.filter(row=>!row.hsn&&!s.products.find(p=>p.code===row.code)?.hsn).map(row=>row.code);
 if(missing.length)event(w,details.creator,details.source,"Commercial document review required",[key],undefined,`HSN left blank for ${[...new Set(missing)].join(", ")}; PDF may be issued with a visible blank.`);
 return w.orders[key];
}
export const pendingPcs=(o:Entry)=>Math.max(0,Number(o.remaining)||0);
export const openNote=(n:ManagedNote)=>!["Cancelled","Matched"].includes(n.status);
export function stockAvailability(s:State){
 const w=existingWorkflow(s),held=new Map<string,number>(),key=(code:string,color:string,rack:string)=>JSON.stringify([code,color,rack]);
 const rows=s.stock.map(row=>{const physical=Number(row.pcs)||0,unusable=row.blocked===true||row.damaged===true||/blocked|damaged|unpacked/i.test(String(row.status||row.condition||"")),blocked=unusable?physical:Math.min(physical,Math.max(0,Number(row.blockedPcs||0)+Number(row.damagedPcs||0)));return {code:String(row.code),color:String(row.color),rack:String(row.rack),pack:Number(s.products.find(p=>p.code===row.code)?.pack||0),physical,blocked,reserved:0,free:0,allocatable:0}});
 // Existing approved legacy dispatch plans may have a rack or may hold unspecified racks. Treat them as committed before offering new reservations.
 for(const plan of s.dispatchPlans||[])if(plan.status==="Approved")for(const l of plan.lines){let pending=l.pcs;for(const row of rows.filter(r=>r.code===l.code&&r.color===l.color&&(!l.rack||r.rack===l.rack)).sort((a,b)=>a.rack.localeCompare(b.rack))){const k=key(row.code,row.color,row.rack),free=Math.max(0,row.physical-row.blocked-(held.get(k)||0));const pcs=Math.min(pending,free);held.set(k,(held.get(k)||0)+pcs);pending-=pcs;if(!pending)break;}}
 return rows.map(row=>{const reserved=w.reservations.filter(r=>r.code===row.code&&r.color===row.color&&r.rack===row.rack).reduce((n,r)=>n+r.pcs,0)+(held.get(key(row.code,row.color,row.rack))||0),free=Math.max(0,row.physical-row.blocked-reserved);return {...row,reserved,free,allocatable:free}});
}