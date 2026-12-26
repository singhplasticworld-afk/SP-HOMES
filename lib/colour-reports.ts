import type {Entry} from "./operations";
export function groupBy<T>(rows:T[],key:(row:T)=>string):T[][]{
 const map=new Map<string,T[]>();
 for(const row of rows){const k=key(row);const group=map.get(k);if(group)group.push(row);else map.set(k,[row]);}
 return [...map.values()];
}
export function quantityParts(rows:Entry[],pack:number){
 const size=Number.isSafeInteger(pack)&&pack>0?pack:0;
 return rows.reduce<{bdl:number;loose:number;pcs:number}>((t,r)=>({bdl:t.bdl+(size?Math.floor(r.pcs/size):0),loose:t.loose+(size?r.pcs%size:r.pcs),pcs:t.pcs+r.pcs}),{bdl:0,loose:0,pcs:0});
}
// Preserve separate dispatch batches and historical pack sizes.
export function dispatchProductGroups(rows:Entry[]){
 return groupBy(rows,r=>JSON.stringify([r.dispatchId||"",r.date,r.ref,r.party,r.code,r.pack,r.invoice||"",r.vehicle||""]));
}
