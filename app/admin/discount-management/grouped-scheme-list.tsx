"use client";
import {useState} from "react";
import {Image as ImageIcon} from "lucide-react";
import {colourSwatch} from "../../../lib/colour-preview";
import type {DiscountScheme,GroupType} from "../../../lib/discount-scheme-groups";
import type {SchemeProduct} from "./grouped-scheme-picker";
import styles from "./grouped-schemes.module.css";

type Props={groups:DiscountScheme[];products:SchemeProduct[];type:GroupType;busy:boolean;onEdit:(g:DiscountScheme)=>void;onDuplicate:(g:DiscountScheme)=>void;onStatus:(g:DiscountScheme,status:"active"|"inactive"|"archived")=>void};
export default function GroupedSchemeList({groups,products,type,busy,onEdit,onDuplicate,onStatus}:Props){
 const [query,setQuery]=useState(""),[status,setStatus]=useState("all"),[category,setCategory]=useState(""),[colour,setColour]=useState(""),[date,setDate]=useState(""),[viewId,setViewId]=useState("");
 const availableCategories=[...new Set(products.map(p=>p.category).filter(Boolean))].sort();
 const colours=[...new Set(groups.filter(g=>g.type==="SKU").map(g=>g.color).filter(Boolean))].sort();
 const filtered=groups.filter(g=>g.type===type&&(status==="all"||g.status===status)&&(!category||g.categoryKeys.includes(category)||g.productCodes.some(code=>products.find(p=>p.code===code)?.category===category))&&(!colour||g.color===colour)&&(!date||g.start<=date&&(g.noExpiry||g.end>=date))&&(!query||[g.name,g.color,...g.categoryKeys,...g.productCodes,...g.productCodes.map(code=>products.find(p=>p.code===code)?.name||"")].join(" ").toLowerCase().includes(query.toLowerCase())));
 const viewed=groups.find(g=>g.id===viewId);
 return <section data-testid={`grouped-${type.toLowerCase()}-schemes`}>
  <div className={styles.filterRow}>
   <input data-testid="group-filter-search" aria-label="Search scheme, SKU or product name" placeholder="Search scheme, SKU or product" value={query} onChange={e=>setQuery(e.target.value)}/>
   <select data-testid="group-filter-category" aria-label="Filter scheme category" value={category} onChange={e=>setCategory(e.target.value)}><option value="">All categories</option>{availableCategories.map(c=><option key={c}>{c}</option>)}</select>
   {type==="SKU"&&<select data-testid="group-filter-colour" aria-label="Filter scheme colour" value={colour} onChange={e=>setColour(e.target.value)}><option value="">All colours</option>{colours.map(c=><option key={c}>{c}</option>)}</select>}
   <select data-testid="group-filter-status" aria-label="Filter scheme status" value={status} onChange={e=>setStatus(e.target.value)}><option value="all">All statuses</option><option value="active">Active</option><option value="inactive">Inactive</option><option value="archived">Archived</option></select>
   <input type="date" data-testid="group-filter-date" aria-label="Effective on date" value={date} onChange={e=>setDate(e.target.value)}/>
  </div>
  <div className={styles.listWrap}><table className={styles.schemeTable}><thead><tr><th>Scheme</th><th>Scope</th><th>Colour / threshold</th><th>Discount</th><th>Validity</th><th>Status</th><th>Actions</th></tr></thead><tbody>
   {filtered.map(g=><tr key={g.id} data-testid={`scheme-row-${g.id}`}>
    <td><b>{g.name}</b><small>{g.id.slice(0,8)} · v{g.version}</small></td>
    <td>{g.categoryKeys.length} categories · <button className={styles.button} type="button" data-testid={`scheme-products-${g.id}`} onClick={()=>setViewId(g.id)}>{g.productCodes.length} products</button></td>
    <td>{g.type==="SKU"?<><span className={styles.swatch} style={{background:colourSwatch(g.color)}} aria-hidden="true"/>{g.color}</>:g.type==="QD"?`${g.thresholdType} ${g.threshold} BDL`:"Whole item"}</td>
    <td>{g.percent}%</td><td>{g.start}<small>{g.noExpiry?"No expiry":g.end}</small></td><td>{g.status}</td>
    <td className={styles.schemeActions}>
     <button type="button" data-testid={`scheme-view-${g.id}`} onClick={()=>setViewId(g.id)}>View</button>
     <button type="button" data-testid={`scheme-edit-${g.id}`} disabled={busy||g.status==="archived"} onClick={()=>onEdit(g)}>Edit</button>
     <button type="button" data-testid={`scheme-duplicate-${g.id}`} disabled={busy} onClick={()=>onDuplicate(g)}>Duplicate</button>
     {g.status!=="archived"&&<><button type="button" data-testid={`scheme-toggle-${g.id}`} disabled={busy} onClick={()=>onStatus(g,g.status==="active"?"inactive":"active")}>{g.status==="active"?"Deactivate":"Activate"}</button><button type="button" data-testid={`scheme-archive-${g.id}`} disabled={busy} onClick={()=>onStatus(g,"archived")}>Archive</button></>}
    </td>
   </tr>)}
   {!filtered.length&&<tr><td colSpan={7}>No grouped schemes match these filters. Existing individual rules remain listed separately below.</td></tr>}
  </tbody></table></div>
  {viewed&&<div className={styles.backdrop} role="dialog" aria-modal="true" aria-label={`View ${viewed.name}`} data-testid="scheme-view-modal"><div className={styles.modal}><div className={styles.modalHeader}><div><h2>{viewed.name}</h2><p>{viewed.type} · {viewed.percent}% · {viewed.productCodes.length} explicit SKUs · {viewed.status}</p></div><button type="button" className={styles.button} data-testid="scheme-view-close" onClick={()=>setViewId("")}>Close</button></div><div className={styles.body}><p className={styles.info}>Categories: {viewed.categoryKeys.join(", ")||"No category filter"}. {viewed.type==="SKU"?`Single eligible colour: ${viewed.color}`:viewed.type==="QD"?`BDL threshold: ${viewed.thresholdType} ${viewed.threshold}`:"Whole item"}. Dates: {viewed.start} to {viewed.noExpiry?"No expiry":viewed.end}.</p><div className={styles.photoGrid} data-testid="scheme-view-products">{viewed.productCodes.map(code=>{const p=products.find(item=>item.code===code);return <div className={styles.photoCard} key={code}>{p?.photo?<img loading="lazy" src={p.photo} alt={p.name}/>:<ImageIcon size={28}/>}<b>{code}</b><span>{p?.name||"Item Master entry unavailable"}</span><small>{p?.category}</small></div>})}</div></div><div className={styles.footer}><button className={styles.button} type="button" data-testid="scheme-view-done" onClick={()=>setViewId("")}>Done</button></div></div></div>}
 </section>;
}