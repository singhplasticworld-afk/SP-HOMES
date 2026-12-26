import type {State} from "./operations";
import {colourImportId,colourImportRows} from "./colour-import-data";
import {emptyManufacturing,saveManufacturing} from "./manufacturing";
import {validateInnerStandard} from "./inner-packing";
import {validateBom} from "./production-planning";
import {colourReview,type ColourReview} from "./colour-review";
export type ColourMappingImport={id:string,items:number,options:number,mixedAllowed:number,mixedDisabled:number,newGlobalColours:number,changedItems:number,legacyRackMappings:number,copiedFirozaRacks:number,legacyStockLines:number,legacyLooseLines:number,legacyPendingOrders:number,activePlanConflicts:number,innerStandardConflicts:number,bomConflicts:number,reviewDetails?:ColourReview};
export function applyColourImport(state:State):State{
 if(state.colourMappingImport?.id===colourImportId)return state;
 const codes=new Set<string>();
 for(const [code,colors] of colourImportRows){
  if(codes.has(code)||!colors.length||new Set(colors).size!==colors.length||colors.some(c=>!c||c.length>=60)||state.products.filter(p=>p.code===code).length!==1)throw Error("Invalid or missing colour import product: "+code);
  codes.add(code);
 }
 const next=structuredClone(state),m=next.manufacturing??=emptyManufacturing();
 let options=0,mixedAllowed=0,newGlobalColours=0,changedItems=0,copiedFirozaRacks=0,innerStandardConflicts=0,bomConflicts=0;
 for(const [code,colors] of colourImportRows){
  const p=next.products.find(p=>p.code===code)!;
  if(JSON.stringify(p.colors)!==JSON.stringify(colors))changedItems++;
  for(const c of colors)if(!next.colors.includes(c)){next.colors.push(c);newGlobalColours++;}
  const previousMin=Object.fromEntries(Object.entries(p.minByColorBdl||{}).filter(([c])=>!colors.includes(c)));
  if(Object.keys(previousMin).length)p.retiredColorMinimums={...(p.retiredColorMinimums||{}),...previousMin};
  p.colors=[...colors];p.verified=true;p.colorApplicabilityConfirmed=true;
  options+=colors.length;if(colors.includes("Mixed Color"))mixedAllowed++;
  // The worksheet explicitly replaces generic Green with Firoza Green for these
  // products. Retain the original mapping and stock, and carry the rack forward
  // for the confirmed shade if a more specific mapping does not already exist.
  const original=m.locations.find(l=>l.sku===code&&l.color==="Green");
  if(!colors.includes("Green")&&colors.includes("Firoza Green")&&original&&!m.locations.some(l=>l.sku===code&&l.color==="Firoza Green")&&next.racks.includes(original.rack)){
   saveManufacturing(next,{kind:"locations",record:{sku:code,color:"Firoza Green",rack:original.rack}});copiedFirozaRacks++;
  }
  if(p.innerStandard)try{validateInnerStandard(p.pack,p.colors,p.innerStandard)}catch{innerStandardConflicts++;}
  if(p.assemblyBom?.length)try{validateBom(next,p,p.assemblyBom)}catch{bomConflicts++;}
 }
 const obsolete=(code:string,color:string)=>codes.has(code)&&!next.products.find(p=>p.code===code)?.colors.includes(color);
 const marker:ColourMappingImport={id:colourImportId,items:codes.size,options,mixedAllowed,mixedDisabled:codes.size-mixedAllowed,newGlobalColours,changedItems,legacyRackMappings:m.locations.filter(l=>obsolete(l.sku,l.color)).length,copiedFirozaRacks,legacyStockLines:next.stock.filter(l=>l.pcs>0&&obsolete(l.code,l.color)).length,legacyLooseLines:next.loose.filter(l=>l.pcs>0&&obsolete(l.code,l.color)).length,legacyPendingOrders:next.orders.filter(l=>l.remaining>0&&obsolete(l.code,l.color)).length,activePlanConflicts:(next.productionPlans||[]).filter(pl=>["Draft","Released"].includes(pl.status)&&(pl.rows.some(r=>obsolete(pl.code,r.color))||pl.mixedBdl>0&&obsolete(pl.code,"Mixed Color"))).length,innerStandardConflicts,bomConflicts};
 const {colourMappingImport:previous,...rest}=next;
 return {colourMappingImport:marker,...rest};
}

// Persist a compact review snapshot alongside the approved import (no transaction
// or standards are edited). It is created once; the UI computes current review status.
export function recordColourReview(state:State):State{
 if(!state.colourMappingImport||state.colourMappingImport.reviewDetails)return state;
 return {colourMappingImport:{...state.colourMappingImport,reviewDetails:colourReview(state)},...Object.fromEntries(Object.entries(state).filter(([key])=>key!=="colourMappingImport"))} as State;
}
