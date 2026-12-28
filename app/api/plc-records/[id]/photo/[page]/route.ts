import {getProductPhoto,PhotoError,photoErrorResponse} from "../../../../../../lib/product-photo-storage";
import {plcActor,plcKind,plcPages,plcRecord} from "../../../../../../lib/plc-photo-records";

export async function GET(req:Request,{params}:{params:Promise<{id:string;page:string}>}){
 try{
  const actor=await plcActor(req);
  const {id,page}=await params,row=await plcRecord(id),index=Number(page);
  if(row&&plcKind(row)==="standard"&&actor.role!=="Admin")throw new PhotoError(403,"Only Admin can open Process Standards.");
  if(!row||!/^\d+$/.test(page)||!Number.isSafeInteger(index)||index<0||index>=plcPages(row).length)throw new PhotoError(404,"PLC photo not found.");
  const file=plcPages(row)[index],image=await getProductPhoto(file.path);
  return new Response(image.body,{headers:{"Content-Type":file.contentType,"Content-Disposition":"inline","X-Content-Type-Options":"nosniff","Cache-Control":"private, no-store","Referrer-Policy":"no-referrer","Content-Security-Policy":"default-src 'none'; sandbox"}});
 }catch(e){return photoErrorResponse(e)}
}