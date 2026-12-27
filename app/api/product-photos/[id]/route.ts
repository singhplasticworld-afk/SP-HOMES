import {productPhotoAccess,photoRecord,photoIsAttached} from "../../../../lib/product-photo-server";
import {getProductPhoto,PhotoError,photoErrorResponse} from "../../../../lib/product-photo-storage";

export async function GET(req:Request,{params}:{params:Promise<{id:string}>}){
 try{
  const access=await productPhotoAccess(req);
  if(!access)throw new PhotoError(403,"Sign in to view product photos.");
  const {id}=await params,record=await photoRecord(id);
  if(!record||(access!=="admin"&&!await photoIsAttached(id)))throw new PhotoError(404,"Photo not found.");
  const etag='"'+record.id+'"';
  const headers={"Content-Type":record.content_type,"Content-Disposition":"inline","X-Content-Type-Options":"nosniff","Content-Security-Policy":"default-src 'none'; sandbox","Cache-Control":"private, max-age=300","Vary":"Cookie","ETag":etag};
  if(req.headers.get("if-none-match")===etag)return new Response(null,{status:304,headers});
  const image=await getProductPhoto(record.storage_path);
  return new Response(image.body,{headers});
 }catch(error){return photoErrorResponse(error)}
}