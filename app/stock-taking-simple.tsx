"use client";
import {useEffect,useMemo,useState} from "react";
import type {Entry,State} from "../lib/operations";
import {colourComparison,exportSkuCount,rowDraft,skuClosingRows,type CountDraft} from "../lib/sku-stock-taking";
import type {CountRow,StockTake} from "../lib/stock-taking";
import StockTakingColourRow from "./stock-taking-colour-row";
import LegacyStockTaking from "./stock-taking";
import styles from "./stock-taking-simple.module.css";
const today=()=>new Intl.DateTimeFormat("en-CA",{timeZone:"Asia/Kolkata",year:"numeric",month:"2-digit",day:"2-digit"}).format(new Date());
const n=(v:number)=>v.toLocaleString("en-IN");
const timestamp=(value:string)=>new Date(value).toLocaleString("en-IN",{timeZone:"Asia/Kolkata",dateStyle:"medium",timeStyle:"short"});
function download(take:StockTake){const url=URL.createObjectURL(new Blob(["\uFEFF"+exportSkuCount(take)],{type:"text/csv;charset=utf-8"})),a=document.createElement("a");a.href=url;a.download=`SP_HOMES_${take.code}_${take.date}_Stock_Count.csv`;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);}

export default function SimpleStockTaking({state,save,staffName,historyOnly=false}:{state:State;save:(v:Entry)=>Promise<void>;staffName?:string;historyOnly?:boolean}){
 const [code,setCode]=useState(""),[selected,setSelected]=useState(""),[date,setDate]=useState(today),[counter,setCounter]=useState(staffName||"Admin"),[drafts,setDrafts]=useState<Record<string,CountDraft>>({}),[busy,setBusy]=useState(false),[error,setError]=useState(""),[message,setMessage]=useState("");
 const takes=(state.stockTakes||[]).filter(t=>t.mode==="sku-colour"),legacy=(state.stockTakes||[]).filter(t=>t.mode!=="sku-colour");
 const take=selected?takes.find(t=>t.id===selected):takes.find(t=>t.code===code&&t.status==="Open");
 const product=state.products.find(p=>p.code===code),dirty=Object.keys(drafts).length>0;
 const preview=useMemo(()=>{try{return {rows:skuClosingRows(state,code),error:""}}catch(e){return {rows:[],error:(e as Error).message}}},[state,code]);
 const rows=take?.rows||preview.rows,isOpen=take?.status==="Open",pack=rows[0]?.pack||product?.pack||0;
 const comparisons=rows.map(row=>colourComparison(row,drafts[row.id]||rowDraft(row)));
 const counted=comparisons.filter(r=>r.pcs!==null).length,short=comparisons.reduce((sum,r)=>sum+Math.max(0,-(r.variance||0)),0),excess=comparisons.reduce((sum,r)=>sum+Math.max(0,r.variance||0),0);
 const invalid=rows.some(r=>drafts[r.id]&&colourComparison(r,drafts[r.id]).pcs===null);
 useEffect(()=>{
  if(!dirty)return;
  const unload=(event:BeforeUnloadEvent)=>{event.preventDefault();event.returnValue="";};
  const navigate=(event:Event)=>{if(!window.confirm("Discard unsaved physical counts?"))event.preventDefault();};
  window.addEventListener("beforeunload",unload);window.addEventListener("sp-before-page-change",navigate);
  return ()=>{window.removeEventListener("beforeunload",unload);window.removeEventListener("sp-before-page-change",navigate)};
 },[dirty]);
 const canSwitch=()=>!dirty||window.confirm("Discard unsaved physical counts?");
 const reset=()=>{setDrafts({});setError("");setMessage("");};
 async function action(payload:Entry,success:string){if(busy)return;setBusy(true);setError("");setMessage("");try{await save(payload);if(payload.takeId)setSelected(payload.takeId);setDrafts({});setMessage(success);}catch(e){setError(e instanceof Error?e.message:"Unable to save this count.");}finally{setBusy(false)}}
 const patch=(row:CountRow,field:keyof CountDraft,value:string)=>{setDrafts(old=>({...old,[row.id]:{...(old[row.id]||rowDraft(row)),[field]:value}}));setError("");setMessage("");};
 const saveCounts=(complete=false)=>{
  if(!take)return;
  if(invalid){setError("Enter both BDL and loose PCS for each changed colour; use 0 where none.");return;}
  const lines=Object.entries(drafts).map(([id,value])=>({id,...value}));
  if(complete&&!lines.length){void action({type:"stockTakeFinish",takeId:take.id},"Count completed. Stock balances were not changed.");return;}
  void action({type:"stockTakeSave",takeId:take.id,counter,lines,complete},complete?"Count completed. Stock balances were not changed.":"Physical counts saved. Stock balances were not changed.");
 };
 return <section className={`panel ${styles.page}`} data-testid="stock-taking-page">
  <div className={styles.intro}><div><h2 data-testid="stock-taking-heading">Colour-wise comparison</h2><p data-testid="stock-taking-intro">Choose a SKU, then count its colours.</p></div>{take&&<button type="button" className="secondary" data-testid="stock-taking-export" disabled={busy||dirty} onClick={()=>download(take)}>Export comparison</button>}</div>
  {error&&<p data-testid="stock-taking-error" role="alert" className="warning">{error}</p>}{message&&<p data-testid="stock-taking-message" role="status" className="sfa-success">{message}</p>}
  <div className={styles.setup}>
   <label>Product / SKU<select data-testid="stock-taking-sku" value={code} disabled={busy} onChange={e=>{if(!canSwitch())return;setCode(e.target.value);setSelected("");reset();}}><option value="">Select SKU to count</option>{state.products.map(p=><option key={p.code} value={p.code}>{p.code} · {p.name}</option>)}</select></label>
   <label>Physical count date<input data-testid="stock-taking-date" type="date" max={today()} value={take?.date||date} readOnly={!!take} disabled={busy} onChange={e=>setDate(e.target.value)}/></label>
   <details><summary data-testid="stock-taking-details-toggle">Count details</summary><label>Counted by<input data-testid="stock-taking-counter" value={counter} maxLength={100} readOnly={!!staffName} disabled={busy||take?.status==="Completed"} onChange={e=>setCounter(e.target.value)}/></label><p className={styles.help} data-testid="stock-taking-loose-help">Enter loose pieces found with finished stock, not production awaiting packing. The chosen date labels your physical count, not a historical stock balance.</p></details>
   <p className={styles.help} data-testid="stock-taking-scope">All finished-stock racks · unpacked production excluded.</p>
   {!take&&!historyOnly&&<div className={styles.actions}><button type="button" className="primary" data-testid="stock-taking-start" disabled={busy||!product||!rows.length||!date||!counter.trim()||!!preview.error} onClick={()=>void action({type:"stockTakeStart",mode:"sku-colour",code,date,counter},"Count started. Closing stock is now fixed for this comparison.")}>{busy?"Starting…":"Start count"}</button></div>}
   {take?.status==="Completed"&&!historyOnly&&<div className={styles.actions}><button type="button" className="secondary" data-testid="stock-taking-new" onClick={()=>{setSelected("");setDate(today());reset();}}>Start another count</button></div>}
  </div>
  {!code&&<div className={styles.empty} data-testid="stock-taking-empty">Choose a SKU above to see its closing stock for every colour.</div>}
  {code&&!take&&<p className={styles.help} data-testid="stock-taking-preview-notice">{preview.error||"Start count to freeze these closing quantities and enter physical stock."}</p>}
  {take&&<div className={styles.snapshot} data-testid="stock-taking-snapshot"><b data-testid="stock-taking-status">{take.code} · {take.status}</b><span data-testid="stock-taking-snapshot-time">Closing stock captured: {timestamp(take.createdAt)} IST · {pack} PCS per BDL</span><span data-testid="stock-taking-snapshot-help">Closing stock stays fixed. Variance = physical PCS − closing PCS. Counts never change stock balances.</span>{product&&product.pack!==pack&&<span data-testid="stock-taking-pack-warning">Current packing has changed. This count still uses its captured {pack} PCS per BDL.</span>}</div>}
  {!!rows.length&&<>
   {take&&<div className={styles.summary}><div><span>Colours counted</span><strong data-testid="stock-taking-counted">{counted} / {rows.length}</strong></div><div><span>Shortage PCS</span><strong data-testid="stock-taking-shortage">{n(short)}</strong></div><div><span>Excess PCS</span><strong data-testid="stock-taking-excess">{n(excess)}</strong></div></div>}
   {isOpen&&<p className={styles.help} data-testid="stock-taking-count-help">Enter BDL and loose PCS for each colour; use 0 where none. Blank is not zero.{dirty?" Results include unsaved entries. Save before leaving or exporting.":""}</p>}
   <div className={styles.rows} data-testid="stock-taking-colours">{rows.map((row,index)=><StockTakingColourRow key={`${take?.id||"preview"}:${row.id}`} row={row} draft={drafts[row.id]||rowDraft(row)} index={index} editable={!!isOpen&&!busy} pending={!!drafts[row.id]} onChange={(field,value)=>patch(row,field,value)}/>)}</div>
   {isOpen&&<div className={styles.actions}><button type="button" className="primary" data-testid="stock-taking-save" disabled={busy||!dirty||invalid||!counter.trim()} onClick={()=>saveCounts()}>{busy?"Saving…":"Save counts"}</button><button type="button" className="secondary" data-testid="stock-taking-complete" disabled={busy||counted!==rows.length||invalid||!counter.trim()} onClick={()=>saveCounts(true)}>Complete count</button><small className={styles.help} data-testid="stock-taking-complete-help">Count every colour, including zero stock, before completing.</small></div>}
  </>}
  {!!takes.length&&<details className={styles.history}><summary data-testid="stock-taking-history-toggle">Saved counts ({takes.length})</summary><label>Open a saved comparison<select data-testid="stock-taking-history" value={take?.id||""} disabled={busy} onChange={e=>{if(!canSwitch())return;const previous=takes.find(t=>t.id===e.target.value);if(!previous)return;setSelected(previous.id);setCode(previous.code||previous.rows[0]?.code||"");reset();}}><option value="">Select a saved count</option>{takes.map(t=><option key={t.id} value={t.id}>{t.code} · {t.date} · {t.status} · {t.id.slice(0,6)}</option>)}</select></label></details>}
  {!!legacy.length&&<details className={styles.history}><summary data-testid="stock-taking-legacy-toggle">Previous rack-based counts ({legacy.length})</summary><LegacyStockTaking state={{...state,stockTakes:legacy}} save={save} staffName={staffName} allowStart={false}/></details>}
 </section>;
}