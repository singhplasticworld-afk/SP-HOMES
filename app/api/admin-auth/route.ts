import {response} from "../../../lib/state-server";
import {sameOrigin,limit,normalizeUsername} from "../../../lib/distributor-auth";
import {ADMIN_USERNAME,adminSessionActive,chatOwner,loginAdmin,logoutAdmin,clearAdminCookie,updateAdminPassword} from "../../../lib/admin-auth";

export async function GET(req:Request){
 return response({authenticated:chatOwner(req.headers)||await adminSessionActive(req.headers),recovery:chatOwner(req.headers)});
}
export async function POST(req:Request){
 if(!sameOrigin(req))return response({error:"Invalid request origin."},403);
 try{
  const a=await req.json() as Record<string,unknown>;
  if(a.action==="logout"){
   await logoutAdmin(req.headers);
   return Response.json({ok:true},{headers:{"Cache-Control":"no-store","Set-Cookie":clearAdminCookie()}});
  }
  const ip=req.headers.get("cf-connecting-ip")||"unknown";
  if(a.action==="change"){
   if(!chatOwner(req.headers)&&!await adminSessionActive(req.headers))return response({error:"Admin login required."},403);
   if(!await limit("admin-change:"+ip,8))return response({error:"Too many attempts. Try again after 15 minutes."},429);
   const cookie=await updateAdminPassword(req.headers,a.currentPassword,a.password);
   if(!cookie)return response({error:"Password changed on another device. Sign in again."},409);
   return Response.json({ok:true},{headers:{"Cache-Control":"no-store","Set-Cookie":cookie}});
  }
  if(a.action!=="login")return response({error:"Invalid action."},400);
  const username=normalizeUsername(a.username),password=typeof a.password==="string"?a.password:"";
  if(username.length>40||password.length>128)return response({error:"Invalid login ID or password."},401);
  if(!await limit("admin-login-ip:"+ip,10)||!await limit("admin-login-account:"+ADMIN_USERNAME,20))return response({error:"Too many attempts. Try again after 15 minutes."},429);
  const cookie=await loginAdmin(username,password);
  if(!cookie)return response({error:"Invalid login ID or password."},401);
  await logoutAdmin(req.headers);
  return Response.json({ok:true},{headers:{"Cache-Control":"no-store","Set-Cookie":cookie}});
 }catch(e){
  const msg=e instanceof Error?e.message:"";
  return response({error:/^(Choose a password|Current password|Password changed)/.test(msg)?msg:"Unable to complete Admin login. Please retry."},400);
 }
}
