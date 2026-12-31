import {response,getState,isOwner} from "../../../../lib/state-server";
import {getStaff} from "../../../../lib/staff-auth";
import {orderItems} from "../../../../lib/dispatch-plans";
import {freightQuote} from "../../../../lib/discount-v2-pricing";
import {DISCOUNT_ENGINE_VERSION} from "../../../../lib/discount-v2";
import {dispatchDate} from "../../../../lib/dispatch-plans";

export async function GET(req:Request){
 const owner=await isOwner(req),staff=owner?null:await getStaff(req);
 if(!owner&&staff?.role!=="Dispatch")return response({error:"Dispatch or Admin login required."},403);
 try{const params=new URL(req.url).searchParams,id=params.get("planId")||"",atDate=params.get("date")?dispatchDate(params.get("date")):undefined;if(id.length>100)return response({error:"Invalid plan."},400);
  const {state}=await getState(),plan=state.dispatchPlans?.find(p=>p.id===id);
  if(!plan||plan.status!=="Approved")return response({error:"Select an approved dispatch plan."},404);
  const orders=orderItems(state,plan.orderKey),v2=orders.length>0&&orders.every(o=>o.pricingVersion===DISCOUNT_ENGINE_VERSION);
  if(!v2)return response({eligible:false,reason:"Historical order prices are unchanged. No new freight rule applies."});
  const rows:{order:typeof orders[number];pcs:number}[]=[];
  for(const line of plan.lines){let left=line.pcs;for(const order of orders.filter(o=>o.code===line.code&&o.color===line.color&&o.remaining>0)){const pcs=Math.min(left,order.remaining);if(pcs){rows.push({order,pcs});left-=pcs;}if(!left)break;}}
  const distributorId=String(orders[0].submitter||"").replace(/^distributor:/,"");const quote=freightQuote(state,rows,distributorId,plan.shipToState||"",orders[0].city||"",undefined,owner?"Admin":staff!.username,plan.truckLoad||"all",atDate);
  const {byOrderLine,...safe}=quote;return response({freight:safe});
 }catch(e){return response({error:e instanceof Error?e.message:"Unable to calculate freight."},400)}
}