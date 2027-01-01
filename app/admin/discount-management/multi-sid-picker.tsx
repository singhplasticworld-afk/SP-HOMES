"use client";
import {useMemo,useState} from "react";
import styles from "./multi-sid-picker.module.css";

type Item={code:string;name:string;category:string;pack:number};
type Props={products:Item[];selected:string[];onChange:(codes:string[])=>void};
export const MAX_SID_ITEMS=500;

export default function MultiSidPicker({products,selected,onChange}:Props){
 const [categories,setCategories]=useState<string[]>([]),[search,setSearch]=useState("");
 const categoryOptions=useMemo(()=>[...new Set(products.map(p=>p.category).filter(Boolean))].sort((a,b)=>a.localeCompare(b)),[products]);
 const visible=useMemo(()=>products.filter(p=>(!categories.length||categories.includes(p.category))&&`${p.code} ${p.name}`.toLowerCase().includes(search.trim().toLowerCase())).sort((a,b)=>a.code.localeCompare(b.code)),[products,categories,search]);
 const toggleCategory=(category:string)=>setCategories(current=>current.includes(category)?current.filter(c=>c!==category):[...current,category]);
 const toggleItem=(code:string)=>onChange(selected.includes(code)?selected.filter(c=>c!==code):[...selected,code]);
 const selectAll=()=>onChange([...new Set([...selected,...visible.map(p=>p.code)])]);
 const clearMatching=()=>onChange(selected.filter(code=>!visible.some(p=>p.code===code)));
 const chosen=products.filter(p=>selected.includes(p.code));
 return <div className={styles.sidPicker} data-testid="sid-multi-picker">
  <div className={styles.sidTitle}><b>Choose categories and items</b><small>Categories filter the list. Only selected existing items receive this scheme; future items are not included.</small></div>
  <label>Search Item Master<input data-testid="rule-product-search" value={search} onChange={e=>setSearch(e.target.value)} placeholder="SKU code or product name"/></label>
  <label>Add category filter<select data-testid="rule-product-category" value="" onChange={e=>{if(e.target.value&&!categories.includes(e.target.value))toggleCategory(e.target.value)}}><option value="">Add a category</option>{categoryOptions.map(c=><option key={c} value={c}>{c}</option>)}</select></label>
  <div className={styles.sidCategories} role="group" aria-label="Filter by categories">{categoryOptions.map((c,i)=><button type="button" key={c} data-testid={`sid-category-${i}`} aria-pressed={categories.includes(c)} className={categories.includes(c)?styles.sidCategoryActive:styles.sidCategory} onClick={()=>toggleCategory(c)}>{c}</button>)}</div>
  <label>Quick add Item Master product<select data-testid="rule-product" value="" onChange={e=>{if(e.target.value&&!selected.includes(e.target.value))onChange([...selected,e.target.value])}}><option value="">Choose an item to add</option>{visible.map(p=><option key={p.code} value={p.code}>{p.code} · {p.name} · {p.pack} PCS/BDL</option>)}</select></label>
  <div className={styles.sidSelectionBar}><span data-testid="sid-filter-count">{visible.length} matching items · {selected.length} selected</span><button type="button" data-testid="sid-select-all-items" onClick={selectAll} disabled={!visible.length||visible.every(p=>selected.includes(p.code))}>Select all matching items</button><button type="button" data-testid="sid-clear-matching" onClick={clearMatching} disabled={!visible.some(p=>selected.includes(p.code))}>Clear matching</button></div>
  {selected.length>MAX_SID_ITEMS&&<p className={styles.sidLimit} data-testid="sid-selection-limit" role="alert">{selected.length} items selected. Save supports up to {MAX_SID_ITEMS} items at once. Narrow your categories or search, then clear items from this selection; no items will be silently omitted.</p>}
  <div className={styles.sidList} role="group" aria-label="Matching Item Master products" data-testid="sid-matching-items">{visible.map(p=><label key={p.code} className={styles.sidOption}><input type="checkbox" data-testid={`sid-item-${p.code}`} checked={selected.includes(p.code)} onChange={()=>toggleItem(p.code)}/><span><b>{p.code} · {p.name}</b><small>{p.category||"Uncategorised"} · {p.pack} PCS/BDL</small></span></label>)}{!visible.length&&<p>No matching items. Change the category or search.</p>}</div>
  <div className={styles.sidSelected} data-testid="sid-selected-items"><b>Selected items ({selected.length})</b>{chosen.length?<div className={styles.sidChips}>{chosen.map(p=><button type="button" key={p.code} data-testid={`sid-remove-${p.code}`} aria-label={`Remove ${p.code}`} onClick={()=>toggleItem(p.code)}>{p.code} · {p.name} <span aria-hidden="true">×</span></button>)}</div>:<p>Choose at least one item before saving.</p>}</div>
 </div>;
}