import {env} from "cloudflare:workers";
import {accounts,distributor,limit,normalizeUsername,passwordHash} from "./distributor-auth";
import {isOwner} from "./state-server";
import {initial,normalize,type State} from "./operations";
import {productPhoto} from "./product-photo-source";
import {type Employee,type Actor,type Rec,type Order,type Shop,type Dist,type CompanyProduct,distributorOwns,check,field,parsePolicy,applyCompany,companyView} from "./company-sales";
import {indiaDate} from "./sfa";
import {directoryRows,directoryMappings} from "./bizom-directory-server";
import {directoryDistributor,effectiveEmployee,distributorAliases} from "./bizom-directory";
const db=()=>env.DB!;
const enc=new TextEncoder(),hex=(a:ArrayBuffer|Uint8Array)=>Array.from(new Uint8Array(a as ArrayBuffer),n=>n.toString(16).padStart(2,"0")).join(""),random=()=>hex(crypto.getRandomValues(new Uint8Array(32))),sha=async(s:string)=>hex(await crypto.subtle.digest("SHA-256",enc.encode(s)));
const equal=(a:string,b:string)=>{if(a.length!==b.length)return false;let d=0;for(let i=0;i<a.length;i++)d|=a.charCodeAt(i)^b.charCodeAt(i);return d===0};
const COOKIE="sp_company_sales",token=(r:Request)=>{const t=r.headers.get("cookie")?.split(";").map(x=>x.trim()).find(x=>x.startsWith(COOKIE+"="))?.slice(COOKIE.length+1);return t&&/^[a-f0-9]{64}$/.test(t)?t:null};
type Row=Omit<Employee,"assignments"|"policy">&{assignments:string;policy:string;salt?:string;password_hash?:string};
const pub=(r:Row):Employee=>({id:r.id,username:r.username,name:r.name,phone:r.phone,territory:r.territory,status:r.status,assignments:JSON.parse(r.assignments),policy:JSON.parse(r.policy)});
const cols="a.id,a.username,a.name,a.phone,a.territory,a.status,a.assignments,a.policy";
export async function companyEmployee(req:Request){const t=token(req);if(!t)return null;const r=await db().prepare("SELECT "+cols+" FROM company_sales_sessions s JOIN company_salesmen a ON a.id=s.salesman_id WHERE s.token_hash=? AND s.expires_at>? AND a.status='active'").bind(await sha(t),Date.now()).first<Row>();return r?pub(r):null}
export async function loginCompany(req:Request,a:any){const username=normalizeUsername(a.username),password=typeof a.password==="string"?a.password:"";if(!username||username.length>40||!password||password.length>128)return null;
 if(!await limit("company-sfa-ip:"+(req.headers.get("cf-connecting-ip")||"unknown"),40)||!await limit("company-sfa-id:"+username,10))throw Error("Too many attempts. Try again in 15 minutes.");
 const r=await db().prepare("SELECT "+cols+",a.salt,a.password_hash FROM company_salesmen a WHERE a.username=?").bind(username).first<Row>();
 const digest=await passwordHash(password,r?.salt||"dummy-company-sales-salt");if(!r||!equal(digest,r.password_hash!)||r.status!=="active")return null;
 await logoutCompany(req);const t=random(),seconds=12*3600,now=Date.now();
 const result=await db().batch([db().prepare("DELETE FROM company_sales_sessions WHERE expires_at<=?").bind(now),db().prepare("INSERT INTO company_sales_sessions(token_hash,salesman_id,expires_at) SELECT ?,?,? WHERE EXISTS (SELECT 1 FROM company_salesmen WHERE id=? AND status='active' AND salt=? AND password_hash=?)").bind(await sha(t),r.id,now+seconds*1000,r.id,r.salt,r.password_hash)]);if(!result[1].meta.changes)return null;return {account:pub(r),cookie:COOKIE+"="+t+"; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age="+seconds};
}
export async function logoutCompany(req:Request){const t=token(req);if(t)await db().prepare("DELETE FROM company_sales_sessions WHERE token_hash=?").bind(await sha(t)).run()}
export const clearCompanyCookie=()=>COOKIE+"=; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=0";
export async function getActor(req:Request):Promise<Actor|null>{if(req.headers.get("x-sp-company-sales")==="employee"){const e=await companyEmployee(req);if(!e)return null;const [dir,maps]=await Promise.all([directoryRows(),directoryMappings()]);return {mode:"employee",employee:effectiveEmployee(e,maps,dir.groups)}}if(await isOwner(req))return {mode:"admin"};const d=await distributor(req);if(!d)return null;const [dir,maps]=await Promise.all([directoryRows(),directoryMappings()]);return {mode:"distributor",distributorId:d.id,distributorAliases:distributorAliases(d.id,maps,dir.groups)}}
export const employees=async()=>{const q=await db().prepare("SELECT "+cols+" FROM company_salesmen a ORDER BY a.name").all<Row>();return q.results.map(pub)};
export const dists=async():Promise<Dist[]> => (await accounts()).map(({id,firm,city,status})=>({id,firm,city,status}));
export const products=async():Promise<CompanyProduct[]>=>{const row=await db().prepare("SELECT payload FROM operations_state WHERE id=1").first<{payload:string}>();const state=normalize(row?JSON.parse(row.payload) as State:initial());return state.products.map(({code,name,pack,colors,dealerRate,photoId})=>({code,name,pack,colors,dealerRate,...productPhoto({code,photoId})}))};
const records=async()=>{const r=await db().prepare("SELECT payload FROM company_sales_records ORDER BY date DESC").all<{payload:string}>();return r.results.map(x=>JSON.parse(x.payload) as Rec)};
const legacy=async():Promise<Shop[]>=>{const r=await db().prepare("SELECT payload FROM sfa_records WHERE kind='retailer'").all<{payload:string}>();return r.results.map(x=>{const s=JSON.parse(x.payload);return {id:"legacy:"+s.id,date:indiaDate(s.at),at:s.at,kind:"retailer",distributorId:s.distributorId,name:s.name,phone:s.phone,city:s.city,address:s.address,gps:s.gps,legacy:true}})};
async function companyDirectory(){
 const [dir,maps,actual,es,old]=await Promise.all([directoryRows(),directoryMappings(),dists(),employees(),legacy()]);
 return {ds:[...actual,...dir.groups.map(g=>{const d=directoryDistributor(g,maps,actual),account=maps.find(m=>m.kind==="distributor"&&m.source_id===g.id)?.target_id;return {...d,...(account&&actual.some(a=>a.id===account)?{linkedAccountId:account}:{})}})],allEmployees:es.map(e=>effectiveEmployee(e,maps,dir.groups)),old:[...old,...dir.shops]};
}
export async function companyData(actor:Actor){const [all,dir]=await Promise.all([records(),companyDirectory()]);const {old,ds,allEmployees}=dir;return {mode:actor.mode,account:actor.mode==="employee"?actor.employee:undefined,distributors:actor.mode==="admin"?ds:ds.filter(d=>actor.mode==="employee"?actor.employee.assignments.includes(d.id):distributorOwns(actor,d.id)).map(({linkedAccountId,...d})=>d),employees:actor.mode==="admin"?allEmployees:actor.mode==="distributor"?allEmployees.filter(e=>all.some(r=>r.kind==="order"&&distributorOwns(actor,r.distributorId)&&r.salesmanId===e.id)).map(({id,name})=>({id,name})):[],records:companyView(all,old,actor),products:actor.mode==="employee"?await products():[]}}
const bump=()=>db().prepare("INSERT INTO company_sales_revision(id,revision) VALUES(1,1) ON CONFLICT(id) DO UPDATE SET revision=revision+1");
export async function manageEmployee(actor:Actor,a:any){
 check(actor.mode==="admin","Admin login required.");const all=await employees(),existing=all.find(x=>x.id===a.id);
 if(a.action==="saveEmployee"){const name=field(a.name,150),phone=field(a.phone,30),territory=field(a.territory,150),policy=parsePolicy(a.policy),ds=await dists();
 check(Array.isArray(a.assignments)&&a.assignments.length<=100&&a.assignments.every((id:any)=>typeof id==="string"&&ds.some(d=>d.id===id&&d.status==="active")),"Select only active existing distributor accounts. Bizom assignments are managed separately.");
 const assignment=JSON.stringify([...new Set(a.assignments)]),pol=JSON.stringify(policy);
 if(existing){await db().batch([db().prepare("UPDATE company_salesmen SET name=?,phone=?,territory=?,assignments=?,policy=? WHERE id=?").bind(name,phone,territory,assignment,pol,existing.id),bump()]);return}
 check(!a.id,"Salesman not found.");const username=normalizeUsername(a.username),pw=typeof a.password==="string"?a.password:"";check(/^[a-z0-9][a-z0-9_.-]{3,39}$/.test(username),"Login ID must contain 4–40 letters, digits, dot, underscore or dash.");check(pw.length>=10&&pw.length<=128,"Password must contain 10–128 characters.");
 check(!all.some(e=>e.username===username)&&!await db().prepare("SELECT id FROM sfa_salesmen WHERE username=?").bind(username).first(),"Login ID already in use.");
 const salt=random();await db().batch([db().prepare("INSERT INTO company_salesmen(id,username,name,phone,territory,salt,password_hash,status,assignments,policy,created_at) VALUES(?,?,?,?,?,?,?,?,?,?,?)").bind(crypto.randomUUID(),username,name,phone,territory,salt,await passwordHash(pw,salt),"active",assignment,pol,Date.now()),bump()]);return;
 }
 check(existing,"Salesman not found.");
 if(a.action==="employeeStatus"){check(a.status==="active"||a.status==="disabled","Invalid status.");await db().batch([db().prepare("UPDATE company_salesmen SET status=? WHERE id=?").bind(a.status,existing.id),db().prepare("DELETE FROM company_sales_sessions WHERE salesman_id=?").bind(existing.id),bump()]);return;}
 if(a.action==="resetEmployee"){const pw=typeof a.password==="string"?a.password:"";check(pw.length>=10&&pw.length<=128,"Password must contain 10–128 characters.");const salt=random();await db().batch([db().prepare("UPDATE company_salesmen SET salt=?,password_hash=? WHERE id=?").bind(salt,await passwordHash(pw,salt),existing.id),db().prepare("DELETE FROM company_sales_sessions WHERE salesman_id=?").bind(existing.id),bump()]);return;}
 throw Error("Invalid account action.");
}
async function storePhoto(data:unknown){if(data===undefined||data==="")return;check(typeof data==="string"&&data.length<=550000&&data.startsWith("data:image/jpeg;base64,"),"Take a JPEG image under 400 KB.");const bytes=Uint8Array.from(atob(data.slice(23)),c=>c.charCodeAt(0));check(bytes.length>4&&bytes.length<=400000&&bytes[0]===255&&bytes[1]===216&&bytes[2]===255,"Invalid JPEG photo.");check(env.BUCKET,"Photo storage is not available.");const key="company-sales/"+crypto.randomUUID()+".jpg";await env.BUCKET.put(key,bytes,{httpMetadata:{contentType:"image/jpeg"}});return key}
export async function companyPhoto(actor:Actor,key:string){if(!/^company-sales\/[0-9a-f-]{36}\.jpg$/.test(key))return null;const [r,old]=await Promise.all([records(),legacy()]);const allowed=companyView(r,old,actor).some(x=>x.kind==="retailer"?x.photo===key:x.kind==="duty"&&(x.startPhoto===key||x.endPhoto===key));return allowed?await env.BUCKET?.get(key):null}
export async function changeCompany(req:Request,actor:Actor,a:any){
 // New records and revision only; never write to existing factory or distributor tables.
 await db().prepare("INSERT OR IGNORE INTO company_sales_revision(id,revision) VALUES(1,0)").run();
 const photo=["start","end","retailer"].includes(a.action)&&actor.mode!=="distributor"?await storePhoto(a.photo):undefined;
 let saved=false;try{for(let i=0;i<4;i++){
  const rev=(await db().prepare("SELECT revision FROM company_sales_revision WHERE id=1").first<{revision:number}>())!.revision;
  const fresh=await getActor(req);check(fresh&&fresh.mode===actor.mode,"Session expired.");if(actor.mode==="employee")check(fresh.mode==="employee"&&fresh.employee.id===actor.employee.id,"Session expired.");
  const [before,dir,ps]=await Promise.all([records(),companyDirectory(),a.action==="order"?products():Promise.resolve([])]);
  const {old,allEmployees:all,ds}=dir;
  const after=applyCompany(before,old,fresh,a,all,ds,ps,photo),prior=new Map(before.map(x=>[x.id,JSON.stringify(x)])),changed=after.filter(x=>prior.get(x.id)!==JSON.stringify(x));
  // A booking acknowledgement is returned only for the committed order, including an idempotent replay.
  const order=a.action==="order"&&fresh.mode==="employee"?after.find((x):x is Order=>x.kind==="order"&&x.salesmanId===fresh.employee.id&&x.requestId===a.requestId):undefined;
  const receipt=order?{id:order.id,requestId:order.requestId,distributorId:order.distributorId,totalPaise:order.totalPaise,date:order.date}:undefined;
  if(!changed.length){return receipt}
  const guard="EXISTS (SELECT 1 FROM company_sales_revision WHERE id=1 AND revision=?)";
  const stmts=changed.map(x=>prior.has(x.id)?db().prepare("UPDATE company_sales_records SET payload=? WHERE id=? AND "+guard).bind(JSON.stringify(x),x.id,rev):db().prepare("INSERT INTO company_sales_records(id,kind,salesman_id,distributor_id,date,payload) SELECT ?,?,?,?,?,? WHERE "+guard).bind(x.id,x.kind,x.salesmanId||null,x.distributorId||null,x.date,JSON.stringify(x),rev));
  stmts.push(db().prepare("UPDATE company_sales_revision SET revision=revision+1 WHERE id=1 AND revision=?").bind(rev));
  const result=await db().batch(stmts);if(result.at(-1)?.meta.changes){saved=true;return receipt}
 }throw Error("Records changed. Refresh and retry.");}finally{if(photo&&!saved)await env.BUCKET?.delete(photo).catch(()=>{})}
}
