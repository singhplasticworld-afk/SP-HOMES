"use client";
import {useLayoutEffect,useRef,useState} from "react";
import {Plus,Search} from "lucide-react";
import type {Entry} from "../lib/operations";
import {matchingChoices} from "../lib/select-search";
import styles from "./dispatch-entry.module.css";

export default function DispatchAddProduct({products,included,busy,onAdd}:{products:Entry[];included:Entry[];busy:boolean;onAdd:(code:string)=>void}){
 const [query,setQuery]=useState(""),[browse,setBrowse]=useState(false),[added,setAdded]=useState(""),[maxHeight,setMaxHeight]=useState(280);
 const search=useRef<HTMLInputElement>(null);
 const choices=matchingChoices(products.map(p=>({value:p.code,label:`${p.code} · ${p.name}`})),query),show=!!query.trim()||browse,visible=show?choices.slice(0,30):[];
 const alreadyIncluded=!!query.trim()&&matchingChoices(included.map(p=>({value:p.code,label:`${p.code} · ${p.name}`})),query).length>0;
 const add=(choice:{value:string;label:string})=>{onAdd(choice.value);setAdded(choice.label);setQuery("");setBrowse(false);search.current?.blur()};
 useLayoutEffect(()=>{if(!show)return;const viewport=window.visualViewport;
  const measure=()=>{const top=search.current?.getBoundingClientRect().top;if(top===undefined)return;setMaxHeight(Math.max(48,Math.min(280,Math.floor(top-(viewport?.offsetTop||0)-16))))};
  measure();viewport?.addEventListener("resize",measure);viewport?.addEventListener("scroll",measure);window.addEventListener("scroll",measure,true);
  return()=>{viewport?.removeEventListener("resize",measure);viewport?.removeEventListener("scroll",measure);window.removeEventListener("scroll",measure,true)};
 },[show,query,browse]);
 return <div className={styles.addSearch} data-testid="dispatch-product-picker"><label htmlFor="dispatch-add-product-search">Add another product</label><div className={styles.searchField}><Search size={19}/><input ref={search} id="dispatch-add-product-search" type="search" inputMode="search" autoComplete="off" autoCorrect="off" spellCheck={false} disabled={busy||!products.length} value={query} onChange={e=>{setQuery(e.target.value);setAdded("")}} onKeyDown={e=>{if(e.key==="Enter"){e.preventDefault();if(visible[0])add(visible[0])}else if(e.key==="Escape"){e.preventDefault();setQuery("");setBrowse(false)}}} placeholder="Type product name or code" data-testid="dispatch-add-product-search"/></div>
  {!query.trim()&&!!products.length&&<button type="button" className={styles.browse} data-testid="dispatch-browse-products" onClick={()=>setBrowse(v=>!v)} disabled={busy}>{browse?"Hide products":"Browse available products"}</button>}
  {show&&<div className={styles.results} style={{maxHeight}} role="listbox" aria-label="Products to add" data-testid="dispatch-product-results">{visible.map((choice,i)=><button key={choice.value} type="button" role="option" aria-selected={false} data-testid={`dispatch-product-result-${i}`} disabled={busy} onClick={()=>add(choice)}><Plus size={18}/><span>{choice.label}</span><small>Add</small></button>)}{!visible.length&&<p data-testid="dispatch-product-no-results">{alreadyIncluded?"Already in this plan — change its colour or BDL above.":"No matching product. Try another name or code."}</p>}{choices.length>30&&<p data-testid="dispatch-product-more-results">Showing 30 of {choices.length}. Type more to narrow the list.</p>}</div>}
  {added&&<p className={styles.added} role="status" data-testid="dispatch-product-added">{added} added. Enter BDL for a colour above.</p>}
  {!products.length&&<p className="hint" data-testid="dispatch-all-products-added">All available products are already in this plan.</p>}
 </div>;
}