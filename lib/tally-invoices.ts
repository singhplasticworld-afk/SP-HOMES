// Primary sales only. Tally billed quantity never changes stock or the dispatch balance.
import type {Entry,State} from "./operations";
export type InvoiceLine={item:string;colour:string;orderRef:string;deliveryNote:string;qtyText:string;quantity:number|null;unit:string};
export type TallyVoucher={guid:string;alterId:number;number:string;date:string;party:string;lines:InvoiceLine[]};
export type InvoiceSnapshot={month:string;through:string;receivedAt:number;vouchers:TallyVoucher[]};
export type LedgerLink={distributorId:string;ledger:string};
export const normal=(v:unknown)=>String(v??"").trim().replace(/\s+/g," ").toLowerCase();
export const dateValid=(v:unknown):v is string=>typeof v==="string"&&/^\d{4}-\d{2}-\d{2}$/.test(v)&&Number.isFinite(Date.parse(v))&&new Date(v).toISOString().slice(0,10)===v;
export const todayIndia=()=>new Intl.DateTimeFormat("en-CA",{timeZone:"Asia/Kolkata",year:"numeric",month:"2-digit",day:"2-digit"}).format(new Date());
export function monthWindows(orders:Entry[],today=todayIndia()){
 const dates=orders.map(o=>o.date).filter(dateValid).filter(d=>d<=today).sort();
 const start=(dates[0]||today).slice(0,7);
 const windows:{month:string;from:string;through:string}[]=[];
 const t=new Date(start+"-01T00:00:00Z");
 for(let i=0;t.toISOString().slice(0,7)<=today.slice(0,7);i++){
  if(i>=240)throw Error("Sales order history exceeds 20 years; confirm the Tally reconciliation period.");
  const month=t.toISOString().slice(0,7),from=month+"-01";
  const end=new Date(Date.UTC(t.getUTCFullYear(),t.getUTCMonth()+1,0)).toISOString().slice(0,10);
  windows.push({month,from,through:end>today?today:end});t.setUTCMonth(t.getUTCMonth()+1);
 }
 return windows;
}
export function normalizeUnit(raw:unknown):"PCS"|"BDL"|null{
 const u=normal(raw).replace(/\./g,"");
 if(["pcs","pc","piece","pieces","nos","no","number","numbers","ea","each"].includes(u))return "PCS";
 if(["bdl","bdls","bundle","bundles","box","boxes","box(es)","ctn","ctns","carton","cartons"].includes(u))return "BDL";
 return null;
}
const bounded=(x:unknown,max:number,field:string,required=false)=>{
 if(typeof x!=="string"||x.length>max||/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/.test(x)||(required&&!x.trim()))throw Error("Invalid Tally "+field+".");
 return x.trim();
};
export function cleanSnapshot(raw:any,window:{month:string;from:string;through:string}):TallyVoucher[]{
 if(!Array.isArray(raw)||raw.length>5000)throw Error("Invalid or oversized Tally voucher snapshot.");
 const seen=new Set<string>();let count=0;
 return raw.map((v:any)=>{
  const guid=bounded(v?.guid,150,"voucher identity",true),number=bounded(v?.number,100,"voucher number",true),party=bounded(v?.party,200,"party",true);
  if(seen.has(guid)||!dateValid(v.date)||v.date<window.from||v.date>window.through||!Number.isSafeInteger(v.alterId)||v.alterId<0||!Array.isArray(v.lines)||v.lines.length>500)throw Error("Invalid, duplicate or out-of-period Tally voucher.");
  seen.add(guid);count+=v.lines.length;if(count>15000)throw Error("Tally month exceeds the line limit. No snapshot was replaced.");
  const lines:InvoiceLine[]=v.lines.map((l:any)=>{
   if(l.quantity!==null&&(!Number.isSafeInteger(l.quantity)||l.quantity<0||l.quantity>100000000))throw Error("Invalid Tally billed quantity.");
   return {item:bounded(l.item,200,"item",true),colour:bounded(l.colour,120,"colour / batch"),orderRef:bounded(l.orderRef,120,"order reference"),deliveryNote:bounded(l.deliveryNote,120,"delivery note"),qtyText:bounded(l.qtyText,100,"quantity text"),quantity:l.quantity,unit:bounded(l.unit,40,"unit")};
  });
  return {guid,alterId:v.alterId,number,date:v.date,party,lines};
 });
}
export const noteRef=(d:Entry)=>String(d.deliveryNote||d.invoice||"");
const colourKey=(v:unknown)=>normal(v)==="mixed"?"mixed color":normal(v);
type InvoiceMatch={guid:string;number:string;date:string;pcs:number;deliveryNote:string};
export type ReconciledOrder={id:string;ref:string;party:string;date:string;code:string;name:string;colour:string;pack:number;ordered:number;dispatched:number;pendingDispatch:number;invoiced:number;outstanding:number;dispatchedUninvoiced:number;variance:string;invoices:InvoiceMatch[];deliveryNotes:string[]};
export type Unmatched={number:string;date:string;party:string;item:string;colour:string;orderRef:string;deliveryNote:string;quantity:string;reason:string};
export function reconcileInvoices(state:State,snapshots:InvoiceSnapshot[],links:LedgerLink[]=[]){
 const names=new Map(state.products.map(p=>[normal(p.code),String(p.name||p.code)]));
 const orders=state.orders.filter(o=>Number.isSafeInteger(o.pcs)&&o.pcs>0&&Number.isSafeInteger(o.packedAt)&&o.packedAt>0);
 const rows=new Map<string,ReconciledOrder>();
 for(const o of orders){
  const ordered=o.pcs,remaining=Math.max(0,Math.min(ordered,Number(o.remaining)||0));
  const notes=[...new Set(state.dispatch.filter(d=>d.orderLineId===o.id||(!d.orderLineId&&d.ref===o.ref&&d.party===o.party&&d.code===o.code&&colourKey(d.color)===colourKey(o.color))).map(noteRef).filter(Boolean))];
  rows.set(o.id,{id:o.id,ref:o.ref,party:o.party,date:o.date,code:o.code,name:names.get(normal(o.code))||o.code,colour:o.color,pack:o.packedAt,ordered,dispatched:ordered-remaining,pendingDispatch:remaining,invoiced:0,outstanding:ordered,dispatchedUninvoiced:ordered-remaining,variance:"",invoices:[],deliveryNotes:notes});
 }
 // One stable GUID across all month snapshots; an altered voucher supersedes stale copies.
 const vouchers=new Map<string,{v:TallyVoucher;at:number}>();
 for(const s of snapshots)for(const v of s.vouchers){const prev=vouchers.get(v.guid);if(!prev||v.alterId>prev.v.alterId||(v.alterId===prev.v.alterId&&s.receivedAt>prev.at))vouchers.set(v.guid,{v,at:s.receivedAt});}
 const unmatched:Unmatched[]=[];
 for(const {v} of vouchers.values())for(const l of v.lines){
  if(l.quantity===0)continue;
  const fail=(reason:string)=>unmatched.push({number:v.number,date:v.date,party:v.party,item:l.item,colour:l.colour,orderRef:l.orderRef,deliveryNote:l.deliveryNote,quantity:l.qtyText,reason});
  const unit=normalizeUnit(l.unit);
  if(!unit||l.quantity===null){fail("Unknown billed quantity / unit");continue;}
  if(!l.orderRef&&!l.deliveryNote){fail("Missing sales order or delivery-note reference");continue;}
  if(!l.colour){fail("Missing Tally batch colour");continue;}
  const candidates=orders.filter(o=>{
   const r=rows.get(o.id)!;
   const partyMatches=normal(o.party)===normal(v.party)||links.some(x=>o.submitter==="distributor:"+x.distributorId&&normal(x.ledger)===normal(v.party));
   const itemMatches=normal(o.code)===normal(l.item)||normal(names.get(normal(o.code)))===normal(l.item);
   if(!partyMatches||!itemMatches||colourKey(o.color)!==colourKey(l.colour)||v.date<o.date)return false;
   // Prefer explicit sales order number. If a delivery note is supplied and is known
   // in the app, it must not point at a conflicting order/line.
   if(l.orderRef&&normal(o.ref)!==normal(l.orderRef))return false;
   const noteMatches=r.deliveryNotes.some(n=>normal(n)===normal(l.deliveryNote));
   if(!l.orderRef)return noteMatches;
   if(l.deliveryNote){
    const known=[...rows.values()].some(x=>x.deliveryNotes.some(n=>normal(n)===normal(l.deliveryNote)));
    if(known&&!noteMatches)return false;
   }
   return true;
  });
  if(candidates.length!==1){fail(candidates.length?"Ambiguous order line; no quantity applied":"No exact party, SO / delivery note, item and colour match");continue;}
  const row=rows.get(candidates[0].id)!,pcs=l.quantity*(unit==="BDL"?row.pack:1);
  if(!Number.isSafeInteger(pcs)||!Number.isSafeInteger(row.invoiced+pcs)){fail("Billed quantity exceeds supported limit");continue;}
  row.invoiced+=pcs;row.invoices.push({guid:v.guid,number:v.number,date:v.date,pcs,deliveryNote:l.deliveryNote});
 }
 for(const row of rows.values()){
  row.outstanding=Math.max(0,row.ordered-row.invoiced);
  row.dispatchedUninvoiced=Math.max(0,row.dispatched-row.invoiced);
  row.variance=row.invoiced>row.ordered?"Invoiced exceeds ordered":row.invoiced>row.dispatched?"Invoiced exceeds dispatched":"";
 }
 return {rows:[...rows.values()],unmatched,voucherCount:vouchers.size};
}
