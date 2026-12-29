import type {Entry,State} from "./operations";
export type MouldRepair={id:string;mouldId:string;problem:string;photoIds:string[];openedAt:string;openedBy:string;closedAt?:string;closedBy?:string};
const idPattern=/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
export const activeRepair=(s:State,mouldId:string)=>s.mouldRepairs?.find(r=>r.mouldId===mouldId&&!r.closedAt);
export const mouldStatus=(s:State,mouldId:string):"Active"|"Repair"=>activeRepair(s,mouldId)||s.manufacturing?.moulds.find(m=>m.id===mouldId)?.status==="Repair"?"Repair":"Active";
export function mouldRepairAction(s:State,a:Entry){
 if(!["Admin","Production"].includes(a.erpActor?.role))throw Error("Only Admin or Production can change mould repair status.");
 const mould=s.manufacturing?.moulds.find(m=>m.id===a.mouldId);
 if(!mould)throw Error("Select an existing mould.");
 const name=String(a.erpActor.name||"").trim();if(!name||name.length>100)throw Error("Production login required.");
 const current=activeRepair(s,mould.id),now=new Date().toISOString();
 if(a.type==="mouldRepairStart"){
  if(mouldStatus(s,mould.id)!=="Active")throw Error("This mould is already in Repair.");
  const problem=typeof a.problem==="string"?a.problem.trim():"";
  if(problem.length<3||problem.length>1000)throw Error("Describe the mould problem (3–1000 characters).");
  if(!Array.isArray(a.photoIds)||a.photoIds.length>3||new Set(a.photoIds).size!==a.photoIds.length||a.photoIds.some((id:unknown)=>typeof id!=="string"||!idPattern.test(id)))throw Error("Attach up to three valid problem photos.");
  (s.mouldRepairs??=[]).unshift({id:crypto.randomUUID(),mouldId:mould.id,problem,photoIds:[...a.photoIds],openedAt:now,openedBy:name});mould.status="Repair";
 }else if(a.type==="mouldRepairFinish"){
  if(!current||mouldStatus(s,mould.id)!=="Repair")throw Error("No open repair for this mould.");
  current.closedAt=now;current.closedBy=name;mould.status="Active";
 }else throw Error("Unknown mould repair action.");
}