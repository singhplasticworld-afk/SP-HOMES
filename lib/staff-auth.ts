import {env} from "cloudflare:workers";
import {passwordHash,normalizeUsername} from "./distributor-auth";
import {type Department,isDepartment} from "./staff-permissions";
export type Staff={role:Department;username:string;status:"active"|"disabled"};
type StaffRow=Staff&{salt:string;password_hash:string};
const db=()=>env.DB!;
const hex=(bytes:ArrayBuffer|Uint8Array)=>Array.from(new Uint8Array(bytes as ArrayBuffer),b=>b.toString(16).padStart(2,"0")).join("");
const random=()=>hex(crypto.getRandomValues(new Uint8Array(32)));
const sha=async(s:string)=>hex(await crypto.subtle.digest("SHA-256",new TextEncoder().encode(s)));
const eq=(a:string,b:string)=>{if(a.length!==b.length)return false;let d=0;for(let i=0;i<a.length;i++)d|=a.charCodeAt(i)^b.charCodeAt(i);return d===0};
const COOKIE="sp_staff";
const tokenFrom=(req:Request)=>{const token=req.headers.get("cookie")?.split(";").map(x=>x.trim()).find(x=>x.startsWith(COOKIE+"="))?.slice(COOKIE.length+1);return token&&/^[a-f0-9]{64}$/.test(token)?token:null};
const publicStaff=(a:Staff):Staff=>({role:a.role,username:a.username,status:a.status});
export async function getStaff(req:Request):Promise<Staff|null>{const token=tokenFrom(req);if(!token)return null;const a=await db().prepare("SELECT a.role,a.username,a.status FROM staff_sessions s JOIN staff_accounts a ON a.role=s.role WHERE s.token_hash=? AND s.expires_at>? AND a.status='active'").bind(await sha(token),Date.now()).first<Staff>();return a&&isDepartment(a.role)?publicStaff(a):null;}
export async function staffAccounts(){const x=await db().prepare("SELECT role,username,status FROM staff_accounts ORDER BY role").all<Staff>();return x.results.filter(a=>isDepartment(a.role)).map(publicStaff)}
export async function saveStaff(role:unknown,usernameRaw:unknown,password:unknown){
 if(!isDepartment(role))throw Error("Invalid department.");
 const username=normalizeUsername(usernameRaw);if(!/^[a-z0-9][a-z0-9_.-]{3,39}$/.test(username))throw Error("Login ID must use 4–40 letters, numbers, dots, dashes or underscores.");
 if(typeof password!=="string"||password.length<10||password.length>128)throw Error("Password must contain 10–128 characters.");
 const exists=await db().prepare("SELECT role FROM staff_accounts WHERE username=?").bind(username).first<{role:string}>();if(exists&&exists.role!==role)throw Error("Login ID already used by the other department.");
 const salt=random(),hash=await passwordHash(password,salt);
 await db().batch([db().prepare("INSERT INTO staff_accounts(role,username,salt,password_hash,status,updated_at) VALUES(?,?,?,?,?,?) ON CONFLICT(role) DO UPDATE SET username=excluded.username,salt=excluded.salt,password_hash=excluded.password_hash,status=excluded.status,updated_at=excluded.updated_at").bind(role,username,salt,hash,"active",Date.now()),db().prepare("DELETE FROM staff_sessions WHERE role=?").bind(role)]);
}
export async function disableStaff(role:unknown){if(!isDepartment(role))throw Error("Invalid department.");await db().batch([db().prepare("UPDATE staff_accounts SET status='disabled',updated_at=? WHERE role=?").bind(Date.now(),role),db().prepare("DELETE FROM staff_sessions WHERE role=?").bind(role)])}
export async function staffLogin(username:string,password:string):Promise<Staff|null>{
 if(username.length>40||password.length>128||!username||!password)return null;
 const a=await db().prepare("SELECT role,username,salt,password_hash,status FROM staff_accounts WHERE username=?").bind(username).first<StaffRow>();
 const digest=await passwordHash(password,a?.salt||"dummy-salt-staff-login");
 return a&&eq(digest,a.password_hash)&&a.status==="active"&&isDepartment(a.role)?publicStaff(a):null;
}
export async function staffLogout(req:Request){const token=tokenFrom(req);if(token)await db().prepare("DELETE FROM staff_sessions WHERE token_hash=?").bind(await sha(token)).run()}
export const clearStaffCookie=()=>COOKIE+"=; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=0";
export async function staffSession(a:Staff){
 const token=random(),now=Date.now(),seconds=12*3600;
 await db().batch([db().prepare("DELETE FROM staff_sessions WHERE expires_at<=?").bind(now),db().prepare("INSERT INTO staff_sessions(token_hash,role,expires_at) VALUES(?,?,?)").bind(await sha(token),a.role,now+seconds*1000)]);
 return COOKIE+"="+token+"; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age="+seconds;
}
