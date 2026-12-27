import {response} from "../../../lib/state-server";
import {connectorAuth,connectorPlan,receiveInvoiceSnapshot} from "../../../lib/tally-invoices-server";
export async function GET(req:Request){
 try{const c=await connectorAuth(req);if(!c)return response({error:"Connector token required."},401);return response(await connectorPlan(c));}
 catch{return response({error:"Unable to retrieve Tally sync plan."},503)}
}
export async function POST(req:Request){
 try{
  const c=await connectorAuth(req);if(!c)return response({error:"Connector token required."},401);
  const length=Number(req.headers.get("content-length")||0);if(length>1600000)return response({error:"Snapshot too large."},413);
  const raw=await req.text();if(new TextEncoder().encode(raw).length>1600000)return response({error:"Snapshot too large."},413);
  return response(await receiveInvoiceSnapshot(c,JSON.parse(raw)));
 }catch(e){return response({error:e instanceof Error&&!/D1_ERROR|SQLITE/i.test(e.message)?e.message:"Unable to save Tally snapshot. Previous snapshot retained."},400)}
}
