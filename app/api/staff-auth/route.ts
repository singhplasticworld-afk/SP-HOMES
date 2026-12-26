import {response} from "../../../lib/state-server";
import {getStaff,staffLogin,staffLogout,staffSession,clearStaffCookie} from "../../../lib/staff-auth";
import {sameOrigin,limit,normalizeUsername} from "../../../lib/distributor-auth";
export async function GET(req:Request){try{return response({account:await getStaff(req)})}catch{return response({error:"Unable to check staff login."},503)}}
export async function POST(req:Request){
 if(!sameOrigin(req))return response({error:"Invalid request origin."},403);
 try{const a=await req.json() as Record<string,unknown>;
 if(a.action==="logout"){await staffLogout(req);return Response.json({ok:true},{headers:{"Cache-Control":"no-store","Set-Cookie":clearStaffCookie()}})}
 if(a.action!=="login")return response({error:"Invalid action."},400);
 const username=normalizeUsername(a.username),password=typeof a.password==="string"?a.password:"",ip=req.headers.get("cf-connecting-ip")||"unknown";
 if(username.length>40||password.length>128)return response({error:"Invalid login ID or password."},401);
 if(!await limit("staff-login-ip:"+ip,40)||!await limit("staff-login-id:"+username,10))return response({error:"Too many attempts. Try again after 15 minutes."},429);
 const account=await staffLogin(username,password);if(!account)return response({error:"Invalid login ID or password, or department account disabled."},401);
 await staffLogout(req);return Response.json({account},{headers:{"Cache-Control":"no-store","Set-Cookie":await staffSession(account)}})
 }catch{return response({error:"Unable to sign in. Please retry."},503)}
}
