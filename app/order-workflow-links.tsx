"use client";
import type {State} from "../lib/operations";
import {orderItems} from "../lib/dispatch-plans";
import {productionSuggestions} from "../lib/production-demand";
import {planStatus} from "./dispatch-plan-detail";
export default function OrderWorkflowLinks({state,orderKey,canPlan,onProduction}:{state:State;orderKey:string;canPlan:boolean;onProduction:()=>void}){
 const plans=(state.dispatchPlans||[]).filter(p=>p.orderKey===orderKey),source="line:"+[...orderItems(state,orderKey)].sort((a,b)=>String(a.id).localeCompare(String(b.id)))[0]?.id,shortages=productionSuggestions(state).filter(s=>s.orderKeys.includes(source)&&s.short>0),production=(state.productionPlans||[]).filter(p=>p.sourceOrderKeys?.includes(source));
 return <div className="erp-card" data-testid="order-workflow-links"><h3>Connected work</h3><p>Dispatch edits require admin approval; original sales-order items and prices stay unchanged.</p><h4>Dispatch plans</h4>{plans.length?plans.map(p=><p key={p.id} data-testid={`order-dispatch-plan-${p.id}`}>{p.ref} · {planStatus(p.status)} · {p.lines.reduce((n,l)=>n+l.pcs,0)} PCS</p>):<p data-testid="order-no-dispatch-plan">No linked dispatch plan yet.</p>}
 {shortages.length>0&&<><h4>Stock shortages to plan</h4><p className="hint">Combined shortage for these SKU/colours across all affected sales orders, after stock and existing plans.</p>{shortages.map(s=><p data-testid={`order-shortage-${s.code}-${s.color}`} key={s.code+"|"+s.color}>{s.code} · {s.color}: {s.short} PCS · {s.kind==="packing"?"Mixed packing review":"Production suggested"}</p>)}</>}
 {production.length>0&&<><h4>Linked production plans</h4>{production.map(p=><p key={p.id} data-testid={`order-production-plan-${p.id}`}>PP-{p.id.slice(0,8).toUpperCase()} · {p.code} · {p.status}</p>)}</>}
 {canPlan&&(shortages.length>0||production.length>0)&&<button type="button" className="secondary" data-testid="order-review-production" onClick={onProduction}>Review production planning</button>}</div>;
}