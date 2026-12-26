import {env} from "cloudflare:workers";
import {passwordHash} from "./distributor-auth";

export const ADMIN_USERNAME="sphomes_admin";
const COOKIE="sp_admin";
const TTL=12*3600;
type Credential={username:string;salt:string;password_hash:string;updated_at:number};
type HeadersLike=Pick<Headers,"get">;
const hex=(bytes:ArrayBuffer|Uint8Array)=>Array.from(new Uint8Array(bytes as ArrayBuffer),n=>n.toString(16).padStart(2,"0")).join("");
const random=()=>hex(crypto.getRandomValues(new Uint8Array(32)));
const sha=async(s:string)=>hex(await crypto.subtle.digest("SHA-256",new TextEncoder().encode(s)));
const equal=(a:string,b:string)=>{if(a.length!==b.length)return false;let d=0;for(let i=0;i<a.length;i++)d|=a.charCodeAt(i)^b.charCodeAt(i);return d===0;};
const db=()=>env.DB!;
export function chatOwner(headers:HeadersLike){
 const owner=env.OWNER_EMAIL?.trim().toLowerCase();
 return !!owner&&headers.get("oai-authenticated-user-email")?.trim().toLowerCase()===owner;
}
const tokenFrom=(headers:HeadersLike)=>{
 const t=headers.get("cookie")?.split(";").map(x=>x.trim()).find(x=>x.startsWith(COOKIE+"="))?.slice(COOKIE.length+1);
 return t&&/^[a-f0-9]{64}$/.test(t)?t:null;
};
export async function adminSessionActive(headers:HeadersLike){
 const token=tokenFrom(headers);if(!token)return false;
 try{return !!await db().prepare("SELECT s.token_hash FROM admin_sessions s JOIN admin_accounts a ON a.username=s.username WHERE s.token_hash=? AND s.expires_at>? AND s.username=?").bind(await sha(token),Date.now(),ADMIN_USERNAME).first()}
 catch{return false}
}
async function storedCredential(){return db().prepare("SELECT username,salt,password_hash,updated_at FROM admin_accounts WHERE username=?").bind(ADMIN_USERNAME).first<Credential>();}
function bootstrapCredential():Credential|null {
 const parts=env.ADMIN_INITIAL_PASSWORD_HASH?.split(":");
 if(!parts||parts.length!==2||!parts.every(p=>/^[a-f0-9]{64}$/.test(p)))return null;
 return {username:ADMIN_USERNAME,salt:parts[0],password_hash:parts[1],updated_at:0};
}
export async function loginAdmin(username:string,password:string){
 if(username!==ADMIN_USERNAME||password.length<12||password.length>128)return null;
 let stored=await storedCredential();
 const credential=stored||bootstrapCredential();
 const digest=await passwordHash(password,credential?.salt||"dummy-admin-salt");
 if(!credential||!equal(digest,credential.password_hash))return null;
 if(!stored){
  await db().prepare("INSERT OR IGNORE INTO admin_accounts(username,salt,password_hash,updated_at) VALUES(?,?,?,?)").bind(ADMIN_USERNAME,credential.salt,credential.password_hash,Date.now()).run();
  stored=await storedCredential();
 }
 // Reject a concurrent credential reset; do not mint a cookie from old hashes.
 if(!stored||stored.salt!==credential.salt||!equal(stored.password_hash,credential.password_hash))return null;
 return newAdminSession(stored);
}
async function newAdminSession(credential:Credential){
 const token=random(),now=Date.now();
 const out=await db().batch([
  db().prepare("DELETE FROM admin_sessions WHERE expires_at<=?").bind(now),
  db().prepare("INSERT INTO admin_sessions(token_hash,username,expires_at) SELECT ?,?,? WHERE EXISTS(SELECT 1 FROM admin_accounts WHERE username=? AND salt=? AND password_hash=?)").bind(await sha(token),ADMIN_USERNAME,now+TTL*1000,ADMIN_USERNAME,credential.salt,credential.password_hash),
 ]);
 if(!out[1].meta.changes)return null;
 return COOKIE+"="+token+"; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age="+TTL;
}
export async function logoutAdmin(headers:HeadersLike){const t=tokenFrom(headers);if(t)await db().prepare("DELETE FROM admin_sessions WHERE token_hash=?").bind(await sha(t)).run();}
export const clearAdminCookie=()=>COOKIE+"=; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=0";
export function strongAdminPassword(value:unknown):value is string {
 return typeof value==="string"&&value.length>=12&&value.length<=128&&/[A-Za-z]/.test(value)&&/[0-9]/.test(value)&&!/^(?:1234)+$/.test(value)&&!value.toLowerCase().includes(ADMIN_USERNAME);
}
export async function updateAdminPassword(headers:HeadersLike,current:unknown,newPassword:unknown){
 if(!strongAdminPassword(newPassword))throw Error("Choose a password of 12–128 characters with letters and numbers, different from your login ID.");
 const recovery=chatOwner(headers);
 const old=await storedCredential();
 if(!recovery){
  if(!await adminSessionActive(headers)||!old||typeof current!=="string"||current.length>128||!equal(await passwordHash(current,old.salt),old.password_hash))throw Error("Current password is incorrect or login has expired.");
 }
 const salt=random(),hash=await passwordHash(newPassword,salt),now=Date.now();
 if(recovery){
  await db().batch([db().prepare("INSERT INTO admin_accounts(username,salt,password_hash,updated_at) VALUES(?,?,?,?) ON CONFLICT(username) DO UPDATE SET salt=excluded.salt,password_hash=excluded.password_hash,updated_at=excluded.updated_at").bind(ADMIN_USERNAME,salt,hash,now),db().prepare("DELETE FROM admin_sessions WHERE username=?").bind(ADMIN_USERNAME)]);
 }else{
  // CAS: never reset from a stale session if another authorized request has rotated the password.
  const result=await db().batch([db().prepare("UPDATE admin_accounts SET salt=?,password_hash=?,updated_at=? WHERE username=? AND salt=? AND password_hash=?").bind(salt,hash,now,ADMIN_USERNAME,old!.salt,old!.password_hash),
   db().prepare("DELETE FROM admin_sessions WHERE username=? AND EXISTS(SELECT 1 FROM admin_accounts WHERE username=? AND salt=? AND password_hash=?)").bind(ADMIN_USERNAME,ADMIN_USERNAME,salt,hash)]);
  if(!result[0].meta.changes)throw Error("Password changed on another device. Sign in again.");
 }
 return newAdminSession({username:ADMIN_USERNAME,salt,password_hash:hash,updated_at:now});
}
