"use client";
import {useState} from "react";
import {buildDeadStockBatch,type DeadStockRule} from "../lib/dead-stock";
import {money} from "../lib/pricing";
import type {PrimaryDiscountBreakdown} from "../lib/primary-discounts";
import styles from "./product-management.module.css";
import DeadStockColors from "./dead-stock-colors";

export type OfferProduct={code:string;name:string;pack:number;colors:string[];dealerRate?:number;stockByColor?:Record<string,number>};
export function DeadStockRulesEditor({products,rules,onChange,schemeEnabled}:{products:OfferProduct[];rules:DeadStockRule[];onChange:(rules:DeadStockRule[])=>void;schemeEnabled:boolean}){
 const [code,setCode]=useState(""),[colors,setColors]=useState<string[]>([]),[wholeItem,setWholeItem]=useState(false),[percent,setPercent]=useState(""),[replaceExisting,setReplaceExisting]=useState(false),[error,setError]=useState(""),[notice,setNotice]=useState("");
 const product=products.find(p=>p.code===code);
 const selected=wholeItem?(product?.colors||[]):colors;
 const existing=rules.filter(r=>r.code===code&&selected.includes(r.color)).length;
 const clearFeedback=()=>{setError("");setNotice("");setReplaceExisting(false);};
 const add=()=>{
  try{const next=buildDeadStockBatch(rules,products,code,selected,percent,replaceExisting);onChange(next);setNotice(`${percent}% extra discount prepared for ${selected.length} colour${selected.length===1?"":"s"} of ${code}. Review the offers below, then Save Discount Master.`);setColors([]);setWholeItem(false);setPercent("");setReplaceExisting(false);setError("");}catch(e){setError((e as Error).message);setNotice("");}
 };
 const update=(index:number,patch:Partial<DeadStockRule>)=>onChange(rules.map((r,i)=>i===index?{...r,...patch}:r));
 return <div className={styles.offers} data-testid="dead-stock-editor">
  <div className="hint" data-testid="dead-stock-explanation"><b>Extra discount for selected colours or a whole item</b><p>Applied after the normal item discount, then freight and cash discounts. Unselected colours keep their usual prices. Offers apply to new distributor orders until you pause or remove them; stock age is not detected automatically.</p><p>Apply offers to the list below, then select <b>Save Discount Master</b>.</p></div>
  {!schemeEnabled&&<p className="warning" data-testid="dead-stock-disabled-notice">The discount scheme is disabled. You can save offers as drafts; enable the scheme to apply them to new orders.</p>}
  <div className={styles.offerForm} onKeyDown={e=>{if(e.key==="Enter"&&e.target instanceof HTMLInputElement)e.preventDefault();}}>
   <h3 data-testid="dead-stock-add-heading">Add discounts in one step</h3>
   <label>Product / SKU<select data-testid="dead-stock-product" value={code} onChange={e=>{setCode(e.target.value);setColors([]);setWholeItem(false);clearFeedback();}}><option value="">Select product</option>{products.map(p=><option key={p.code} value={p.code}>{p.code} · {p.name}</option>)}</select></label>
   <DeadStockColors product={product} selected={selected} wholeItem={wholeItem} onSelect={next=>{setColors(next);clearFeedback();}} onScope={whole=>{if(!whole&&wholeItem)setColors([...selected]);setWholeItem(whole);clearFeedback();}}/>
   <label>Extra discount % for all selected colours<input data-testid="dead-stock-percent" type="number" inputMode="decimal" min="0.01" max="100" step="0.01" placeholder="e.g. 15" value={percent} onChange={e=>{setPercent(e.target.value);clearFeedback();}}/></label>
   {!!selected.length&&<p className="hint" data-testid="dead-stock-batch-preview">{selected.length} colour{selected.length===1?"":"s"} selected · {selected.length-existing} new offer{selected.length-existing===1?"":"s"}{existing?` · ${existing} existing offer${existing===1?"":"s"} to update`:""}. All will receive the same extra percentage.</p>}
   {existing>0&&<label className={styles.check}><input data-testid="dead-stock-replace-existing" type="checkbox" checked={replaceExisting} onChange={e=>{setReplaceExisting(e.target.checked);setError("");}}/><span>Replace the {existing} selected existing offer{existing===1?"":"s"} with this percentage and make them active.</span></label>}
   {error&&<p className="warning" role="alert" data-testid="dead-stock-add-error">{error}</p>}
   <button data-testid="dead-stock-add" type="button" className="secondary" onClick={add}>{selected.length?`Apply to ${selected.length} colour${selected.length===1?"":"s"}`:"Apply discounts to list"}</button>
  </div>
  {notice&&<p className="sfa-success" role="status" data-testid="dead-stock-batch-notice">{notice}</p>}
  <h3 data-testid="dead-stock-count">Colour offers ({rules.length})</h3>
  {!rules.length&&<p className="hint" data-testid="dead-stock-empty">No colour offers yet. Choose a SKU, then select colours or Whole item above.</p>}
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