import {env} from "cloudflare:workers";
import type {State} from "./operations";
import {groupOrders} from "./order-groups";

const db=()=>env.DB!;
let tableReady=false;
async function ensureTable(){
 if(tableReady)return;
 await db().prepare("CREATE TABLE IF NOT EXISTS order_status_links(token TEXT PRIMARY KEY,order_key TEXT NOT NULL UNIQUE,created_at INTEGER NOT NULL)").run();
 tableReady=true;
}
const randomToken=()=>Array.from(crypto.getRandomValues(new Uint8Array(24)),b=>b.toString(16).padStart(2,"0")).join("");

// One stable, unguessable link per order. Anyone with the link can view that order's progress only.
export async function statusToken(orderKey:string){
 await ensureTable();
 await db().prepare("INSERT OR IGNORE INTO order_status_links(token,order_key,created_at) VALUES(?,?,?)").bind(randomToken(),orderKey,Date.now()).run();
 const row=await db().prepare("SELECT token FROM order_status_links WHERE order_key=?").bind(orderKey).first<{token:string}>();
 return row!.token;
}
export async function orderKeyForToken(token:string){
 if(!/^[a-f0-9]{48}$/.test(token))return null;
 await ensureTable();
 const row=await db().prepare("SELECT order_key FROM order_status_links WHERE token=?").bind(token).first<{order_key:string}>();
 return row?.order_key||null;
}

export type OrderStatusLine={code:string,name:string,color:string,pack:number,ordered:number,dispatched:number,ready:number,toMake:number};
export function buildOrderStatus(state:State,orderKey:string){
 const g=groupOrders(state.orders,state.stock).find(x=>x.key===orderKey);
 if(!g)return null;
 const free=new Map<string,number>();
 for(const x of state.stock){const k=x.code+"|"+x.color;free.set(k,(free.get(k)||0)+Number(x.pcs||0))}
 const lines:OrderStatusLine[]=g.items.map(x=>{
  const k=x.code+"|"+x.color,avail=Math.max(0,free.get(k)||0),ready=Math.min(x.remaining,avail);
  free.set(k,avail-ready);
  return {code:x.code,name:state.products.find(p=>p.code===x.code)?.name||x.code,color:x.color,pack:x.packedAt,ordered:x.pcs,dispatched:x.pcs-x.remaining,ready,toMake:x.remaining-ready};
 });
 const notes=new Map<string,{date:string,deliveryNote:string,vehicle:string,pcs:number}>();
 for(const d of state.dispatch.filter(d=>d.orderKey===orderKey)){
  const k=d.dispatchId||d.deliveryNote||d.id;const cur=notes.get(k);
  if(cur)cur.pcs+=Number(d.pcs||0);else notes.set(k,{date:d.date,deliveryNote:d.deliveryNote||d.invoice||"",vehicle:d.vehicle||"",pcs:Number(d.pcs||0)});
 }
 const sum=(f:(l:OrderStatusLine)=>number)=>lines.reduce((t,l)=>t+f(l),0);
 return {ref:g.ref,date:g.date,party:g.party,city:g.city||"",status:g.status,lines,dispatches:[...notes.values()],totals:{ordered:sum(l=>l.ordered),dispatched:sum(l=>l.dispatched),ready:sum(l=>l.ready),toMake:sum(l=>l.toMake)}};
}
