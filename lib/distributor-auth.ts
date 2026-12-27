import {env} from "cloudflare:workers";
export type Account={id:string,username:string,firm:string,contact:string,city:string,status:string};
type AccountRow=Account&{salt:string,password_hash:string};
const enc=new TextEncoder();
const hex=(bytes:ArrayBuffer|Uint8Array)=>Array.from(new Uint8Array(bytes as ArrayBuffer),b=>b.toString(16).padStart(2,"0")).join("");
const random=()=>hex(crypto.getRandomValues(new Uint8Array(32)));
const hash=async(s:string)=>hex(await crypto.subtle.digest("SHA-256",enc.encode(s)));
export const publicAccount=(a:Account):Account=>({id:a.id,username:a.username,firm:a.firm,contact:a.contact,city:a.city,status:a.status});
export async function passwordHash(password:string,salt:string){const key=await crypto.subtle.importKey("raw",enc.encode(password),"PBKDF2",false,["deriveBits"]);return hex(await crypto.subtle.deriveBits({name:"PBKDF2",hash:"SHA-256",salt:enc.encode(salt),iterations:100000},key,256))}
const equal=(a:string,b:string)=>{if(a.length!==b.length)return false;let diff=0;for(let i=0;i<a.length;i++)diff|=a.charCodeAt(i)^b.charCodeAt(i);return diff===0};
export function sameOrigin(req:Request){const origin=req.headers.get("origin");return !!origin&&origin===new URL(req.url).origin}
const db=()=>env.DB!;
const cookieName="sp_distributor";
export const clearCookie=()=>cookieName+"=; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=0";
const cookieToken=(req:Request)=>{const token=req.headers.get("cookie")?.split(";").map(x=>x.trim()).find(x=>x.startsWith(cookieName+"="))?.slice(cookieName.length+1);return token&&/^[0-9a-f]{64}$/.test(token)?token:null};
export async function distributor(req:Request):Promise<Account|null>{const token=cookieToken(req);if(!token)return null;const a=await db().prepare("SELECT d.id,d.username,d.firm,d.contact,d.city,d.status FROM distributor_sessions s JOIN distributors d ON d.id=s.distributor_id WHERE s.token_hash=? AND s.expires_at>? AND d.status='active'").bind(await hash(token),Date.now()).first<Account>();return a?publicAccount(a):null}
export async function logout(req:Request){const token=cookieToken(req);if(token)await db().prepare("DELETE FROM distributor_sessions WHERE token_hash=?").bind(await hash(token)).run()}
export async function session(a:Account){const token=random(),now=Date.now(),days=7;await db().prepare("DELETE FROM distributor_sessions WHERE expires_at<?").bind(now).run();await db().prepare("INSERT INTO distributor_sessions(token_hash,distributor_id,expires_at) VALUES(?,?,?)").bind(await hash(token),a.id,now+days*86400000).run();return cookieName+"="+token+"; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age="+days*86400}
export async function limit(key:string,max:number,minutes=15){const window=Math.floor(Date.now()/(minutes*60000));const row=await db().prepare("INSERT INTO distributor_limits(key,window,attempts) VALUES(?,?,1) ON CONFLICT(key) DO UPDATE SET attempts=CASE WHEN window=excluded.window THEN attempts+1 ELSE 1 END,window=excluded.window RETURNING attempts").bind(await hash(key),window).first<{attempts:number}>();return !!row&&row.attempts<=max}
export function normalizeUsername(v:unknown){return typeof v==="string"?v.trim().toLowerCase():""}
export async function register(data:Record<string,unknown>,status:"pending"|"active"){
 const username=normalizeUsername(data.username),password=typeof data.password==="string"?data.password:"";
 const field=(key:string,max:number)=>{const v=typeof data[key]==="string"?(data[key] as string).trim():"";if(!v||v.length>max)throw Error("Enter valid "+key+".");return v};
 if(!/^[a-z0-9][a-z0-9_.-]{3,39}$/.test(username))throw Error("Login ID: 4–40 letters, digits, dot, dash or underscore.");
 if(password.length<10||password.length>128)throw Error("Password must contain 10–128 characters.");
 const a:Account={id:crypto.randomUUID(),username,firm:field("firm",150),contact:field("contact",50),city:field("city",150),status};
 const salt=random(),digest=await passwordHash(password,salt);
 const result=await db().prepare("INSERT OR IGNORE INTO distributors(id,username,firm,contact,city,salt,password_hash,status,created_at) VALUES(?,?,?,?,?,?,?,?,?)").bind(a.id,username,a.firm,a.contact,a.city,salt,digest,status,Date.now()).run();
 if(!result.meta.changes)throw Error("Login ID unavailable. Choose another ID.");
 return a;
}
export async function login(username:string,password:string){if(password.length>128||username.length>40)return null;const a=await db().prepare("SELECT * FROM distributors WHERE username=?").bind(username).first<AccountRow>();const digest=await passwordHash(password,a?.salt||"dummy-salt-for-invalid-login");return a&&equal(digest,a.password_hash)?publicAccount(a):null}
export async function accounts(){const a=await db().prepare("SELECT id,username,firm,contact,city,status FROM distributors ORDER BY created_at DESC").all<Account>();return a.results.map(publicAccount)}
export async function changeStatus(id:string,status:string){if(!["active","pending","disabled"].includes(status))throw Error("Invalid status.");await db().batch([db().prepare("UPDATE distributors SET status=? WHERE id=?").bind(status,id),db().prepare("DELETE FROM distributor_sessions WHERE distributor_id=?").bind(id)])}
export async function resetPassword(id:string,password:string){if(password.length<10||password.length>128)throw Error("Password must contain 10–128 characters.");const salt=random(),digest=await passwordHash(password,salt);await db().batch([db().prepare("UPDATE distributors SET salt=?,password_hash=? WHERE id=?").bind(salt,digest,id),db().prepare("DELETE FROM distributor_sessions WHERE distributor_id=?").bind(id)])}

// Selection is read-only. Only explicitly linked Tally ledgers supply billing details.
export type ActiveDistributor=Pick<Account,"id"|"firm"|"city">&{address:string;gstin:string};
type OrderAccount=ActiveDistributor&{contact:string};
type OrderAccountRow=Pick<Account,"id"|"firm"|"city"|"contact">&{debtor_payload:string|null};
const billingSelect="SELECT d.id,d.firm,d.contact,d.city,m.payload AS debtor_payload FROM distributors d LEFT JOIN tally_debtor_links l ON l.distributor_id=d.id LEFT JOIN tally_debtor_master m ON m.id=l.debtor_id WHERE d.status='active'";
function orderAccount(row:OrderAccountRow):OrderAccount{
 const {id,firm,city,contact,debtor_payload}=row;
 let address="",gstin="";
 if(debtor_payload){
  const debtor=JSON.parse(debtor_payload);
  const part=(key:string)=>typeof debtor?.[key]==="string"?debtor[key].trim():"";
  // The ledger is the source of the full billing address; keep the legacy account city intact.
  if(part("address")){
   const parts=[part("address")];
   for(const detail of [part("city")||city,part("pin")])if(detail&&!parts.join(" ").toLowerCase().includes(detail.toLowerCase()))parts.push(detail);
   address=parts.join("\n");
  }
  gstin=part("gstin");
 }
 return {id,firm,city,contact,address,gstin};
}
export const publicOrderAccount=({id,firm,city,address,gstin}:OrderAccount):ActiveDistributor=>({id,firm,city,address,gstin});
export async function activeAccounts(){
 const result=await db().prepare(billingSelect+" ORDER BY d.firm COLLATE NOCASE,d.city COLLATE NOCASE,d.id").all<OrderAccountRow>();
 return result.results.map(row=>publicOrderAccount(orderAccount(row)));
}
export async function activeAccount(id:string){
 const row=await db().prepare(billingSelect+" AND d.id=?").bind(id).first<OrderAccountRow>();
 return row?orderAccount(row):null;
}
