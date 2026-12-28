"use client";
import {useEffect,type ReactNode} from "react";
import type {Entry,State} from "../lib/operations";
import {approvedMappings} from "../lib/manufacturing";
import {buildPlan} from "../lib/production-planning";
import {PlanningManufacturing} from "./manufacturing-master";
import PlanningSkuPicker from "./planning-sku-picker";
import ProductionColourTargets from "./production-colour-targets";
import ProductionPlanPreview from "./production-plan-preview";
import styles from "./production-entry.module.css";

export default function ProductionPlanDraft({state,draft,setDraft,busy,onSave,onCancel,context}:{state:State;draft:Entry;setDraft:(d:Entry)=>void;busy:boolean;onSave:()=>void;onCancel:()=>void;context:ReactNode}){
 const product=state.products.find(p=>p.code===draft.code),patch=(key:string,value:unknown)=>setDraft({...draft,[key]:value}),linked=draft.sourceMode==="shortage";
 useEffect(()=>{const guard=(e:Event)=>{if(!window.confirm("Leave this unsaved production draft?"))e.preventDefault();},unload=(e:BeforeUnloadEvent)=>{e.preventDefault();e.returnValue="";};window.addEventListener("sp-before-page-change",guard);window.addEventListener("beforeunload",unload);return ()=>{window.removeEventListener("sp-before-page-change",guard);window.removeEventListener("beforeunload",unload);};},[]);
 let preview:ReturnType<typeof buildPlan>|undefined,error="";try{if(product)preview=buildPlan(state,draft);}catch(e){error=e instanceof Error?e.message:String(e);}
 const changeProduct=(code:string)=>{if((Object.values(draft.singles||{}).some(v=>Number(v)!==0)||Number(draft.mixedBdl)>0)&&!window.confirm("Changing SKU clears the current colour quantities. Continue?"))return;setDraft({...draft,code,mappingId:approvedMappings(state,code)[0]?.id||"",singles:{},mix:{},mixedBdl:0,sourceMode:"manual",sourceOrderKeys:[],sourceOrderRefs:[]});};
 return <form className={styles.form} data-testid="production-plan-draft" onSubmit={e=>{e.preventDefault();if(preview&&!busy)onSave();}}><fieldset disabled={busy} className={styles.fieldset}>
  <div className="panelHeading"><div><h3>{draft.planId?"Edit Draft Plan":"New Item Plan"}</h3><p>Enter each colour directly. Leave unused quantities blank or zero.</p></div><button className="secondary" type="button" data-testid="production-draft-cancel" onClick={onCancel}>Cancel</button></div>
  <label>Plan date<input data-testid="production-plan-date" type="date" required value={draft.date} onChange={e=>patch("date",e.target.value)}/></label>
  <PlanningSkuPicker prefix="production-plan" products={state.products} value={draft.code} onChange={changeProduct}/>
  {linked&&<div className="hint" data-testid="production-draft-sources"><b>Linked sales orders:</b> {draft.sourceOrderRefs?.join(", ")}<p>These targets already deduct stock and existing plans, rounded up to full BDL. Switch to manual before adding extra production beyond the shortage.</p><button type="button" className="secondary" data-testid="production-switch-manual" onClick={()=>setDraft({...draft,sourceMode:"manual",sourceOrderKeys:[],sourceOrderRefs:[]})}>Switch to manual targets</button></div>}
  {product&&<>
   <p className="hint" data-testid="production-pack-size">Master packing: <b>{product.pack} PCS / BDL</b>. {linked?"Targets come from the linked shortage.":"Quantities below are new manufacturing targets; stock is not deducted automatically."}</p>
   <ProductionColourTargets product={product} draft={draft} onChange={setDraft} linked={linked}/>
   {preview&&<ProductionPlanPreview state={state} preview={preview}/>}
   {error&&<p className="warning" data-testid="production-draft-validation" role="status">{error}</p>}
   <section data-testid="production-context" className={styles.context}>{context}</section>
   <section data-testid="production-machine-details"><PlanningManufacturing state={state} product={product} draft={draft} patch={patch} preview={preview}/></section>
  </>}
  <label>Remarks (optional)<textarea data-testid="production-plan-notes" rows={3} maxLength={500} value={draft.remarks} onChange={e=>patch("remarks",e.target.value)}/></label>
  <div className={styles.actions}><button className="primary" data-testid="production-save-plan" disabled={busy||!preview}>{busy?"Saving…":"Save Draft Plan"}</button><button className="secondary" type="button" data-testid="production-draft-cancel-bottom" disabled={busy} onClick={onCancel}>Cancel</button></div>
 </fieldset></form>;
}