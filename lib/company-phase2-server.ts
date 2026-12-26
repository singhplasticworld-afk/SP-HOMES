import {env} from "cloudflare:workers";
import {getActor,companyData} from "./company-sales-server";
import {applyPhase2,phase2View,type Phase2Record} from "./company-phase2";
import {check,type Actor} from "./company-sales";
const db=()=>env.DB!;
async function read(){const r=await db().prepare("SELECT payload FROM company_sales_phase2 ORDER BY updated_at DESC").all<{payload:string}>();return r.results.map(x=>JSON.parse(x.payload) as Phase2Record)}
export async function readPhase2(actor:Actor){return phase2View(await read(),actor)}
export async function writePhase2(req:Request,actor:Actor,a:any){
 await db().prepare("INSERT OR IGNORE INTO company_sales_revision(id,revision) VALUES(1,0)").run();
 for(let i=0;i<4;i++){
  const rev=(await db().prepare("SELECT revision FROM company_sales_revision WHERE id=1").first<{revision:number}>())!.revision;
  const fresh=await getActor(req);
  check(fresh&&fresh.mode===actor.mode&&(actor.mode!=="employee"||(fresh.mode==="employee"&&fresh.employee.id===actor.employee.id))&&(actor.mode!=="distributor"||(fresh.mode==="distributor"&&fresh.distributorId===actor.distributorId)),"Session expired.");
  const [rows,data]=await Promise.all([read(),companyData(fresh)]);
  const {record,order,duplicate}=applyPhase2(rows,data.records,fresh,a);
  if(duplicate)return phase2View(rows,fresh);
  const guard="EXISTS (SELECT 1 FROM company_sales_revision WHERE id=1 AND revision=?)";
  const stmts=[db().prepare("INSERT INTO company_sales_phase2(id,kind,payload,updated_at) SELECT ?,?,?,? WHERE "+guard+" ON CONFLICT(id) DO UPDATE SET payload=excluded.payload,updated_at=excluded.updated_at").bind(record.id,record.kind,JSON.stringify(record),Date.now(),rev)];
  if(order)stmts.push(db().prepare("UPDATE company_sales_records SET payload=? WHERE id=? AND "+guard).bind(JSON.stringify(order),order.id,rev));
  stmts.push(db().prepare("UPDATE company_sales_revision SET revision=revision+1 WHERE id=1 AND revision=?").bind(rev));
  const result=await db().batch(stmts);if(result.at(-1)?.meta.changes)return readPhase2(fresh);
 }
 throw Error("Records changed. Refresh and retry.");
}
