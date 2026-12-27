import {response,getState} from "../../../lib/state-server";
import {sameOrigin} from "../../../lib/distributor-auth";
import {salesman,manager,listSalesmen,manageSalesman,visibleRecords,changeRecords} from "../../../lib/sfa-server";
import {productPhoto} from "../../../lib/product-photo-source";
import type {SfaProduct} from "../../../lib/sfa";
const sellerMode=(req:Request)=>req.headers.get("x-sp-sfa")==="salesman";
const products=async():Promise<SfaProduct[]>=>{const {state}=await getState();return state.products.map(({code,name,pack,colors,photoId})=>({code,name,pack,colors,...productPhoto({code,photoId})}));};
export async function GET(req:Request){
 try{if(sellerMode(req)){const s=await salesman(req);if(!s)return response({error:"Salesman login required."},401);return response({account:s,records:await visibleRecords([s.distributorId],s),products:await products()});}
 const m=await manager(req);if(!m)return response({error:"Distributor or SP HOMES admin login required."},401);
 const ids=m.distributors.map(d=>d.id);
 const selected=new URL(req.url).searchParams.get("distributorId");
 if(selected&&selected!=="all"&&!ids.includes(selected))return response({error:"Distributor access denied."},403);
 const scope=selected&&selected!=="all"?[selected]:ids;
 return response({owner:m.owner,distributors:m.distributors.map(({id,firm,city,status})=>({id,firm,city,status})),salesmen:await listSalesmen(scope),records:await visibleRecords(scope)});
 }catch{return response({error:"Unable to load field sales records."},503)}
}
export async function POST(req:Request){
 if(!sameOrigin(req))return response({error:"Invalid request origin."},403);
 try{const a=await req.json() as any;
 if(sellerMode(req)){const s=await salesman(req);if(!s)return response({error:"Salesman login required."},401);
 await changeRecords({mode:"salesman",distributorId:s.distributorId,salesmanId:s.id},a,a.action==="sale"?await products():[]);
 return response({records:await visibleRecords([s.distributorId],s)});}
 const m=await manager(req);if(!m)return response({error:"Distributor or SP HOMES admin login required."},401);
 const d=m.distributors.find(d=>d.id===a.distributorId);if(!d||d.status!=="active")return response({error:"Select an active distributor you manage."},403);
 if(["createSalesman","salesmanStatus","resetSalesman"].includes(a.action))await manageSalesman(d,a);
 else await changeRecords({mode:"manager",distributorId:d.id},a,[]);
 return response({ok:true});
 }catch(e){return response({error:e instanceof Error&&!(e.message.includes("D1_ERROR"))?e.message:"Unable to save field sales record."},400);}
}
