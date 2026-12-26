import type {State} from "./operations";
import {emptyManufacturing,saveManufacturing} from "./manufacturing";
import {rackImportId,rackImportRows} from "./rack-import-data";

export type RackMappingImport={id:string,assignments:number,items:number,rackCodes:number,addedRacks:number,addedColours:number,addedProductColours:number,changedMappings:number,unchangedMappings:number};
export function applyRackImport(state:State):State {
 if(state.rackMappingImport?.id===rackImportId)return state;
 const seen=new Set<string>(),itemCodes=new Set<string>(),rackCodes=new Set<string>();
 // Preflight the complete file before any writes. Missing products abort the import.
 for(const [code,color,rack] of rackImportRows){
  const key=JSON.stringify([code,color]);
  if(seen.has(key)||!code||!color||!rack||rack.length>=60||color.length>=60)throw Error("Invalid rack import entry: "+key);
  if(state.products.filter(p=>p.code===code).length!==1)throw Error("Missing or ambiguous rack import product: "+code);
  seen.add(key);itemCodes.add(code);rackCodes.add(rack);
 }
 const next=structuredClone(state),m=next.manufacturing??=emptyManufacturing();
 let addedRacks=0,addedColours=0,addedProductColours=0,changedMappings=0,unchangedMappings=0;
 for(const [sku,color,rack] of rackImportRows){
  const p=next.products.find(p=>p.code===sku)!;
  if(!next.racks.includes(rack)){next.racks.push(rack);addedRacks++;}
  if(!next.colors.includes(color)){next.colors.push(color);addedColours++;}
  if(!p.colors.includes(color)){p.colors.push(color);addedProductColours++;}
  const old=m.locations.find(x=>x.sku===sku&&x.color===color);
  if(old?.rack===rack){unchangedMappings++;continue;}
  if(old)Object.assign(old,{id:JSON.stringify([sku,color]),rack});
  else saveManufacturing(next,{kind:"locations",record:{sku,color,rack}});
  changedMappings++;
 }
 // Do not move existing stock or modify unrelated records. Persist the marker first
 // so inspection can confirm the atomic import even for a large operations payload.
 return {rackMappingImport:{id:rackImportId,assignments:seen.size,items:itemCodes.size,rackCodes:rackCodes.size,addedRacks,addedColours,addedProductColours,changedMappings,unchangedMappings},...Object.fromEntries(Object.entries(next).filter(([key])=>key!=="rackMappingImport"))} as State;
}
