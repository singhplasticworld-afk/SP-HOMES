"use client";
import {useState} from "react";
import {Plus,Pencil,Trash2} from "lucide-react";
import {type CompanyProduct,type Order,type Visit} from "../lib/company-sales";
import {type CompanyOrderGroup,newCompanyOrderGroup,companyOrderDraft,commitCompanyOrderItem,groupsFromRepeat} from "../lib/company-order-draft";
import {repeatOptions} from "../lib/company-phase2";
import {money} from "../lib/pricing";
import {ColourPhoto} from "./order-items";
import {colourSwatch} from "../lib/colour-preview";
import {type Data} from "./company-sales-ui";

const n=(v:number)=>v.toLocaleString("en-IN");
const scrollToProduct=()=>requestAnimationFrame(()=>document.getElementById("company-add-product")?.scrollIntoView({behavior:"smooth",block:"start"}));
type ProductProps={products:CompanyProduct[];groups:CompanyOrderGroup[];entry:CompanyOrderGroup;onEntry:(g:CompanyOrderGroup)=>void;onGroups:(g:CompanyOrderGroup[])=>void;orderDiscount:string;cap:number;busy:boolean;notice:string;onNotice:(n:string)=>void};

function ProductEntry({entry,products,chosen,editing,onEntry,cap,busy}:{entry:CompanyOrderGroup;products:CompanyProduct[];chosen:Set<string>;editing:boolean;onEntry:(g:CompanyOrderGroup)=>void;cap:number;busy:boolean}){
 const [colour,setColour]=useState("");
 const p=products.find(p=>p.code===entry.code);
 const hasQuantities=Object.values(entry.quantities).some(q=>q.trim()!==""&&Number(q)!==0);
 return <div className="distLine colourOrderGroup">
  <label>Product / आइटम<select value={entry.code} disabled={busy||editing||hasQuantities} onChange={e=>{setColour("");onEntry({...entry,code:e.target.value,quantities:{},discount:"0"})}}><option value="">Select product</option>{products.map(x=><option key={x.code} value={x.code} disabled={!x.dealerRate||chosen.has(x.code)}>{x.code} · {x.name}{x.dealerRate?"":" — no dealer price"}</option>)}</select></label>
  {p&&<>
   <ColourPhoto product={p} colour={colour}/>
   <div className="distCalc"><span>DP incl. GST / PCS</span><b>{money(Math.round((p.dealerRate||0)*100))}</b></div>
   <label>Item discount %<input required type="number" min="0" max={cap} step=".01" value={entry.discount} disabled={busy} onChange={e=>onEntry({...entry,discount:e.target.value})}/></label>
   <div className="cs-colour-rows"><div className="cs-colour-row"><b>Colour / रंग</b><b>Quantity (PCS)</b></div>{p.colors.map(c=><div className="cs-colour-row" key={c}><button aria-pressed={colour===c} type="button" className="colourOrderLabel" onClick={()=>setColour(c)}><i style={{background:colourSwatch(c)}}/><b>{c}</b></button><input aria-label={p.code+" "+c+" PCS"} type="number" min="0" max="100000" step="1" inputMode="numeric" placeholder="0" value={entry.quantities[c]??""} disabled={busy} onFocus={()=>setColour(c)} onChange={e=>onEntry({...entry,quantities:{...entry.quantities,[c]:e.target.value}})}/></div>)}</div>
  </>}
 </div>
}

export function CompanyOrderProducts({products,groups,entry,onEntry,onGroups,orderDiscount,cap,busy,notice,onNotice}:ProductProps){
 const editing=groups.some(g=>g.id===entry.id);
 const chosen=new Set(groups.filter(g=>g.id!==entry.id).map(g=>g.code));
 const result=entry.code?commitCompanyOrderItem(groups,entry,products,orderDiscount,cap):null;
 const clear=()=>onEntry(newCompanyOrderGroup());
 const commit=()=>{
  if(!result||result.error||busy)return;
  onGroups(result.groups);onNotice(entry.code+(editing?" updated.":" added to order."));clear();scrollToProduct();
 };
 return <>
  <section className="distLine distAddProduct csAddProduct" id="company-add-product">
   <div className="panelHeading"><div><h3>{editing?"Edit Product / आइटम बदलें":"Add New Product / नया आइटम जोड़ें"}</h3><p>Select a product, enter PCS for each required colour and add it to the order.</p></div></div>
   {notice&&<p role="status" className="distItemNotice">{notice}</p>}
   <ProductEntry key={entry.id} entry={entry} products={products} chosen={chosen} editing={editing} onEntry={g=>{onEntry(g);onNotice("")}} cap={cap} busy={busy}/>
   <div className="distItemActions">
    <button type="button" className="primary wide" disabled={busy||!result||!!result.error} onClick={commit}><Plus size={18}/>{editing?"Save Changes / बदलाव सेव करें":"Add Product to Order / ऑर्डर में जोड़ें"}</button>
    {!!entry.code&&<button type="button" className="secondary" disabled={busy} onClick={()=>{clear();onNotice("")}}>Cancel</button>}
   </div>
   {entry.code&&result?.error&&<p className="hint" role="status">{result.error}</p>}
  </section>
  <section className="distLine distAddedProducts">
   <div className="panelHeading"><div><h3>Order Items / जोड़े गए आइटम</h3><p>{groups.length} {groups.length===1?"product":"products"} added</p></div><button className="secondary" type="button" onClick={scrollToProduct}><Plus size={17}/> Add New Product</button></div>
   {!groups.length?<p className="hint">Added products will appear here.</p>:groups.map(g=>{
    const p=products.find(x=>x.code===g.code),draft=companyOrderDraft([g],products,orderDiscount,cap);
    return <article key={g.id} className="distAddedItem">
     <div className="distAddedHeader"><div>{p?.photo&&<img src={p.photo} alt="" loading="lazy"/>}<div><b>{g.code}{p?" · "+p.name:""}</b><small>DP {p?.dealerRate?money(Math.round(p.dealerRate*100)):"unavailable"} / PCS · Item discount {g.discount}%</small></div></div><div className="distAddedActions">
      <button type="button" className="secondary" disabled={busy||(!!entry.code&&entry.id!==g.id)} aria-label={"Edit "+g.code} onClick={()=>{if(entry.id!==g.id){onEntry({...g,quantities:{...g.quantities}});onNotice("")}scrollToProduct()}}><Pencil size={16}/> Edit</button>
      <button type="button" className="iconButton" aria-label={"Remove "+g.code} disabled={busy} onClick={()=>{onGroups(groups.filter(x=>x.id!==g.id));if(entry.id===g.id)clear();onNotice("")}}><Trash2 size={17}/></button>
     </div></div>
     <div className="distAddedColours">{Object.entries(g.quantities).filter(([,q])=>Number(q)>0).map(([c,q])=><div key={c}><span><i style={{background:colourSwatch(c)}}/>{c}</span><b>{n(Number(q))} PCS</b></div>)}</div>
     <div className="distAddedTotal"><b>{n(draft.lines.reduce((sum,l)=>sum+l.pcs,0))} PCS</b>{draft.error?<span className="redText">{draft.error}</span>:<b>{money(draft.totals.totalPaise)} incl. GST</b>}</div>
    </article>
   })}
  </section>
 </>;
}

export default function CompanyOrderEditor({data,visit,save,busy,online}:{data:Data;visit:Visit;save:(a:any,total:number)=>Promise<boolean>;busy:boolean;online:boolean}){
 const [groups,setGroups]=useState<CompanyOrderGroup[]>([]),[entry,setEntry]=useState<CompanyOrderGroup>(newCompanyOrderGroup),[orderDiscount,setOrderDiscount]=useState("0"),[note,setNote]=useState(""),[requestId,setRequestId]=useState(()=>crypto.randomUUID()),[error,setError]=useState(""),[notice,setNotice]=useState("");
 const cap=data.account!.policy.maxDiscount;
 const draft=companyOrderDraft(groups,data.products,orderDiscount,cap),{lines,totals}=draft;
 const rec=repeatOptions(data.records.filter((r):r is Order=>r.kind==="order"),visit.retailerId,data.products);
 const chooseRepeat=(items:{code:string;color:string;pcs:number}[])=>{
  if((groups.length||entry.code)&&!confirm("Replace current quantities with suggested quantities?"))return;
  const next=groupsFromRepeat(items);if(!next.length)return;
  const result=companyOrderDraft(next,data.products,"0",cap);if(result.error){setError(result.error);return;}
  setGroups(next);setEntry(newCompanyOrderGroup());setOrderDiscount("0");setError("");setNotice("Repeated order items added below.");scrollToProduct();
 };
 const recommend=(l:{code:string;color:string;pcs:number})=>{
  if(entry.code||busy)return;
  const existing=groups.find(g=>g.code===l.code);
  if(existing&&Number(existing.quantities[l.color])>0)return;
  const g=existing?{...existing,quantities:{...existing.quantities,[l.color]:String(l.pcs)}}:{...newCompanyOrderGroup(),code:l.code,quantities:{[l.color]:String(l.pcs)}};
  const result=commitCompanyOrderItem(groups,g,data.products,orderDiscount,cap);
  if(result.error){setError(result.error);return;}
  setGroups(result.groups);setError("");setNotice(l.code+" · "+l.color+" added to order.");scrollToProduct();
 };
 const submit=async(e:React.FormEvent)=>{
  e.preventDefault();if(busy)return;setError("");
  if(entry.code){setError("Add or cancel the current product before saving the order.");return;}
  if(draft.error){setError(draft.error);return;}
  if(await save({action:"order",lines,orderDiscount,requestId,note},totals.totalPaise)){
   setGroups([]);setEntry(newCompanyOrderGroup());setOrderDiscount("0");setNote("");setNotice("");setRequestId(crypto.randomUUID());
  }
 };
 return <form className="sfa-form csOrderComposer" onSubmit={submit}><h3>Book retailer order / ऑर्डर</h3><p className="hint">Dealer Price List (GST inclusive). Quantity in PCS. Discount on basic price before GST. Maximum combined discount {cap}%.</p>
  <CompanyOrderProducts products={data.products} groups={groups} entry={entry} onGroups={g=>{setGroups(g);setError("")}} onEntry={g=>{setEntry(g);setError("")}} orderDiscount={orderDiscount} cap={cap} busy={busy} notice={notice} onNotice={setNotice}/>
  {(rec.repeat.length>0||rec.recommendations.length>0)&&<details className="cs2-recommend"><summary>Repeat order &amp; product suggestions</summary><p>Based on your previous orders at this retailer. Current prices and colours apply; repeat order discounts reset.</p>{rec.repeat.length>0&&<button type="button" className="secondary" disabled={busy} onClick={()=>chooseRepeat(rec.repeat)}>Repeat last order · {rec.latest?.date}</button>}{rec.omitted>0&&<p className="hint">{rec.omitted} unavailable item-colour lines skipped.</p>}{rec.recommendations.length>0&&<><p>Frequently ordered:</p><div className="distActions">{rec.recommendations.map(l=><button key={l.code+"|"+l.color} type="button" className="secondary" disabled={busy||!!entry.code||groups.some(g=>g.code===l.code&&Number(g.quantities[l.color])>0)} onClick={()=>recommend(l)}>{l.code} · {l.color} ({l.count})</button>)}</div>{entry.code&&<p className="hint">Add or cancel your current product to use suggestions.</p>}</>}</details>}
  <label>Additional whole-order discount %<input type="number" required min="0" max={cap} step=".01" value={orderDiscount} disabled={busy} onChange={e=>{setOrderDiscount(e.target.value);setError("")}}/></label>
  <label>Remarks<input maxLength={500} value={note} disabled={busy} onChange={e=>setNote(e.target.value)}/></label>
  {(error||(groups.length>0&&draft.error))&&<p className="warning" role="alert">{error||draft.error}</p>}
  <div className="cs-total"><div><span>Total pieces</span><b>{n(lines.reduce((sum,x)=>sum+x.pcs,0))}</b></div><div><span>Total discount (incl. GST)</span><b>{money(totals.discountPaise)}</b></div><div><span>Net basic value</span><b>{money(totals.basicPaise)}</b></div><div><span>GST 18%</span><b>{money(totals.gstPaise)}</b></div><div className="distCalc"><b>Final order value</b><strong>{money(totals.totalPaise)}</strong></div></div>
  <button type="submit" className="primary wide" disabled={busy||!!entry.code||!!draft.error}>{online?"Save & forward to distributor":"Save offline on this device"}</button>
 </form>
}
