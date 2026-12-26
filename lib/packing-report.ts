import type {Entry,State} from "./operations";
export type PackingReportRow={code:string,name:string,color:string,pack:number,packedBdl:number,packedLoose:number,packedPcs:number,mixedUsed:number,leftPcs:number,estimated:boolean,sizes:number[]};
const whole=(v:unknown)=>Number.isSafeInteger(Number(v))&&Number(v)>0?Number(v):0;
export function packingLogUnits(log:Entry,product?:Entry){
 const pcs=whole(log.pcs),snapshot=whole(log.packedAt)||whole(log.innerPacking?.pcsPerInner)*whole(log.innerPacking?.innersPerBdl),pack=snapshot||whole(product?.pack);
 if(log.unit==="BDL"&&snapshot&&pcs%snapshot===0)return {pack,bdl:pcs/snapshot,loose:0,pcs,estimated:false};
 if(log.unit==="PCS")return {pack,bdl:0,loose:pcs,pcs,estimated:false};
 // Earlier packing entries did not record the input unit or standard pack. Inner bundles have a historical snapshot.
 return {pack,bdl:pack?Math.floor(pcs/pack):0,loose:pack?pcs%pack:pcs,pcs,estimated:!snapshot||!log.innerPacking};
}
export function packingReport(state:Pick<State,"products"|"logs"|"loose">,from:string,to:string){
 const byCode=new Map(state.products.map(p=>[p.code,p])),map=new Map<string,PackingReportRow>();
 const get=(code:string,color:string)=>{const key=JSON.stringify([code,color]);let row=map.get(key);if(!row){const p=byCode.get(code);row={code,name:p?.name||code,color,pack:whole(p?.pack),packedBdl:0,packedLoose:0,packedPcs:0,mixedUsed:0,leftPcs:0,estimated:false,sizes:[]};map.set(key,row)}return row};
 for(const l of state.logs){
  if(l.type!=="Packing"||from&&l.date<from||to&&l.date>to)continue;
  const row=get(l.code,l.color),u=packingLogUnits(l,byCode.get(l.code));row.packedBdl+=u.bdl;row.packedLoose+=u.loose;row.packedPcs+=u.pcs;row.estimated||=u.estimated;if(u.pack&&!row.sizes.includes(u.pack))row.sizes.push(u.pack);
  if(Array.isArray(l.mix))for(const c of l.mix)get(l.code,c.color).mixedUsed+=whole(c.pcs);
 }
 for(const l of state.loose)if(whole(l.pcs))get(l.code,l.color).leftPcs+=whole(l.pcs);
 return [...map.values()].sort((a,b)=>a.code.localeCompare(b.code)||a.color.localeCompare(b.color));
}
export function reportTotals(rows:PackingReportRow[]){return rows.reduce((a,r)=>({packedBdl:a.packedBdl+r.packedBdl,mixedBdl:a.mixedBdl+(r.color==="Mixed Color"?r.packedBdl:0),singleBdl:a.singleBdl+(r.color!=="Mixed Color"?r.packedBdl:0),packedLoose:a.packedLoose+r.packedLoose,packedPcs:a.packedPcs+r.packedPcs,leftPcs:a.leftPcs+r.leftPcs}),{packedBdl:0,mixedBdl:0,singleBdl:0,packedLoose:0,packedPcs:0,leftPcs:0})}
