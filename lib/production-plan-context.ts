import type {State,Entry} from "./operations";
import {colorMinimum} from "./stock-minimums";
export function productionPlanContext(state:State,product:Entry,excludePlanId?:string){
 const sku=product.code,pack=Number(product.pack)||1;
 const sum=(entries:Entry[],color:string)=>entries.filter(r=>r.code===sku&&r.color===color).reduce((n,r)=>n+Math.max(0,Number(r.pcs)||0),0);
 const colors=[...new Set<string>([...product.colors,...state.stock.filter(r=>r.code===sku).map(r=>r.color),...state.loose.filter(r=>r.code===sku).map(r=>r.color)])];
 const stock=colors.map(color=>{
  const finished=sum(state.stock,color),loose=sum(state.loose,color),minimum=colorMinimum(product,color);
  return {color,finished,bdl:Math.floor(finished/pack),pieces:finished%pack,loose,minimum,short:Math.max(0,minimum-finished)};
 });
 // Plan date, not last edit time; preserve existing newest-first order for same-date plans.
 const history=(state.productionPlans||[]).filter(p=>p.code===sku&&p.id!==excludePlanId).sort((a,b)=>b.date.localeCompare(a.date));
 return {stock,history,finished:stock.reduce((n,r)=>n+r.finished,0),bdl:stock.reduce((n,r)=>n+r.bdl,0),pieces:stock.reduce((n,r)=>n+r.pieces,0),loose:stock.reduce((n,r)=>n+r.loose,0)};
}
