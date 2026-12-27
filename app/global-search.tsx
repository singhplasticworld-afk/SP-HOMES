"use client";
import {useEffect,useMemo,useRef,useState} from "react";
import {Search,X,Package,ClipboardList,Users} from "lucide-react";
import type {OrderGroup} from "../lib/order-groups";

type Product={code:string,name:string,category?:string};
export default function GlobalSearch({products,orders,canOrders,onProduct,onOrder,onParty}:{products:Product[],orders:OrderGroup[],canOrders:boolean,onProduct:(code:string)=>void,onOrder:(g:OrderGroup)=>void,onParty:(party:string)=>void}){
 const [q,setQ]=useState(""),[open,setOpen]=useState(false);
 const term=q.trim().toLowerCase();
 const box=useRef<HTMLDivElement>(null);
 useEffect(()=>{const close=(e:PointerEvent)=>{if(box.current&&!box.current.contains(e.target as Node)){setQ("");setOpen(false)}};document.addEventListener("pointerdown",close);return ()=>document.removeEventListener("pointerdown",close)},[]);
 const results=useMemo(()=>{
  if(term.length<2)return null;
  const has=(...v:(string|undefined)[])=>v.join(" ").toLowerCase().includes(term);
  const parties=new Map<string,{party:string,city:string,count:number}>();
  if(canOrders)for(const g of orders)if(has(g.party,g.city)){const k=g.party.toLowerCase();const cur=parties.get(k);if(cur)cur.count++;else parties.set(k,{party:g.party,city:g.city||"",count:1})}
  return {
   products:products.filter(p=>has(p.code,p.name,p.category)).slice(0,6),
   orders:canOrders?orders.filter(g=>has(g.ref,g.party)).slice(0,6):[],
   parties:[...parties.values()].slice(0,5)
  };
 },[term,products,orders,canOrders]);
 const pick=(f:()=>void)=>{f();setQ("");setOpen(false)};
 const empty=results&&!results.products.length&&!results.orders.length&&!results.parties.length;
 return <div ref={box} className={"globalSearch"+(open?" open":"")}>
  <button type="button" className="globalSearchToggle" aria-label="Search" data-testid="global-search-toggle" onClick={()=>setOpen(!open)}>{open?<X size={19}/>:<Search size={19}/>}</button>
  <div className="globalSearchBox">
   <Search size={17}/>
   <input data-testid="global-search-input" value={q} onChange={e=>setQ(e.target.value)} onKeyDown={e=>{if(e.key==="Escape"){setQ("");setOpen(false)}}} placeholder={canOrders?"Search product, order or distributor":"Search product"} aria-label="Search everything"/>
   {q&&<button type="button" className="globalSearchClear" aria-label="Clear search" onClick={()=>setQ("")}><X size={16}/></button>}
   {results&&<div className="globalSearchResults" data-testid="global-search-results">
    {empty&&<p className="globalSearchEmpty">No matches for “{q.trim()}”</p>}
    {!!results.products.length&&<><div className="globalSearchLabel">Products</div>{results.products.map(p=><button type="button" key={p.code} data-testid={"search-product-"+p.code} onClick={()=>pick(()=>onProduct(p.code))}><Package size={16}/><span><b>{p.name}</b><small>{p.code}{p.category?" · "+p.category:""}</small></span></button>)}</>}
    {!!results.orders.length&&<><div className="globalSearchLabel">Orders</div>{results.orders.map(g=><button type="button" key={g.key} data-testid={"search-order-"+g.ref} onClick={()=>pick(()=>onOrder(g))}><ClipboardList size={16}/><span><b>{g.ref} · {g.party}</b><small>{g.date} · {g.status==="Completed"?"Fully dispatched":g.status}</small></span></button>)}</>}
    {!!results.parties.length&&<><div className="globalSearchLabel">Distributors</div>{results.parties.map(p=><button type="button" key={p.party} data-testid={"search-party-"+p.party} onClick={()=>pick(()=>onParty(p.party))}><Users size={16}/><span><b>{p.party}</b><small>{p.city?p.city+" · ":""}{p.count} order{p.count>1?"s":""}</small></span></button>)}</>}
   </div>}
  </div>
 </div>;
}
