"use client";
import {useState} from "react";
import {Pencil,Trash2} from "lucide-react";
import type {State} from "../lib/operations";
import {colourDeletionImpact} from "../lib/colour-master";
import {colourSwatch} from "../lib/colour-preview";
import styles from "./colour-master.module.css";

export default function ColourMaster({state,revision,onChanged,onAdd,onEdit}:{state:State;revision:number;onChanged:(state:State,revision:number)=>void;onAdd:()=>void;onEdit:(color:string)=>void}){
 const [selected,setSelected]=useState<string|null>(null),[busy,setBusy]=useState(false),[error,setError]=useState(""),[notice,setNotice]=useState("");
 const impact=selected?colourDeletionImpact(state,selected):null;
 async function remove(){if(!selected||busy||impact?.blockers.length)return;setBusy(true);setError("");
  try{const response=await fetch("/api/state",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({type:"deleteColor",color:selected,revision})});const data=await response.json() as {state:State;revision:number;error?:string};
   if(!response.ok){if(data.state&&Number.isInteger(data.revision)){onChanged(data.state,data.revision);if(!data.state.colors.includes(selected)){setSelected(null);setNotice(`${selected} was already deleted by another admin.`);return;}}throw Error(data.error||"Unable to delete colour.");}
   onChanged(data.state,data.revision);setNotice(`${selected} deleted from future product choices.`);setSelected(null);
  }catch(e){setError(e instanceof Error?e.message:String(e));}finally{setBusy(false);}
 }
 return <>
  <div className="panelHeading"><p>Available colour options</p><button type="button" className="primary" data-testid="add-color-button" onClick={onAdd}>+ Add Colour</button></div>
  <p className="hint" data-testid="colour-master-help">Deleting a colour removes it from future product choices. Historical stock, orders and reports remain unchanged.</p>
  {notice&&<p className={styles.notice} role="status" data-testid="colour-delete-success">{notice}</p>}
  <div className="rackGrid" data-testid="colour-master-grid">{state.colors.map((color,i)=><div key={color} className={styles.card} data-testid={`colour-card-${i}`}>
   <span className={styles.label} data-testid={`colour-name-${i}`}><i style={{background:colourSwatch(color)}}/>{color}</span>
   {color==="Mixed Color"?<small>Item-wise option · cannot delete</small>:<div className={styles.actions}>
    <button type="button" data-testid={`colour-edit-${i}`} aria-label={`Edit ${color} colour`} onClick={()=>onEdit(color)}><Pencil size={15}/>Edit</button>
    <button type="button" data-testid={`colour-delete-${i}`} aria-label={`Delete ${color} colour`} className={styles.delete} onClick={()=>{setError("");setNotice("");setSelected(color);}}><Trash2 size={15}/>Delete</button>
   </div>}
  </div>)}</div>
  {selected&&impact&&<div className="modalBackdrop" data-testid="colour-delete-backdrop" onClick={()=>{if(!busy)setSelected(null)}}><section className={`modal ${styles.dialog}`} role="dialog" aria-modal="true" aria-label={`Delete ${selected} colour`} data-testid="colour-delete-dialog" onClick={e=>e.stopPropagation()}>
   <h2 data-testid="colour-delete-title">Delete {selected}?</h2>
   <p data-testid="colour-delete-impact">This removes {selected} from the colour master and {impact.products} product{impact.products===1?"":"s"}. {impact.offers?`${impact.offers} archived discount record${impact.offers===1?"":"s"} will remain unchanged. `:""}Existing stock ({impact.stockPcs} finished PCS, {impact.loosePcs} unpacked PCS), completed orders ({impact.historyOrders}) and reports stay unchanged.</p>
   {impact.blockers.length>0&&<div className="warning" role="alert" data-testid="colour-delete-blockers"><b>Cannot delete yet:</b>{impact.blockers.map(item=><p key={item}>{item}</p>)}</div>}
   {error&&<p className="warning" role="alert" data-testid="colour-delete-error">{error}</p>}
   <div className={`modalActions ${styles.dialogActions}`}><button type="button" className="secondary" data-testid="colour-delete-cancel" disabled={busy} onClick={()=>setSelected(null)}>Cancel</button><button type="button" className={styles.confirm} data-testid="colour-delete-confirm" disabled={busy||!!impact.blockers.length} onClick={remove}>{busy?"Deleting…":"Delete colour"}</button></div>
  </section></div>}
 </>;
}