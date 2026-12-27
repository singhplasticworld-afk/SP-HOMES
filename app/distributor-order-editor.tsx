"use client";
import {useState} from "react";
import {Plus, Pencil, Trash2} from "lucide-react";
import {ItemGroup} from "./order-items";
import {blankOrderGroup,commitDistributorItem,orderDraft,type DraftGroup,type DraftProduct} from "../lib/order-draft";
import {colourSwatch} from "../lib/colour-preview";
import {money,priceLine,rateText} from "../lib/pricing";
import type {PrimaryDiscountPolicy} from "../lib/primary-discounts";

type Product=DraftProduct & {category:string};
type Props={products:Product[];groups:DraftGroup[];entry:DraftGroup;onGroups:(groups:DraftGroup[])=>void;onEntry:(entry:DraftGroup)=>void;loading:boolean;error:string;retry:()=>void;discountPolicy?:PrimaryDiscountPolicy};
const n=(value:number)=>value.toLocaleString("en-IN");

export default function DistributorOrderEditor({products,groups,entry,onGroups,onEntry,loading,error,retry,discountPolicy}:Props){
 const [search,setSearch]=useState(""),[showCount,setShowCount]=useState(12),[notice,setNotice]=useState("");
 const editing=groups.some(g=>g.id===entry.id);
 const chosen=new Set(groups.filter(g=>g.id!==entry.id).map(g=>g.code));
 const entryResult=entry.code?commitDistributorItem(groups,entry,products):null;
 const catalog=products.filter(p=>[p.code,p.name,p.category].join(" ").toLowerCase().includes(search.trim().toLowerCase()));
 const hasQuantities=Object.values(entry.quantities).some(q=>q.trim()!==""&&Number(q)!==0);
 const scrollToEditor=()=>requestAnimationFrame(()=>document.getElementById("distributor-add-product")?.scrollIntoView({behavior:"smooth",block:"start"}));
 const clearEntry=()=>onEntry(blankOrderGroup());
 const chooseProduct=(code:string)=>{
  if(entry.code&&entry.code!==code&&(hasQuantities||editing))return;
  const existing=groups.find(g=>g.code===code);
  if(existing){if(entry.id!==existing.id){onEntry({...existing,quantities:{...existing.quantities}});setNotice("");}}
  else if(entry.code!==code&&groups.length<100){onEntry({...blankOrderGroup(),code});setNotice("");}
  scrollToEditor();
 };
 const ruleInfo=(g:DraftGroup,p:Product,scope:string)=>{
  if(!discountPolicy?.enabled)return null;
  const rule=discountPolicy.items[p.code],offers=(discountPolicy.deadStock||[]).filter(r=>r.enabled&&r.code===p.code);
  const pcs=Object.values(g.quantities).reduce((sum,q)=>sum+(Number(q)>0?Number(q)*p.pack:0),0);
  return <div>{rule&&<p className="discountEligibility">{pcs>=rule.minPcs?rule.percent+"% item discount qualified":n(pcs)+" / "+n(rule.minPcs)+" PCS for "+rule.percent+"% item discount"}</p>}{offers.length>0&&<p className="hint" data-testid={`available-color-offers-${scope}-${g.id}`}><b>Extra colour offers:</b> {offers.map(r=>r.color+" extra "+r.percent+"%").join(" · ")}. Applied after any item discount, only to these colours.</p>}</div>;
 };
 const current=products.find(p=>p.code===entry.code);
 const save=()=>{
  if(!entryResult||entryResult.error)return;
  onGroups(entryResult.groups);
  setNotice(entry.code+(editing?" updated.":" added to order."));
  clearEntry();setSearch("");setShowCount(12);scrollToEditor();
 };
 const remove=(id:string)=>{
  onGroups(groups.filter(g=>g.id!==id));
  if(entry.id===id)clearEntry();
  setNotice("");
 };
 return <>
  <section className="panel distAddProduct" id="distributor-add-product">
   <div className="panelHeading"><div><h2>{editing?"Edit Product":"Add New Product"}</h2><p>Select a product and enter BDL quantities for all required colours. Add it to the order when ready.</p></div></div>
   {notice&&<p role="status" className="distItemNotice">{notice}</p>}
   {loading?<p>Loading product master…</p>:error&&!products.length?<><p role="alert" className="warning">{error}</p><button className="secondary" type="button" onClick={retry}>Retry product list</button></>:<>
    <ItemGroup key={entry.id} group={entry} products={products} chosen={chosen} onChange={g=>{onEntry(g);setNotice("");}} onRemove={()=>{clearEntry();setNotice("");}} canRemove={!!entry.code} requiredProduct={false} lockProduct={hasQuantities||editing}/>{current&&ruleInfo(entry,current,"draft")}
    <div className="distItemActions">
     <button className="primary wide" type="button" disabled={!entryResult||!!entryResult.error} onClick={save}><Plus size={18}/>{editing?"Save Changes":"Add Product to Order"}</button>
     {!!entry.code&&<button className="secondary" type="button" onClick={()=>{clearEntry();setNotice("");}}>Cancel</button>}
    </div>
    {entry.code&&entryResult?.error&&<p className="hint" role="status">{entryResult.error}</p>}
    <details className="distCatalogueBrowse">
     <summary>Browse Product Catalogue</summary>
     <input aria-label="Search products" placeholder="Search product code or name" value={search} onChange={e=>{setSearch(e.target.value);setShowCount(12)}} onKeyDown={e=>{if(e.key==="Enter")e.preventDefault()}}/>
     <p className="hint">{catalog.length} products · Dealer rate incl. GST / PCS</p>
     <div className="catalogGrid">{catalog.slice(0,showCount).map(p=><button type="button" className="catalogCard" key={p.code} disabled={(!!entry.code&&entry.code!==p.code&&(hasQuantities||editing))||(groups.length>=100&&!groups.some(g=>g.code===p.code))} onClick={()=>chooseProduct(p.code)}>{p.photo&&<img src={p.photo} alt={p.name} loading="lazy"/>}<b>{p.code} · {p.name}</b><small>{p.pack} PCS/BDL</small><strong>{p.dealerRate?rateText(p.dealerRate):"Rate unavailable"}</strong><span>{groups.some(g=>g.code===p.code)?"Edit quantities":"+ Select product"}</span></button>)}</div>
     {catalog.length>showCount&&<button type="button" className="secondary wide" onClick={()=>setShowCount(x=>x+24)}>Show more products</button>}
    </details>
   </>}
  </section>
  <section className="panel distAddedProducts">
   <div className="panelHeading"><div><h2>Order Items</h2><p>{groups.length} {groups.length===1?"product":"products"} added</p></div><button type="button" className="secondary" onClick={scrollToEditor}><Plus size={17}/> Add New Product</button></div>
   {!groups.length?<p className="hint">Added products will appear here.</p>:groups.map(group=>{
    const p=products.find(p=>p.code===group.code);if(!p)return null;
    const lines=orderDraft([group],products).lines,bdl=lines.reduce((sum,l)=>sum+Number(l.qty),0);
    return <article key={group.id} className="distAddedItem">
     <div className="distAddedHeader"><div>{p.photo&&<img src={p.photo} alt="" loading="lazy"/>}<div><b>{p.code} · {p.name}</b><small>{n(p.pack)} PCS/BDL</small></div></div><div className="distAddedActions"><button type="button" className="secondary" disabled={!!entry.code&&entry.id!==group.id} onClick={()=>{if(entry.id===group.id){scrollToEditor();return;}onEntry({...group,quantities:{...group.quantities}});setNotice("");scrollToEditor();}} aria-label={"Edit "+p.code}><Pencil size={16}/> Edit</button><button type="button" className="iconButton" onClick={()=>remove(group.id)} aria-label={"Remove "+p.code}><Trash2 size={17}/></button></div></div>
     <div className="distAddedColours">{lines.map(l=><div key={l.color}><span><i style={{background:colourSwatch(l.color)}}/>{l.color}</span><b>{n(Number(l.qty))} BDL · {n(Number(l.qty)*p.pack)} PCS</b></div>)}</div>
     {ruleInfo(group,p,"saved")}<div className="distAddedTotal"><b>{n(bdl)} BDL · {n(bdl*p.pack)} PCS</b>{p.dealerRate&&<b>{money(priceLine(p.dealerRate,bdl*p.pack).grossPaise)} {discountPolicy?.enabled?"list value":"incl. GST"}</b>}</div>
    </article>
   })}
  </section>
 </>;
}
