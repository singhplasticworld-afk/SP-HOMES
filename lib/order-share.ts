import {money} from "./pricing";
import type {OrderGroup} from "./order-groups";

const n=(v:number)=>v.toLocaleString("en-IN");
const qty=(pcs:number,pack:number)=>pack&&pcs>=pack?n(Math.floor(pcs/pack))+" BDL"+(pcs%pack?" + "+n(pcs%pack)+" PCS":""):n(pcs)+" PCS";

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

export function withStatusLink(text:string,link?:string){
 return link?text.replace("\n\nThank you","\n\nTrack your order: "+link+"\n\nThank you"):text;
}

type DispatchRow={date:string,code:string,color:string,pcs:number,pack:number,deliveryNote?:string,invoice?:string,vehicle?:string};
export function dispatchShareText(g:OrderGroup,rows:DispatchRow[],product:(code:string)=>{name?:string}|undefined,link?:string){
 const first=rows[0];
 return [
  "*SP HOMES – Goods Dispatched*",
  "Order: "+g.ref+" · "+g.party,
  "Date: "+first.date,
  "Delivery note: "+(first.deliveryNote||first.invoice||"—"),
  "Vehicle: "+(first.vehicle||"Not recorded"),
  "",
  "*Items sent*",
  ...rows.map((r,i)=>(i+1)+". "+r.code+" "+(product(r.code)?.name||"")+" – "+r.color+": "+qty(r.pcs,r.pack)),
  "",
  "Total sent: "+n(rows.reduce((t,r)=>t+r.pcs,0))+" PCS",
  ...(g.pendingPcs>0?["Still pending: "+n(g.pendingBdl)+" BDL"+(g.pendingLoose?" + "+n(g.pendingLoose)+" PCS":"")]:["Order fully dispatched"]),
  ...(link?["","Track your order: "+link]:[]),
  "",
  "Thank you – SP HOMES, Sachin Plastics"
 ].join("\n");
}

type LowRow={code:string,color:string,pack:number,min:number,stock:number,shortage:number,overall?:boolean};
export function lowStockShareText(rows:LowRow[],product:(code:string)=>{name?:string}|undefined,date:string){
 return [
  "*SP HOMES – Low Stock List "+date+"*",
  rows.length+" item colours below minimum (all racks).",
  "",
  ...rows.map((r,i)=>(i+1)+". "+r.code+" "+(product(r.code)?.name||"")+" – "+(r.overall?"All colours":r.color)+": stock "+qty(r.stock,r.pack)+", min "+qty(r.min,r.pack)+", *make "+(r.pack?n(Math.ceil(r.shortage/r.pack))+" BDL":n(r.shortage)+" PCS")+"*"),
  "",
  "Please plan production for these items."
 ].join("\n");
}
