"use client";
import SalesOrderItems from "./sales-order-items";
import {blankOrderGroup,commitDistributorItem,orderDraft,type DraftGroup,type DraftProduct} from "../lib/order-draft";
import {money,priceLine,rateText} from "../lib/pricing";
import type {PrimaryDiscountPolicy} from "../lib/primary-discounts";
type Props={products:(DraftProduct&{category?:string})[];groups:DraftGroup[];entry:DraftGroup;onGroups:(groups:DraftGroup[])=>void;onEntry:(entry:DraftGroup)=>void;loading:boolean;error:string;retry:()=>void;discountPolicy?:PrimaryDiscountPolicy;busy?:boolean;prefix?:string;stock?:(code:string,color:string)=>number};
const n=(v:number)=>v.toLocaleString("en-IN");
export default function DistributorOrderEditor({products,groups,entry,onGroups,onEntry,loading,error,retry,discountPolicy,busy=false,prefix="distributor-order",stock}:Props){
 return <SalesOrderItems products={products} groups={groups} entry={entry} onGroups={onGroups} onEntry={onEntry} newEntry={blankOrderGroup} commit={(g,e)=>commitDistributorItem(g,e,products)} prefix={prefix} busy={busy} loading={loading} error={error} retry={retry} stock={stock} catalogRate={p=>p.dealerRate?rateText(p.dealerRate)+" / PCS incl. GST":"Rate unavailable"}
  renderInfo={(g,p,scope)=>{
   if(!discountPolicy?.enabled)return null;
   const rule=discountPolicy.items[p.code],offers=(discountPolicy.deadStock||[]).filter(r=>r.enabled&&r.code===p.code),pcs=Object.values(g.quantities).reduce((sum,q)=>sum+(Number(q)>0?Number(q)*p.pack:0),0);
   return <div>{rule&&<p className="discountEligibility" data-testid={`${prefix}-item-eligibility-${scope}-${g.id}`}>{pcs>=rule.minPcs?rule.percent+"% item discount qualified":n(pcs)+" / "+n(rule.minPcs)+" PCS for "+rule.percent+"% item discount"}</p>}{offers.length>0&&<p className="hint" data-testid={`available-color-offers-${scope}-${g.id}`}><b>Extra colour offers:</b> {offers.map(r=>r.color+" extra "+r.percent+"%").join(" · ")}. Applied after any item discount, only to these colours.</p>}</div>;
  }}
  renderSummary={(g,p)=>{const bdl=orderDraft([g],products).lines.reduce((sum,l)=>sum+Number(l.qty),0);let amount="Check rate and quantity";try{if(p.dealerRate)amount=money(priceLine(p.dealerRate,bdl*p.pack).grossPaise);}catch{/* Submit validation remains authoritative. */}return <><b>{n(bdl)} BDL · {n(bdl*p.pack)} PCS</b><b>{amount} {discountPolicy?.enabled?"list value":"incl. GST"}</b></>;}}/>
}