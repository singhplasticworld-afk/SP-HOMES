import {mobileActor,type MobileRealm} from "./mobile-session";

// Mobile authentication uses an explicit bearer token, never browser cookies or implicit Origin.
export const mobileOptions=()=>new Response(null,{status:204,headers:{"Access-Control-Allow-Origin":"*","Access-Control-Allow-Headers":"Authorization, Content-Type, X-SP-Mobile-Realm","Access-Control-Allow-Methods":"GET, POST, OPTIONS","Access-Control-Max-Age":"600","Vary":"Origin"}});
export function mobileResponse(res:Response){
 const h=new Headers(res.headers);
 h.delete("Set-Cookie");h.set("Access-Control-Allow-Origin","*");h.set("Cache-Control","private, no-store");h.set("X-Content-Type-Options","nosniff");
 h.set("Vary","Authorization, X-SP-Mobile-Realm, Origin");
 return new Response(res.body,{status:res.status,headers:h});
}
export const mobileError=(message:string,status=403)=>mobileResponse(Response.json({error:message},{status}));
export async function mobileForward(req:Request,allowed:MobileRealm[],handler:(req:Request)=>Promise<Response>,maxBody=600000){
 try{
  const actor=await mobileActor(req);
  if(!actor)return mobileError("Mobile login required.",401);
  if(!allowed.includes(actor.realm))return mobileError("This account cannot open this page.",403);
  if(req.method!=="GET"&&Number(req.headers.get("content-length"))>maxBody)return mobileError("Upload is too large.",413);
  // Only trusted server-created headers reach the existing permission checks.
  const body=req.method==="GET"?undefined:await req.arrayBuffer();
  if(body&&body.byteLength>maxBody)return mobileError("Upload is too large.",413);
  const web=new Request(req.url,{method:req.method,headers:actor.web.headers,...(body?{body}:{} )});
  return mobileResponse(await handler(web));
 }catch{return mobileError("Unable to load this page. Please retry.",503)}
}