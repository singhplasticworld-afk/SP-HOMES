// Server-only managed storage adapter. Never import from a client component.
import {env} from "cloudflare:workers";
export const PHOTO_OWNER="sp-homes-factory";
export const PHOTO_PREFIX="sp-homes-operations/product-photos/"+PHOTO_OWNER+"/";
export const PLC_PREFIX="sp-homes-operations/plc-records/"+PHOTO_OWNER+"/";
export const MOULD_REPAIR_PREFIX="sp-homes-operations/mould-repairs/"+PHOTO_OWNER+"/";
export class PhotoError extends Error{constructor(public status:number,message:string){super(message)}}
const config=(name:string)=>(env as unknown as Record<string,string|undefined>)[name]||process.env[name];
function storage(){
 const key=config("EMERGENT_STORAGE_KEY");
 if(!key)throw new PhotoError(503,"Photo storage is not ready yet. Please try again shortly.");
 const base=(config("INTEGRATION_PROXY_URL")||"").trim()||"https://integrations.emergentagent.com";
 return {key,url:base.replace(/\/$/,"")+"/objstore/api/v1/storage/objects/"};
}
const messages:Record<number,string>={402:"Photo storage is paused. Please contact the app owner.",403:"Photo storage access is unavailable. Please contact the app owner.",404:"This photo is no longer available.",439:"Photo storage is full. Existing photos can still be viewed.",503:"Photo storage is temporarily unavailable. Please try again shortly."};
async function check(response:Response){
 if(!response.ok)throw new PhotoError(messages[response.status]?response.status:502,messages[response.status]||"Unable to reach photo storage. Please try again.");
 return response;
}
export async function putProductPhoto(path:string,data:Uint8Array,contentType:string){
 const {key,url}=storage();
 const response=await check(await fetch(url+path,{method:"PUT",body:data as BodyInit,headers:{"X-Storage-Key":key,"Content-Type":contentType},signal:AbortSignal.timeout(55000)}));
 const result=await response.json() as {path:string;size:number;etag?:string};
 if(typeof result.path!=="string"||!result.path.startsWith(PHOTO_PREFIX)||result.size!==data.byteLength)throw new PhotoError(502,"Photo storage returned an invalid response. Please try again.");
 return result;
}
export async function putPLCPhoto(path:string,data:Uint8Array,contentType:string){
 if(!path.startsWith(PLC_PREFIX))throw new PhotoError(400,"Invalid PLC photo path.");
 const {key,url}=storage();
 const response=await check(await fetch(url+path,{method:"PUT",body:data as BodyInit,headers:{"X-Storage-Key":key,"Content-Type":contentType},signal:AbortSignal.timeout(55000)}));
 const result=await response.json() as {path:string;size:number};
 if(result.path!==path||result.size!==data.byteLength)throw new PhotoError(502,"PLC photo storage returned an invalid response.");
 return result;
}
export async function putMouldRepairPhoto(path:string,data:Uint8Array,contentType:string){
 if(!path.startsWith(MOULD_REPAIR_PREFIX))throw new PhotoError(400,"Invalid mould photo path.");
 const {key,url}=storage();
 const response=await check(await fetch(url+path,{method:"PUT",body:data as BodyInit,headers:{"X-Storage-Key":key,"Content-Type":contentType},signal:AbortSignal.timeout(55000)}));
 const result=await response.json() as {path:string;size:number};
 if(result.path!==path||result.size!==data.byteLength)throw new PhotoError(502,"Mould photo storage returned an invalid response.");
 return result;
}
export async function getProductPhoto(path:string){
 const {key,url}=storage();
 return check(await fetch(url+path,{headers:{"X-Storage-Key":key},signal:AbortSignal.timeout(55000)}));
}
export function photoErrorResponse(error:unknown){
 const status=error instanceof PhotoError?error.status:502;
 return Response.json({error:error instanceof PhotoError?error.message:"Unable to process the photo. Please try again."},{status,headers:{"Cache-Control":"no-store"}});
}