import {getState,isOwner} from "../../../lib/state-server";
import {distributor} from "../../../lib/distributor-auth";
import {getStaff} from "../../../lib/staff-auth";
import {orderItems} from "../../../lib/dispatch-plans";
import {orderKey} from "../../../lib/order-groups";
import {salesOrderDocument,dispatchDocument,warehouseDocument} from "../../../lib/commercial-documents";
import {commercialPDF,warehousePDF} from "../../../lib/commercial-pdf";
import {so4PDF} from "../../../lib/commercial-pdf-so4";
import {managedOrderDocument} from "../../../lib/primary-workflow-amendments";
import type {CommercialDocument} from "../../../lib/commercial-documents";
import {commercialPhotos} from "../../../lib/commercial-pdf-photos";

const fail=(message:string,status:number)=>Response.json({error:message},{status,headers:{"Cache-Control":"no-store"}});
export async function GET(req:Request){
 const url=new URL(req.url),kind=url.searchParams.get("kind"),key=url.searchParams.get("key")||"",ref=url.searchParams.get("ref")||"",planId=url.searchParams.get("planId")||"",dnId=url.searchParams.get("dnId")||"",paper=url.searchParams.get("paper")||"native",revision=url.searchParams.get("revision")||"";
 if(!["order","dispatch","warehouse"].includes(kind||"")||key.length>1500||ref.length>120||planId.length>100||dnId.length>100||!["native","a4"].includes(paper)||revision&&!/^[1-9]\d{0,2}$/.test(revision))return fail("Invalid document request.",400);
 try{
  const owner=await isOwner(req),account=owner?null:await distributor(req),staff=owner||account?null:await getStaff(req);
  if(kind==="warehouse"?!(owner||staff?.role==="Dispatch"):!(owner||account))return fail("Document access denied.",403);
  const {state}=await getState();let pdf:Uint8Array,reference="";
  if(kind==="order"){
   const matches=key?[key]:[...new Set(state.orders.filter(o=>o.ref===ref&&(!account||o.submitter==="distributor:"+account.id)).map(orderKey))];
   if(!matches.length||matches.length>1)return fail("Order not found or reference is ambiguous.",404);
   const rows=orderItems(state,matches[0]);
   if(!rows.length||account&&rows.some(o=>o.submitter!=="distributor:"+account.id))return fail("Order not found.",404);
   const managed=rows.every(o=>o.workflowVersion===1),current=state.primaryWorkflow?.orders[matches[0]],archived=revision?current?.documents?.find(v=>v.version===Number(revision)):undefined;
   if(revision&&!archived&&!(current&&current.version===Number(revision)))return fail("This original Sales Order version is not archived.",404);
   const document=managed?archived?.document||managedOrderDocument(state,matches[0]):salesOrderDocument(state,matches[0]);reference=document.reference;
   pdf=managed?await so4PDF({...document,so4:true},await commercialPhotos(state,document as CommercialDocument,req),paper as "native"|"a4"):await commercialPDF(document as CommercialDocument,await commercialPhotos(state,document as CommercialDocument,req));
  }else{
   if(dnId&&kind==="dispatch"){
    const note=state.primaryWorkflow?.notes.find(n=>n.id===dnId);
    if(!note||!["Pending Invoice","Mismatch","Matched"].includes(note.status)||!note.commercial||account&&note.distributorId!==account.id)return fail("Dispatch document not found or not issued.",404);
    if(account&&note.orderKeys.some(orderKeyValue=>orderItems(state,orderKeyValue).some(o=>o.submitter!=="distributor:"+account.id)))return fail("Dispatch document not found.",404);
    const document=note.commercial;reference=document.reference;pdf=await so4PDF(document,await commercialPhotos(state,document as CommercialDocument,req),paper as "native"|"a4");
   }else{
   const plan=state.dispatchPlans?.find(p=>p.id===planId);
   const linked=plan?orderItems(state,plan.orderKey):[];
   if(!plan||account&&(!linked.length||linked.some(o=>o.submitter!=="distributor:"+account.id)))return fail("Dispatch not found.",404);
   if(kind==="warehouse"){const document=warehouseDocument(state,plan);reference=document.reference;pdf=await warehousePDF(document);}
   else {const document=dispatchDocument(state,plan);reference=document.reference;pdf=await commercialPDF(document,await commercialPhotos(state,document,req));}
   }
  }
  const filename=`SP_HOMES_${kind}_${reference.replace(/[^\w-]+/g,"_").slice(0,60)}.pdf`;
  return new Response(new Blob([pdf as unknown as BlobPart],{type:"application/pdf"}),{headers:{"Content-Type":"application/pdf","Content-Disposition":`${url.searchParams.get("download")==="1"?"attachment":"inline"}; filename="${filename}"`,"Cache-Control":"private, no-store","X-Content-Type-Options":"nosniff"}});
 }catch(e){const message=e instanceof Error?e.message:"Could not prepare the document.",status=/not found/i.test(message)?404:/review|unavailable|reconcile|confirm|quantity|saved|supports/i.test(message)?409:503;return fail(status===503?"Document could not be prepared. Please retry.":message,status);}
}