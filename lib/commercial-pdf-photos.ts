import {env} from "cloudflare:workers";
import type {State} from "./operations";
import type {CommercialDocument} from "./commercial-documents";
import {productPhoto} from "./product-photo-source";
import {photoRecord} from "./product-photo-server";
import {getProductPhoto} from "./product-photo-storage";

export async function commercialPhotos(state:State,d:CommercialDocument,req:Request){
 if(!d.v2)return {};
 const images:Record<string,Uint8Array>={};
 await Promise.all([...new Set(d.lines.map(l=>l.code))].slice(0,100).map(async code=>{
  const product=state.products.find(p=>p.code===code);if(!product)return;
  const saved=d.lines.find(l=>l.code===code),photoId=saved?.photoId!==undefined?saved.photoId:product.photoId;
  try{
   let response:Response|undefined;
   if(photoId){const record=await photoRecord(photoId);if(!record||!/^image\/(png|jpe?g)$/.test(record.content_type)||record.size>1_000_000)return;response=await getProductPhoto(record.storage_path);}
   else if(photoId!==null){const path=productPhoto({code,photoId}).photo;if(!path||!/^\/products\/[\w.-]+\.(png|jpe?g)$/.test(path))return;
    const url=new URL(path,req.url),assets=(env as unknown as {ASSETS?:{fetch(request:Request):Promise<Response>}}).ASSETS;
    response=assets?await assets.fetch(new Request(url)):await fetch(url,{signal:AbortSignal.timeout(2500)});
   }
   if(response?.ok&&Number(response.headers.get("content-length")||0)<1_000_001){const b=new Uint8Array(await response.arrayBuffer());if(b.length<=1_000_000)images[code]=b;}
  }catch{/* A missing image never changes saved commercial amounts. */}
 }));return images;
}