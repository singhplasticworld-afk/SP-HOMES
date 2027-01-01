import {getState,saveState,response,isOwner} from "../../../lib/state-server";
import {sameOrigin,distributor} from "../../../lib/distributor-auth";
import {orderKey} from "../../../lib/order-groups";
import {primaryAction} from "../../../lib/primary-workflow-actions";
import {verifyManagedInvoice} from "../../../lib/primary-workflow-invoice";
import {existingWorkflow,stockAvailability,orderRows} from "../../../lib/primary-workflow-model";
import {invoiceSource,invoiceCandidates,linkedLedger,linkedCreditMappings} from "../../../lib/primary-workflow-server";
import {minimumSuggestions} from "../../../lib/primary-workflow-policy";
import {validPackingLots} from "../../../lib/primary-sales-cart";
import type {State,Entry} from "../../../lib/operations";
type Principal={name:string;role:"Admin"|"Distributor";distributorId?:string};
async function principal(req:Request):Promise<Principal|null>{if(await isOwner(req))return {name:"Admin",role:"Admin"};const own=await distributor(req);return own?{name:own.firm,role:"Distributor",distributorId:own.id}:null;}
function visible(state:State,who:Principal){
 const w=existingWorkflow(state),list=Object.values(w.orders).filter(o=>who.role==="Admin"||o.distributorId===who.distributorId).sort((a,b)=>b.createdAt.localeCompare(a.createdAt));
 const keys=new Set(list.map(o=>o.key)),items=state.orders.filter(o=>keys.has(orderKey(o)));
 const notes=w.notes.filter(n=>n.orderKeys.some(key=>keys.has(key)));
 const events=w.events.filter(e=>e.orderKeys.some(key=>keys.has(key))||who.role==="Admin"&&!e.orderKeys.length).slice(0,250);
 const read=w.readNotifications[who.role==="Admin"?"Admin":"distributor:"+who.distributorId]||[];
 const notifications=events.filter(e=>who.role==="Admin"||!/(credit|stock reserved|reservation reallocated|reservation released)/i.test(e.action)).map(e=>who.role==="Admin"?{...e,read:read.includes(e.id)}:{id:e.id,at:e.at,action:e.action,orderKeys:e.orderKeys,noteId:e.noteId,read:read.includes(e.id)});
 const safeItems=items.map(x=>({id:x.id,ref:x.ref,orderId:x.orderId,code:x.code,color:x.color,batchRef:x.batchRef||"",...(who.role==="Admin"?{requestId:x.requestId||"",remarks:x.remarks||""}:{}),pcs:x.pcs,pack:x.packedAt,remaining:x.remaining,shortClosedPcs:x.shortClosedPcs||0,amendedReductionPcs:x.amendedReductionPcs||0,basicPaise:x.basicPaise,taxPaise:x.taxPaise,grossPaise:x.grossPaise,discountV2:x.discountV2?{dd:x.discountV2.dd,sid:x.discountV2.sid,sku:x.discountV2.sku,qd:x.discountV2.qd}:undefined}));
 if(who.role==="Distributor")return {orders:list.map(({company,cartQuoteSignature,...o})=>o),lines:safeItems,notes:notes.map(n=>({id:n.id,ref:n.ref,orderKeys:n.orderKeys,status:n.status,date:n.date,lines:n.lines.map(l=>({id:l.id,orderLineId:l.orderLineId,code:l.code,color:l.color,pack:l.pack,pcs:l.pcs,matchedPcs:l.matchedPcs}))})),reservations:w.reservations.filter(r=>items.some(o=>o.id===r.orderLineId)).map(({orderLineId,pcs})=>({orderLineId,pcs})),postings:w.postings.filter(p=>notes.some(n=>n.id===p.dnId)).map(p=>({dnId:p.dnId,number:p.number,matchedAt:p.matchedAt,lines:p.lines.map(l=>({orderLineId:l.orderLineId,pcs:l.pcs}))})),notifications,products:state.products.map(p=>({code:p.code,name:p.name,pack:p.pack})),limits:null};
 return {orders:list,lines:safeItems,notes,reservations:w.reservations,postings:w.postings,productionRequests:w.productionRequests,allocationProposals:w.allocationProposals||[],productionPolicies:w.productionPolicies||{},minimumSuggestions:minimumSuggestions(state),tallyBatchMappings:w.tallyBatchMappings||{},credit:w.credit,creditSources:Object.fromEntries(Object.entries(w.creditSources||{}).map(([id,history])=>[id,history.at(-1)])),savedReportFilters:w.savedReportFilters||{},notifications,stock:stockAvailability(state),packingLots:validPackingLots(state),products:state.products.map(p=>({code:p.code,name:p.name,pack:p.pack,category:p.category,colors:p.colors,hsn:p.hsn,minByColorBdl:p.minByColorBdl||{}})),legacy:state.orders.filter(o=>o.workflowVersion!==1).map(o=>({ref:o.ref,party:o.party,date:o.date,id:o.id,status:"Requires reconciliation"}))};
}
export async function GET(req:Request){const who=await principal(req);if(!who)return response({error:"Sign in to view Primary Sales."},401);try{const {state,revision}=await getState();return response({revision,...visible(state,who),...(who.role==="Admin"?{invoiceSources:await invoiceCandidates(),creditMappings:await linkedCreditMappings()}:{})})}catch{return response({error:"Primary Sales data is temporarily unavailable."},503)}}
export async function POST(req:Request){
 if(!sameOrigin(req))return response({error:"Invalid request origin."},403);
 const who=await principal(req);if(!who)return response({error:"Sign in to manage Primary Sales."},401);
 try{const text=await req.text();if(text.length>100000)return response({error:"Request exceeds the permitted size."},413);const input=JSON.parse(text) as Record<string,unknown>;
  if(!input||typeof input!=="object"||Array.isArray(input))return response({error:"Invalid Primary Sales action."},400);
  const {state,revision}=await getState();if(input.revision!==revision)return response({error:"Orders changed on another device. Reload before trying again.",revision},409);
  const next=structuredClone(state);let result:unknown;
  if(input.action==="verifyInvoice"){
   if(who.role!=="Admin")return response({error:"Only Admin can verify invoices."},403);
   const note=next.primaryWorkflow?.notes.find(n=>n.id===input.noteId);if(!note)return response({error:"DN not found."},404);
   const source=await invoiceSource(note.company,String(input.guid||""),note.distributorId);
   result=verifyManagedInvoice(next,input as never,source,who.name);
  }else if(input.action==="readNotifications"){
   const w=next.primaryWorkflow;if(!w)return response({error:"No notifications yet."},404);const ids=input.ids;if(!Array.isArray(ids)||ids.length>100||ids.some(id=>typeof id!=="string"))return response({error:"Select valid notifications."},400);
   const own=new Set(visible(next,who).notifications.map((e:Entry)=>e.id));const key=who.role==="Admin"?"Admin":"distributor:"+who.distributorId;
   w.readNotifications[key]=[...new Set([...(w.readNotifications[key]||[]),...ids.filter(id=>own.has(id))])].slice(-500);result={read:ids.length};
  }else if(input.action==="saveReportFilter"){
   if(who.role!=="Admin")return response({error:"Admin access required."},403);
   const name=input.name,filters=input.filters;
   if(typeof name!=="string"||!name.trim()||name.length>80||!filters||typeof filters!=="object"||Array.isArray(filters)||Object.keys(filters).length>16||Object.values(filters).some(v=>typeof v!=="string"||v.length>150))return response({error:"Enter a valid filter name and fields."},400);
   const saved=next.primaryWorkflow??={version:1,orders:{},reservations:[],notes:[],postings:[],productionRequests:[],credit:{},events:[],readNotifications:{}};
   if(Object.keys(saved.savedReportFilters||{}).length>=30&&!(name in(saved.savedReportFilters||{})))return response({error:"Remove an unused saved filter before adding another."},400);
   saved.savedReportFilters??={};saved.savedReportFilters[name]=filters as Record<string,string>;result={name};
  }else if(input.action==="saveCreditSource"){
   if(who.role!=="Admin")return response({error:"Admin access required for Tally credit statements."},403);
   const linked=await linkedLedger(String(input.distributorId||""),String(input.company||""));
   result=primaryAction(next,{...input,linkedLedger:linked},who);
  }else if(input.action==="issueNote"||input.action==="overrideCredit"){
   if(who.role!=="Admin")return response({error:"Admin approval required for DN credit decisions."},403);
   const note=existingWorkflow(next).notes.find(n=>n.id===input.noteId);
   if(!note)return response({error:"Dispatch Note not found."},404);
   const currentLedger=await linkedLedger(note.distributorId,note.company);
   const source=existingWorkflow(next).creditSources?.[note.distributorId]?.at(-1);
   if(source&&(source.company.trim().toLowerCase()!==note.company.trim().toLowerCase()||source.ledger.trim().toLowerCase()!==currentLedger.trim().toLowerCase()))return response({error:"The Tally company or distributor ledger mapping changed. Record a fresh statement and revalidate this DN before issue."},400);
   result=primaryAction(next,input,who);
  }else result=primaryAction(next,input,who);
  if(!await saveState(next,revision))return response({error:"Another user changed the order. Reload before continuing."},409);
  return response({revision:revision+1,result,view:visible(next,who)});
 }catch(e){const message=e instanceof Error?e.message:"Unable to process the action.";return response({error:/D1_ERROR|SQLITE|constraint/i.test(message)?"Unable to save. Existing records were not changed.":message},400)}
}