import {sameOrigin,limit} from "../../../lib/distributor-auth";
import {getState,saveState} from "../../../lib/state-server";
import {activeRepair} from "../../../lib/mould-repairs";
import {readPhotoForm} from "../../../lib/product-photo-validation";
import {PhotoError,MOULD_REPAIR_PREFIX,PHOTO_OWNER,putMouldRepairPhoto,photoErrorResponse} from "../../../lib/product-photo-storage";
import {repairActor,saveMouldPhoto} from "../../../lib/mould-repair-photo-server";
export async function POST(req:Request){
 try{
  if(!sameOrigin(req))throw new PhotoError(403,"Invalid request origin.");
  const actor=await repairActor(req),mouldId=new URL(req.url).searchParams.get("mouldId")||"";
  const {state}=await getState();if(!state.manufacturing?.moulds.some(m=>m.id===mouldId))throw new PhotoError(400,"Select an existing mould.");
  const repair=activeRepair(state,mouldId);if(!repair)throw new PhotoError(409,"Report the mould problem before adding photos.");
  if(repair.photoIds.length>=3)throw new PhotoError(400,"This repair already has three photos.");
  if(!await limit("mould-photo:"+(req.headers.get("cf-connecting-ip")||actor.name),30))throw new PhotoError(429,"Too many photo uploads. Try again later.");
  const {bytes,format}=await readPhotoForm(req),id=crypto.randomUUID();
  const beforePut=await getState(),stillActive=activeRepair(beforePut.state,mouldId);
  if(!stillActive||stillActive.id!==repair.id||stillActive.photoIds.length>=3)throw new PhotoError(409,"Repair changed while preparing the photo. Refresh and retry.");
  const stored=await putMouldRepairPhoto(`${MOULD_REPAIR_PREFIX}${id}.${format.ext}`,bytes,format.type);
  try{await saveMouldPhoto({id,owner_id:PHOTO_OWNER,mould_id:mouldId,storage_path:stored.path,content_type:format.type,size:stored.size,uploaded_at:new Date().toISOString(),uploaded_by:actor.name})}
  catch(e){console.error("mould-photo-unlinked",{id,path:stored.path,mouldId,reason:"metadata write failed"});throw e}
  let attached=false;
  for(let attempt=0;attempt<5;attempt++){
   const {state:latest,revision}=await getState(),current=activeRepair(latest,mouldId);
   if(!current||current.id!==repair.id||current.photoIds.length>=3)break;
   current.photoIds.push(id);if(await saveState(latest,revision)){attached=true;break}
  }
  if(!attached){console.error("mould-photo-unlinked",{id,path:stored.path,mouldId,reason:"repair attachment failed"});throw new PhotoError(409,"Repair changed while adding the photo. Refresh and retry.")}
  return Response.json({id,url:`/api/mould-repair-photos/${id}`},{headers:{"Cache-Control":"no-store"}});
 }catch(e){return photoErrorResponse(e)}
}