"use client";
import {useEffect,useState} from "react";
import {DISCOUNT_ENGINE_VERSION} from "../lib/discount-v2";

export type CatalogueOffer={code:string;color:string;originalRate:number;netBasicPaise:number;dd:number;sid:number;sku:number;schemeNames:string[];validUntil:string;qdSlabs:{threshold:number;thresholdType:string;firstBdl:number;percent:number;until:string}[]};
export function useCatalogueOffers(version:string,distributorId:string){
 const [offers,setOffers]=useState<CatalogueOffer[]>([]),[selected,setSelected]=useState(""),[error,setError]=useState("");
 useEffect(()=>{if(version!==DISCOUNT_ENGINE_VERSION||!distributorId){setOffers([]);setSelected("");return}let cancelled=false;
  const id=version+":"+distributorId;
  fetch("/api/discount-management/catalogue?distributorId="+encodeURIComponent(distributorId),{cache:"no-store"}).then(async r=>{const d=await r.json() as {offers:CatalogueOffer[];error?:string};if(!r.ok)throw Error(d.error||"Catalogue offers unavailable.");return d.offers}).then(rows=>{if(!cancelled){setOffers(rows);setSelected(id);setError("")}}).catch(e=>{if(!cancelled){setOffers([]);setSelected(id);setError(e instanceof Error?e.message:String(e))}});return ()=>{cancelled=true};
 },[version,distributorId]);
 return {offers:selected===version+":"+distributorId?offers:[],error:selected===version+":"+distributorId?error:""};
}