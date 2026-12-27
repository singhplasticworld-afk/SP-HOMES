import {money} from "./pricing";
import type {OrderGroup} from "./order-groups";

const n=(v:number)=>v.toLocaleString("en-IN");
const qty=(pcs:number,pack:number)=>pack?n(Math.floor(pcs/pack))+" BDL"+(pcs%pack?" + "+n(pcs%pack)+" PCS":""):n(pcs)+" PCS";

export function orderShareText(g:OrderGroup,product:(code:string)=>{name?:string}|undefined){
 const lines=[
  "*SP HOMES – Sales Order "+g.ref+"*",
  "Date: "+g.date,
  "Party: "+g.party+(g.city?", "+g.city:""),
  "",
  "*Items*",
  ...g.items.map((x,i)=>(i+1)+". "+x.code+" "+(product(x.code)?.name||"")+" – "+x.color+": "+qty(x.pcs,x.packedAt)+(x.remaining>0&&x.remaining<x.pcs?" (pending "+qty(x.remaining,x.packedAt)+")":"")),
  "",
  "Total ordered: "+n(g.orderedBdl)+" BDL"+(g.orderedLoose?" + "+n(g.orderedLoose)+" PCS":""),
  ...(g.pendingPcs>0?["Pending dispatch: "+n(g.pendingBdl)+" BDL"+(g.pendingLoose?" + "+n(g.pendingLoose)+" PCS":"")]:["Status: Fully dispatched"]),
  ...(g.priced?["Total incl. GST: "+money(g.grossPaise)]:[]),
  ...(g.remarks?["Note: "+g.remarks]:[]),
  "",
  "Thank you – SP HOMES, Sachin Plastics"
 ];
 return lines.join("\n");
}

// Opens the distributor's chat when a valid Indian mobile number is on the order; otherwise WhatsApp asks whom to send it to.
export function whatsappLink(text:string,contact?:string){
 const digits=String(contact||"").replace(/\D/g,"");
 const phone=digits.length===10?"91"+digits:digits.length===12&&digits.startsWith("91")?digits:"";
 return "https://wa.me/"+phone+"?text="+encodeURIComponent(text);
}
