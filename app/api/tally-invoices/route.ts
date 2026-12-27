import {response,isOwner} from "../../../lib/state-server";
import {sameOrigin} from "../../../lib/distributor-auth";
import {configureInvoiceConnector,invoiceOverview,requestInvoiceFetch} from "../../../lib/tally-invoices-server";
export async function GET(req:Request){
 if(!await isOwner(req))return response({error:"Admin login required."},403);
 try{return response(await invoiceOverview())}catch{return response({error:"Unable to load Tally invoice reconciliation."},503)}
}
export async function POST(req:Request){
 if(!sameOrigin(req)||!await isOwner(req))return response({error:"Admin login required."},403);
 try{
  const raw=await req.text();if(raw.length>2000)return response({error:"Invalid request."},413);
  const a=JSON.parse(raw);
  if(a.action==="configure")return response(await configureInvoiceConnector(a.company));
  if(a.action==="fetch")return response(await requestInvoiceFetch());
  return response({error:"Invoices are accepted only from the authenticated Tally connector."},400);
 }catch(e){return response({error:e instanceof Error&&!/D1_ERROR|SQLITE/i.test(e.message)?e.message:"Unable to update connector settings."},400)}
}
