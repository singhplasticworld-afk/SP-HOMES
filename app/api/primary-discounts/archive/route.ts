import {response,getState,saveState,isOwner} from "../../../../lib/state-server";
import {sameOrigin} from "../../../../lib/distributor-auth";
import {emptyPrimaryDiscounts} from "../../../../lib/primary-discounts";

// Admin-only read-only archive, separate from active order pricing.
export async function GET(req:Request){
 if(!await isOwner(req))return response({error:"Admin access only."},403);
 try{const {state}=await getState();return response({archived:!!state.discountArchive,editable:false,archive:state.discountArchive||null,settings:state.primaryDiscounts||emptyPrimaryDiscounts()});}
 catch{return response({error:"Archive unavailable."},503);}
}

// Explicit idempotent cutover. Never delete legacy rules or reprice any order.
export async function POST(req:Request){
 if(!sameOrigin(req))return response({error:"Invalid request origin."},403);
 if(!await isOwner(req))return response({error:"Admin access only."},403);
 try{
  const {state,revision}=await getState();
  if(state.discountArchive)return response({archived:true,archivedAt:state.discountArchive.archivedAt,revision});
  const original=state.primaryDiscounts||emptyPrimaryDiscounts(),archivedAt=new Date().toISOString();
  state.discountArchive={version:1,archivedAt,settings:structuredClone(original)};
  state.primaryDiscounts={...original,enabled:false,version:original.version+1,updatedAt:Date.now()};
  if(!await saveState(state,revision))return response({error:"Data changed during archival. Please retry."},409);
  return response({archived:true,archivedAt,revision:revision+1});
 }catch{return response({error:"Unable to archive discount configuration."},503);}
}