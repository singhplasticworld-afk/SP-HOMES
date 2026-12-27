import {provisionDistributor} from "../../../lib/distributor-provision";
import {response,isOwner} from "../../../lib/state-server";
import {distributor,register,login,logout,session,limit,normalizeUsername,sameOrigin,clearCookie} from "../../../lib/distributor-auth";
export async function GET(req:Request){try{await provisionDistributor().catch(e=>console.error("Distributor provisioning:",e instanceof Error?e.message:"failed"));return response({account:await distributor(req),owner:(await isOwner(req))})}catch{return response({error:"Unable to check login. Please retry."},503)}}
export async function POST(req:Request){
 if(!sameOrigin(req))return response({error:"Invalid request origin."},403);
 try{const a=await req.json() as Record<string,unknown>;
 if(a.action==="logout"){await logout(req);return Response.json({ok:true},{headers:{"Cache-Control":"no-store","Set-Cookie":clearCookie()}})}
 const ip=req.headers.get("cf-connecting-ip")||"unknown";
 if(a.action==="register"){if(!await limit("register:"+ip,8,60))return response({error:"Too many registrations. Try again later."},429);await register(a,"pending");return response({message:"Account created. SP HOMES must approve it before you can order."})}
 if(a.action!=="login")return response({error:"Invalid action."},400);
 const username=normalizeUsername(a.username),password=typeof a.password==="string"?a.password:"";
 if(!await limit("login-ip:"+ip,40)||!await limit("login-id:"+username,10))return response({error:"Too many attempts. Please try again after 15 minutes."},429);
 const account=await login(username,password);if(!account)return response({error:"Invalid login ID or password."},401);
 if(account.status!=="active")return response({error:account.status==="pending"?"Awaiting SP HOMES approval. Please contact your sales representative.":"Account disabled. Contact SP HOMES."},403);
 await logout(req);return Response.json({account},{headers:{"Cache-Control":"no-store","Set-Cookie":await session(account)}})
 }catch(e){return response({error:e instanceof Error&&/^(Login ID|Password|Enter valid)/.test(e.message)?e.message:"Unable to complete request. Please retry."},400)}
}
