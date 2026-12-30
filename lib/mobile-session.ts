import {adminSessionActive,ADMIN_USERNAME,loginAdmin,logoutAdmin} from "./admin-auth";
import {distributor,login,logout,session,limit,normalizeUsername} from "./distributor-auth";
import {getStaff,staffLogin,staffLogout,staffSession} from "./staff-auth";
import {salesman,salesmanLogin,salesmanLogout,salesmanSession} from "./sfa-server";
import {companyEmployee,loginCompany,logoutCompany} from "./company-sales-server";

export type MobileRealm="admin"|"staff"|"distributor"|"salesman"|"company-sales";
const cookieNames:Record<MobileRealm,string>={admin:"sp_admin",staff:"sp_staff",distributor:"sp_distributor",salesman:"sp_salesman","company-sales":"sp_company_sales"};
const validRealm=(x:unknown):x is MobileRealm=>typeof x==="string"&&Object.hasOwn(cookieNames,x);
const tokenFromCookie=(cookie:string,realm:MobileRealm)=>{
 const match=new RegExp(`^${cookieNames[realm]}=([a-f0-9]{64});`).exec(cookie);
 if(!match)throw Error("Could not create a secure mobile session.");
 return match[1];
};
export function mobileRequest(req:Request,realm:MobileRealm,token:string){
 const headers=new Headers({cookie:`${cookieNames[realm]}=${token}`,origin:new URL(req.url).origin});
 const contentType=req.headers.get("content-type");if(contentType)headers.set("content-type",contentType);
 if(realm==="staff")headers.set("x-sp-portal","staff");
 if(realm==="salesman")headers.set("x-sp-sfa","salesman");
 if(realm==="company-sales")headers.set("x-sp-company-sales","employee");
 // Authentication must never lock the original upload/JSON request body.
 return new Request(req.url,{method:"GET",headers});
}
export async function mobileActor(req:Request){
 const realm=req.headers.get("x-sp-mobile-realm"),authorization=req.headers.get("authorization")||"";
 const match=/^Bearer ([a-f0-9]{64})$/.exec(authorization);
 if(!validRealm(realm)||!match)return null;
 const web=mobileRequest(req,realm,match[1]);
 const account=realm==="admin"?await adminSessionActive(web.headers)?{username:ADMIN_USERNAME}:null:
  realm==="staff"?await getStaff(web):realm==="distributor"?await distributor(web):
  realm==="salesman"?await salesman(web):await companyEmployee(web);
 return account?{realm,account,web}:null;
}
export async function mobileLogin(req:Request,raw:Record<string,unknown>){
 const realm=raw.realm,username=normalizeUsername(raw.username),password=typeof raw.password==="string"?raw.password:"";
 if(!validRealm(realm)||!username||username.length>40||!password||password.length>128)return null;
 const ip=req.headers.get("cf-connecting-ip")||"unknown";
 // Company sales already applies the same shared, persistent login limiter.
 if(realm!=="company-sales"&&(!await limit("mobile-login-ip:"+ip,40)||!await limit("mobile-login-id:"+realm+":"+username,10)))throw Error("Too many attempts. Try again after 15 minutes.");
 let cookie:string|null=null,account:unknown=null;
 if(realm==="admin"){cookie=await loginAdmin(username,password);if(cookie)account={username:ADMIN_USERNAME}}
 if(realm==="staff"){const a=await staffLogin(username,password);if(a){account=a;cookie=await staffSession(a)}}
 if(realm==="distributor"){const a=await login(username,password);if(a?.status==="active"){account=a;cookie=await session(a)}}
 if(realm==="salesman"){const a=await salesmanLogin(username,password);if(a){account=a;cookie=await salesmanSession(a)}}
 if(realm==="company-sales"){const result=await loginCompany(req,raw);if(result){account=result.account;cookie=result.cookie}}
 return cookie?{realm,account,token:tokenFromCookie(cookie,realm)}:null;
}
export async function mobileLogout(actor:NonNullable<Awaited<ReturnType<typeof mobileActor>>>) {
 const {realm,web}=actor;
 if(realm==="admin")await logoutAdmin(web.headers);
 if(realm==="staff")await staffLogout(web);
 if(realm==="distributor")await logout(web);
 if(realm==="salesman")await salesmanLogout(web);
 if(realm==="company-sales")await logoutCompany(web);
}