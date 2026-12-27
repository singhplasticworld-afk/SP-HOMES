import {env} from "cloudflare:workers";
import {getState} from "./state-server";
import {cleanSnapshot,monthWindows,normal,reconcileInvoices,todayIndia,type InvoiceSnapshot,type LedgerLink,type TallyVoucher} from "./tally-invoices";
const db=()=>env.DB!;
type Config={company:string;token_hash:string;requested_at:number;updated_at:number};
const config=()=>db().prepare("SELECT company,token_hash,requested_at,updated_at FROM tally_invoice_connector WHERE id=1").first<Config>();
const hex=(a:Uint8Array)=>Array.from(a,n=>n.toString(16).padStart(2,"0")).join("");
const digest=async(s:string)=>hex(new Uint8Array(await crypto.subtle.digest("SHA-256",new TextEncoder().encode(s))));
export async function configureInvoiceConnector(raw:unknown){
 if(typeof raw!=="string"||!raw.trim()||raw.length>150||/[\r\n\u0000]/.test(raw))throw Error("Enter the exact loaded Tally company name.");
 const company=raw.trim(),token=hex(crypto.getRandomValues(new Uint8Array(32))),hash=await digest(token),now=Date.now();
 await db().prepare("INSERT INTO tally_invoice_connector(id,company,token_hash,requested_at,updated_at) VALUES(1,?,?,?,?) ON CONFLICT(id) DO UPDATE SET company=excluded.company,token_hash=excluded.token_hash,requested_at=excluded.requested_at,updated_at=excluded.updated_at").bind(company,hash,now,now).run();
 return {company,token};
}
export async function requestInvoiceFetch(){
 const c=await config();if(!c)throw Error("Set up the Tally connector first.");
 const now=Math.max(Date.now(),c.requested_at+1);
 await db().prepare("UPDATE tally_invoice_connector SET requested_at=? WHERE id=1").bind(now).run();return {requestedAt:now};
}
export async function connectorAuth(req:Request){
 const auth=req.headers.get("authorization")||"";
 if(!/^Bearer [0-9a-f]{64}$/.test(auth))return null;
 const c=await config();if(!c)return null;
 const received=await digest(auth.slice(7));
 let different=received.length^c.token_hash.length;
 for(let i=0;i<received.length;i++)different|=received.charCodeAt(i)^(c.token_hash.charCodeAt(i)||0);
 return different===0?c:null;
}
export async function connectorPlan(c:Config){
 const {state}=await getState();
 return {company:c.company,requestedAt:c.requested_at,windows:monthWindows(state.orders)};
}
export async function receiveInvoiceSnapshot(c:Config,raw:any){
 if(!raw||raw.company!==c.company||raw.complete!==true||typeof raw.month!=="string")throw Error("Invalid company or incomplete Tally response.");
 const {windows}=await connectorPlan(c),w=windows.find(w=>w.month===raw.month);
 if(!w||w.from!==raw.from||w.through!==raw.through)throw Error("Sync period changed. Fetch a fresh plan.");
 const vouchers=cleanSnapshot(raw.vouchers,w),payload=JSON.stringify(vouchers);
 if(new TextEncoder().encode(payload).length>1500000)throw Error("This Tally month is too large. The previous snapshot was kept.");
 const now=Date.now();
 const result=await db().prepare("INSERT INTO tally_invoice_snapshots(company,month,through,received_at,payload) SELECT ?,?,?,?,? WHERE EXISTS(SELECT 1 FROM tally_invoice_connector WHERE id=1 AND company=? AND token_hash=?) ON CONFLICT(company,month) DO UPDATE SET through=excluded.through,received_at=excluded.received_at,payload=excluded.payload").bind(c.company,w.month,w.through,now,payload,c.company,c.token_hash).run();
 if(!result.meta.changes)throw Error("Connector authorization changed. Generate and use the new token.");
 return {month:w.month,vouchers:vouchers.length,receivedAt:now};
}
export async function invoiceOverview(){
 const [c,s]=await Promise.all([config(),getState()]);
 const windows=monthWindows(s.state.orders),snapshots:InvoiceSnapshot[]=[];
 let links:LedgerLink[]=[];
 if(c){
  const data=await db().prepare("SELECT month,through,received_at,payload FROM tally_invoice_snapshots WHERE company=? ORDER BY month").bind(c.company).all<{month:string;through:string;received_at:number;payload:string}>();
  for(const x of data.results)if(windows.some(w=>w.month===x.month))snapshots.push({month:x.month,through:x.through,receivedAt:x.received_at,vouchers:JSON.parse(x.payload) as TallyVoucher[]});
  const q=await db().prepare("SELECT l.distributor_id,m.payload FROM tally_debtor_links l JOIN tally_debtor_master m ON m.id=l.debtor_id WHERE m.company_key=?").bind(normal(c.company)).all<{distributor_id:string;payload:string}>();
  links=q.results.map(x=>({distributorId:x.distributor_id,ledger:String(JSON.parse(x.payload).ledger||"")}));
 }
 const data=reconcileInvoices(s.state,snapshots,links);
 const covered=windows.filter(w=>snapshots.some(x=>x.month===w.month&&x.through>=w.through)).length;
 const lastSync=snapshots.reduce((n,s)=>Math.max(n,s.receivedAt),0);
 const requestComplete=!!c&&windows.every(w=>snapshots.some(x=>x.month===w.month&&x.through>=w.through&&x.receivedAt>=c.requested_at));
 return {...data,requestComplete,totalUnmatched:data.unmatched.length,unmatched:data.unmatched.slice(0,500),company:c?.company||"",configured:!!c,requestedAt:c?.requested_at||0,covered,periods:windows.length,lastSync,through:todayIndia(),hasSnapshots:snapshots.length>0,revision:s.revision};
}
