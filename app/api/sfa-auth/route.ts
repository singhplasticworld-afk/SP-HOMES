import {response} from "../../../lib/state-server";
import {sameOrigin,limit,normalizeUsername} from "../../../lib/distributor-auth";
import {salesman,salesmanLogin,salesmanSession,salesmanLogout,clearSalesmanCookie} from "../../../lib/sfa-server";
export async function GET(req:Request){try{return response({account:await salesman(req)})}catch{return response({error:"Unable to check salesman login."},503)}}
export async function POST(req:Request){
 if(!sameOrigin(req))return response({error:"Invalid request origin."},403);
 try{const a=await req.json() as any;
 if(a.action==="logout"){await salesmanLogout(req);return Response.json({ok:true},{headers:{"Cache-Control":"no-store","Set-Cookie":clearSalesmanCookie()}});}
 if(a.action!=="login")return response({error:"Invalid action."},400);
 const user=normalizeUsername(a.username),password=typeof a.password==="string"?a.password:"";
 if(user.length>40||password.length>128)return response({error:"Invalid login."},401);
 const ip=req.headers.get("cf-connecting-ip")||"unknown";
 if(!await limit("sfa-ip:"+ip,40)||!await limit("sfa-id:"+user,10))return response({error:"Too many attempts. Try again in 15 minutes."},429);
 const account=await salesmanLogin(user,password);if(!account)return response({error:"Invalid login or account disabled."},401);
 await salesmanLogout(req);return Response.json({account},{headers:{"Cache-Control":"no-store","Set-Cookie":await salesmanSession(account)}});
 }catch{return response({error:"Unable to sign in. Please retry."},503)}
}
