import {response,isOwner} from "../../../lib/state-server";
import {sameOrigin} from "../../../lib/distributor-auth";

export async function GET(req:Request){
 if(!await isOwner(req))return response({error:"Admin access only."},403);
 return response({error:"Discount Management is retired. The historical read-only archive is available to Admin.",archiveUrl:"/admin/discount-archive"},410);
}

export async function POST(req:Request){
 if(!sameOrigin(req))return response({error:"Invalid request origin."},403);
 if(!await isOwner(req))return response({error:"Admin access only."},403);
 return response({error:"Legacy discount management is archived and read-only. No new primary-order discounts can be activated."},410);
}
