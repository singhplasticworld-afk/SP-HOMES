"use client";
import SalesOrderItems from "./sales-order-items";
import {commitSecondaryItem,newSecondaryGroup,secondaryOrderDraft,type SecondaryGroup} from "../lib/secondary-order-draft";
import type {SfaProduct} from "../lib/sfa";
import {money} from "../lib/pricing";
export default function SecondaryOrderProducts({products,groups,entry,onGroups,onEntry,busy}:{products:SfaProduct[];groups:SecondaryGroup[];entry:SecondaryGroup;onGroups:(v:SecondaryGroup[])=>void;onEntry:(v:SecondaryGroup)=>void;busy:boolean}){
 return <SalesOrderItems products={products} groups={groups} entry={entry} onGroups={onGroups} onEntry={onEntry} newEntry={newSecondaryGroup} commit={(g,e)=>commitSecondaryItem(g,e,products)} prefix="secondary-order" busy={busy} catalogRate={()=>"Agreed retailer rate"} rate={g=>Number(g.rate)||undefined} rateLabel="Agreed retailer rate"
  renderFields={g=><label>Agreed retailer selling rate ₹/PCS (incl. GST)<input data-testid="secondary-order-rate" required disabled={busy} type="number" min=".01" max="1000000" step=".01" inputMode="decimal" value={g.rate} onChange={e=>onEntry({...g,rate:e.target.value})}/></label>}
  renderSummary={(g,p)=>{const result=secondaryOrderDraft([g],products),bdl=result.lines.reduce((sum,l)=>sum+l.bdl,0);return <><b>{bdl.toLocaleString("en-IN")} BDL · {(bdl*p.pack).toLocaleString("en-IN")} PCS</b><b>{money(result.total)} incl. GST</b></>;}}/>
}