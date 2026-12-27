import {isOwner} from "../../../lib/state-server";
import {sameOrigin,limit} from "../../../lib/distributor-auth";
import {readPhotoForm} from "../../../lib/product-photo-validation";
import {savePhotoRecord} from "../../../lib/product-photo-server";
import {PHOTO_PREFIX,PHOTO_OWNER,PhotoError,putProductPhoto,photoErrorResponse} from "../../../lib/product-photo-storage";

export async function POST(req:Request){
 try{
  if(!sameOrigin(req))throw new PhotoError(403,"Invalid request origin.");
  if(!await isOwner(req))throw new PhotoError(403,"Admin login is required to upload product photos.");
  if(!await limit("product-photo-upload:"+(req.headers.get("cf-connecting-ip")||"admin"),40))throw new PhotoError(429,"Too many uploads. Please try again in 15 minutes.");
  const {bytes,format,name}=await readPhotoForm(req),id=crypto.randomUUID();
  const stored=await putProductPhoto(PHOTO_PREFIX+id+"."+format.ext,bytes,format.type);
  await savePhotoRecord({id,owner_id:PHOTO_OWNER,storage_path:stored.path,original_filename:name,content_type:format.type,size:stored.size,created_at:new Date().toISOString(),is_deleted:0});
  return Response.json({id,url:"/api/product-photos/"+id,size:stored.size,contentType:format.type},{headers:{"Cache-Control":"no-store"}});
 }catch(error){return photoErrorResponse(error)}
}