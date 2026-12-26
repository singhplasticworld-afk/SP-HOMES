import type {State} from "./operations";
import {weightImportId,weightImportRows} from "./weight-import-data";
export type WeightMappingImport={id:string,items:number,changedWeights:number,unchangedWeights:number,unit:"g/PCS"};
export function applyWeightImport(state:State):State{
 if(state.weightMappingImport?.id===weightImportId)return state;
 const seen=new Set<string>();
 for(const [code,weight] of weightImportRows){
  if(seen.has(code)||!code||!Number.isFinite(weight)||weight<=0||weight>1e9)throw Error("Invalid weight import entry: "+code);
  if(state.products.filter(p=>p.code===code).length!==1)throw Error("Missing or ambiguous weight import product: "+code);
  seen.add(code);
 }
 const next=structuredClone(state);
 let changedWeights=0,unchangedWeights=0;
 for(const [code,weight] of weightImportRows){
  const p=next.products.find(p=>p.code===code)!;
  if(p.stdWeightG===weight){unchangedWeights++;continue;}
  p.stdWeightG=weight;changedWeights++;
 }
 // Keep both import records at the start of the payload for verification.
 const {weightMappingImport:previous,...rest}=next;
 return {weightMappingImport:{id:weightImportId,items:seen.size,changedWeights,unchangedWeights,unit:"g/PCS"},...rest};
}
