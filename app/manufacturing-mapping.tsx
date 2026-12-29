"use client";
import {useEffect,useRef,useState} from "react";
import type {Entry,State} from "../lib/operations";
import {legacyMoulds,machinesForMould,manufacturing,mouldForSku} from "../lib/manufacturing";
import styles from "./manufacturing-mapping.module.css";

export default function ManufacturingMapping({state,save,onOpenMouldMaster}:{state:State,save:(action:Entry)=>Promise<void>,onOpenMouldMaster:()=>void}){
 const editorRef=useRef<HTMLFormElement>(null),searchRef=useRef<HTMLInputElement>(null);
 const m=manufacturing(state),[query,setQuery]=useState(""),[sku,setSku]=useState(""),[itemMould,setItemMould]=useState(""),[mouldId,setMouldId]=useState(""),[machineSearch,setMachineSearch]=useState(""),[machineIds,setMachineIds]=useState<string[]>([]),[preferred,setPreferred]=useState(""),[approved,setApproved]=useState(false),[busy,setBusy]=useState(false),[message,setMessage]=useState(""),[error,setError]=useState("");
 const products=state.products.filter(p=>(p.code+" "+p.name).toLowerCase().includes(query.toLowerCase())).slice(0,20);
 const selected=state.products.find(p=>p.code===sku),previous=sku?mouldForSku(state,sku):"";
 const chooseMould=(id:string)=>{setMouldId(id);const current=machinesForMould(state,id);setMachineIds([...current.machineIds]);setPreferred(current.preferredMachineId);setApproved(false);setError("");setMessage("")};
 const chooseSku=(id:string)=>{searchRef.current?.blur();setSku(id);setItemMould(mouldForSku(state,id));setMessage("");setError("")};
 useEffect(()=>{if(!sku)return;const frame=requestAnimationFrame(()=>editorRef.current?.scrollIntoView({block:"center",behavior:"smooth"}));return ()=>cancelAnimationFrame(frame)},[sku]);
 const send=async(kind:string,record:Entry)=>{setBusy(true);setError("");setMessage("");try{await save({type:"manufacturingMaster",kind,record});setMessage(kind==="itemMoulds"?"Item mould saved.":"Approved machines saved.");setApproved(false)}catch(e){setError(e instanceof Error?e.message:String(e))}finally{setBusy(false)}};
 const saveItem=async(e:React.FormEvent)=>{e.preventDefault();if(!sku||!itemMould)return;if(previous&&previous!==itemMould&&!window.confirm(`Change ${sku} from ${previous} to ${itemMould}? Existing plans and production history will keep their original machine and mould.`))return;await send("itemMoulds",{sku,mouldId:itemMould,replace:!!previous&&previous!==itemMould})};
 const saveMachines=async(e:React.FormEvent)=>{e.preventDefault();if(!mouldId||!approved)return;const removed=machinesForMould(state,mouldId).machineIds.filter(id=>!machineIds.includes(id));if(removed.length&&!window.confirm(`Remove ${removed.join(", ")} from ${mouldId}? Existing plans and production history will remain unchanged.`))return;await send("mouldMachines",{mouldId,machineIds,preferredMachineId:preferred,approved:true})};
 const toggle=(id:string)=>{setMachineIds(old=>old.includes(id)?old.filter(x=>x!==id):[...old,id]);if(preferred===id)setPreferred("");setApproved(false)};
 return <div className={styles.wrap} data-testid="manufacturing-mapping">
  <p className="hint" data-testid="mapping-instructions">First assign one mould to each item. Then approve every machine that can run that mould. A mould may serve multiple items; a machine may serve multiple moulds. Old plans keep their recorded machine and mould.</p>
  {error&&<p className="warning" role="alert" data-testid="mapping-error">{error}</p>}{message&&<p className="hint" role="status" data-testid="mapping-success">{message}</p>}
  <section className={styles.card} data-testid="sku-mould-section"><h3>1 · Item → one mould</h3>
   <label>Find item by name or code<input ref={searchRef} data-testid="sku-mould-search" type="search" value={query} onChange={e=>{setQuery(e.target.value);if(sku){setSku("");setItemMould("")}}} placeholder="Type any part of name or code"/></label>
   {!selected&&<><div className={styles.choices} data-testid="sku-mould-results">{products.map(p=><button type="button" className={styles.choice} key={p.code} data-testid={`sku-mould-pick-${p.code}`} onClick={()=>chooseSku(p.code)}><strong>{p.code} · {p.name}</strong><small>{mouldForSku(state,p.code)|| (legacyMoulds(state,p.code).length>1?"Review old moulds":"No mould assigned")}</small></button>)}</div>
   {!products.length&&<p className="hint" data-testid="sku-mould-no-results">No matching items. Try another name or code.</p>}</>}
   {selected&&<form ref={editorRef} className={styles.editor} onSubmit={saveItem} data-testid="sku-mould-form"><div className={styles.selectionHead}><div><small>Selected item</small><strong data-testid="sku-mould-selected-product">{selected.code} · {selected.name}</strong></div><button type="button" className="secondary" data-testid="sku-mould-change-item" onClick={()=>{setSku("");setItemMould("");searchRef.current?.focus()}}>Change item</button></div>{legacyMoulds(state,sku).length>1&&!m.itemMoulds?.some(x=>x.sku===sku)&&<p className="warning" data-testid="sku-mould-legacy-review">Older records show several moulds. Choose the one to use for new production; old plans remain unchanged.</p>}
    <label>Mould for this item<select required disabled={!m.moulds.length} data-testid="sku-mould-select" value={itemMould} onChange={e=>setItemMould(e.target.value)}><option value="">{m.moulds.length?"Select a mould":"No moulds yet"}</option>{m.moulds.map(x=><option key={x.id} value={x.id}>{x.id} · {x.name}</option>)}</select></label>
    {!m.moulds.length&&<><p className="hint" data-testid="sku-mould-needs-master">Add a mould first, then return here to assign it to this item.</p><button type="button" data-testid="sku-mould-open-master" onClick={onOpenMouldMaster}>Open Mould Master</button></>}
    <button className="primary" data-testid="sku-mould-save" disabled={busy||!itemMould}>{busy?"Saving…":previous&&previous!==itemMould?"Change mould":"Save item mould"}</button>
   </form>}{!m.moulds.length&&!selected&&<p className="hint" data-testid="sku-mould-needs-master">Add a mould in Mould Master first.</p>}
  </section>
  <section className={styles.card} data-testid="mould-machines-section"><h3>2 · Mould → approved machines</h3>
   <form onSubmit={saveMachines} data-testid="mould-machines-form">
    <label>Choose mould<select required data-testid="machine-mould-select" value={mouldId} onChange={e=>chooseMould(e.target.value)}><option value="">Select a mould</option>{m.moulds.map(x=><option key={x.id} value={x.id}>{x.id} · {x.name}</option>)}</select></label>
    {mouldId&&<><p className="hint" data-testid="mould-machines-selected">Selected machines: {machineIds.length?machineIds.join(", "):"None yet"}</p>
     <label>Find machine<input data-testid="mould-machine-search" type="search" value={machineSearch} onChange={e=>setMachineSearch(e.target.value)} placeholder="Type machine name or ID"/></label>
     <div className={styles.choices} data-testid="mould-machine-options">{m.machines.filter(x=>(x.id+" "+x.name).toLowerCase().includes(machineSearch.toLowerCase())).map(x=><label key={x.id} className={styles.machine} data-testid={`mould-machine-option-${x.id}`}><input type="checkbox" data-testid={`mould-machine-check-${x.id}`} checked={machineIds.includes(x.id)} onChange={()=>toggle(x.id)}/><span>{x.id} · {x.name} · {x.tonnage} T</span></label>)}</div>
     {machineSearch&&!m.machines.some(x=>(x.id+" "+x.name).toLowerCase().includes(machineSearch.toLowerCase()))&&<p className="hint" data-testid="mould-machine-no-results">No matching machines. Try another name or ID.</p>}
     <label>Preferred machine (optional)<select data-testid="mould-preferred-machine" value={preferred} onChange={e=>{setPreferred(e.target.value);setApproved(false)}}><option value="">No preference</option>{machineIds.map(id=><option key={id} value={id}>{id}</option>)}</select></label>
     <label className={styles.approval}><input type="checkbox" data-testid="mould-approval-check" checked={approved} onChange={e=>setApproved(e.target.checked)}/><span>I have checked these machine–mould combinations.</span></label>
     <button className="primary" data-testid="mould-machines-save" disabled={busy||!approved}>{busy?"Saving…":"Save approved machines"}</button></>}
   </form>{!m.machines.length&&<p className="hint" data-testid="mould-machine-needs-master">Add machines in Machine Master first.</p>}
  </section>
  <section className={styles.card} data-testid="mapping-overview"><h3>Current assignments</h3><div className={styles.overview}>{m.moulds.map(x=><div key={x.id} className={styles.overviewRow} data-testid={`mapping-overview-${x.id}`}><strong>{x.id} · {x.name}</strong><span data-testid={`mapping-machines-${x.id}`}>Machines: {machinesForMould(state,x.id).machineIds.join(", ")||"None"}</span><small data-testid={`mapping-items-${x.id}`}>Items: {state.products.filter(p=>mouldForSku(state,p.code)===x.id).map(p=>p.code).join(", ")||"None"}</small></div>)}</div></section>
 </div>;
}