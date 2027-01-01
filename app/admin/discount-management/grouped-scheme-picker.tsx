"use client";
import {useEffect,useMemo,useState} from "react";
import {Image as ImageIcon} from "lucide-react";
import type {GroupType} from "../../../lib/discount-scheme-groups";
import styles from "./grouped-schemes.module.css";

export type SchemeProduct={id?:string;code:string;name:string;category:string;size?:string;pack:number;dealerRate:number;colors:string[];photo?:string};
type CategoryProps={products:SchemeProduct[];selected:string[];onChange:(values:string[])=>void};
type ItemProps={products:SchemeProduct[];categories:string[];selected:string[];color:string;type:GroupType;ineligibleView?:number;onChange:(values:string[])=>void};
const unique=(values:string[])=>[...new Set(values)];

export function SchemeCategories({products,selected,onChange}:CategoryProps){
 const [open,setOpen]=useState(false),[search,setSearch]=useState("");
 const categories=useMemo(()=>unique(products.map(p=>p.category).filter(Boolean)).sort((a,b)=>a.localeCompare(b)),[products]);
 const visible=categories.filter(c=>c.toLowerCase().includes(search.trim().toLowerCase()));
 return <div className={styles.categoryPanel} data-testid="scheme-category-picker">
  <button className={styles.button} type="button" data-testid="scheme-category-open" aria-expanded={open} onClick={()=>setOpen(!open)}>Categories · {selected.length} selected</button>
  {open&&<div className={styles.categoryDropdown} data-testid="scheme-category-dropdown">
   <input className={styles.search} data-testid="scheme-category-search" aria-label="Search category" value={search} onChange={e=>setSearch(e.target.value)} placeholder="Search categories"/>
   <div className={styles.pickerActions}><button className={styles.button} type="button" data-testid="scheme-all-categories" onClick={()=>onChange(categories)}>Select all categories</button><button className={styles.button} type="button" data-testid="scheme-clear-categories" onClick={()=>onChange([])}>Clear all categories</button></div>
   <div className={styles.categoryList} role="group" aria-label="Item Master categories">{visible.map((c,i)=><label className={styles.categoryItem} key={c}><input type="checkbox" data-testid={`scheme-category-choice-${i}`} aria-label={c} checked={selected.includes(c)} onChange={()=>onChange(selected.includes(c)?selected.filter(x=>x!==c):[...selected,c])}/>{c}</label>)}{!visible.length&&<small>No matching categories.</small>}</div>
   <button className={styles.primary} data-testid="scheme-apply-categories" type="button" onClick={()=>setOpen(false)}>Apply selection</button>
  </div>}
  <div className={styles.tags} data-testid="scheme-selected-categories">{selected.map(c=><button key={c} type="button" aria-label={`Remove category ${c}`} data-testid={`scheme-remove-category-${c}`} onClick={()=>onChange(selected.filter(x=>x!==c))}>{c} ×</button>)}{!selected.length&&<small>No category filter; all existing products can be searched.</small>}</div>
 </div>;
}

export function SchemeItems({products,categories,selected,color,type,ineligibleView,onChange}:ItemProps){
 const [search,setSearch]=useState(""),[view,setView]=useState<"all"|"selected"|"ineligible">("all"),[eligibleOnly,setEligibleOnly]=useState(false),[page,setPage]=useState(0);
 useEffect(()=>{let active=true;queueMicrotask(()=>{if(active){setEligibleOnly(type==="SKU"&&!!color);setPage(0)}});return()=>{active=false}},[type,color]);
 useEffect(()=>{if(!ineligibleView)return;let active=true;queueMicrotask(()=>{if(active){setView("ineligible");setEligibleOnly(false);setPage(0);setSearch("")}});return()=>{active=false}},[ineligibleView]);
 const eligible=(p:SchemeProduct)=>type!=="SKU"||!color||p.colors.includes(color);
 const matches=products.filter(p=>view==="all"?(!categories.length||categories.includes(p.category))&&(!eligibleOnly||eligible(p))&&`${p.code} ${p.name}`.toLowerCase().includes(search.trim().toLowerCase()):view==="selected"?selected.includes(p.code):selected.includes(p.code)&&!eligible(p));
 const pages=Math.max(1,Math.ceil(matches.length/20)),currentPage=Math.min(page,pages-1),shown=matches.slice(currentPage*20,(currentPage+1)*20),selectable=matches.filter(eligible),chosen=products.filter(p=>selected.includes(p.code));
 const choose=(code:string)=>onChange(selected.includes(code)?selected.filter(c=>c!==code):unique([...selected,code]));
 const all=()=>onChange(unique([...selected,...selectable.map(p=>p.code)]));
 const show=(mode:"all"|"selected"|"ineligible")=>{setView(mode);setPage(0);setSearch("")};
 return <div className={styles.picker} data-testid="scheme-item-picker"><div className={styles.pickerTop}><h3>Search Item Master</h3><b data-testid="scheme-selected-count">{selected.length} selected SKUs</b></div>
  <div className={styles.pickerActions}><input className={styles.search} style={{flex:"1 1 210px"}} data-testid="scheme-item-search" aria-label="Search SKU code or product name" placeholder="Search by SKU code or product name" value={search} onChange={e=>{setSearch(e.target.value);setPage(0);setView("all")}}/><button className={styles.button} data-testid="scheme-select-all-filtered" type="button" disabled={!selectable.length||selectable.every(p=>selected.includes(p.code))} onClick={all}>Select all filtered eligible items</button></div>
  <div className={styles.pickerActions}><button className={styles.button} data-testid="scheme-view-selected" type="button" aria-pressed={view==="selected"} onClick={()=>show(view==="selected"?"all":"selected")}>View selected ({selected.length})</button>{type==="SKU"&&color&&<><button className={styles.button} data-testid="scheme-view-ineligible" type="button" aria-pressed={view==="ineligible"} onClick={()=>show(view==="ineligible"?"all":"ineligible")}>View ineligible ({chosen.filter(p=>!eligible(p)).length})</button><label className={styles.check}><input data-testid="scheme-eligible-only" type="checkbox" checked={eligibleOnly} onChange={e=>{setEligibleOnly(e.target.checked);setPage(0);setView("all")}}/>Eligible items only</label></>}{selected.length>0&&<button className={styles.button} data-testid="scheme-clear-selected" type="button" onClick={()=>onChange([])}>Clear all selected items</button>}</div>
  <div className={styles.productList} data-testid="scheme-product-list"><div className={styles.productHead}><span>✓</span><span>Photo</span><span>SKU</span><span>Product / size</span><span>Category</span><span>Packing / GST incl.</span><span>Colour status</span></div>{shown.map(p=>{const compatible=eligible(p),checked=selected.includes(p.code);return <label key={p.code} className={styles.itemRow} data-testid={`scheme-product-row-${p.code}`}><input type="checkbox" data-testid={`scheme-product-${p.code}`} checked={checked} disabled={!checked&&!compatible} onChange={()=>choose(p.code)}/>{p.photo?<img loading="lazy" src={p.photo} alt={p.name}/>:<span className={styles.photoFallback}><ImageIcon size={20}/></span>}<span><b>{p.code}</b></span><span>{p.name}{p.size&&<small>Size: {p.size}</small>}</span><span>{p.category||"Uncategorised"}</span><span>{p.pack} PCS/BDL<small>{Number.isFinite(p.dealerRate)?`₹${p.dealerRate.toFixed(2)} incl. GST`:"Price unavailable"}</small></span><span className={compatible?styles.eligible:styles.ineligible}>{type==="SKU"&&color?compatible?"Eligible":`${color} unavailable`:p.colors.length?`${p.colors.length} colours`:"No colours"}</span></label>})}{!shown.length&&<p className={styles.info}>No matching Item Master products. Change the filters to continue.</p>}</div>
  <div className={styles.pagination}><small data-testid="scheme-filtered-count">{matches.length} matching · {selectable.length} eligible</small><button type="button" className={styles.button} data-testid="scheme-prev-page" disabled={currentPage<=0} onClick={()=>setPage(currentPage-1)}>Previous</button><span data-testid="scheme-page-count">Page {currentPage+1} of {pages}</span><button type="button" className={styles.button} data-testid="scheme-next-page" disabled={currentPage>=pages-1} onClick={()=>setPage(currentPage+1)}>Next</button></div>
  <div className={styles.selectedList} data-testid="scheme-selected-item-tags">{chosen.map(p=><button type="button" key={p.code} data-testid={`scheme-remove-product-${p.code}`} onClick={()=>choose(p.code)} aria-label={`Remove ${p.code}`}>{p.code} · {p.name} ×</button>)}</div>
 </div>;
}