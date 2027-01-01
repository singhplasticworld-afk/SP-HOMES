import type {State} from "./operations";
import {orderKey} from "./order-groups";
import {pricedLine,allocatePaise,type CommercialDocument} from "./commercial-documents";
import type {ManagedNote} from "./primary-workflow-model";
export function managedNoteDocument(s:State,n:ManagedNote):CommercialDocument{
 if(n.commercial){if("missingCommercial" in n.commercial)throw Error("Saved commercial terms require Admin review before invoice matching.");return n.commercial}
 if(!n.lines.length)throw Error("DN has no reserved lines to print.");
 const ordered=n.orderKeys.map(key=>s.orders.find(o=>orderKey(o)===key)).filter(Boolean),first=ordered[0];if(!first)throw Error("Linked saved SO needs review before printing.");
 const seen=new Map<string,number>(),freightSeen=new Map<string,number>();
 const lines=n.lines.map(link=>{
  const o=s.orders.find(x=>x.id===link.orderLineId);if(!o||!n.orderKeys.includes(orderKey(o)))throw Error("DN has an unverified order allocation.");
  const priorFromNotes=s.primaryWorkflow?.notes.filter(other=>other.id!==n.id&&other.createdAt<n.createdAt&&other.status!=="Cancelled").flatMap(other=>other.lines.filter(l=>l.orderLineId===o.id).map(l=>other.status==="Matched"?l.matchedPcs:l.pcs)).reduce((t,q)=>t+q,0)||0;
  const prior=priorFromNotes+(seen.get(o.id)||0);if(prior+link.pcs>o.pcs)throw Error("DN quantity exceeds original saved SO terms.");seen.set(o.id,(seen.get(o.id)||0)+link.pcs);
  const saved=n.freight?.byOrderLine[o.id],used=freightSeen.get(o.id)||0,fd=saved?{freightPaise:allocatePaise(saved.freightPaise,used,link.pcs,saved.pcs),taxPaise:allocatePaise(saved.taxPaise,used,link.pcs,saved.pcs)}:undefined;freightSeen.set(o.id,used+link.pcs);
  return pricedLine(s,o,prior,link.pcs,link.rack,fd);
 });
 const sourceTotal=n.orderKeys.flatMap(key=>s.orders.filter(o=>orderKey(o)===key)).reduce((t,x)=>t+x.pcs-Number(x.amendedReductionPcs||0),0);
 return {kind:"dispatch",reference:n.ref,date:n.date,orderRef:n.orderKeys.map(key=>s.orders.find(o=>orderKey(o)===key)?.ref).filter(Boolean).join(", "),orderDate:ordered.map(o=>o?.date).filter(Boolean).join(", "),party:first.party,address:String(first.address||""),city:String(first.city||""),gstin:String(first.gstin||""),remarks:"",vehicle:n.vehicle,deliveryNote:n.ref,lines,partial:lines.reduce((t,l)=>t+l.pcs,0)<sourceTotal,clean:ordered.every(o=>o?.pricingVersion==="PRIMARY_UNDISCOUNTED_V1"),v2:ordered.every(o=>o?.discountV2),fdPercent:n.freight?.percent||0,so4:true,company:n.company,transporter:n.transporter,lr:n.lr};
}