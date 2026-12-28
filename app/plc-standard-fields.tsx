"use client";
import type {PLCStandard} from "../lib/plc-photo-records";

export type PLCStandardDraft={code:string;productWeightG:string;runnerWeightG:string;cycleSec:string};
export const blankPLCStandardDraft:PLCStandardDraft={code:"",productWeightG:"",runnerWeightG:"",cycleSec:""};
const valid=(value:string,positive:boolean)=>/^\d+(?:\.\d{1,3})?$/.test(value)&&Number(value)<=1000000&&(positive?Number(value)>0:Number(value)>=0);
export const validPLCStandard=(draft:PLCStandardDraft)=>!!draft.code&&valid(draft.productWeightG,true)&&valid(draft.runnerWeightG,false)&&valid(draft.cycleSec,true);

export function PLCStandardFields({draft,change}:{draft:PLCStandardDraft;change:(key:keyof PLCStandardDraft,value:string)=>void}){
 return <div className="plc-weights" data-testid="plc-standard-fields"><h4>Standard measurements</h4><div className="plc-weight-grid">
  <label>Product weight (g/PCS)<input data-testid="plc-standard-product-weight" type="number" inputMode="decimal" min="0.001" max="1000000" step="0.001" required value={draft.productWeightG} onChange={e=>change("productWeightG",e.target.value)}/></label>
  <label>Runner weight (g/cycle)<input data-testid="plc-standard-runner-weight" type="number" inputMode="decimal" min="0" max="1000000" step="0.001" required value={draft.runnerWeightG} onChange={e=>change("runnerWeightG",e.target.value)}/></label>
  <label>Cycle time (seconds)<input data-testid="plc-standard-cycle-time" type="number" inputMode="decimal" min="0.001" max="1000000" step="0.001" required value={draft.cycleSec} onChange={e=>change("cycleSec",e.target.value)}/></label>
 </div></div>;
}
export function PLCStandardSummary({standard}:{standard?:PLCStandard|null}){
 if(!standard)return null;
 return <dl className="plc-weight-summary" data-testid="plc-standard-summary"><div><dt>Product weight</dt><dd>{standard.productWeightG.toLocaleString("en-IN",{maximumFractionDigits:3})} g/PCS</dd></div><div><dt>Runner weight</dt><dd>{standard.runnerWeightG.toLocaleString("en-IN",{maximumFractionDigits:3})} g/cycle</dd></div><div><dt>Cycle time</dt><dd>{standard.cycleSec.toLocaleString("en-IN",{maximumFractionDigits:3})} seconds</dd></div></dl>;
}