import type {State} from "./operations";

export function colourDeletionImpact(state:State,color:string){
 const products=state.products.filter(p=>p.colors.includes(color));
 const offers=(state.primaryDiscounts?.deadStock||[]).filter(r=>r.color===color).length;
 const stockPcs=state.stock.filter(r=>r.color===color).reduce((n,r)=>n+Math.max(0,Number(r.pcs)||0),0);
 const loosePcs=state.loose.filter(r=>r.color===color).reduce((n,r)=>n+Math.max(0,Number(r.pcs)||0),0);
 const historyOrders=state.orders.filter(r=>r.color===color&&!(r.remaining>0)).length;
 const blockers:string[]=[];
 if(state.orders.some(r=>r.color===color&&r.remaining>0))blockers.push("Complete or resolve pending sales orders for this colour first.");
 if(state.productionPlans?.some(p=>["Draft","Released"].includes(p.status)&&(p.rows?.some(r=>r.color===color)||Number(p.mix?.[color])>0||p.requirements?.some(r=>r.color===color)||p.reserved?.some(r=>r.color===color))))blockers.push("Complete or cancel active production plans using this colour first.");
 if(state.dispatchPlans?.some(p=>!["Dispatched","Cancelled"].includes(p.status)&&p.lines.some(r=>r.color===color)))blockers.push("Complete or cancel active dispatch plans using this colour first.");
 if(state.products.some(p=>p.innerStandard&&Object.hasOwn(p.innerStandard.mix||{},color)))blockers.push("Review or disable inner packing recipes using this colour first.");
 if(state.products.some(p=>p.assemblyBom?.some((b:{colorMode:string;fixedColor?:string})=>b.colorMode==="fixed"&&b.fixedColor===color)))blockers.push("Review assembly standards using this fixed component colour first.");
 if(state.componentStock?.some(r=>r.color===color&&r.pcs>0))blockers.push("Use or reconcile component stock for this colour first.");
 return {products:products.length,offers,stockPcs,loosePcs,historyOrders,blockers};
}

export function deleteMasterColour(state:State,color:string){
 if(!state.colors.includes(color))throw Error("Colour is no longer in the master. Refresh and try again.");
 if(color==="Mixed Color")throw Error("Mixed Color is a required item-wise option and cannot be deleted.");
 const impact=colourDeletionImpact(state,color);
 if(impact.blockers.length)throw Error(impact.blockers.join(" "));
 state.colors=state.colors.filter(c=>c!==color);
 for(const p of state.products){
  if(!p.colors.includes(color))continue;
  p.colors=p.colors.filter((c:string)=>c!==color);
  p.colorApplicabilityConfirmed=true;
  if(p.minByColorBdl)delete p.minByColorBdl[color];
  if(p.minByColor)delete p.minByColor[color];
 }
 for(const component of state.components||[])component.colors=component.colors.filter(c=>c!==color);
 if(state.manufacturing)state.manufacturing.locations=state.manufacturing.locations.filter(l=>l.color!==color);
 if(impact.offers&&state.primaryDiscounts){const settings=state.primaryDiscounts;state.primaryDiscounts={...settings,version:settings.version+1,updatedAt:Date.now(),deadStock:settings.deadStock?.filter(r=>r.color!==color)};}
 // Inventory, loose balances, stock counts, orders, dispatch and completed plans are historical records; never rewrite them.
}