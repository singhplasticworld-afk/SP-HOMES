"use client";
import {useRef,useState,type ReactNode} from "react";
import {Plus,Pencil,Trash2} from "lucide-react";
import {ItemGroup} from "./order-items";
import type {DraftGroup,DraftProduct} from "../lib/order-draft";
import {colourSwatch} from "../lib/colour-preview";
type Product=DraftProduct&{category?:string};
type Props<G extends DraftGroup>={products:Product[];groups:G[];entry:G;onGroups:(v:G[])=>void;onEntry:(v:G)=>void;newEntry:()=>G;commit:(groups:G[],entry:G)=>{groups:G[];error:string};prefix:string;unit?:"BDL"|"PCS";busy?:boolean;loading?:boolean;error?:string;retry?:()=>void;stock?:(code:string,color:string)=>number;renderFields?:(g:G,p:Product)=>ReactNode;renderInfo?:(g:G,p:Product,scope:string)=>ReactNode;renderSummary:(g:G,p:Product)=>ReactNode;catalogRate:(p:Product)=>ReactNode;showValue?:boolean;rate?:(g:G,p:Product)=>number|undefined;rateLabel?:string};
const n=(value:number)=>value.toLocaleString("en-IN");
export default function SalesOrderItems<G extends DraftGroup>({products,groups,entry,onGroups,onEntry,newEntry,commit,prefix,unit="BDL",busy=false,loading=false,error="",retry,stock,renderFields:fields,renderInfo:info,renderSummary:summary,catalogRate,showValue=true,rate,rateLabel}:Props<G>){
 const top=useRef<HTMLElement>(null),[search,setSearch]=useState(""),[limit,setLimit]=useState(12),[notice,setNotice]=useState("");
 const editing=groups.some(g=>g.id===entry.id),chosen=new Set(groups.filter(g=>g.id!==entry.id).map(g=>g.code));
 const quantities=Object.values(entry.quantities).some(q=>q.trim()!==""&&Number(q)!==0),locked=busy||loading;
 const result=entry.code?commit(groups,entry):null,current=products.find(p=>p.code===entry.code);
 const catalog=products.filter(p=>[p.code,p.name,p.category].join(" ").toLowerCase().includes(search.trim().toLowerCase()));
 const scroll=()=>requestAnimationFrame(()=>top.current?.scrollIntoView({block:"start",behavior:"smooth"}));
 const clear=()=>{onEntry(newEntry());setNotice("");};
 const choose=(code:string)=>{if(locked||(entry.code!==code&&(quantities||editing)))return;const old=groups.find(g=>g.code===code);onEntry(old?{...old,quantities:{...old.quantities}}:{...newEntry(),code});setNotice("");scroll();};
 const add=()=>{if(locked||!result||result.error)return;onGroups(result.groups);onEntry(newEntry());setNotice(entry.code+(editing?" updated.":" added to order."));setSearch("");setLimit(12);scroll();};
 return <div className="unifiedOrderItems" data-testid={`${prefix}-composer`} aria-busy={locked}>
  <section className="panel distAddProduct" ref={top} data-testid={`${prefix}-entry-panel`}>
   <div className="panelHeading"><div><h2 data-testid={`${prefix}-entry-title`}>{editing?"Edit Product":"Add New Product"}</h2><p>Select a SKU, enter {unit} for its colours, then add it to the order.</p></div></div>
   {notice&&<p role="status" className="distItemNotice" data-testid={`${prefix}-notice`}>{notice}</p>}
   {loading?<p data-testid={`${prefix}-loading`}>Loading product master…</p>:error&&!products.length?<><p role="alert" className="warning" data-testid={`${prefix}-load-error`}>{error}</p>{retry&&<button type="button" className="secondary" data-testid={`${prefix}-retry`} onClick={retry}>Retry product list</button>}</>:<>
    <ItemGroup key={entry.id} group={entry} products={products} chosen={chosen} onChange={g=>{onEntry(g.code===entry.code?g:{...newEntry(),code:g.code});setNotice("");}} onRemove={clear} canRemove={!!entry.code&&!locked} requiredProduct={false} lockProduct={locked||quantities||editing} disabled={locked} unit={unit} stock={stock} testPrefix={prefix} extra={current&&fields?.(entry,current)} showValue={showValue} rate={current&&rate?rate(entry,current):undefined} rateLabel={rateLabel}/>
    {current&&info?.(entry,current,"draft")}
    <div className="distItemActions"><button type="button" className="primary wide" data-testid={`${prefix}-add-product`} disabled={locked||!result||!!result.error} onClick={add}><Plus size={18}/>{editing?"Save Changes":"Add Product to Order"}</button>{entry.code&&<button type="button" className="secondary" data-testid={`${prefix}-cancel-entry`} disabled={locked} onClick={clear}>Cancel</button>}</div>
    {entry.code&&result?.error&&<p className="hint" role="status" data-testid={`${prefix}-entry-error`}>{result.error}</p>}
    <details className="distCatalogueBrowse"><summary data-testid={`${prefix}-catalogue-toggle`}>Browse Product Catalogue</summary><input aria-label="Search products" data-testid={`${prefix}-catalogue-search`} placeholder="Search product code or name" value={search} disabled={locked} onChange={e=>{setSearch(e.target.value);setLimit(12);}} onKeyDown={e=>{if(e.key==="Enter")e.preventDefault();}}/>
     <p className="hint" data-testid={`${prefix}-catalogue-count`}>{catalog.length} products</p><div className="catalogGrid">{catalog.slice(0,limit).map((p,i)=><button type="button" data-testid={`${prefix}-catalogue-product-${i}`} className="catalogCard" key={p.code} disabled={locked||(!!entry.code&&entry.code!==p.code&&(quantities||editing))||(groups.length>=100&&!groups.some(g=>g.code===p.code))} onClick={()=>choose(p.code)}>{p.photo&&<img src={p.photo} alt={p.name} loading="lazy"/>}<b>{p.code} · {p.name}</b><small>{p.pack} PCS/BDL</small><strong>{catalogRate(p)}</strong><span>{groups.some(g=>g.code===p.code)?"Edit quantities":"+ Select product"}</span></button>)}</div>
     {catalog.length>limit&&<button type="button" className="secondary wide" data-testid={`${prefix}-catalogue-more`} disabled={locked} onClick={()=>setLimit(v=>v+24)}>Show more products</button>}
    </details>
   </>}
  </section>
  <section className="panel distAddedProducts" data-testid={`${prefix}-order-items`}><div className="panelHeading"><div><h2>Order Items</h2><p data-testid={`${prefix}-item-count`}>{groups.length} {groups.length===1?"product":"products"} added</p></div><button type="button" className="secondary" data-testid={`${prefix}-add-another`} disabled={locked} onClick={scroll}><Plus size={17}/> Add New Product</button></div>
   {!groups.length?<p className="hint" data-testid={`${prefix}-empty`}>Added products will appear here.</p>:groups.map((g,index)=>{const p=products.find(p=>p.code===g.code);if(!p)return <p className="warning" key={g.id} data-testid={`${prefix}-missing-${index}`}>{g.code} is no longer available. Reload the product list before submitting.</p>;return <article className="distAddedItem" key={g.id} data-testid={`${prefix}-item-${index}`}>
    <div className="distAddedHeader"><div>{p.photo&&<img src={p.photo} alt="" loading="lazy"/>}<div><b data-testid={`${prefix}-item-title-${index}`}>{p.code} · {p.name}</b><small>{p.pack} PCS/BDL</small></div></div><div className="distAddedActions"><button type="button" className="secondary" data-testid={`${prefix}-edit-${index}`} aria-label={`Edit ${p.code}`} disabled={locked||(!!entry.code&&entry.id!==g.id)} onClick={()=>{onEntry({...g,quantities:{...g.quantities}});setNotice("");scroll();}}><Pencil size={16}/> Edit</button><button type="button" className="iconButton" data-testid={`${prefix}-remove-${index}`} aria-label={`Remove ${p.code}`} disabled={locked} onClick={()=>{onGroups(groups.filter(x=>x.id!==g.id));if(entry.id===g.id)clear();setNotice("");}}><Trash2 size={17}/></button></div></div>
    <div className="distAddedColours">{Object.entries(g.quantities).filter(([,q])=>Number(q)>0).map(([color,q],i)=><div key={color} data-testid={`${prefix}-item-${index}-colour-${i}`}><span><i style={{background:colourSwatch(color)}}/>{color}</span><b>{n(Number(q))} {unit}{unit==="BDL"?` · ${n(Number(q)*p.pack)} PCS`:""}</b></div>)}</div>
    {info?.(g,p,"saved")}<div className="distAddedTotal" data-testid={`${prefix}-item-total-${index}`}>{summary(g,p)}</div>
   </article>;})}
  </section>
 </div>;
}