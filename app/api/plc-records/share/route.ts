import {sameOrigin} from "../../../../lib/distributor-auth";
import {PhotoError,photoErrorResponse} from "../../../../lib/product-photo-storage";
import {plcActor,plcKind,plcRecord,createPLCShare,revokePLCShare} from "../../../../lib/plc-photo-records";

async function authorizedId(req:Request){
 if(!sameOrigin(req))throw new PhotoError(403,"Invalid request origin.");
 const actor=await plcActor(req);
 if(Number(req.headers.get("content-length"))>2048)throw new PhotoError(413,"Request too large.");
 let body:{id?:unknown};
 try{body=await req.json() as {id?:unknown}}catch{throw new PhotoError(400,"Enter a valid share request.")}
 if(!body||typeof body!=="object"||Array.isArray(body)||typeof body.id!=="string")throw new PhotoError(400,"Enter a valid PLC photo record ID.");
 const record=await plcRecord(body.id);
 if(record&&plcKind(record)==="standard"&&actor.role!=="Admin")throw new PhotoError(403,"Only Admin can share Process Standards.");
 return body.id;
}
export async function POST(req:Request){
 try{
  const id=await authorizedId(req),{token,expiresAt}=await createPLCShare(String(id||""));
  return Response.json({url:new URL("/api/plc-share/"+token,req.url).toString(),expiresAt},{headers:{"Cache-Control":"no-store"}});
 }catch(e){return photoErrorResponse(e)}
}
export async function DELETE(req:Request){
 try{await revokePLCShare(String(await authorizedId(req)||""));return Response.json({revoked:true},{headers:{"Cache-Control":"no-store"}})}catch(e){return photoErrorResponse(e)}
}