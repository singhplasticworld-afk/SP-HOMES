"use client";
import {Pencil,Trash2,Plus} from "lucide-react";
import type {StockTake} from "../lib/stock-taking";
import {reportRows,reportSummary} from "../lib/stock-taking-report";
import {colourComparison} from "../lib/sku-stock-taking";
import styles from "./stock-taking-simple.module.css";
const n=(v:number)=>v.toLocaleString("en-IN");
export default function StockReportItems({report,busy,editing,onEdit,onRemove,onAdd}:{report?:StockTake;busy:boolean;editing:boolean;onEdit:(code:string)=>void;onRemove:(code:string)=>void;onAdd:()=>void}){
 const items=report?.skus?.filter(s=>s.added)||[],totals=report?reportSummary(reportRows(report)):null;
 return <section data-testid="stock-report-items" className={styles.reportItems}>
  <div className={styles.intro}><div><h2>Stock Report</h2><p data-testid="stock-report-item-count">{items.length} {items.length===1?"SKU":"SKUs"} added</p></div>{report?.status!=="Completed"&&<button type="button" className="secondary" data-testid="stock-report-add-another" disabled={busy} onClick={onAdd}><Plus size={17}/> Add New SKU</button>}</div>
  {!items.length?<p className={styles.empty} data-testid="stock-report-items-empty">Count a SKU above and select Add SKU to report. Each added SKU will appear here.</p>:<>
   <div className={styles.summary}><div><span>Physical PCS</span><strong data-testid="stock-report-total-physical">{n(totals!.physical)}</strong></div><div><span>Shortage PCS</span><strong data-testid="stock-report-total-shortage">{n(totals!.shortage)}</strong></div><div><span>Excess PCS</span><strong data-testid="stock-report-total-excess">{n(totals!.excess)}</strong></div></div>
   {items.map((item,index)=>{const rows=report!.rows.filter(r=>r.code===item.code),summary=reportSummary(rows);return <article className={styles.reportItem} key={item.code} data-testid={`stock-report-item-${index}`}>
    <div className={styles.intro}><div><h3 data-testid={`stock-report-item-title-${index}`}>{item.code} · {item.name}</h3><p className={styles.help} data-testid={`stock-report-item-snapshot-${index}`}>Closing stock captured {new Date(item.capturedAt).toLocaleString("en-IN",{timeZone:"Asia/Kolkata"})} IST · {item.pack} PCS/BDL</p></div>{report!.status==="Open"&&<div className={styles.actions}><button type="button" className="secondary" data-testid={`stock-report-edit-${index}`} disabled={busy||editing} onClick={()=>onEdit(item.code)}><Pencil size={16}/> Edit</button><button type="button" className="secondary" data-testid={`stock-report-remove-${index}`} disabled={busy||editing} onClick={()=>onRemove(item.code)}><Trash2 size={16}/> Remove</button></div>}</div>
    <div className={styles.reportColours}>{rows.map((row,i)=>{const c=colourComparison(row),v=c.variance;return <div className={styles.reportColour} key={row.id} data-testid={`stock-report-item-${index}-colour-${i}`}>
     <b>{row.color}</b><div><small>Closing PCS</small><span>{n(row.snapshotPcs)}</span></div><div><small>Physical PCS</small><span>{c.pcs===null?"—":n(c.pcs)}</span></div><div className={v===0?styles.matched:(v||0)<0?styles.shortage:styles.excess}><small>Variance PCS</small><b data-testid={`stock-report-item-${index}-variance-${i}`}>{v===null?"—":`${v>0?"+":""}${n(v)}`}</b><small>{v===null?"Not counted":v===0?"Matched":v<0?"Shortage":"Excess"}</small></div>
    </div>;})}</div>
    <p className={styles.help} data-testid={`stock-report-item-total-${index}`}>Closing {n(summary.closing)} PCS · Physical {n(summary.physical)} PCS · Shortage {n(summary.shortage)} PCS · Excess {n(summary.excess)} PCS</p>
   </article>;})}
  </>}
 </section>;
}