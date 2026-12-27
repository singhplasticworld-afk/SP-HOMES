"use client";
import type {CountRow} from "../lib/stock-taking";
import {colourComparison,type CountDraft} from "../lib/sku-stock-taking";
import styles from "./stock-taking-simple.module.css";
const n=(v:number)=>v.toLocaleString("en-IN");
export default function StockTakingColourRow({row,draft,index,editable,pending,onChange}:{row:CountRow;draft:CountDraft;index:number;editable:boolean;pending:boolean;onChange:(field:keyof CountDraft,value:string)=>void}){
 const result=colourComparison(row,draft),v=result.variance;
 const status=result.error?"Check quantity":v===null?"Not counted":v<0?"Shortage":v>0?"Excess":"Matched";
 const tone=v===null?styles.neutral:v<0?styles.shortage:v>0?styles.excess:styles.matched;
 return <article className={styles.colourRow} data-testid={`stock-count-row-${index}`}>
  <div className={styles.colourName}><h3 data-testid={`stock-count-colour-${index}`}>{row.color}</h3>{pending&&<span className={styles.small} data-testid={`stock-count-unsaved-${index}`}>Unsaved</span>}</div>
  <div className={styles.closing}><span className={styles.label}>Closing stock</span><b data-testid={`stock-count-closing-${index}`}>{n(Math.floor(row.snapshotPcs/row.pack))} BDL + {n(row.snapshotPcs%row.pack)} PCS</b><small data-testid={`stock-count-closing-pcs-${index}`}>{n(row.snapshotPcs)} total PCS</small></div>
  <div className={styles.physical}><span className={styles.label}>Physical stock</span><div className={styles.quantityInputs}>
   <label>BDL<input data-testid={`stock-count-bdl-${index}`} aria-label={`${row.color} physical BDL`} type="number" inputMode="numeric" min="0" max="100000000" step="1" placeholder="—" value={draft.bdl} readOnly={!editable} onChange={e=>onChange("bdl",e.target.value)}/></label>
   <label>Loose PCS<input data-testid={`stock-count-loose-${index}`} aria-label={`${row.color} physical loose PCS`} type="number" inputMode="numeric" min="0" max="100000000" step="1" placeholder="—" value={draft.loosePcs} readOnly={!editable} onChange={e=>onChange("loosePcs",e.target.value)}/></label>
  </div><small data-testid={`stock-count-physical-pcs-${index}`}>{result.pcs===null?"Not yet counted":`${n(result.pcs)} total PCS`}</small>{result.error&&<p role="alert" className={styles.inputError} data-testid={`stock-count-row-error-${index}`}>{result.error}</p>}</div>
  <div className={`${styles.result} ${tone}`}><span className={styles.label}>Variance</span><strong data-testid={`stock-count-variance-${index}`}>{v===null?"—":`${v>0?"+":""}${n(v)} PCS`}</strong><span data-testid={`stock-count-result-${index}`}>{status}</span></div>
 </article>;
}