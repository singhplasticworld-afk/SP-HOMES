"use client";
import {useState} from "react";
import type {Entry,State} from "../lib/operations";
import {processGroups,parameterList,standardParameters,differences,equalParameter,monitorFields,type Values} from "../lib/process-parameters";
import PLCPhotoRecords from "./plc-photo-records";
const filled=(v:unknown)=>v!==undefined&&v!==null&&v!=="";
const norm=(v:unknown)=>filled(v)?String(v):"";
const display=(v:unknown)=>filled(v)?String(v):"—";
function Matrix({values,standard,onChange,readOnly=false,showAll=true}:{values:Values;standard?:Values;onChange?:(v:Values)=>void;readOnly?:boolean;showAll?:boolean}){
 return <div className="process-matrix">{processGroups.map((g,gi)=>{
 const fields=g.blocks.flatMap(b=>b.rows.flatMap(r=>r.cells.filter(c=>!!c)));
 const configured=fields.filter(c=>filled(standard?.[c.key])).length;
 const entered=fields.filter(c=>filled(values[c.key])).length;
 if(!showAll&&!configured&&!entered)return null;
 return <details key={g.title} className="process-section" open={gi===0||undefined}><summary><b>{g.title}</b><span>{standard?entered+" entered · "+configured+" standard":entered+" values"}</span></summary>{g.blocks.map(b=>{
 if(!showAll&&!b.rows.some(r=>r.cells.some(c=>c&&(filled(values[c.key])||filled(standard?.[c.key])))))return null;
 return <div key={b.title} className="process-block"><h4>{b.title}</h4><div className="tablewrap"><table><thead><tr><th>Parameter</th>{b.columns.map(c=><th key={c}>{c}</th>)}</tr></thead><tbody>{b.rows.map((r,i)=>{
 if(!showAll&&!r.cells.some(c=>c&&(filled(values[c.key])||filled(standard?.[c.key]))))return null;
 return <tr key={i}><th scope="row">{r.label}</th>{r.cells.map((c,j)=>{
 if(!c)return <td key={j} className="process-na">—</td>;
 const v=values[c.key],std=standard?.[c.key],changed=filled(v)&&filled(std)&&!equalParameter(std,v),label=b.title+" · "+r.label+" · "+b.columns[j];
 return <td key={c.key} className={changed?"process-changed":""}>{standard&&filled(std)&&<small className="process-target">STD {std}</small>}{readOnly?<strong>{display(v)}</strong>:c.choices?<select aria-label={label} value={norm(v)} onChange={e=>onChange?.({...values,[c.key]:e.target.value})}><option value="">—</option>{c.choices.map(x=><option key={x}>{x}</option>)}</select>:<input aria-label={label} type="number" inputMode="decimal" min="0" step="any" value={norm(v)} onChange={e=>onChange?.({...values,[c.key]:e.target.value})} placeholder="—"/>}{changed&&<small className="redText">Changed</small>}</td>
 })}</tr>
 })}</tbody></table></div></div>
 })}</details>
 })}</div>
}
export function StandardEditor({draft,onChange}:{draft:Entry;onChange:(v:Entry)=>void}){
 const [busy,setBusy]=useState(false),[error,setError]=useState("");
 const values=draft.parameters??Object.fromEntries(["coolingSec","holdingSec"].filter(k=>filled(draft[k])).map(k=>[k,draft[k]]));
 async function importReference(){if(!draft.mappingId)return;if(Object.keys(values).length&&!window.confirm("Replace the current draft setpoints with the PDF reference? Saved standards are unchanged until Save Master."))return;setBusy(true);setError("");try{const r=await fetch("/api/process-reference",{cache:"no-store"}),d=await r.json() as Entry;if(!r.ok)throw Error(d.error);onChange({...draft,parameters:d.parameters,productG:d.productG,referenceSource:d.source});}catch(e){setError(e instanceof Error?e.message:String(e))}finally{setBusy(false)}}
 return <section className="process-form"><div className="panelHeading"><div><h3>Machine setpoint sheet</h3><p>White input boxes = machine set values. Blank = not applicable / not verified.</p></div></div><button type="button" className="secondary" disabled={!draft.mappingId||busy} onClick={importReference}>{busy?"Loading…":"Load 13LTR B BODY PDF reference"}</button>{draft.referenceSource&&<p className="hint">Reference: {draft.referenceSource}. Verify the selected SKU, machine, mould, all values, standard cycle and cavities before saving. Green/live and red fields were not imported.</p>}{error&&<p className="warning">{error}</p>}
 <Matrix values={values} onChange={v=>onChange({...draft,parameters:v})}/><p className="hint">These are recorded setpoints, not machine-control commands. Confirm compatibility and trial approval before use.</p></section>;
}
export function ProcessRun({form,std,update}:{form:Entry;std?:Entry;update:(k:string,v:unknown)=>void}){
 const standard=standardParameters(std),actual:Values=form.processActual||{},configured=Object.keys(standard).length,complete=Object.keys(standard).filter(k=>filled(actual[k])).length,changed=differences(standard,actual);
 const change=(v:Values)=>{update("processActual",v);update("processVerified",false)};
 return <section className="process-form"><h3>Process parameter report</h3>
 <div className="material-form-grid"><label>Shift<select required value={form.shift||""} onChange={e=>update("shift",e.target.value)}><option value="">Select shift</option><option>Day</option><option>Night</option><option>Other</option></select></label><label>Batch / lot reference<input value={form.batchRef||""} onChange={e=>update("batchRef",e.target.value)}/></label><label>Actual material / grade<input value={form.actualMaterial||""} onChange={e=>update("actualMaterial",e.target.value)} placeholder={std?.material||"Enter grade / mix"}/></label></div>
 {configured?<><div className="hint"><b>{complete}/{configured} standard fields recorded</b> · {changed.length} changed{std?.version?" · Version "+std.version:""}<p>Copy standard, compare with HMI, and edit any changed setting before confirming.</p></div><button type="button" className="secondary wide" onClick={()=>change({...standard})}>Copy standard to actual report</button></>:<p className="hint">No detailed standard selected. Record available machine settings manually; create a Process Standard for this machine and mould to compare automatically.</p>}
 <Matrix values={actual} standard={standard} onChange={change}/>
 <details className="process-section"><summary><b>PROC 1 · Actual cycle monitoring</b></summary><div className="material-form-grid process-monitor">{monitorFields.map(f=><label key={f.key}>{f.label}<input type="number" min="0" step={f.key==="cycleCount"?1:"any"} value={form.processMonitor?.[f.key]??""} onChange={e=>update("processMonitor",{...form.processMonitor,[f.key]:e.target.value})}/></label>)}</div></details>
 <label>Change reason / process remarks{changed.length>0||!Object.values(actual).some(filled)?" (required)":""}<input value={form.processReason||""} required={changed.length>0||!Object.values(actual).some(filled)} onChange={e=>update("processReason",e.target.value)} placeholder="Reason for changed setting, trial or issue"/></label>
 {(configured>0||Object.values(actual).some(filled))&&<label className="check"><input type="checkbox" required checked={form.processVerified===true} onChange={e=>update("processVerified",e.target.checked)}/>I checked these actual setpoints on the machine.</label>}
 </section>;
}
export function ProcessRecord({record}:{record:Entry}){
 const std=record.processStandard,standard=standardParameters(std),actual=record.processActual||{};
 const rows=[["Date",record.date],["Item",record.code],["Colour",record.color],["Machine",record.machine],["Mould",record.mouldId],["Operator",record.team],["Shift",record.shift],["Batch",record.batchRef],["Good PCS",record.pcs],["Reject PCS",record.rejectedPcs],["Material",record.actualMaterial],["Standard version",std?.version],["Standard saved",std?.updatedAt],["Reference",std?.referenceSource],["Status",record.processStatus||"Legacy / not recorded"],["Checked",record.processVerified?"Yes":"No"],["Reason",record.processReason],["Std cycle (s)",std?.cycleSec],["Actual cycle (s)",record.actualCycleSec],["Std weight (g)",std?.productG],["Actual weight (g)",record.actualWeightG]];
 function exportCsv(){
 const all=[["SP HOMES Process Record","Value","Standard","Actual"],...rows.map(([k,v])=>[k,display(v),"",""]),...parameterList.filter(f=>filled(standard[f.key])||filled(actual[f.key])).map(f=>[f.label,"",display(standard[f.key]),display(actual[f.key])]),...monitorFields.map(f=>[f.label,display(record.processMonitor?.[f.key]),"",""])];
 const csv=all.map(r=>r.map(v=>'"'+String(v??"").replace(/^([=+@-])/,"'$1").replace(/"/g,'""')+'"').join(",")).join("\r\n");
 const a=document.createElement("a"),url=URL.createObjectURL(new Blob(["\uFEFF"+csv],{type:"text/csv;charset=utf-8"}));a.href=url;a.download="SP_HOMES_Process_"+record.code+"_"+record.date+"_"+String(record.id).slice(0,8)+".csv";a.click();URL.revokeObjectURL(url);
 }
 return <div className="process-form"><div className="distActions"><button type="button" className="secondary" onClick={exportCsv}>Export record CSV</button></div><div className="process-record-meta">{rows.map(([k,v])=><div key={k}><small>{k}</small><b>{display(v)}</b></div>)}</div><Matrix values={actual} standard={standard} readOnly showAll={false}/>{monitorFields.some(f=>filled(record.processMonitor?.[f.key]))&&<div className="process-record-meta">{monitorFields.map(f=><div key={f.key}><small>{f.label}</small><b>{display(record.processMonitor?.[f.key])}</b></div>)}</div>}</div>
}
export function ProcessHistory({state}:{state:State}){
 const [query,setQuery]=useState(""),[selected,setSelected]=useState("");
 const rows=state.logs.filter(l=>l.type==="Production"&&[l.code,l.color,l.date,l.machine,l.team,l.shift,l.batchRef,l.processStatus].join(" ").toLowerCase().includes(query.toLowerCase()));
 const record=rows.find(l=>l.id===selected);
 return <section className="panel">
  <div className="panelHeading"><div><h2>Process Records</h2><p>Save up to five PLC screen photos with no machine or item registration.</p></div></div>
  <PLCPhotoRecords state={state}/>
  <details className="distLine"><summary>Older production-linked process reports</summary><p className="hint">Existing production records and standards remain available below; this photo feature does not change production entry.</p>
   <div className="toolbar"><input placeholder="Search date / item / machine / operator / batch" aria-label="Search process records" value={query} onChange={e=>{setQuery(e.target.value);setSelected("")}}/></div>
   <div className="tablewrap"><table><thead><tr><th>Date</th><th>Item</th><th>Machine</th><th>Operator</th><th>Shift</th><th>Good PCS</th><th>Process status</th><th>Record</th></tr></thead><tbody>{rows.map(l=><tr key={l.id}><td>{l.date}</td><td>{l.code} · {l.color}</td><td>{l.machine}</td><td>{l.team}</td><td>{l.shift||"—"}</td><td>{l.pcs}</td><td><span className={"pill "+(l.processStatus==="Matches standard"?"greenPill":l.processStatus==="Changed"?"amberPill":"bluePill")}>{l.processStatus||"Legacy"}</span></td><td><button className="smallButton" onClick={()=>setSelected(l.id===selected?"":l.id)}>{selected===l.id?"Close":"View report"}</button></td></tr>)}</tbody></table>{!rows.length&&<p className="hint">No matching production records.</p>}</div>{record&&<div className="distLine"><h3>{record.code} · {record.date} · {record.machine}</h3><ProcessRecord record={record}/></div>}
  </details>
 </section>
}
