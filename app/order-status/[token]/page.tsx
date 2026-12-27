import type {Metadata} from "next";
import {CheckCircle2,PackageCheck,Truck,Factory} from "lucide-react";
import {BrandLogo} from "../../brand-logo";
import {getState} from "../../../lib/state-server";
import {orderKeyForToken,buildOrderStatus} from "../../../lib/order-status";

export const dynamic="force-dynamic";
export const metadata:Metadata={title:"Order Status | SP HOMES",robots:{index:false,follow:false}};
const n=(v:number)=>v.toLocaleString("en-IN");
const qty=(pcs:number,pack:number)=>pack&&pcs>=pack?n(Math.floor(pcs/pack))+" BDL"+(pcs%pack?" + "+n(pcs%pack)+" PCS":""):n(pcs)+" PCS";
const pct=(part:number,total:number)=>total?Math.round(part/total*100):0;

export default async function OrderStatusPage({params}:{params:Promise<{token:string}>}){
 const {token}=await params;
 let status=null;
 try{const key=await orderKeyForToken(token);if(key){const {state}=await getState();status=buildOrderStatus(state,key)}}catch{status=null}
 return <div className="distributor">
  <header className="distHeader"><BrandLogo/><div><strong>SP HOMES</strong><small>Order Status</small></div></header>
  <main className="distBody">
   {!status?<section className="panel" data-testid="order-status-missing"><h1>Order not found</h1><p className="hint">This link is not valid. Please ask your SP HOMES sales representative for a new link.</p></section>:<>
   <section className="panel" data-testid="order-status-summary">
    <div className="statusHead"><div><p className="date">Order {status.ref} · {status.date}</p><h1>{status.party}</h1>{status.city&&<p>{status.city}</p>}</div><span className={"pill "+(status.status==="Completed"?"greenPill":"bluePill")} data-testid="order-status-badge">{status.status==="Completed"?"Fully dispatched":status.status}</span></div>
    <div className="statusBar" aria-label="Order progress"><i className="dispatched" style={{width:pct(status.totals.dispatched,status.totals.ordered)+"%"}}/><i className="ready" style={{width:pct(status.totals.ready,status.totals.ordered)+"%"}}/></div>
    <div className="statusStats">
     <div><Truck size={20}/><small>Dispatched</small><strong data-testid="order-status-dispatched">{pct(status.totals.dispatched,status.totals.ordered)}%</strong></div>
     <div><PackageCheck size={20}/><small>Packed, ready to send</small><strong data-testid="order-status-ready">{pct(status.totals.ready,status.totals.ordered)}%</strong></div>
     <div><Factory size={20}/><small>Still in production</small><strong data-testid="order-status-to-make">{pct(status.totals.toMake,status.totals.ordered)}%</strong></div>
    </div>
   </section>
   <section className="panel"><h2>Items</h2><div className="statusItems">{status.lines.map((l,i)=><div className="statusItem" key={i} data-testid={"order-status-item-"+i}>
    <div className="statusItemHead"><div><b>{l.name}</b><small>{l.code} · {l.color}</small></div><span>{qty(l.ordered,l.pack)}</span></div>
    <div className="statusBar small"><i className="dispatched" style={{width:pct(l.dispatched,l.ordered)+"%"}}/><i className="ready" style={{width:pct(l.ready,l.ordered)+"%"}}/></div>
    <div className="statusItemNums"><span>Dispatched <b>{qty(l.dispatched,l.pack)}</b></span><span>Ready <b>{qty(l.ready,l.pack)}</b></span><span>In production <b>{qty(l.toMake,l.pack)}</b></span></div>
   </div>)}</div></section>
   <section className="panel"><h2>Dispatches</h2>{status.dispatches.length?<div className="statusItems">{status.dispatches.map((d,i)=><div className="statusItem" key={i}><div className="statusItemHead"><div><b><CheckCircle2 size={16}/> {d.deliveryNote||"Delivery"}</b><small>{d.date}{d.vehicle?" · Vehicle "+d.vehicle:""}</small></div><span>{n(d.pcs)} PCS</span></div></div>)}</div>:<p className="hint">Nothing dispatched yet. You will see delivery notes here as soon as goods leave the godown.</p>}</section>
   <p className="hint">Packed quantities are based on current finished stock in our godown and may change until dispatch.</p>
   </>}
  </main>
 </div>;
}
