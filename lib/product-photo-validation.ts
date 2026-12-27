import {PhotoError} from "./product-photo-storage";
import {photoImageFormat} from "./photo-image";
export const MAX_PHOTO_BYTES=5*1024*1024;
export async function readPhotoForm(req:Request){
 if(!req.headers.get("content-type")?.toLowerCase().startsWith("multipart/form-data"))throw new PhotoError(400,"Choose a photo file to upload.");
 const max=MAX_PHOTO_BYTES+65536;
 if(Number(req.headers.get("content-length"))>max)throw new PhotoError(413,"Photo must be 5 MB or smaller after resizing.");
 const reader=req.body?.getReader();if(!reader)throw new PhotoError(400,"Choose a photo file to upload.");
 const chunks:Uint8Array[]=[];let size=0;
 try{while(true){const {value,done}=await reader.read();if(done)break;size+=value.length;if(size>max){await reader.cancel();throw new PhotoError(413,"Photo must be 5 MB or smaller after resizing.");}chunks.push(value);}}finally{reader.releaseLock()}
 const body=new Uint8Array(size);let offset=0;for(const chunk of chunks){body.set(chunk,offset);offset+=chunk.length;}
 let form:FormData;
 try{form=await new Request(req.url,{method:"POST",headers:req.headers,body}).formData();}catch{throw new PhotoError(400,"Unable to read the photo. Please choose it again.");}
 const file=form.get("file");
 if(!file||typeof file==="string"||form.getAll("file").length!==1)throw new PhotoError(400,"Choose one main product photo.");
 if(!file.size||file.size>MAX_PHOTO_BYTES)throw new PhotoError(413,"Photo must be non-empty and 5 MB or smaller.");
 const bytes=new Uint8Array(await file.arrayBuffer());
 const format=photoImageFormat(bytes);
 if(!format||file.type!==format.type)throw new PhotoError(415,"Choose a valid JPG, PNG or WebP photo. Other files are not supported.");
 return {bytes,format,name:file.name.slice(0,200)};
}