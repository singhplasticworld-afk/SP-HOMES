"use client";
import {useEffect,useState} from "react";
import type {PublicV2Snapshot} from "../lib/discount-v2-pricing";
import {orderApi} from "./order-api";

export type PreviewLine={code:string;color:string;pcs:number;pack:number;rate:number;basicRate:number;basicPaise:number;taxPaise:number;grossPaise:number;nextSlab?:{addBdl:number;percent:number}|null;discountV2?:PublicV2Snapshot};
export type PricingGate={active:boolean;blocked:boolean;types:string[];reason:string};
export function usePrimaryQuote(version:string,distributorId:string,lines:{code:string;color:string;pcs:number}[],manualOrder=false){
 const key=JSON.stringify({version,distributorId,lines,manualOrder}),[quote,setQuote]=useState<PreviewLine[]>([]),[gate,setGate]=useState<PricingGate|null>(null),[loaded,setLoaded]=useState(""),[error,setError]=useState(""),[attempt,setAttempt]=useState(0);
 useEffect(()=>{const current=JSON.parse(key) as {version:string;distributorId:string;lines:{code:string;color:string;pcs:number}[];manualOrder:boolean};if(!current.lines.length)return;let cancelled=false;
  orderApi<{lines:PreviewLine[];pricingGate:PricingGate}>("/api/discount-management/quote",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({distributorId:current.distributorId,lines:current.lines,...(current.manualOrder?{mode:"manual-order"}:{})})}).then(d=>{if(!Array.isArray(d.lines)||!d.pricingGate)throw Error("Invalid quote response.");return d}).then(data=>{if(!cancelled){setQuote(data.lines);setGate(data.pricingGate);setLoaded(key);setError("")}}).catch(e=>{if(!cancelled){setLoaded(key);setGate(null);setError(e instanceof Error&&e.message!=="Invalid quote response."?e.message:"Unable to confirm current prices. Please retry the quotation.")}});return ()=>{cancelled=true};
 },[key,attempt]);
 return {quote:loaded===key?quote:[],gate:loaded===key?gate:null,loading:lines.length>0&&loaded!==key,error:loaded===key?error:"",retry:()=>{setLoaded("");setAttempt(n=>n+1)}};
}