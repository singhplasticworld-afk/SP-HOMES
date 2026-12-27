"use client";
import {useState} from "react";
import {validateDeadStockRules,type DeadStockRule} from "../lib/dead-stock";
import {money} from "../lib/pricing";
import type {PrimaryDiscountBreakdown} from "../lib/primary-discounts";
import styles from "./product-management.module.css";

export type OfferProduct={code:string;name:string;pack:number;colors:string[];dealerRate?:number;stockByColor?:Record<string,number>};
export function DeadStockRulesEditor({products,rules,onChange,schemeEnabled}:{products:OfferProduct[];rules:DeadStockRule[];onChange:(rules:DeadStockRule[])=>void;schemeEnabled:boolean}){
 const [code,setCode]=useState(""),[color,setColor]=useState(""),[percent,setPercent]=useState(""),[error,setError]=useState("");
 const product=products.find(p=>p.code===code);
 const add=()=>{
  try{const next=validateDeadStockRules([...rules,{code,color,percent,enabled:true}],products);onChange(next);setColor("");setPercent("");setError("");}catch(e){setError((e as Error).message);}
 };
 const update=(index:number,patch:Partial<DeadStockRule>)=>onChange(rules.map((r,i)=>i===index?{...r,...patch}:r));
 return <div className={styles.offers} data-testid="dead-stock-editor">
  <div className="hint" data-testid="dead-stock-explanation"><b>Extra discount for a specific SKU + colour</b><p>Applied after the normal item discount, then freight and cash discounts. Other colours keep their usual prices. Offers apply to new distributor orders until you pause or remove them; stock age is not detected automatically.</p><p>Add an offer below, then select <b>Save Discount Master</b>.</p></div>
  {!schemeEnabled&&<p className="warning" data-testid="dead-stock-disabled-notice">The discount scheme is disabled. You can save offers as drafts; enable the scheme to apply them to new orders.</p>}
  <div className={styles.offerForm} onKeyDown={e=>{if(e.key==="Enter"&&e.target instanceof HTMLInputElement)e.preventDefault();}}>
   <h3 data-testid="dead-stock-add-heading">Add a colour offer</h3>
   <label>Product / SKU<select data-testid="dead-stock-product" value={code} onChange={e=>{setCode(e.target.value);setColor("");setError("");}}><option value="">Select product</option>{products.map(p=><option key={p.code} value={p.code}>{p.code} · {p.name}</option>)}</select></label>
   <label>Colour<select data-testid="dead-stock-color" value={color} disabled={!product} onChange={e=>{setColor(e.target.value);setError("");}}><option value="">Select colour</option>{product?.colors.map(c=><option key={c}>{c}</option>)}</select></label>
   {product&&color&&<p data-testid="dead-stock-current-stock" className={styles.muted}>Finished stock: {(product.stockByColor?.[color]||0).toLocaleString("en-IN")} PCS · {product.pack} PCS / BDL</p>}
   <label>Extra discount %<input data-testid="dead-stock-percent" type="number" inputMode="decimal" min="0.01" max="100" step="0.01" placeholder="e.g. 15" value={percent} onChange={e=>setPercent(e.target.value)}/></label>
   {error&&<p className="warning" role="alert" data-testid="dead-stock-add-error">{error}</p>}
   <button data-testid="dead-stock-add" type="button" className="secondary" onClick={add}>Add offer to list</button>
  </div>
  <h3 data-testid="dead-stock-count">Colour offers ({rules.length})</h3>
  {!rules.length&&<p className="hint" data-testid="dead-stock-empty">No colour offers yet. Choose a SKU and colour above to start.</p>}
  {rules.map((r,i)=>{const p=products.find(p=>p.code===r.code);return <article className={styles.offerCard} key={JSON.stringify([r.code,r.color])} data-testid={`dead-stock-rule-${i}`}>
   <div data-testid={`dead-stock-rule-title-${i}`}><b>{r.code} · {r.color}</b><p className={styles.muted}>{p?.name}</p></div>
   <label>Extra discount %<input data-testid={`dead-stock-rule-percent-${i}`} aria-label={`${r.code} ${r.color} extra discount`} type="number" min="0.01" max="100" step=".01" value={r.percent||""} onChange={e=>update(i,{percent:Number(e.target.value)})}/></label>
   <label className={styles.check}><input data-testid={`dead-stock-rule-enabled-${i}`} type="checkbox" checked={r.enabled} onChange={e=>update(i,{enabled:e.target.checked})}/> {r.enabled?"Active offer":"Paused"}</label>
   <button type="button" data-testid={`dead-stock-rule-remove-${i}`} className="secondary" onClick={()=>onChange(rules.filter((_,index)=>index!==i))}>Remove offer</button>
  </article>})}
 </div>;
}

export function DeadStockSavings({lines}:{lines:{code:string;color:string;discount?:PrimaryDiscountBreakdown}[]}){
 const discounted=lines.filter(l=>(l.discount?.deadStockPercent||0)>0);
 if(!discounted.length)return null;
 return <div className={styles.offerSavings} data-testid="dead-stock-savings"><b>Extra colour discounts</b>{discounted.map((l,i)=><p key={i} data-testid={`dead-stock-saving-${i}`}>{l.code} · {l.color}: extra {l.discount!.deadStockPercent}% · − {money(l.discount!.deadStockDiscountPaise||0)}</p>)}</div>;
}