import {response,isOwner} from "../../../lib/state-server";
import {sameOrigin} from "../../../lib/distributor-auth";
import {debtorData,previewImport,importDebtors,linkDebtor,createDebtorLogin} from "../../../lib/tally-debtors-server";
export async function GET(req:Request){if(!await isOwner(req))return response({error:"Admin access required."},403);try{return response(await debtorData())}catch{return response({error:"Unable to load Tally distributor master."},503)}}
export async function POST(req:Request){
 if(!sameOrigin(req)||!await isOwner(req))return response({error:"Admin access required."},403);
 try{
  const raw=await req.text();if(raw.length>1500000)return response({error:"File too large. Import at most 500 rows per batch."},413);
  const a=JSON.parse(raw);
  if(a.action==="preview")return response({preview:await previewImport(a.rows)});
  if(a.action==="import"){if(a.confirmed!==true)return response({error:"Confirm the import preview first."},400);return response(await importDebtors(a.rows))}
  if(a.action==="link")return response(await linkDebtor(a.debtorId,a.distributorId));
  if(a.action==="create")return response(await createDebtorLogin(a));
  return response({error:"Invalid action."},400);
 }catch(e){const msg=e instanceof Error?e.message:"Invalid request.";return response({error:/D1_ERROR|SQLITE|constraint failed/i.test(msg)?"Unable to save. Existing data was not overwritten.":msg},400)}
}
