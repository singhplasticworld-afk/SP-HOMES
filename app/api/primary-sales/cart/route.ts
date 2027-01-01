import {isOwner,getState,response} from "../../../../lib/state-server";
import {activeAccount,sameOrigin} from "../../../../lib/distributor-auth";
import {validateCart,quoteCart,CartStalePricingError} from "../../../../lib/primary-sales-cart";
import {salesOrderDocument} from "../../../../lib/commercial-documents";
import {commercialPhotos} from "../../../../lib/commercial-pdf-photos";
import {so4PDF} from "../../../../lib/commercial-pdf-so4";
import {orderKey} from "../../../../lib/order-groups";

export async function POST(req:Request){
 if(!sameOrigin(req))return response({error:"Invalid request origin."},403);
 if(!await isOwner(req))return response({error:"Admin access is required for live cart prices."},403);
 try{
  const raw=await req.json() as Record<string,unknown>;
  if(!raw||typeof raw!=="object"||Array.isArray(raw))return response({error:"Enter an active distributor and order lines."},400);
  const id=typeof raw.distributorId==="string"?raw.distributorId:"",account=id?await activeAccount(id):null;
  if(!account)return response({error:"Choose a current active distributor."},400);
  const {state,revision}=await getState(),inputs=validateCart(state,raw.lines),shipToState=typeof raw.shipToState==="string"?raw.shipToState:"";
  const quote=quoteCart(state,account,inputs,shipToState);
  if(raw.mode==="pdf"&&quote.pricingGate.blocked)return response({error:quote.pricingGate.reason,code:"DISCOUNT_NOT_ACTIVE"},409);
  if(raw.expectedQuote&&raw.expectedQuote!==quote.signature)return response({error:"Cart pricing changed before the PDF was prepared. Review the current totals first.",code:"STALE_PRICING"},409);
  if(raw.mode==="pdf"){
   const doc=salesOrderDocument({...state,orders:quote.entries},orderKey(quote.entries[0]));
   doc.reference="DRAFT - NOT SUBMITTED";doc.orderRef=doc.reference;doc.remarks=typeof raw.remarks==="string"?raw.remarks.slice(0,500):"";doc.so4=true;
   const pdf=await so4PDF(doc,await commercialPhotos(state,doc,req));
   return new Response(new Blob([pdf as unknown as BlobPart],{type:"application/pdf"}),{headers:{"Content-Type":"application/pdf","Content-Disposition":"inline; filename=SP_HOMES_DRAFT_PREVIEW.pdf","Cache-Control":"private, no-store","X-Content-Type-Options":"nosniff"}});
  }
  const {entries:_,...safe}=quote;
  return response({revision,...safe});
 }catch(e){const message=e instanceof Error?e.message:"Unable to price this cart.",status=/Item Master|packing|colour|batch|valid|whole|BDL|state|rate|pricing changed|discount|1–100|100000/.test(message)?400:503;return response({error:status===503?"Current cart pricing could not be prepared. No order was changed.":message,...(e instanceof CartStalePricingError?{code:"STALE_PRICING"}:{})},status)}
}