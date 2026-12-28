"use client";
import {useState} from "react";
import type {Entry} from "../lib/operations";
import styles from "./product-management.module.css";
import ProductPhotoField from "./product-photo-field";

export function AdminMasterShortcuts({add,manage,discounts}:{add:()=>void;manage:()=>void;discounts:()=>void}){
 return <section className={`panel ${styles.controls}`} data-testid="admin-product-controls">
  <div><h2 data-testid="admin-product-controls-heading">Your product controls</h2><p className={styles.muted} data-testid="admin-product-controls-help">Manage products, prices, colours and extra dead-stock discounts.</p></div>
  <div className={styles.controlButtons}>
   <button type="button" className="primary" data-testid="admin-add-product" onClick={add}>Add product <small>One item at a time</small></button>
   <button type="button" className="secondary" data-testid="admin-manage-products" onClick={manage}>Manage products <small>Edit prices and colours</small></button>
   <button type="button" className="secondary" data-testid="admin-manage-discounts" onClick={discounts}>Manage discounts <small>SKU + colour offers</small></button>
  </div>
 </section>;
}

export function ProductMasterFields({value,colors,products,onChange,busy,onPhotoBusy}:{value:Entry;colors:string[];products:Entry[];onChange:(key:string,value:unknown)=>void;busy:boolean;onPhotoBusy:(busy:boolean)=>void}){
 const [search,setSearch]=useState("");
 const chosen:string[]=value.colors||[];
 const duplicate=!value.editing&&products.some(p=>p.code===String(value.code||"").trim().toUpperCase());
 return <div className={styles.fields} data-testid="product-master-fields">
  <ProductPhotoField code={value.code||""} photoId={value.photoId} onChange={id=>onChange("photoId",id)} busy={busy} onBusy={onPhotoBusy}/>
  <label>Product code / SKU<input data-testid="product-code" required maxLength={60} readOnly={!!value.editing} autoCapitalize="characters" value={value.code||""} onChange={e=>onChange("code",e.target.value.toUpperCase())}/></label>
  {value.editing&&<p className={styles.muted} data-testid="product-code-note">The code stays fixed so stock and order history remain linked.</p>}
  {duplicate&&<p className="warning" role="alert" data-testid="product-duplicate-warning">This code already exists. Cancel and use Edit on the existing product.</p>}
  <label>Product name<input data-testid="product-name" required maxLength={150} value={value.name||""} onChange={e=>onChange("name",e.target.value)}/></label>
  <label>Category<input data-testid="product-category" required maxLength={100} list="product-categories" value={value.category||""} onChange={e=>onChange("category",e.target.value)}/><datalist id="product-categories">{[...new Set<string>(products.map(p=>p.category))].map(c=><option key={c} value={c}/>)}</datalist></label>
  <label>PCS per BDL<input data-testid="product-pack" required type="number" inputMode="numeric" min="1" step="1" value={value.pack??""} onChange={e=>onChange("pack",e.target.value)}/></label>
  <label>Dealer rate / PCS (incl. GST ₹)<input data-testid="product-dealer-rate" type="number" inputMode="decimal" min="0.01" max="10000000" step=".01" value={value.dealerRate??""} onChange={e=>onChange("dealerRate",e.target.value)}/><small>A dealer rate is needed before distributors can order.</small></label>
  <fieldset><legend data-testid="product-colors-heading">Applicable colours ({chosen.length} selected)</legend>
   <input data-testid="product-color-search" aria-label="Find a colour" placeholder="Find a colour" value={search} onChange={e=>setSearch(e.target.value)} onKeyDown={e=>{if(e.key==="Enter")e.preventDefault();}}/>
   <div className={styles.colors}>{colors.filter(c=>c.toLowerCase().includes(search.toLowerCase())).map(c=><label key={c}><input data-testid={`product-color-${encodeURIComponent(c)}`} type="checkbox" checked={chosen.includes(c)} onChange={e=>onChange("colors",e.target.checked?[...chosen,c]:chosen.filter(x=>x!==c))}/>{c}</label>)}</div>
   <p className={styles.muted} data-testid="product-color-help">Select at least one. Add or retire shared colours under Product Masters → Colours. Removing a colour here may be blocked when stock or order history exists.</p>
  </fieldset>
  <details><summary data-testid="product-optional-toggle">Weight and minimum stock (optional)</summary><div>
   <label>Standard weight (g/PCS)<input data-testid="product-standard-weight" type="number" min="0.001" max="1000000" step=".001" value={value.stdWeightG??""} onChange={e=>onChange("stdWeightG",e.target.value)}/></label>
   <label>Overall minimum (BDL)<input data-testid="product-minimum" type="number" min="0" step="1" value={value.minBdl??""} onChange={e=>onChange("minBdl",e.target.value)}/></label>
  </div></details>
 </div>;
}