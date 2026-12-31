"use client";
import SalesOrderItems from "./sales-order-items";
import {blankOrderGroup,commitDistributorItem,orderDraft,type DraftGroup,type DraftProduct} from "../lib/order-draft";
import {money,priceLine,rateText} from "../lib/pricing";
type Props={products:(DraftProduct&{category?:string})[];groups:DraftGroup[];entry:DraftGroup;onGroups:(groups:DraftGroup[])=>void;onEntry:(entry:DraftGroup)=>void;loading:boolean;error:string;retry:()=>void;busy?:boolean;prefix?:string;stock?:(code:string,color:string)=>number};
const n=(v:number)=>v.toLocaleString("en-IN");
export default function DistributorOrderEditor({products,groups,entry,onGroups,onEntry,loading,error,retry,busy=false,prefix="distributor-order",stock}:Props){
 return <SalesOrderItems products={products} groups={groups} entry={entry} onGroups={onGroups} onEntry={onEntry} newEntry={blankOrderGroup} commit={(g,e)=>commitDistributorItem(g,e,products)} prefix={prefix} busy={busy} loading={loading} error={error} retry={retry} stock={stock} catalogRate={p=>p.dealerRate?rateText(p.dealerRate)+" / PCS incl. GST":"Rate unavailable"}
  renderSummary={(g,p)=>{const bdl=orderDraft([g],products).lines.reduce((sum,l)=>sum+Number(l.qty),0);let amount="Check rate and quantity";try{if(p.dealerRate)amount=money(priceLine(p.dealerRate,bdl*p.pack).grossPaise);}catch{/* Submit validation remains authoritative. */}return <><b>{n(bdl)} BDL · {n(bdl*p.pack)} PCS</b><b>{amount} incl. GST</b></>;}}/>
}