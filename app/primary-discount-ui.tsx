"use client";
import {useEffect,useState} from "react";
import {money,rateText} from "../lib/pricing";
import {DeadStockRulesEditor,DeadStockSavings,type OfferProduct} from "./dead-stock-rules";
import QuantityDiscountEditor from "./quantity-discount-editor";
import {emptyPrimaryDiscounts,shippingStates,primaryTotals,validatePrimaryDiscounts,type DiscountChoices,type PrimaryDiscountPolicy,type PrimaryDiscountSettings,type PrimaryDiscountBreakdown,type ItemDiscountRule} from "../lib/primary-discounts";

type MasterProduct=OfferProduct;
type MasterDistributor={id:string;firm:string;status:string};
const n=(v:number)=>v.toLocaleString("en-IN");
export function DiscountChoicesFields({policy,value,onChange,disabled=false}:{policy:PrimaryDiscountPolicy;value:DiscountChoices;onChange:(v:DiscountChoices)=>void;disabled?:boolean}){
 if(!policy.enabled||(!policy.freightPercent&&!policy.cashPercent))return null;
 return <div className="discountChoices">
  <h3>Order discounts</h3>
  {policy.freightPercent>0&&<>
   <label>Delivery destination state<select disabled={disabled} value={value.destinationState} onChange={e=>onChange({...value,destinationState:e.target.value,directTruck:e.target.value&&e.target.value!=="Gujarat"?value.directTruck:false})}><option value="">Select destination state</option>{shippingStates.map(s=><option key={s}>{s}</option>)}</select></label>
   <label className="discountCheck"><input type="checkbox" checked={value.directTruck} disabled={disabled||!value.destinationState||value.destinationState==="Gujarat"} onChange={e=>onChange({...value,directTruck:e.target.checked})}/><span>Full truck load direct from factory — freight discount {policy.freightPercent}%<small>Only for delivery outside Gujarat.</small></span></label>
  </>}
  {policy.cashPercent>0&&<label className="discountCheck"><input type="checkbox" checked={value.advancePayment} disabled={disabled} onChange={e=>onChange({...value,advancePayment:e.target.checked})}/><span>Advance payment made — cash discount {policy.cashPercent}%<small>Select only for advance-payment orders.</small></span></label>}
  <p className="hint">Freight and cash discounts apply automatically based on your selection, on the remaining basic value. The selections are recorded with the order; the app does not verify payment or truck load.</p>
 </div>;
}
type SummaryLine={code:string;color:string;pcs:number;basicPaise?:number;taxPaise?:number;grossPaise?:number;discount?:PrimaryDiscountBreakdown};
export function PrimaryDiscountSummary({lines,showRuleTable=true}:{lines:SummaryLine[];showRuleTable?:boolean}){
 const withDiscount=lines.some(l=>l.discount),t=primaryTotals(lines);
 if(!withDiscount)return <div className="priceSummary"><span>Taxable value <b>{money(t.basicPaise)}</b></span><span>GST @ 18% <b>{money(t.taxPaise)}</b></span><span className="total">Grand total incl. GST <b>{money(t.grossPaise)}</b></span></div>;
 const items=new Map<string,{code:string;skuPcs:number;minPcs:number;percent:number;amount:number}>();
 for(const l of lines){const d=l.discount;if(!d)continue;const existing=items.get(l.code)||{code:l.code,skuPcs:d.skuPcs,minPcs:d.minPcs,percent:d.itemPercent,amount:0};existing.amount+=d.itemDiscountPaise;items.set(l.code,existing);}
 const first=lines.find(l=>l.discount)?.discount;
 return <div className="discountSummary">
  {showRuleTable&&items.size>0&&<div className="discountRuleTable"><h3>Item discount by SKU</h3><div className="tablewrap"><table><thead><tr><th>Product</th><th>Total PCS</th><th>Minimum PCS</th><th>Item discount</th></tr></thead><tbody>{[...items.values()].map(r=><tr key={r.code}><td><b>{r.code}</b></td><td>{n(r.skuPcs)}</td><td>{r.minPcs?n(r.minPcs):"—"}</td><td>{r.percent? <><b>{r.percent}%</b> · {money(r.amount)}</>:r.minPcs&&r.skuPcs<r.minPcs?"Not qualified":"—"}</td></tr>)}</tbody></table></div></div>}
  <div className="priceSummary">
   <span>Basic before discounts <b>{money(t.originalBasicPaise)}</b></span>
   <span>Distributor discount {first?.distributorPercent??0}% <b>− {money(t.distributorDiscountPaise)}</b></span>
   <span>Item discount <b>− {money(t.itemDiscountPaise)}</b></span>
   {lines.some(l=>(l.discount?.deadStockPercent||0)>0)&&<span data-testid="dead-stock-total">Extra colour discount <b>− {money(t.deadStockDiscountPaise)}</b></span>}
   {t.quantityDiscountPaise>0&&<span data-testid="quantity-discount-total">Quantity discount <b>− {money(t.quantityDiscountPaise)}</b></span>}
   <span>Freight discount {first?.freightPercent??0}% <b>− {money(t.freightDiscountPaise)}</b></span>
   <span>Cash discount {first?.cashPercent??0}% <b>− {money(t.cashDiscountPaise)}</b></span>
   <span>Net taxable value <b>{money(t.basicPaise)}</b></span>
   <span>GST @ 18% <b>{money(t.taxPaise)}</b></span>
   <span className="total">Grand total incl. GST <b>{money(t.grossPaise)}</b></span>
  </div>
  <DeadStockSavings lines={lines}/>
  {first&&(first.choices.directTruck||first.choices.advancePayment)&&<p className="hint">{first.choices.directTruck?"Out-of-state direct full truck: "+first.choices.destinationState+". ":""}{first.choices.advancePayment?"Advance payment selected.":""}</p>}
 </div>
}
export default function PrimaryDiscountManager({onSaved}:{onSaved?:()=>void}){
 const [settings,setSettings]=useState<PrimaryDiscountSettings>(emptyPrimaryDiscounts),[products,setProducts]=useState<MasterProduct[]>([]),[distributors,setDistributors]=useState<MasterDistributor[]>([]),[search,setSearch]=useState(""),[configured,setConfigured]=useState(false),[tab,setTab]=useState<"Items"|"Distributors"|"Dead stock"|"Quantity QD">("Items"),[loading,setLoading]=useState(true),[saving,setSaving]=useState(false),[error,setError]=useState(""),[notice,setNotice]=useState(""),[dirty,setDirty]=useState(false);
 const refresh=async()=>{
  setLoading(true);setError("");setNotice("");
  try{const r=await fetch("/api/primary-discounts",{cache:"no-store"}),d=await r.json() as {error?:string;settings:PrimaryDiscountSettings;products:MasterProduct[];distributors:MasterDistributor[]};if(!r.ok)throw Error(d.error);setSettings(d.settings);setProducts(d.products);setDistributors(d.distributors);setDirty(false)}
  catch(e){setError((e as Error).message)}finally{setLoading(false)}
 };
 useEffect(()=>{void refresh()},[]);
 const change=(patch:Partial<PrimaryDiscountSettings>)=>{setSettings(s=>({...s,...patch}));setDirty(true);setNotice("")};
 const setRule=(code:string,update:Partial<ItemDiscountRule>)=>{setSettings(s=>{const items={...s.items},rule={...(items[code]||{minPcs:0,percent:0}),...update};if(rule.minPcs===0&&rule.percent===0)delete items[code];else items[code]=rule;return {...s,items}});setDirty(true);setNotice("")};
 const removeRule=(code:string)=>{setSettings(s=>{const items={...s.items};delete items[code];return {...s,items}});setDirty(true);setNotice("")};
 const setOverride=(id:string,value:string)=>{setSettings(s=>{const overrides={...s.overrides};if(value==="")delete overrides[id];else overrides[id]=Number(value);return {...s,overrides}});setDirty(true);setNotice("")};
 const save=async(e:React.FormEvent)=>{
  e.preventDefault();if(saving||loading)return;setError("");setNotice("");
  // Validate the entire master, not just visible rows or the active tab.
  try{validatePrimaryDiscounts(settings,products,distributors.map(d=>d.id),settings)}catch(e){setError((e as Error).message);return;}
  setSaving(true);
  try{const r=await fetch("/api/primary-discounts",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({version:settings.version,settings})}),d=await r.json() as {error?:string;settings:PrimaryDiscountSettings};if(!r.ok)throw Error(d.error);setSettings(d.settings);setDirty(false);setNotice(d.settings.enabled?"Saved. Discount rules apply to NEW primary distributor orders only.":"Saved as draft. New orders continue without the discount scheme.");onSaved?.()}catch(e){setError((e as Error).message)}finally{setSaving(false)}
 };
 const visible=products.filter(p=>(!configured||Object.hasOwn(settings.items,p.code))&&[p.code,p.name].join(" ").toLowerCase().includes(search.trim().toLowerCase()));
 return <section className="panel discountMaster"><div className="panelHeading"><div><h2>Discount Management</h2><p>Primary orders · Set the rules for distributors buying from SP HOMES.</p></div><span className={"pill "+(settings.enabled?"greenPill":"bluePill")}>{settings.enabled?"Enabled":"Disabled / draft"}</span></div>
 {loading?<p>Loading discount master…</p>:!products.length?<><p className="warning">{error||"No product master available."}</p><button className="secondary" onClick={refresh}>Retry</button></>:<form onSubmit={save} noValidate>
  <div className="discountSave discountSaveTop"><div className="discountSaveStatus" data-testid="discount-save-status" aria-live="polite">{error?<span className="warning" role="alert">{error}</span>:notice?<span className="sfa-success" role="status">{notice}</span>:<small>{dirty?"Unsaved changes":"Save your current settings, even with the scheme disabled."}</small>}</div><button data-testid="discount-save-top" className="primary" type="submit" disabled={saving}>{saving?"Saving…":"Save Discount Master"}</button></div>
  <fieldset disabled={saving} className="discountMasterFields">
  <div className="discountEnable"><label className="discountCheck"><input data-testid="discount-scheme-enabled" type="checkbox" checked={settings.enabled} onChange={e=>change({enabled:e.target.checked})}/><span><b>Enable discount scheme for new orders</b><small>Existing orders, DP master rates, stock and secondary sales will not change.</small></span></label></div>
  <div className="discountRateGrid">
   <label>Default distributor discount %<input type="number" min="0" max="100" step=".01" required value={settings.distributorPercent} onChange={e=>change({distributorPercent:Number(e.target.value)})}/><small>Applied first on basic DP.</small></label>
   <label>Freight discount %<input type="number" min="0" max="100" step=".01" required value={settings.freightPercent} onChange={e=>change({freightPercent:Number(e.target.value)})}/><small>Out-of-state direct full truck only.</small></label>
   <label>Cash discount %<input type="number" min="0" max="100" step=".01" required value={settings.cashPercent} onChange={e=>change({cashPercent:Number(e.target.value)})}/><small>Advance payment selection only.</small></label>
  </div>
  <p className="hint" data-testid="discount-calculation-help"><b>Calculation:</b> Basic DP → distributor discount → SKU item discount → extra colour discount → quantity discount (QD) → freight discount → cash discount → GST. Percentages apply one after another, not by addition: 10% then an extra 20% means 28% off, not 30%. Item eligibility adds PCS across all colours; QD slabs use SKU BDL totals.</p>
  <div className="tabs"><button data-testid="discount-tab-items" type="button" className={tab==="Items"?"selected":""} onClick={()=>setTab("Items")}>Item-wise rules ({Object.keys(settings.items).length})</button><button data-testid="discount-tab-quantity" type="button" className={tab==="Quantity QD"?"selected":""} onClick={()=>setTab("Quantity QD")}>Quantity QD ({settings.quantityRules?.length||0})</button><button data-testid="discount-tab-dead-stock" type="button" className={tab==="Dead stock"?"selected":""} onClick={()=>setTab("Dead stock")}>Dead-stock colours ({settings.deadStock?.length||0})</button><button data-testid="discount-tab-distributors" type="button" className={tab==="Distributors"?"selected":""} onClick={()=>setTab("Distributors")}>Distributor overrides ({Object.keys(settings.overrides).length})</button></div>
  {tab==="Items"?<>
   <div className="discountSearch"><input aria-label="Search item master" placeholder="Search item code or product name" value={search} onChange={e=>setSearch(e.target.value)} onKeyDown={e=>{if(e.key==="Enter")e.preventDefault()}}/><label className="discountCheck"><input type="checkbox" checked={configured} onChange={e=>setConfigured(e.target.checked)}/> Configured only</label></div>
   <p className="hint">{visible.length} of {products.length} products. Enter the minimum total PCS and discount % for each item to configure it. Leave both blank for no item rule.</p>
   <div className="tablewrap discountMasterTable"><table><thead><tr><th>Item code / name</th><th>PCS / BDL</th><th>DP / PCS incl. GST</th><th>Minimum PCS</th><th>Discount %</th><th>Action</th></tr></thead><tbody>{visible.map(p=>{const rule=settings.items[p.code];return <tr key={p.code}><td><b>{p.code}</b><br/>{p.name}</td><td>{p.pack}</td><td>{p.dealerRate?rateText(p.dealerRate):"—"}</td><td><input aria-label={p.code+" minimum PCS"} type="number" inputMode="numeric" min="1" max="100000000" step="1" placeholder="Not set" value={rule?.minPcs||""} onChange={e=>setRule(p.code,{minPcs:Number(e.target.value)})}/>{rule?.minPcs>0&&<small>{n(Math.ceil(rule.minPcs/p.pack))} BDL min.</small>}</td><td><input aria-label={p.code+" discount %"} type="number" min="0" max="100" step=".01" placeholder="Not set" value={rule?.percent??""} onChange={e=>setRule(p.code,{percent:Number(e.target.value)})}/></td><td><button type="button" className="secondary" disabled={!rule} onClick={()=>removeRule(p.code)}>Clear</button></td></tr>})}</tbody></table></div>
  </>:tab==="Quantity QD"?<QuantityDiscountEditor products={products} rules={settings.quantityRules||[]} onChange={quantityRules=>change({quantityRules})}/>:tab==="Dead stock"?<DeadStockRulesEditor products={products} rules={settings.deadStock||[]} onChange={deadStock=>change({deadStock})} schemeEnabled={settings.enabled}/>:<>
   <p className="hint">Leave blank to use the standard distributor discount. Set an individual rate to override it, including 0% if required.</p>
   <div className="tablewrap discountMasterTable"><table><thead><tr><th>Distributor</th><th>Status</th><th>Default %</th><th>Override %</th></tr></thead><tbody>{distributors.map(d=><tr key={d.id}><td><b>{d.firm}</b></td><td>{d.status}</td><td>{settings.distributorPercent}%</td><td><input aria-label={d.firm+" override discount %"} type="number" min="0" max="100" step=".01" placeholder="Use default" value={settings.overrides[d.id]??""} onChange={e=>setOverride(d.id,e.target.value)}/></td></tr>)}</tbody></table></div>
  </>}
  </fieldset>
  {error&&<p className="warning" role="alert">{error}</p>}{notice&&<p className="sfa-success" role="status">{notice}</p>}
  <div className="discountSave"><button data-testid="discount-reload" className="secondary" type="button" disabled={saving} onClick={()=>{if(!dirty||confirm("Discard unsaved discount master changes?"))void refresh()}}>Reload</button><button data-testid="discount-save-bottom" className="primary" type="submit" disabled={saving}>{saving?"Saving…":"Save Discount Master"}</button></div>
 </form>}
 </section>;
}
