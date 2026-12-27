import {includeTeamGroups} from "./bizom-team";
import {env} from "cloudflare:workers";
import {check,type Dist} from "./company-sales";
import {sourceGroups,projectOutlet,type SourceOutlet,type Mapping} from "./bizom-directory";
const db=()=>env.DB!;
export async function directoryRows(){
 const q=await db().prepare("SELECT payload FROM bizom_history WHERE kind='outlet'").all<{payload:string}>();
 const rows=q.results.map(r=>JSON.parse(r.payload) as SourceOutlet);return {groups:includeTeamGroups(sourceGroups(rows)),shops:rows.map(projectOutlet).filter((s):s is NonNullable<typeof s>=>s!==null)};
}
export async function directoryMappings(){
 const q=await db().prepare("SELECT kind,source_id,target_id,updated_at FROM bizom_mapping").all<Mapping>();return q.results;
}
export async function sourceSKUs(){
 const q=await db().prepare("SELECT sku_code AS code,MIN(json_extract(payload,'$.item')) AS name,COUNT(*) AS lines,SUM(quantity) AS pcs FROM bizom_history WHERE kind='order' GROUP BY sku_code ORDER BY sku_code").all<{code:string;name:string;lines:number;pcs:number}>();return q.results;
}
export async function saveMapping(a:any,groups:Awaited<ReturnType<typeof directoryRows>>["groups"],accounts:Dist[],employees:{id:string;status:string}[],products:{code:string;dealerRate?:number}[]){
 check(["employee","distributor","item"].includes(a.kind)&&typeof a.sourceId==="string"&&typeof a.targetId==="string"&&a.sourceId.length<=150&&a.targetId.length<=150&&typeof a.enabled==="boolean","Invalid mapping.");
 if(a.kind==="item"){
  check((await sourceSKUs()).some(s=>s.code===a.sourceId),"Source item not found.");
  if(a.enabled){check(!products.some(p=>p.code===a.sourceId),"Exact item code already maps automatically.");check(products.some(p=>p.code===a.targetId&&Number(p.dealerRate)>0),"Select a current SP HOMES item with DP.");}
 }else{
  check(groups.some(g=>g.id===a.sourceId),"Source distributor not found.");
  if(a.enabled)check((a.kind==="employee"?employees:accounts).some(e=>e.id===a.targetId&&e.status==="active"),"Select an active account.");
 }
 const current=await directoryMappings();
 if(a.enabled&&a.kind==="distributor")check(!current.some(m=>m.kind==="distributor"&&m.source_id===a.sourceId&&m.target_id!==a.targetId),"Remove the existing link before linking another account.");
 if(a.enabled&&a.kind==="item")check(!current.some(m=>m.kind==="item"&&m.source_id===a.sourceId&&m.target_id!==a.targetId),"Remove the existing item link first.");
 // Serialise scope changes with live booking. Unique partial index enforces one account/item per source.
 const stmt=a.enabled?db().prepare("INSERT OR IGNORE INTO bizom_mapping(kind,source_id,target_id,updated_at) VALUES(?,?,?,?)").bind(a.kind,a.sourceId,a.targetId,Date.now()):db().prepare("DELETE FROM bizom_mapping WHERE kind=? AND source_id=? AND target_id=?").bind(a.kind,a.sourceId,a.targetId);
 await db().batch([stmt,db().prepare("INSERT INTO company_sales_revision(id,revision) VALUES(1,1) ON CONFLICT(id) DO UPDATE SET revision=revision+1")]);
 if(a.enabled)check((await directoryMappings()).some(m=>m.kind===a.kind&&m.source_id===a.sourceId&&m.target_id===a.targetId),"Mapping conflicts with an existing link. Refresh and try again.");
}
