"use client";
import {useEffect,useRef,useState} from "react";
import type {Entry,State} from "../lib/operations";
import type {StockTake} from "../lib/stock-taking";
import {colourComparison,rowDraft,skuClosingRows,type CountDraft} from "../lib/sku-stock-taking";
import {exportStockReport} from "../lib/stock-taking-report";
import StockTakingColourRow from "./stock-taking-colour-row";
import StockReportItems from "./stock-report-items";
import SimpleStockTaking from "./stock-taking-simple";
import styles from "./stock-taking-simple.module.css";
const today=()=>new Intl.DateTimeFormat("en-CA",{timeZone:"Asia/Kolkata",year:"numeric",month:"2-digit",day:"2-digit"}).format(new Date());
function closingPreview(state:State,code:string){try{const rows=skuClosingRows(state,code);return {rows,error:code&&!rows.length?"Select a SKU with applicable colours.":""};}catch(e){return {rows:[],error:(e as Error).message};}}
function download(report:StockTake){const url=URL.createObjectURL(new Blob(["\uFEFF"+exportStockReport(report)],{type:"text/csv;charset=utf-8"})),a=document.createElement("a");a.href=url;a.download=`SP_HOMES_Stock_Report_${report.date}_${report.id.slice(0,6)}.csv`;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);}
export default function StockTakingReport({state,save,staffName}:{state:State;save:(action:Entry)=>Promise<void>;staffName?:string}){
 const [selected,setSelected]=useState(""),[code,setCode]=useState(""),[date,setDate]=useState(today),[counter,setCounter]=useState(staffName||"Admin"),[drafts,setDrafts]=useState<Record<string,CountDraft>>({}),[busy,setBusy]=useState(false),[error,setError]=useState(""),[notice,setNotice]=useState("");
 const top=useRef<HTMLElement>(null),reports=(state.stockTakes||[]).filter(t=>t.mode==="sku-report"&&t.status!=="Cancelled"),older=(state.stockTakes||[]).filter(t=>t.mode!=="sku-report");
 const report=reports.find(t=>t.id===selected)||reports.find(t=>t.status==="Open"),pending=report?.skus?.find(s=>!s.added),entryCode=code||pending?.code||"",item=report?.skus?.find(s=>s.code===entryCode),completed=report?.status==="Completed",dirty=Object.keys(drafts).length>0;
 const preview=item?{rows:[],error:""}:closingPreview(state,entryCode);
 const rows=item?report!.rows.filter(r=>r.code===entryCode):preview.rows,valid=!!item&&rows.length>0&&rows.every(r=>colourComparison(r,drafts[r.id]||rowDraft(r)).pcs!==null);
 const added=report?.skus?.filter(s=>s.added)||[],canFinish=!!report&&!completed&&added.length>0&&!pending&&!entryCode;
 const scroll=()=>requestAnimationFrame(()=>top.current?.scrollIntoView({behavior:"smooth",block:"start"}));
 useEffect(()=>{if(!dirty)return;const unload=(e:BeforeUnloadEvent)=>{e.preventDefault();e.returnValue="";},leave=(e:Event)=>{if(!window.confirm("Discard unsaved counts for the current SKU?"))e.preventDefault();};window.addEventListener("beforeunload",unload);window.addEventListener("sp-before-page-change",leave);return()=>{window.removeEventListener("beforeunload",unload);window.removeEventListener("sp-before-page-change",leave)};},[dirty]);
 const clear=()=>{setCode("");setDrafts({});setError("");};
 async function run(payload:Entry,message:string,resetEntry=false){
  if(busy)return;setBusy(true);setError("");setNotice("");
  try{await save({...payload,counter});setSelected(payload.takeId||"");setDrafts({});if(resetEntry)setCode("");setNotice(message);}catch(e){setError(e instanceof Error?e.message:"Unable to save the stock report.");}finally{setBusy(false)}
 }
 const stage=()=>{if(report)void run({type:"stockTakeAdd",takeId:report.id,code:entryCode},"Closing stock captured. Count each colour, then add this SKU to the report.");else void run({type:"stockTakeStart",mode:"sku-report",code:entryCode,date},"Report started. Count each colour, then add this SKU.");};
 const commit=()=>{if(!report||!item||!valid)return;void run({type:"stockTakeSave",takeId:report.id,code:entryCode,commitSku:true,lines:rows.map(r=>({id:r.id,...(drafts[r.id]||rowDraft(r))}))},`${entryCode} ${item.added?"updated in":"added to"} the report. Select another SKU.`,true);};
 const cancel=()=>{
  if(dirty&&!window.confirm("Discard unsaved counts for this SKU?"))return;
  if(item&&!item.added&&report){void run({type:"stockTakeRemove",takeId:report.id,code:item.code},"Current SKU cancelled. Added report items are unchanged.",true);}else clear();
 };
 const remove=(sku:string)=>{if(!report)return;const last=report.skus?.length===1;if(!window.confirm(`Remove ${sku} from this draft report?${last?" The empty report will be cancelled.":""} Stock balances will not change.`))return;void run({type:"stockTakeRemove",takeId:report.id,code:sku},`${sku} removed from the draft report.`,true);};
 return <section className={`panel ${styles.page}`} data-testid="stock-report-page">
  <div className={styles.intro}><div><h2 data-testid="stock-report-heading">Add SKUs to one stock report</h2><p>Count a SKU, add it to the report, then select the next—just like a sales order.</p></div>{report&&added.length>0&&<button type="button" className="secondary" data-testid="stock-report-export" disabled={busy||!!entryCode||!!pending} onClick={()=>download(report)}>Export full report</button>}</div>
  {error&&<p className="warning" role="alert" data-testid="stock-report-error">{error}</p>}{notice&&<p role="status" className="sfa-success" data-testid="stock-report-notice">{notice}</p>}
  <div className={styles.setup}><label>Physical count date<input data-testid="stock-report-date" type="date" max={today()} value={report?.date||date} readOnly={!!report} disabled={busy} onChange={e=>setDate(e.target.value)}/></label><label>Counted by<input data-testid="stock-report-counter" value={counter} maxLength={100} readOnly={!!staffName||!!completed} disabled={busy} onChange={e=>setCounter(e.target.value)}/></label><p className={styles.help} data-testid="stock-report-scope">Finished-stock racks only. Each SKU keeps its own fixed closing-stock snapshot. Stock balances never change.</p></div>
  {report&&<p data-testid="stock-report-status" className="hint">Report {report.id.slice(0,8).toUpperCase()} · {report.status} · {report.date}</p>}
  {!completed&&<section ref={top} className={styles.reportEntry} data-testid="stock-report-entry">
   <div><h2 data-testid="stock-report-entry-title">{item?.added?"Edit SKU":"Add New SKU"}</h2><p className={styles.help}>Select a SKU, capture closing stock, enter BDL and loose PCS, then add it below.</p></div>
   <label>Product / SKU<select data-testid="stock-report-sku" value={entryCode} disabled={busy||!!item} onChange={e=>{setCode(e.target.value);setDrafts({});setError("");setNotice("");}}><option value="">Select SKU</option>{state.products.map(p=><option key={p.code} value={p.code} disabled={added.some(s=>s.code===p.code)&&p.code!==entryCode}>{p.code} · {p.name}</option>)}</select></label>
   {entryCode&&!item&&<><p className={styles.help} data-testid="stock-report-preview-help">{preview.error||"Closing stock below is current. Capture it before entering physical quantities."}</p><button type="button" className="secondary" data-testid="stock-report-capture" disabled={busy||!rows.length||!!preview.error||!date||!counter.trim()} onClick={stage}>{busy?"Capturing…":"Capture closing stock"}</button></>}
   {item&&<div className={styles.snapshot} data-testid="stock-report-snapshot"><b>{item.code} · {item.pack} PCS per BDL</b><span>Closing stock captured {new Date(item.capturedAt).toLocaleString("en-IN",{timeZone:"Asia/Kolkata"})} IST. It will not change while counting or editing.</span>{state.products.find(p=>p.code===item.code)?.pack!==item.pack&&<span data-testid="stock-report-pack-warning">Packing has changed; this SKU still uses captured {item.pack} PCS/BDL.</span>}</div>}
   {entryCode&&<div className={styles.rows}>{rows.map((row,index)=><StockTakingColourRow key={`${report?.id||"preview"}:${row.id}`} row={row} draft={drafts[row.id]||rowDraft(row)} index={index} editable={!!item&&!busy} pending={!!drafts[row.id]} onChange={(field,value)=>{setDrafts(old=>({...old,[row.id]:{...(old[row.id]||rowDraft(row)),[field]:value}}));setError("");setNotice("");}}/>)}</div>}
   {entryCode&&<><p className={styles.help} data-testid="stock-report-count-help">Enter both BDL and loose PCS for every colour; use 0 where none. Blank is not zero. Variance = physical PCS − closing PCS.</p><div className={styles.actions}><button type="button" className="primary" data-testid="stock-report-add-sku" disabled={busy||!valid||!counter.trim()} onClick={commit}>{busy?"Saving…":item?.added?"Save SKU changes":"Add SKU to report"}</button><button type="button" className="secondary" data-testid="stock-report-cancel-sku" disabled={busy} onClick={cancel}>Cancel</button></div></>}
  </section>}
  <StockReportItems report={report} busy={busy} editing={!!entryCode} onAdd={scroll} onEdit={sku=>{setCode(sku);setDrafts({});setError("");setNotice("");scroll();}} onRemove={remove}/>
  {report&&!completed&&<div className={styles.actions}><button type="button" className="primary" data-testid="stock-report-complete" disabled={busy||!canFinish||!counter.trim()} onClick={()=>void run({type:"stockTakeFinish",takeId:report.id},"Stock report completed. All added SKUs are included; stock balances are unchanged.",true)}>Complete stock report</button><small className={styles.help}>Added SKUs are saved automatically. Add or cancel the current SKU before completing.</small></div>}
  {completed&&<button type="button" className="primary" data-testid="stock-report-new" disabled={busy} onClick={()=>{setSelected("");clear();setDate(today());setNotice("");}}>New stock report</button>}
  {!!reports.length&&<details className={styles.history}><summary data-testid="stock-report-history-toggle">Saved stock reports ({reports.length})</summary><label>Open report<select data-testid="stock-report-history" value={report?.id||""} disabled={busy} onChange={e=>{if(dirty&&!window.confirm("Discard unsaved counts for this SKU?"))return;setSelected(e.target.value);clear();setNotice("");}}><option value="">Select report</option>{reports.map(r=><option key={r.id} value={r.id}>{r.date} · {r.skus?.filter(s=>s.added).length||0} SKUs · {r.status} · {r.id.slice(0,6)}</option>)}</select></label></details>}
  {!!older.length&&<details className={styles.history}><summary data-testid="stock-report-older-counts">Earlier single-SKU / rack counts ({older.length})</summary><SimpleStockTaking state={{...state,stockTakes:older}} save={save} staffName={staffName} historyOnly/></details>}
 </section>;
}