import {getState} from "../../../../lib/state-server";
import {getProductPhoto,PhotoError,photoErrorResponse} from "../../../../lib/product-photo-storage";
import {repairActor,mouldPhoto} from "../../../../lib/mould-repair-photo-server";
export async function GET(req:Request,{params}:{params:Promise<{id:string}>}){
 try{
  await repairActor(req);const {id}=await params,photo=await mouldPhoto(id);
  if(!photo)throw new PhotoError(404,"Mould photo not found.");
  const {state}=await getState();if(!state.mouldRepairs?.some(r=>r.mouldId===photo.mould_id&&r.photoIds.includes(id)))throw new PhotoError(404,"Mould photo not found.");
  const image=await getProductPhoto(photo.storage_path);
  return new Response(image.body,{headers:{"Content-Type":photo.content_type,"Content-Disposition":"inline","X-Content-Type-Options":"nosniff","Cache-Control":"private, no-store","Referrer-Policy":"no-referrer","Content-Security-Policy":"default-src 'none'; sandbox"}});
 }catch(e){return photoErrorResponse(e)}
}