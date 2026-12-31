"use client";
import {money} from "../lib/pricing";
import {primaryTotals,type PrimaryDiscountBreakdown} from "../lib/primary-discounts";
import styles from "./product-management.module.css";

type SummaryLine={code:string;color:string;pcs:number;basicPaise?:number;taxPaise?:number;grossPaise?:number;discount?:PrimaryDiscountBreakdown};
const n=(value:number)=>value.toLocaleString("en-IN");

// Only saved historical snapshots may display the retired discounts.
export function DeadStockSavings({lines}:{lines:SummaryLine[]}){
 const discounted=lines.filter(l=>(l.discount?.deadStockPercent||0)>0);
 if(!discounted.length)return null;
 return <div className={styles.offerSavings} data-testid="dead-stock-savings"><b>Historical extra colour discounts</b>{discounted.map((l,i)=><p key={i} data-testid={`dead-stock-saving-${i}`}>{l.code} · {l.color}: extra {l.discount!.deadStockPercent}% · − {money(l.discount!.deadStockDiscountPaise||0)}</p>)}</div>;
}

export function PrimaryDiscountSummary({lines,showRuleTable=true}:{lines:SummaryLine[];showRuleTable?:boolean}){
 const withDiscount=lines.some(l=>l.discount),t=primaryTotals(lines);
 if(!withDiscount)return <div className="priceSummary"><span>Taxable value <b>{money(t.basicPaise)}</b></span><span>GST @ 18% <b>{money(t.taxPaise)}</b></span><span className="total">Grand total incl. GST <b>{money(t.grossPaise)}</b></span></div>;
 const items=new Map<string,{code:string;skuPcs:number;minPcs:number;percent:number;amount:number}>();
 for(const l of lines){const d=l.discount;if(!d)continue;const existing=items.get(l.code)||{code:l.code,skuPcs:d.skuPcs,minPcs:d.minPcs,percent:d.itemPercent,amount:0};existing.amount+=d.itemDiscountPaise;items.set(l.code,existing);}
 const first=lines.find(l=>l.discount)?.discount;
 return <div className="discountSummary" data-testid="historic-discount-summary">
  {showRuleTable&&items.size>0&&<div className="discountRuleTable"><h3>Agreed item discount by SKU</h3><div className="tablewrap"><table><thead><tr><th>Product</th><th>Total PCS</th><th>Minimum PCS</th><th>Saved item discount</th></tr></thead><tbody>{[...items.values()].map(r=><tr key={r.code}><td><b>{r.code}</b></td><td>{n(r.skuPcs)}</td><td>{r.minPcs?n(r.minPcs):"—"}</td><td>{r.percent?<><b>{r.percent}%</b> · {money(r.amount)}</>:r.minPcs&&r.skuPcs<r.minPcs?"Not qualified":"—"}</td></tr>)}</tbody></table></div></div>}
  <div className="priceSummary"><span>Basic before discounts <b>{money(t.originalBasicPaise)}</b></span><span>Distributor discount {first?.distributorPercent??0}% <b>− {money(t.distributorDiscountPaise)}</b></span><span>Item discount <b>− {money(t.itemDiscountPaise)}</b></span>
   {lines.some(l=>(l.discount?.deadStockPercent||0)>0)&&<span data-testid="dead-stock-total">Extra colour discount <b>− {money(t.deadStockDiscountPaise)}</b></span>}
   {t.quantityDiscountPaise>0&&<span data-testid="quantity-discount-total">Quantity discount <b>− {money(t.quantityDiscountPaise)}</b></span>}
   <span>Freight discount {first?.freightPercent??0}% <b>− {money(t.freightDiscountPaise)}</b></span><span>Cash discount {first?.cashPercent??0}% <b>− {money(t.cashDiscountPaise)}</b></span><span>Net taxable value <b>{money(t.basicPaise)}</b></span><span>GST @ 18% <b>{money(t.taxPaise)}</b></span><span className="total">Grand total incl. GST <b>{money(t.grossPaise)}</b></span>
  </div><DeadStockSavings lines={lines}/>
  {first&&(first.choices?.directTruck||first.choices?.advancePayment)&&<p className="hint">{first.choices.directTruck?"Out-of-state direct full truck: "+first.choices.destinationState+". ":""}{first.choices.advancePayment?"Advance payment selected.":""}</p>}
 </div>;
}