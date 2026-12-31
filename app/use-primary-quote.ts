"use client";
import {useEffect,useState} from "react";
import {DISCOUNT_ENGINE_VERSION} from "../lib/discount-v2";
import type {PublicV2Snapshot} from "../lib/discount-v2-pricing";
import {orderApi} from "./order-api";

export type PreviewLine={code:string;color:string;pcs:number;pack:number;rate:number;basicRate:number;basicPaise:number;taxPaise:number;grossPaise:number;nextSlab?:{addBdl:number;percent:number}|null;discountV2?:PublicV2Snapshot};
export function usePrimaryQuote(version:string,distributorId:string,lines:{code:string;color:string;pcs:number}[]){
 const key=JSON.stringify({version,distributorId,lines}),[quote,setQuote]=useState<PreviewLine[]>([]),[loaded,setLoaded]=useState(""),[error,setError]=useState(""),[attempt,setAttempt]=useState(0);
 useEffect(()=>{const current=JSON.parse(key) as {version:string;distributorId:string;lines:{code:string;color:string;pcs:number}[]};if(current.version!==DISCOUNT_ENGINE_VERSION||!current.lines.length)return;let cancelled=false;
  orderApi<{lines:PreviewLine[]}>("/api/discount-management/quote",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({distributorId:current.distributorId,lines:current.lines})}).then(d=>{if(!Array.isArray(d.lines))throw Error("Invalid quote response.");return d.lines}).then(rows=>{if(!cancelled){setQuote(rows);setLoaded(key);setError("")}}).catch(e=>{if(!cancelled){setLoaded(key);setError(e instanceof Error&&e.message!=="Invalid quote response."?e.message:"Unable to confirm current prices. Please retry the quotation.")}});return ()=>{cancelled=true};
 },[key,attempt]);
 return {quote:loaded===key?quote:[],loading:version===DISCOUNT_ENGINE_VERSION&&lines.length>0&&loaded!==key,error:loaded===key?error:"",retry:()=>{setLoaded("");setAttempt(n=>n+1)}};
}