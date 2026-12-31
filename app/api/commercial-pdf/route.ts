import {getState,isOwner} from "../../../lib/state-server";
import {distributor} from "../../../lib/distributor-auth";
import {getStaff} from "../../../lib/staff-auth";
import {orderItems} from "../../../lib/dispatch-plans";
import {orderKey} from "../../../lib/order-groups";
import {salesOrderDocument,dispatchDocument,warehouseDocument} from "../../../lib/commercial-documents";
import {commercialPDF,warehousePDF} from "../../../lib/commercial-pdf";
import {commercialPhotos} from "../../../lib/commercial-pdf-photos";

const fail=(message:string,status:number)=>Response.json({error:message},{status,headers:{"Cache-Control":"no-store"}});
export async function GET(req:Request){
 const url=new URL(req.url),kind=url.searchParams.get("kind"),key=url.searchParams.get("key")||"",ref=url.searchParams.get("ref")||"",planId=url.searchParams.get("planId")||"";
 if(!["order","dispatch","warehouse"].includes(kind||"")||key.length>1500||ref.length>120||planId.length>100)return fail("Invalid document request.",400);
 try{
  const owner=await isOwner(req),account=owner?null:await distributor(req),staff=owner||account?null:await getStaff(req);
  if(kind==="warehouse"?!(owner||staff?.role==="Dispatch"):!(owner||account))return fail("Document access denied.",403);
  const {state}=await getState();let pdf:Uint8Array,reference="";
  if(kind==="order"){
   const matches=key?[key]:[...new Set(state.orders.filter(o=>o.ref===ref&&(!account||o.submitter==="distributor:"+account.id)).map(orderKey))];
   if(!matches.length||matches.length>1)return fail("Order not found or reference is ambiguous.",404);
   const rows=orderItems(state,matches[0]);
   if(!rows.length||account&&rows.some(o=>o.submitter!=="distributor:"+account.id))return fail("Order not found.",404);
   const document=salesOrderDocument(state,matches[0]);reference=document.reference;pdf=await commercialPDF(document,await commercialPhotos(state,document,req));
  }else{
   const plan=state.dispatchPlans?.find(p=>p.id===planId);
   const linked=plan?orderItems(state,plan.orderKey):[];
   if(!plan||account&&(!linked.length||linked.some(o=>o.submitter!=="distributor:"+account.id)))return fail("Dispatch not found.",404);
   if(kind==="warehouse"){const document=warehouseDocument(state,plan);reference=document.reference;pdf=await warehousePDF(document);}
   else {const document=dispatchDocument(state,plan);reference=document.reference;pdf=await commercialPDF(document,await commercialPhotos(state,document,req));}
  }
  const filename=`SP_HOMES_${kind}_${reference.replace(/[^\w-]+/g,"_").slice(0,60)}.pdf`;
  return new Response(new Blob([pdf as unknown as BlobPart],{type:"application/pdf"}),{headers:{"Content-Type":"application/pdf","Content-Disposition":`inline; filename="${filename}"`,"Cache-Control":"private, no-store","X-Content-Type-Options":"nosniff"}});
 }catch(e){const message=e instanceof Error?e.message:"Could not prepare the document.",status=/not found/i.test(message)?404:/review|unavailable|reconcile|confirm|quantity|saved|supports/i.test(message)?409:503;return fail(status===503?"Document could not be prepared. Please retry.":message,status);}
}