"use client";
import {useState} from "react";
import SalesOrderItems from "./sales-order-items";
import {type CompanyProduct,type Order,type Visit} from "../lib/company-sales";
import {type CompanyOrderGroup,newCompanyOrderGroup,companyOrderDraft,commitCompanyOrderItem,groupsFromRepeat} from "../lib/company-order-draft";
import {repeatOptions} from "../lib/company-phase2";
import {money} from "../lib/pricing";
import {type Data} from "./company-sales-ui";

const n=(v:number)=>v.toLocaleString("en-IN");
const scrollToProduct=()=>requestAnimationFrame(()=>document.getElementById("company-add-product")?.scrollIntoView({behavior:"smooth",block:"start"}));
type ProductProps={products:CompanyProduct[];groups:CompanyOrderGroup[];entry:CompanyOrderGroup;onEntry:(g:CompanyOrderGroup)=>void;onGroups:(g:CompanyOrderGroup[])=>void;orderDiscount:string;cap:number;busy:boolean;notice:string;onNotice:(n:string)=>void};

export function CompanyOrderProducts({products,groups,entry,onEntry,onGroups,orderDiscount,cap,busy,notice,onNotice}:ProductProps){
 return <div id="company-add-product">{notice&&<p role="status" data-testid="company-order-external-notice" className="distItemNotice">{notice}</p>}<SalesOrderItems products={products} groups={groups} entry={entry} onGroups={v=>{onGroups(v);onNotice("");}} onEntry={v=>{onEntry(v);onNotice("");}} newEntry={newCompanyOrderGroup} commit={(g,e)=>commitCompanyOrderItem(g,e,products,orderDiscount,cap)} prefix="company-order" unit="PCS" busy={busy} showValue={false} catalogRate={p=>p.dealerRate?money(Math.round(p.dealerRate*100))+" / PCS incl. GST":"Rate unavailable"}
  renderFields={(g,p)=><><div className="distCalc" data-testid="company-order-dealer-price"><span>DP incl. GST / PCS</span><b>{money(Math.round((p.dealerRate||0)*100))}</b></div><label>Item discount %<input data-testid="company-order-item-discount" required type="number" min="0" max={cap} step=".01" value={g.discount} disabled={busy} onChange={e=>onEntry({...g,discount:e.target.value})}/></label></>}
  renderInfo={(g,_p,scope)=><p className="hint" data-testid={`company-order-discount-${scope}-${g.id}`}>Item discount {g.discount}%</p>}
  renderSummary={g=>{const d=companyOrderDraft([g],products,orderDiscount,cap);return <><b>{n(d.lines.reduce((sum,l)=>sum+l.pcs,0))} PCS</b>{d.error?<span className="redText">{d.error}</span>:<b>{money(d.totals.totalPaise)} incl. GST</b>}</>;}}/></div>;
}

export default function CompanyOrderEditor({data,visit,save,busy,online}:{data:Data;visit:Visit;save:(a:Record<string,unknown>,total:number)=>Promise<boolean>;busy:boolean;online:boolean}){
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
 return <form className="sfa-form csOrderComposer" onSubmit={submit}><h3>Book retailer order</h3><p className="hint">Dealer Price List (GST inclusive). Quantity in PCS. Discount on basic price before GST. Maximum combined discount {cap}%.</p>
  <CompanyOrderProducts products={data.products} groups={groups} entry={entry} onGroups={g=>{setGroups(g);setError("")}} onEntry={g=>{setEntry(g);setError("")}} orderDiscount={orderDiscount} cap={cap} busy={busy} notice={notice} onNotice={setNotice}/>
  {(rec.repeat.length>0||rec.recommendations.length>0)&&<details className="cs2-recommend"><summary>Repeat order &amp; product suggestions</summary><p>Based on your previous orders at this retailer. Current prices and colours apply; repeat order discounts reset.</p>{rec.repeat.length>0&&<button type="button" className="secondary" disabled={busy} onClick={()=>chooseRepeat(rec.repeat)}>Repeat last order · {rec.latest?.date}</button>}{rec.omitted>0&&<p className="hint">{rec.omitted} unavailable item-colour lines skipped.</p>}{rec.recommendations.length>0&&<><p>Frequently ordered:</p><div className="distActions">{rec.recommendations.map(l=><button key={l.code+"|"+l.color} type="button" className="secondary" disabled={busy||!!entry.code||groups.some(g=>g.code===l.code&&Number(g.quantities[l.color])>0)} onClick={()=>recommend(l)}>{l.code} · {l.color} ({l.count})</button>)}</div>{entry.code&&<p className="hint">Add or cancel your current product to use suggestions.</p>}</>}</details>}
  <label>Additional whole-order discount %<input type="number" required min="0" max={cap} step=".01" value={orderDiscount} disabled={busy} onChange={e=>{setOrderDiscount(e.target.value);setError("")}}/></label>
  <label>Remarks<input maxLength={500} value={note} disabled={busy} onChange={e=>setNote(e.target.value)}/></label>
  {(error||(groups.length>0&&draft.error))&&<p className="warning" role="alert">{error||draft.error}</p>}
  <div className="cs-total"><div><span>Total pieces</span><b>{n(lines.reduce((sum,x)=>sum+x.pcs,0))}</b></div><div><span>Total discount (incl. GST)</span><b>{money(totals.discountPaise)}</b></div><div><span>Net basic value</span><b>{money(totals.basicPaise)}</b></div><div><span>GST 18%</span><b>{money(totals.gstPaise)}</b></div><div className="distCalc"><b>Final order value</b><strong>{money(totals.totalPaise)}</strong></div></div>
  <button type="submit" className="primary wide" disabled={busy||!!entry.code||!!draft.error}>{online?"Save & forward to distributor":"Save offline on this device"}</button>
 </form>
}
