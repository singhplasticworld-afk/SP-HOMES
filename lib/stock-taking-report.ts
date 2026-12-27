import type {Entry,State} from "./operations";
import type {CountRow,StockTake} from "./stock-taking";
import {skuClosingRows,countInput,colourComparison} from "./sku-stock-taking";
export type ReportSku={code:string;name:string;pack:number;capturedAt:string;added:boolean};
function snapshot(state:State,code:unknown){
 if(typeof code!=="string")throw Error("Select a valid SKU.");
 const rows=skuClosingRows(state,code);if(!rows.length||rows.length>500)throw Error("Select a valid SKU with 1–500 applicable colours.");
 return {rows,item:{code,name:rows[0].name,pack:rows[0].pack,capturedAt:new Date().toISOString(),added:false}};
}
export function stockReportActions(state:State,a:Entry,actor:string,parseDate:(v:unknown)=>string){
 const takes=state.stockTakes??=[];
 if(!actor)throw Error("Enter counted by / staff name.");
 if(a.type==="stockTakeStart"){
  if(takes.some(t=>t.mode==="sku-report"&&t.status==="Open"))throw Error("Continue the open stock report before starting another.");
  const date=parseDate(a.date),today=new Intl.DateTimeFormat("en-CA",{timeZone:"Asia/Kolkata",year:"numeric",month:"2-digit",day:"2-digit"}).format(new Date());
  if(date>today)throw Error("Physical count date cannot be in the future.");
  const captured=snapshot(state,a.code);
  takes.unshift({id:crypto.randomUUID(),mode:"sku-report",date,createdAt:new Date().toISOString(),startedBy:actor,status:"Open",rows:captured.rows,skus:[captured.item]});return;
 }
 const report=takes.find(t=>t.id===a.takeId&&t.mode==="sku-report");
 if(!report||report.status!=="Open")throw Error("Open stock report not found.");
 const skus=report.skus||[];
 if(a.type==="stockTakeAdd"){
  if(skus.some(s=>s.code===a.code))throw Error("This SKU is already in the report. Use Edit.");
  if(skus.some(s=>!s.added))throw Error("Add or cancel the current SKU before selecting another.");
  if(skus.length>=100)throw Error("A report can contain up to 100 SKUs.");
  const captured=snapshot(state,a.code);if(report.rows.length+captured.rows.length>5000)throw Error("Maximum 5,000 colour rows per report.");
  report.skus=[...skus,captured.item];report.rows.push(...captured.rows);return;
 }
 const item=skus.find(s=>s.code===a.code);
 if(a.type==="stockTakeSave"){
  if(!item||a.commitSku!==true)throw Error("Select a SKU and use Add SKU to report.");
  const rows=report.rows.filter(r=>r.code===item.code);
  if(!Array.isArray(a.lines)||a.lines.length!==rows.length)throw Error("Count every colour of this SKU, including explicit zeros.");
  const seen=new Set<string>(),now=new Date().toISOString();
  const updates=a.lines.map((line:Entry)=>{
   const row=rows.find(r=>r.id===line.id);if(!row||seen.has(line.id))throw Error("Invalid or duplicate SKU colour line.");seen.add(line.id);
   const input=countInput(line.bdl,line.loosePcs,row.pack);if(input.pcs===null)throw Error(row.color+": "+(input.error||"Enter BDL and loose PCS, including zero."));
   return {row,record:{bdl:Number(line.bdl),loosePcs:Number(line.loosePcs),systemAtCount:row.snapshotPcs,countedAt:now,countedBy:actor}};
  });
  for(const {row,record} of updates)Object.assign(row,record);item.added=true;return;
 }
 if(a.type==="stockTakeRemove"){
  if(!item)throw Error("SKU not found in this report.");
  report.skus=skus.filter(s=>s.code!==item.code);report.rows=report.rows.filter(r=>r.code!==item.code);
  if(!report.skus.length){report.status="Cancelled";report.cancelledAt=new Date().toISOString();}return;
 }
 if(a.type==="stockTakeFinish"){
  if(!skus.length||skus.some(s=>!s.added)||report.rows.some(r=>r.bdl===undefined||r.loosePcs===undefined))throw Error("Add every selected SKU to the report before completing it.");
  report.status="Completed";report.completedAt=new Date().toISOString();return;
 }
 throw Error("This report supports adding SKUs, saving their counts, removing draft SKUs and completing the report only.");
}
export function reportRows(report:StockTake){const added=new Set(report.skus?.filter(s=>s.added).map(s=>s.code));return report.rows.filter(r=>added.has(r.code));}
export function reportSummary(rows:CountRow[]){return rows.reduce((sum,r)=>{const c=colourComparison(r);return {closing:sum.closing+r.snapshotPcs,physical:sum.physical+(c.pcs||0),shortage:sum.shortage+Math.max(0,-(c.variance||0)),excess:sum.excess+Math.max(0,c.variance||0)}},{closing:0,physical:0,shortage:0,excess:0});}
export function exportStockReport(report:StockTake){
 const rows:unknown[][]=[["Stock taking report",report.id],["Physical count date",report.date],["Status",report.status],["Scope","Finished stock across all racks; excludes unpacked production"],["SKU","Product","Colour","Snapshot captured","PCS per BDL","Closing PCS","Physical BDL","Physical loose PCS","Physical PCS","Variance PCS","Result","Counted by"]];
 for(const row of reportRows(report)){const c=colourComparison(row);rows.push([row.code,row.name,row.color,report.skus?.find(s=>s.code===row.code)?.capturedAt,row.pack,row.snapshotPcs,row.bdl,row.loosePcs,c.pcs,c.variance,c.variance===0?"Matched":(c.variance||0)<0?"Shortage":"Excess",row.countedBy]);}
 return rows.map(row=>row.map(v=>'"'+(typeof v==="string"?v.replace(/^([=+@-])/,"'$1"):String(v??"")).replace(/"/g,'""')+'"').join(",")).join("\r\n");
}