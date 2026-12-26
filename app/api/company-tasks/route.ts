import {env} from "cloudflare:workers";
import {response} from "../../../lib/state-server";
import {sameOrigin} from "../../../lib/distributor-auth";
import {companyData,getActor} from "../../../lib/company-sales-server";
import {check,type Actor,type Employee,type Shop} from "../../../lib/company-sales";
import {createTask,changeTask,visibleTasks,type Task} from "../../../lib/company-tasks";
import {indiaDate} from "../../../lib/sfa";
const db=()=>env.DB!;
// Dedicated record kind, in the existing generic planning store. No existing
// route, target, payroll, order, outlet, or account record is modified.
async function list(actor:Actor){
 const q=actor.mode==="employee"?db().prepare("SELECT payload FROM company_sales_phase1 WHERE kind='task' AND json_extract(payload,'$.salesmanId')=? ORDER BY updated_at DESC").bind(actor.employee.id):db().prepare("SELECT payload FROM company_sales_phase1 WHERE kind='task' ORDER BY updated_at DESC");
 return visibleTasks((await q.all<{payload:string}>()).results.map(x=>JSON.parse(x.payload) as Task),actor);
}
export async function GET(req:Request){
 try{const actor=await getActor(req);if(!actor)return response({error:"Sign in required."},401);if(actor.mode==="distributor")return response({error:"Company tasks are restricted to Admin and the assigned employee."},403);return response({tasks:await list(actor)});}
 catch{return response({error:"Unable to load tasks."},503)}
}
export async function POST(req:Request){
 if(!sameOrigin(req))return response({error:"Invalid request origin."},403);
 try{
  const actor=await getActor(req);if(!actor)return response({error:"Sign in required."},401);
  if(actor.mode==="distributor")return response({error:"Not permitted."},403);
  const raw=await req.text();if(raw.length>10000)return response({error:"Request too large."},413);
  const a=JSON.parse(raw);
  if(a.action==="createTask"){
   if(actor.mode!=="admin")return response({error:"Admin login required."},403);
   const data=await companyData(actor);
   const task=createTask(actor,a,data.employees as Employee[],data.distributors,data.records.filter((x):x is Shop=>x.kind==="retailer"),indiaDate());
   await db().prepare("INSERT OR IGNORE INTO company_sales_phase1(id,kind,payload,updated_at) VALUES(?,?,?,?)").bind(task.id,task.kind,JSON.stringify(task),task.updatedAt).run();
  }else{
   const row=await db().prepare("SELECT payload FROM company_sales_phase1 WHERE id=? AND kind='task'").bind(String(a.id||"")).first<{payload:string}>();
   check(row,"Task not available.");const task=JSON.parse(row.payload) as Task;
   if(actor.mode==="employee"&&task.salesmanId!==actor.employee.id)return response({error:"Task not available."},403);
   const next=changeTask(task,actor,a);
   const saved=await db().prepare("UPDATE company_sales_phase1 SET payload=?,updated_at=? WHERE id=? AND kind='task' AND payload=?").bind(JSON.stringify(next),next.updatedAt,next.id,row.payload).run();
   if(!saved.meta.changes)return response({error:"Task changed. Refresh and retry."},409);
  }
  return response({tasks:await list(actor)});
 }catch(e){const msg=e instanceof Error?e.message:"Unable to save task.";return response({error:/D1_ERROR|SQLITE/i.test(msg)?"Unable to save task. Contact Admin.":msg},400)}
}
