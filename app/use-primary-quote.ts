"use client";
import {useEffect,useMemo,useState} from "react";
import {DISCOUNT_ENGINE_VERSION} from "../lib/discount-v2";
import type {PublicV2Snapshot} from "../lib/discount-v2-pricing";

export type PreviewLine={code:string;color:string;pcs:number;pack:number;rate:number;basicRate:number;basicPaise:number;taxPaise:number;grossPaise:number;nextSlab?:{addBdl:number;percent:number}|null;discountV2?:PublicV2Snapshot};
export function usePrimaryQuote(version:string,distributorId:string,lines:{code:string;color:string;pcs:number}[]){
 const key=useMemo(()=>JSON.stringify({version,distributorId,lines}),[version,distributorId,JSON.stringify(lines)]),[quote,setQuote]=useState<PreviewLine[]>([]),[loaded,setLoaded]=useState(""),[error,setError]=useState("");
 useEffect(()=>{if(version!==DISCOUNT_ENGINE_VERSION||!lines.length){return}let cancelled=false;
  fetch("/api/discount-management/quote",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({distributorId,lines})}).then(async r=>{const d=await r.json() as {error?:string;lines:PreviewLine[]};if(!r.ok)throw Error(d.error||"Unable to quote.");return d.lines}).then(rows=>{if(!cancelled){setQuote(rows);setLoaded(key);setError("")}}).catch(e=>{if(!cancelled){setLoaded(key);setError(e instanceof Error?e.message:String(e))}});return ()=>{cancelled=true};
 },[key,version,lines.length,distributorId]);
 return {quote:loaded===key?quote:[],loading:version===DISCOUNT_ENGINE_VERSION&&lines.length>0&&loaded!==key,error:loaded===key?error:""};
}