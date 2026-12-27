import type {Entry,State} from "./operations";
import {skuClosingRows,countInput} from "./sku-stock-taking";
import {stockReportActions,type ReportSku} from "./stock-taking-report";
export const LOOSE_AREA="__UNPACKED__";
export type CountRow={id:string;code:string;name:string;color:string;location:string;pack:number;snapshotPcs:number;bdl?:number;loosePcs?:number;systemAtCount?:number;countedAt?:string;countedBy?:string;remarks?:string};
export type StockTake={id:string;date:string;createdAt:string;startedBy:string;status:"Open"|"Completed"|"Cancelled";rows:CountRow[];completedAt?:string;cancelledAt?:string;mode?:"sku-colour"|"sku-report";code?:string;skus?:ReportSku[]};
const key=(code:string,color:string,location:string)=>JSON.stringify([code,color,location]);
const text=(x:unknown,max=150)=>String(x??"").trim().slice(0,max);
const integer=(x:unknown,label:string)=>{if(x===""||x===null||x===undefined||!Number.isSafeInteger(Number(x))||Number(x)<0||Number(x)>100000000)throw Error("Enter valid whole "+label+".");return Number(x)};
const date=(v:unknown)=>{const d=String(v??"").trim();if(!/^\d{4}-\d{2}-\d{2}$/.test(d)||Number(d.slice(0,4))<1||!Number.isFinite(Date.parse(d))||new Date(d).toISOString().slice(0,10)!==d)throw Error("Select a valid date.");return d};
export const locationName=(s:State,id:string)=>id===LOOSE_AREA?"Unpacked production / packing area":id+(s.manufacturing?.racks.find(r=>r.rack===id)?.godown?" · "+s.manufacturing.racks.find(r=>r.rack===id)?.godown:"");
export function systemStock(s:State,code:string,color:string,location:string){return (location===LOOSE_AREA?s.loose:s.stock.filter(x=>x.rack===location)).filter(x=>x.code===code&&x.color===color).reduce((n,x)=>n+Number(x.pcs||0),0)}
export function expectedRows(s:State):CountRow[]{
 const map=new Map<string,CountRow>();
 for(const x of [...s.stock.map((x):Entry=>({...x,location:x.rack})),...s.loose.map((x):Entry=>({...x,location:LOOSE_AREA}))]){
  const p=s.products.find(p=>p.code===x.code);if(!p||!(x.pcs>0))continue;
  const id=key(x.code,x.color,x.location);const row=map.get(id)||{id,code:x.code,name:p.name,color:x.color,location:x.location,pack:p.pack,snapshotPcs:0};row.snapshotPcs+=x.pcs;map.set(id,row)
 }
 return [...map.values()].sort((a,b)=>a.location.localeCompare(b.location)||a.code.localeCompare(b.code)||a.color.localeCompare(b.color));
}
export const physicalPcs=(r:CountRow)=>r.bdl===undefined||r.loosePcs===undefined?null:r.bdl*r.pack+r.loosePcs;
export const variance=(r:CountRow)=>{const p=physicalPcs(r);return p===null||r.systemAtCount===undefined?null:p-r.systemAtCount};
export function stockTakeActions(s:State,a:Entry){
 const takes=s.stockTakes??=[];
 const actor=text(a.enteredBy||a.counter,100);
 if((a.type==="stockTakeStart"&&a.mode==="sku-report")||takes.some(t=>t.id===a.takeId&&t.mode==="sku-report"))return stockReportActions(s,a,actor,date);
 if(a.type==="stockTakeStart"){
  if(a.mode==="sku-colour"){
   const code=text(a.code,60),physicalDate=date(a.date),today=new Intl.DateTimeFormat("en-CA",{timeZone:"Asia/Kolkata",year:"numeric",month:"2-digit",day:"2-digit"}).format(new Date());
   if(!actor)throw Error("Enter counted by / staff name.");
   if(physicalDate>today)throw Error("Physical count date cannot be in the future.");
   if(takes.some(t=>t.mode==="sku-colour"&&t.code===code&&t.status==="Open"))throw Error("Continue the open count for this SKU before starting another.");
   const rows=skuClosingRows(s,code);if(!rows.length)throw Error("Select a valid SKU with applicable colours.");
   takes.unshift({id:crypto.randomUUID(),mode:"sku-colour",code,date:physicalDate,createdAt:new Date().toISOString(),startedBy:actor,status:"Open",rows});return;
  }
  if(a.mode!==undefined)throw Error("Invalid stock count mode.");
  if(!actor)throw Error("Enter counted by / staff name.");if(takes.some(t=>t.status==="Open"))throw Error("Complete the open stock count before starting another.");
  takes.unshift({id:crypto.randomUUID(),date:date(a.date),createdAt:new Date().toISOString(),startedBy:actor,status:"Open",rows:expectedRows(s)});return;
 }
 const t=takes.find(t=>t.id===a.takeId);if(!t||t.status!=="Open")throw Error("Open stock taking session not found.");
 if(t.mode==="sku-colour"&&["stockTakeAdd","stockTakeSync"].includes(a.type))throw Error("This count uses a fixed starting snapshot; its colour rows cannot be changed.");
 if(a.type==="stockTakeAdd"){
  const p=s.products.find(p=>p.code===a.code);if(!p||!p.colors.includes(a.color)||!(a.location===LOOSE_AREA||s.racks.includes(a.location)))throw Error("Select valid item, colour and rack / area.");
  const id=key(p.code,a.color,a.location);if(t.rows.some(r=>r.id===id))throw Error("This item / colour / location is already in the count.");
  t.rows.push({id,code:p.code,name:p.name,color:a.color,location:a.location,pack:p.pack,snapshotPcs:0});return;
 }
 if(a.type==="stockTakeSync"){
  for(const r of expectedRows(s))if(!t.rows.some(x=>x.id===r.id))t.rows.push({...r,snapshotPcs:0});return;
 }
 if(a.type==="stockTakeSave"){
  if(!actor)throw Error("Enter counted by / staff name.");
  if(!Array.isArray(a.lines)||!a.lines.length||a.lines.length>500)throw Error("Enter up to 500 count lines.");
  const seen=new Set<string>(),now=new Date().toISOString();
  const updates=a.lines.map((x:Entry)=>{
   const r=t.rows.find(r=>r.id===x.id);if(!r||seen.has(x.id))throw Error("Invalid or duplicate count line.");seen.add(x.id);
   if(t.mode==="sku-colour"){const input=countInput(x.bdl,x.loosePcs,r.pack);if(input.pcs===null)throw Error(r.color+": "+(input.error||"Enter both BDL and loose PCS, including explicit zero."));}
   const bdl=integer(x.bdl,"BDL"),loosePcs=integer(x.loosePcs,"loose PCS");
   if(r.location===LOOSE_AREA&&bdl!==0)throw Error("Unpacked production must be counted in PCS only.");
   if(!Number.isSafeInteger(bdl*r.pack+loosePcs)||bdl*r.pack+loosePcs>1e9)throw Error("Count quantity too large.");
   const p=s.products.find(p=>p.code===r.code);if(t.mode!=="sku-colour"&&(!p||p.pack!==r.pack))throw Error("Standard packing has changed. Ask Admin to review this stock count.");
   return {r,record:{bdl,loosePcs,systemAtCount:t.mode==="sku-colour"?r.snapshotPcs:systemStock(s,r.code,r.color,r.location),countedAt:now,countedBy:actor,remarks:text(x.remarks,300)}};
  });
  if(t.mode==="sku-colour"&&a.complete===true&&t.rows.some(r=>!updates.some(u=>u.r.id===r.id)&&physicalPcs(r)===null))throw Error("Count every colour, including explicit zeros, before completing.");
  for(const {r,record} of updates)Object.assign(r,record);
  if(t.mode==="sku-colour"&&a.complete===true){t.status="Completed";t.completedAt=now;}
  return;
 }
 if(a.type==="stockTakeFinish"){
  if(t.rows.some(r=>physicalPcs(r)===null))throw Error("Count all rows, including explicit zero quantities, before completion.");
  if(t.mode!=="sku-colour"&&expectedRows(s).some(r=>!t.rows.some(x=>r.id===x.id)))throw Error("New system stock locations found. Add current stock rows before completing.");
  t.status="Completed";t.completedAt=new Date().toISOString();return;
 }
 throw Error("Unknown stock count action.");
}
