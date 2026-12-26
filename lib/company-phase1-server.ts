import {env} from "cloudflare:workers";
import {companyData} from "./company-sales-server";
import {type Actor,type Employee,type Shop,check} from "./company-sales";
import {type Phase1Record,applyPhase1,phaseView} from "./company-phase1";
import {indiaDate} from "./sfa";
const db=()=>env.DB!;
async function readPhase1(){const r=await db().prepare("SELECT payload FROM company_sales_phase1 WHERE kind IN ('plan','target','profile','settings') ORDER BY updated_at DESC").all<{payload:string}>();return r.results.map(x=>JSON.parse(x.payload) as Phase1Record)}
export async function readPhase1View(actor:Actor){return phaseView(await readPhase1(),actor)}
export async function writePhase1(actor:Actor,a:any){check(actor.mode==="admin","Admin login required.");const [rows,data]=await Promise.all([readPhase1(),companyData(actor)]);const changed=applyPhase1(rows,actor,a,data.employees as Employee[],data.distributors,data.records.filter((r):r is Shop=>r.kind==="retailer"),indiaDate());
 // Only the dedicated Phase 1 table is written. Existing orders, attendance, rates, payroll and factory state remain read-only.
 await db().prepare("INSERT INTO company_sales_phase1(id,kind,payload,updated_at) VALUES(?,?,?,?) ON CONFLICT(id) DO UPDATE SET payload=excluded.payload,updated_at=excluded.updated_at").bind(changed.id,changed.kind,JSON.stringify(changed),Date.now()).run();
 return readPhase1View(actor);
}
