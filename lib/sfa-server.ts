import {env} from "cloudflare:workers";
import {passwordHash,normalizeUsername,type Account,accounts,distributor} from "./distributor-auth";
import {isOwner} from "./state-server";
import {type Salesman,type SfaRecord,type SfaActor,applySfa,type SfaProduct,sellerView} from "./sfa";
const db=()=>env.DB!;
const hex=(a:ArrayBuffer|Uint8Array)=>Array.from(new Uint8Array(a as ArrayBuffer),n=>n.toString(16).padStart(2,"0")).join("");
const random=()=>hex(crypto.getRandomValues(new Uint8Array(32)));
const sha=async(s:string)=>hex(await crypto.subtle.digest("SHA-256",new TextEncoder().encode(s)));
const equal=(a:string,b:string)=>{if(a.length!==b.length)return false;let d=0;for(let i=0;i<a.length;i++)d|=a.charCodeAt(i)^b.charCodeAt(i);return d===0};
const COOKIE="sp_salesman";
const token=(r:Request)=>{const t=r.headers.get("cookie")?.split(";").map(x=>x.trim()).find(x=>x.startsWith(COOKIE+"="))?.slice(COOKIE.length+1);return t&&/^[a-f0-9]{64}$/.test(t)?t:null};
const cols="a.id,a.distributor_id AS distributorId,a.username,a.name,a.phone,a.territory,a.status";
export async function salesman(req:Request){const t=token(req);if(!t)return null;return db().prepare("SELECT "+cols+" FROM sfa_sessions s JOIN sfa_salesmen a ON a.id=s.salesman_id JOIN distributors d ON d.id=a.distributor_id WHERE s.token_hash=? AND s.expires_at>? AND a.status='active' AND d.status='active'").bind(await sha(t),Date.now()).first<Salesman>();}
export async function salesmanLogin(username:string,password:string){
 if(!username||username.length>40||!password||password.length>128)return null;
 const a=await db().prepare("SELECT "+cols+",a.salt,a.password_hash,d.status AS distributor_status FROM sfa_salesmen a JOIN distributors d ON d.id=a.distributor_id WHERE a.username=?").bind(username).first<Salesman&{salt:string;password_hash:string;distributor_status:string}>();
 const digest=await passwordHash(password,a?.salt||"dummy-sfa-salt");
 if(!a||!equal(digest,a.password_hash)||a.status!=="active"||a.distributor_status!=="active")return null;
 const {salt,password_hash,distributor_status,...pub}=a;return pub;
}
export async function salesmanLogout(req:Request){const t=token(req);if(t)await db().prepare("DELETE FROM sfa_sessions WHERE token_hash=?").bind(await sha(t)).run()}
export const clearSalesmanCookie=()=>COOKIE+"=; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=0";
export async function salesmanSession(a:Salesman){const t=random(),seconds=12*3600,now=Date.now();await db().batch([db().prepare("DELETE FROM sfa_sessions WHERE expires_at<=?").bind(now),db().prepare("INSERT INTO sfa_sessions(token_hash,salesman_id,expires_at) VALUES(?,?,?)").bind(await sha(t),a.id,now+seconds*1000)]);return COOKIE+"="+t+"; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age="+seconds;}
export async function manager(req:Request){if((await isOwner(req)))return {owner:true,distributors:await accounts()};const d=await distributor(req);return d?{owner:false,distributors:[d]}:null;}
const chunks=(ids:string[])=>Array.from({length:Math.ceil(ids.length/80)},(_,i)=>ids.slice(i*80,(i+1)*80));
export async function listSalesmen(distributorIds:string[]){const out:Salesman[]=[];for(const ids of chunks(distributorIds)){const rows=await db().prepare("SELECT "+cols+" FROM sfa_salesmen a WHERE a.distributor_id IN ("+ids.map(()=>"?").join(",")+") ORDER BY a.name").bind(...ids).all<Salesman>();out.push(...rows.results);}return out;}
const f=(v:unknown,max:number,required=true)=>{const s=typeof v==="string"?v.trim():"";if((required&&!s)||s.length>max)throw Error("Enter valid salesman details.");return s};
export async function manageSalesman(d:Account,a:any){
 if(d.status!=="active")throw Error("Activate the distributor first.");
 if(a.action==="createSalesman"){
  const username=normalizeUsername(a.username),password=typeof a.password==="string"?a.password:"";
  if(!/^[a-z0-9][a-z0-9_.-]{3,39}$/.test(username))throw Error("Login ID must use 4–40 letters, numbers, dot, dash or underscore.");
  if(password.length<10||password.length>128)throw Error("Password must contain 10–128 characters.");
  const salt=random(),digest=await passwordHash(password,salt);
  const q=await db().prepare("INSERT OR IGNORE INTO sfa_salesmen(id,distributor_id,username,name,phone,territory,salt,password_hash,status,created_at) VALUES(?,?,?,?,?,?,?,?,?,?)").bind(crypto.randomUUID(),d.id,username,f(a.name,150),f(a.phone,30),f(a.territory,150),salt,digest,"active",Date.now()).run();
  if(!q.meta.changes)throw Error("Login ID unavailable. Choose another.");return;
 }
 const s=await db().prepare("SELECT id FROM sfa_salesmen WHERE id=? AND distributor_id=?").bind(String(a.id||""),d.id).first();
 if(!s)throw Error("Salesman not found for your distributor.");
 if(a.action==="salesmanStatus"){if(!["active","disabled"].includes(a.status))throw Error("Invalid status.");await db().batch([db().prepare("UPDATE sfa_salesmen SET status=? WHERE id=? AND distributor_id=?").bind(a.status,a.id,d.id),db().prepare("DELETE FROM sfa_sessions WHERE salesman_id=?").bind(a.id)]);}
 else if(a.action==="resetSalesman"){if(typeof a.password!=="string"||a.password.length<10||a.password.length>128)throw Error("Password must contain 10–128 characters.");const salt=random(),digest=await passwordHash(a.password,salt);await db().batch([db().prepare("UPDATE sfa_salesmen SET salt=?,password_hash=? WHERE id=? AND distributor_id=?").bind(salt,digest,a.id,d.id),db().prepare("DELETE FROM sfa_sessions WHERE salesman_id=?").bind(a.id)]);}
 else throw Error("Invalid account action.");
}
export async function readRecords(distributorId:string):Promise<SfaRecord[]>{const r=await db().prepare("SELECT payload FROM sfa_records WHERE distributor_id=?").bind(distributorId).all<{payload:string}>();return r.results.map(x=>JSON.parse(x.payload));}
export async function visibleRecords(ids:string[],seller?:Salesman){const r:SfaRecord[]=[];for(const group of chunks(ids)){const rows=await db().prepare("SELECT payload FROM sfa_records WHERE distributor_id IN ("+group.map(()=>"?").join(",")+")").bind(...group).all<{payload:string}>();r.push(...rows.results.map(x=>JSON.parse(x.payload)));}return seller?sellerView(r,seller.id):r;}
export async function changeRecords(actor:SfaActor,a:any,products:SfaProduct[]){
 const d=actor.distributorId;await db().prepare("INSERT OR IGNORE INTO sfa_revisions(distributor_id,revision) VALUES(?,0)").bind(d).run();
 // All mutations in a distributor share a compare-and-swap revision. Each change
 // and the revision update are in one D1 batch; no factory state is touched.
 for(let retry=0;retry<3;retry++){
  const revision=(await db().prepare("SELECT revision FROM sfa_revisions WHERE distributor_id=?").bind(d).first<{revision:number}>())!.revision;
  const before=await readRecords(d),after=applySfa(before,actor,a,products),prior=new Map(before.map(r=>[r.id,JSON.stringify(r)]));
  const changes=after.filter(r=>prior.get(r.id)!==JSON.stringify(r));
  if(!changes.length)return;
  const guard="EXISTS (SELECT 1 FROM sfa_revisions WHERE distributor_id=? AND revision=?)";
  const active=" AND EXISTS (SELECT 1 FROM distributors WHERE id=? AND status='active')"+(actor.mode==="salesman"?" AND EXISTS (SELECT 1 FROM sfa_salesmen WHERE id=? AND distributor_id=? AND status='active')":"");
  const args=[d,revision,d,...(actor.mode==="salesman"?[actor.salesmanId!,d]:[])];
  const stmts=changes.map(r=>prior.has(r.id)?db().prepare("UPDATE sfa_records SET payload=? WHERE id=? AND distributor_id=? AND "+guard+active).bind(JSON.stringify(r),r.id,d,...args):db().prepare("INSERT INTO sfa_records(id,distributor_id,kind,payload) SELECT ?,?,?,? WHERE "+guard+active).bind(r.id,d,r.kind,JSON.stringify(r),...args));
  stmts.push(db().prepare("UPDATE sfa_revisions SET revision=revision+1 WHERE distributor_id=? AND revision=?"+active).bind(...args));
  const out=await db().batch(stmts);if(out.at(-1)?.meta.changes)return;
 }
 throw Error("Records changed or account disabled. Refresh and retry.");
}
