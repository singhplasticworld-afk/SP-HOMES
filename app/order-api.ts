"use client";

export type OrderFailure="network"|"response"|"session"|"stale-price"|"conflict"|"validation"|"server";
export class OrderApiError extends Error{
 constructor(message:string,public readonly kind:OrderFailure,public readonly status=0){super(message);this.name="OrderApiError"}
}
const object=(value:unknown):value is Record<string,unknown>=>!!value&&typeof value==="object"&&!Array.isArray(value);
const unavailable="The order service is temporarily unavailable. Your items are still here; please try again.";
const pathOnly=(path:string)=>path.split("?")[0];
export function newOrderRequestId(){
 if(typeof crypto==="undefined")throw new OrderApiError("This browser cannot securely prepare an order. Please use a current browser.","response");
 if(typeof crypto.randomUUID==="function")return crypto.randomUUID();
 if(typeof crypto.getRandomValues!=="function")throw new OrderApiError("This browser cannot securely prepare an order. Please use a current browser.","response");
 const bytes=crypto.getRandomValues(new Uint8Array(16));bytes[6]=(bytes[6]&15)|64;bytes[8]=(bytes[8]&63)|128;
 const hex=Array.from(bytes,x=>x.toString(16).padStart(2,"0")).join("");
 return `${hex.slice(0,8)}-${hex.slice(8,12)}-${hex.slice(12,16)}-${hex.slice(16,20)}-${hex.slice(20)}`;
}

export async function orderApi<T extends Record<string,unknown>>(path:string,options:RequestInit={}):Promise<T>{
 const controller=new AbortController(),timer=options.signal?undefined:setTimeout(()=>controller.abort(),30000);
 try{
 let result:Response;
 try{result=await fetch(path,{credentials:"same-origin",cache:"no-store",signal:controller.signal,...options})}
 catch(error){console.error("[primary-order] network request failed",{path:pathOnly(path),method:options.method||"GET",error});throw new OrderApiError("Could not connect to the order service. Your items are still here; please try again.","network")}
 const contentType=result.headers.get("content-type")||"";
 if(!/\b(?:application\/json|[\w.-]+\/[\w.+-]+\+json)\b/i.test(contentType)){
  console.error("[primary-order] unexpected response format",{path:pathOnly(path),status:result.status,contentType});
  throw new OrderApiError(result.status===401||result.status===403?"Please sign in again, then check My Orders before resubmitting.":unavailable,result.status===401||result.status===403?"session":"response",result.status);
 }
 let body:unknown;
 try{body=await result.json()}catch(error){console.error("[primary-order] invalid JSON response",{path:pathOnly(path),status:result.status,error});throw new OrderApiError(unavailable,"response",result.status)}
 if(!object(body)){console.error("[primary-order] unexpected JSON shape",{path:pathOnly(path),status:result.status});throw new OrderApiError(unavailable,"response",result.status)}
 if(!result.ok){
  const message=typeof body.error==="string"&&body.error.length<200?body.error:"";
  if(result.status===401||result.status===403)throw new OrderApiError("Please sign in again, then check My Orders before resubmitting.","session",result.status);
  if(result.status===429||result.status>=500)throw new OrderApiError(unavailable,"server",result.status);
  if(body.code==="STALE_PRICING"||/pricing changed|rate or packing changed|master changed|refresh.*(price|rate)/i.test(message))throw new OrderApiError("Pricing changed while this order was open. Review the updated prices, then submit again.","stale-price",result.status);
  if(result.status===409)throw new OrderApiError(message||"Order information changed. Check My Orders, then retry with your items intact.","conflict",result.status);
  throw new OrderApiError(message||"Please review your order details and try again.","validation",result.status);
 }
 return body as T;
 }finally{if(timer)clearTimeout(timer)}
}