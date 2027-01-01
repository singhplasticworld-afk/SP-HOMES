"use client";
import type {CartQuote,QuoteLine} from "./booking-types";
import BookingBreakdown from "./booking-breakdown";
import styles from "./booking-cart.module.css";

const types=["DD","SID","SKU","QD","FD"] as const;
export default function BookingOffers({quote,code,prices,illustrative}:{quote:CartQuote|null;code:string;prices:QuoteLine[];illustrative:boolean}){
 if(!quote||!code)return null;
 const rows=prices.length?prices:quote.lines.filter(l=>l.code===code),sku=quote.skus.find(s=>s.code===code),slab=sku?.nextSlab;
 return <section className={styles.offerPanel} data-testid="selected-sku-offers"><div className={styles.sectionTitle}><div><span className={styles.eyebrow}>SERVER-PRICED OFFER VIEW</span><h3>Eligible vs applied discounts</h3></div>{illustrative&&<span className={styles.muted}>1 BDL illustration · enter quantities for actual eligibility</span>}</div>
  <div className={styles.offerGrid}>{types.map(type=>{const rules=rows.flatMap(r=>r.offers.filter(o=>o.type===type)),eligible=rules.some(r=>r.eligible)||type==="FD"&&!!quote.freight?.eligible,applied=type!=="FD"&&rules.some(r=>r.applied),percent=type==="DD"?rows[0]?.ddPercent:type==="SID"?rows[0]?.sidPercent:type==="SKU"?rows[0]?.skuPercent:type==="QD"?rows[0]?.qdPercent:quote.freight?.percent,blocked=quote.pricingGate.blocked&&quote.pricingGate.types.includes(type);return <div className={styles.offerItem} key={type} data-testid={`offer-${type.toLowerCase()}`}><strong>{type}</strong><span>{blocked?"Qualifies · activation pending":applied?`Applied ${percent||0}%`:eligible?type==="FD"?`Conditional · ${percent||0}% at dispatch`:`Eligible · ${percent||0}%`:rules.some(r=>r.status==="expired")?"Discount rule expired":type==="QD"&&rules.some(r=>r.status==="active")?"Not yet eligible · Quantity slab not achieved":type==="SKU"&&rules.length?"Colour not eligible":rules.length?"Distributor or rule not eligible":"No applicable discount found"}</span><small>{rules[0]?.name|| (type==="FD"?quote.freight?.reason||"No freight rule":"Master conditions apply")}</small></div>})}</div>
  {slab&&slab.remainingBdl>0&&<div className={styles.slab} data-testid="next-qd-slab"><strong>Add {slab.remainingBdl} more BDL to unlock {slab.percent}% Quantity Discount.</strong><span>Next slab {slab.threshold} BDL · qualifying quantities follow saved scheme rules.</span></div>}
  {!!rows.length&&<details className={styles.calculationDrawer} data-testid="selected-sku-calculations"><summary data-testid="selected-sku-calc-toggle">View colour-wise calculation · DD → SID → SKU → QD → GST</summary>{rows.map((line,i)=><BookingBreakdown key={`${line.code}-${line.color}-${line.batchRef}-${i}`} line={line} id={`entry-${i}`}/>)}</details>}
 </section>;
}