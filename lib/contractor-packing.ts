import type {Entry,State} from "./operations";
import {packingLogUnits} from "./packing-report";
export type PackingContractor={name:string,ratePerKg?:number};
export function positiveValue(value:unknown,max=1000000):number|undefined{
 const n=Number(value);return Number.isFinite(n)&&n>0&&n<=max?n:undefined;
}
export function optionalDecimal(value:unknown,label:string,max=1000000,precision=3){
 if(value===""||value===null||value===undefined)return undefined;
 const n=positiveValue(value,max),factor=10**precision;
 if(n===undefined||Math.abs(n*factor-Math.round(n*factor))>1e-6)throw Error(label+" must be positive, with at most "+precision+" decimal places.");
 return n;
}
export function contractorSnapshot(state:State,p:Entry){
 return {contractorName:state.packingContractor?.name||"Packing Contractor",stdWeightG:positiveValue(p.stdWeightG),ratePerKg:positiveValue(state.packingContractor?.ratePerKg)};
}
export function contractorReport(state:State,month:string,includeLegacy=false){
 const products=new Map(state.products.map(p=>[p.code,p]));
 const rows=state.logs.filter(l=>l.type==="Packing"&&String(l.date).slice(0,7)===month&&(l.contractorPacking||includeLegacy)).map(l=>{
  const p=products.get(l.code),snap=l.contractorPacking,units=packingLogUnits(l,p);
  const historicalWeight=positiveValue(snap?.stdWeightG),historicalRate=positiveValue(snap?.ratePerKg);
  const weightG=historicalWeight??positiveValue(p?.stdWeightG),rate=historicalRate??positiveValue(state.packingContractor?.ratePerKg);
  const kg=weightG===undefined?null:units.pcs*weightG/1000;
  const payable=kg===null||rate===undefined?null:kg*rate;
  return {id:l.id,date:l.date,code:l.code,name:p?.name||l.code,color:l.color,contractor:snap?.contractorName||state.packingContractor?.name||"Packing Contractor",pcs:units.pcs,bdl:units.bdl,weightG,rate,kg,payable,legacy:!snap,estimated:!historicalWeight||!historicalRate};
 });
 const totals=rows.reduce((t,r)=>({pcs:t.pcs+r.pcs,bdl:t.bdl+r.bdl,kg:t.kg+(r.kg??0),payable:t.payable+(r.payable??0),missingWeight:t.missingWeight+(r.kg===null?1:0),missingRate:t.missingRate+(r.rate===undefined?1:0),estimated:t.estimated+(r.estimated?1:0)}),{pcs:0,bdl:0,kg:0,payable:0,missingWeight:0,missingRate:0,estimated:0});
 return {rows,totals,legacyCount:state.logs.filter(l=>l.type==="Packing"&&String(l.date).slice(0,7)===month&&!l.contractorPacking).length};
}
