"use client";
import {useEffect,useState} from "react";
import {DISCOUNT_ENGINE_VERSION} from "../lib/discount-v2";
import {orderApi} from "./order-api";

export type CatalogueOffer={code:string;color:string;originalRate:number;netBasicPaise:number;dd:number;sid:number;sku:number;schemeNames:string[];validUntil:string;qdSlabs:{threshold:number;thresholdType:string;firstBdl:number;percent:number;until:string}[]};
export function useCatalogueOffers(version:string,distributorId:string){
 const [offers,setOffers]=useState<CatalogueOffer[]>([]),[selected,setSelected]=useState(""),[error,setError]=useState("");
 useEffect(()=>{if(version!==DISCOUNT_ENGINE_VERSION||!distributorId)return;let cancelled=false;
  const id=version+":"+distributorId;
  orderApi<{offers:CatalogueOffer[]}>("/api/discount-management/catalogue?distributorId="+encodeURIComponent(distributorId)).then(d=>{if(!Array.isArray(d.offers))throw Error("Invalid offers response.");return d.offers}).then(rows=>{if(!cancelled){setOffers(rows);setSelected(id);setError("")}}).catch(e=>{if(!cancelled){setOffers([]);setSelected(id);setError(e instanceof Error&&e.message!=="Invalid offers response."?e.message:"Catalogue offers are temporarily unavailable. Final prices will be checked before submission.")}});return ()=>{cancelled=true};
 },[version,distributorId]);
 return {offers:version===DISCOUNT_ENGINE_VERSION&&selected===version+":"+distributorId?offers:[],error:version===DISCOUNT_ENGINE_VERSION&&selected===version+":"+distributorId?error:""};
}