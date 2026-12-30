import {mobileActor,mobileLogin,mobileLogout} from "../../../../lib/mobile-session";
import {mobileError,mobileOptions,mobileResponse} from "../../../../lib/mobile-api";

export const OPTIONS=mobileOptions;
export async function GET(req:Request){try{const actor=await mobileActor(req);return actor?mobileResponse(Response.json({realm:actor.realm,account:actor.account})):mobileError("Session expired. Sign in again.",401)}catch{return mobileError("Unable to check login.",503)}}
export async function POST(req:Request){
 try{
  const body=await req.text();if(body.length>2048)return mobileError("Invalid request.",413);
  let data:Record<string,unknown>;
  try{const parsed=JSON.parse(body) as unknown;if(!parsed||typeof parsed!=="object"||Array.isArray(parsed))return mobileError("Invalid request.",400);data=parsed as Record<string,unknown>}
  catch{return mobileError("Invalid request.",400)}
  if(data.action==="logout"){const actor=await mobileActor(req);if(actor)await mobileLogout(actor);return mobileResponse(Response.json({ok:true}))}
  if(data.action!=="login")return mobileError("Invalid action.",400);
  const result=await mobileLogin(req,data);
  return result?mobileResponse(Response.json(result)):mobileError("Invalid login or account disabled.",401);
 }catch(e){return mobileError(e instanceof Error&&e.message.startsWith("Too many attempts")?e.message:"Unable to sign in. Please retry.",e instanceof Error&&e.message.startsWith("Too many attempts")?429:503)}
}