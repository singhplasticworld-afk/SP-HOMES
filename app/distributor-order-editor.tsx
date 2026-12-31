"use client";
import SalesOrderItems from "./sales-order-items";
import {blankOrderGroup,commitDistributorItem,orderDraft,type DraftGroup,type DraftProduct} from "../lib/order-draft";
import {money,priceLine,rateText} from "../lib/pricing";
import type {PreviewLine} from "./use-primary-quote";
import type {CatalogueOffer} from "./use-catalogue-offers";
import styles from "./catalogue-offers.module.css";

type Props={products:(DraftProduct&{category?:string})[];groups:DraftGroup[];entry:DraftGroup;onGroups:(groups:DraftGroup[])=>void;onEntry:(entry:DraftGroup)=>void;loading:boolean;error:string;retry:()=>void;busy?:boolean;prefix?:string;stock?:(code:string,color:string)=>number;preview?:PreviewLine[];catalogueOffers?:CatalogueOffer[]};
const n=(v:number)=>v.toLocaleString("en-IN");
function Badge({offer,quote,prefix}:{offer:CatalogueOffer;quote?:PreviewLine;prefix:string}){
 const until=offer.validUntil&&Date.parse(offer.validUntil+"T00:00:00Z")-Date.now()<=7*86400000;
 return <div className={styles.offer} data-testid={`${prefix}-offer-${offer.code}-${offer.color}`}><b>{offer.color}</b><span>Net basic {money(offer.netBasicPaise)}/PCS · DD {offer.dd}% · SID {offer.sid}% · Colour {offer.sku}%</span>
 {offer.sid>0&&<small className={styles.badge}>SPECIAL ITEM OFFER</small>}{offer.sku>0&&<small className={styles.badge}>EXTRA {offer.sku}% ON {offer.color.toUpperCase()}</small>}{offer.qdSlabs.length>0&&<small className={styles.badge}>QUANTITY DISCOUNT AVAILABLE</small>}{until&&<small className={styles.badge}>SCHEME EXPIRING SOON</small>}
 {quote?.discountV2&&<small>At current order quantity: QD {quote.discountV2.qd}% · after QD {money(quote.basicPaise)} · GST {money(quote.taxPaise)}</small>}{quote?.nextSlab&&<small className={styles.next}>ADD {quote.nextSlab.addBdl} BDL TO UNLOCK {quote.nextSlab.percent}% QD</small>}
 </div>;
}
export default function DistributorOrderEditor({products,groups,entry,onGroups,onEntry,loading,error,retry,busy=false,prefix="distributor-order",stock,preview=[],catalogueOffers=[]}:Props){
 return <SalesOrderItems products={products} groups={groups} entry={entry} onGroups={onGroups} onEntry={onEntry} newEntry={blankOrderGroup} commit={(g,e)=>commitDistributorItem(g,e,products)} prefix={prefix} busy={busy} loading={loading} error={error} retry={retry} stock={stock}
  catalogRate={p=>{const first=catalogueOffers.find(x=>x.code===p.code);return p.dealerRate?rateText(p.dealerRate)+" / PCS incl. GST"+(first?` · ${money(first.netBasicPaise)} net/PCS before QD excl. GST (${first.color})`:""):"Rate unavailable"}}
  renderInfo={(g,p)=>{const offer=catalogueOffers.filter(x=>x.code===g.code),selected=offer.filter(x=>Number(g.quantities[x.color]||0)>0),visible=selected.length?selected:offer.slice(0,4);return visible.length?<div className={styles.grid} data-testid={`${prefix}-applicable-offers`}>{visible.map(o=><Badge key={o.color} offer={o} quote={preview.find(q=>q.code===o.code&&q.color===o.color)} prefix={prefix}/>)}</div>:preview.filter(l=>l.code===g.code).map(l=><small key={l.color} data-testid={`${prefix}-quote-${p.code}-${l.color}`}>{l.color}: DD {l.discountV2?.dd||0}% · SID {l.discountV2?.sid||0}% · Colour {l.discountV2?.sku||0}% · QD {l.discountV2?.qd||0}%</small>)}}
  renderSummary={(g,p)=>{const bdl=orderDraft([g],products).lines.reduce((sum,l)=>sum+Number(l.qty),0),quoted=preview.filter(l=>l.code===g.code);let amount="Check rate and quantity";try{if(quoted.length)amount=money(quoted.reduce((sum,l)=>sum+l.grossPaise,0));else if(p.dealerRate)amount=money(priceLine(p.dealerRate,bdl*p.pack).grossPaise);}catch{/* Submit validation remains authoritative. */}return <><b>{n(bdl)} BDL · {n(bdl*p.pack)} PCS</b><b>{amount} incl. GST</b></>;}}/>;
}