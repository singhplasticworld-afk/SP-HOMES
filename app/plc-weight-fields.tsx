"use client";
import type {State} from "../lib/operations";
import type {PLCMetrics} from "../lib/plc-photo-records";
import {rejectedWeightDisplay} from "../lib/plc-weight-format";

export type PLCWeightDraft={code:string;productWeightG:string;rejectedPcs:string;runnerWeightKg:string;lumpsWeightKg:string};
export const blankPLCWeightDraft:PLCWeightDraft={code:"",productWeightG:"",rejectedPcs:"",runnerWeightKg:"",lumpsWeightKg:""};
const show=(value:number|null,unit:string)=>value===null?"Not recorded":`${value.toLocaleString("en-IN",{maximumFractionDigits:3})} ${unit}`;

export function PLCWeightFields({state,draft,change}:{state:State;draft:PLCWeightDraft;change:(key:keyof PLCWeightDraft,value:string)=>void}){
 const product=state.products.find(p=>p.code===draft.code),raw=Number(product?.stdWeightG),std=Number.isFinite(raw)&&raw>0?raw:null;
 const rejected=Number(draft.rejectedPcs),weight=draft.rejectedPcs!==""&&Number.isSafeInteger(rejected)?rejected===0?0:std!==null?Math.round(std*rejected*1000)/1000:null:null;
 return <section className="plc-weights" data-testid="plc-weight-fields"><h4>Weight and rejection record</h4><p className="hint">Optional for photo-only uploads. Select an item only to fetch its standard weight; this does not register a PLC or change Production stock.</p>
  <label>Item for standard weight (optional)<select data-testid="plc-weight-product" value={draft.code} onChange={e=>change("code",e.target.value)}><option value="">Photo-only; no item</option>{state.products.map(p=><option key={p.code} value={p.code}>{p.code} · {p.name}</option>)}</select></label>
  <div className="plc-weight-grid">
   <label>Product weight (g/PCS)<input data-testid="plc-product-weight" type="number" inputMode="decimal" min="0.001" max="1000000" step="0.001" value={draft.productWeightG} onChange={e=>change("productWeightG",e.target.value)} placeholder="Actual weight per piece"/></label>
   <div className="plc-weight-result" data-testid="plc-standard-weight"><span>Std weight (g/PCS) · from Product Master</span><b>{std===null?draft.code?"Not set in master":"Select item":show(std,"g/PCS")}</b></div>
   <label>Rejected PCS<input data-testid="plc-rejected-pcs" type="number" inputMode="numeric" min="0" max="1000000" step="1" value={draft.rejectedPcs} onChange={e=>change("rejectedPcs",e.target.value)} placeholder="0"/></label>
   <div className="plc-weight-result" data-testid="plc-rejected-weight"><span>Rejected weight · std weight × rejected PCS</span><b>{weight===null?"—":rejectedWeightDisplay(weight)}</b></div>
   <label>Total runner weight (kg)<input data-testid="plc-runner-weight" type="number" inputMode="decimal" min="0" max="1000000" step="0.001" value={draft.runnerWeightKg} onChange={e=>change("runnerWeightKg",e.target.value)} placeholder="Total kg"/></label>
   <label>Total lumps generated (kg)<input data-testid="plc-lumps-weight" type="number" inputMode="decimal" min="0" max="1000000" step="0.001" value={draft.lumpsWeightKg} onChange={e=>change("lumpsWeightKg",e.target.value)} placeholder="Total kg"/></label>
  </div>
  {draft.rejectedPcs!==""&&rejected>0&&std===null&&<p className="warning" role="alert" data-testid="plc-missing-standard">Set this item’s standard weight in Product Master before saving rejected PCS.</p>}
 </section>;
}

export function PLCWeightSummary({metrics}:{metrics?:PLCMetrics|null}){
 if(!metrics)return null;
 return <dl className="plc-weight-summary" data-testid="plc-weight-summary"><div><dt>Product weight</dt><dd>{show(metrics.productWeightG,"g/PCS")}</dd></div><div><dt>Std weight</dt><dd>{show(metrics.stdWeightG,"g/PCS")}</dd></div><div><dt>Rejected PCS</dt><dd>{show(metrics.rejectedPcs,"PCS")}</dd></div><div><dt>Rejected weight</dt><dd>{metrics.rejectedWeightG===null?"Not recorded":rejectedWeightDisplay(metrics.rejectedWeightG)}</dd></div><div><dt>Total runner weight</dt><dd>{show(metrics.runnerWeightKg,"kg")}</dd></div><div><dt>Total lumps generated</dt><dd>{show(metrics.lumpsWeightKg,"kg")}</dd></div></dl>;
}