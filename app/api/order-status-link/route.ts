import {response,isOwner} from "../../../lib/state-server";
import {getStaff} from "../../../lib/staff-auth";
import {sameOrigin} from "../../../lib/distributor-auth";
import {statusToken} from "../../../lib/order-status";
import {getState} from "../../../lib/state-server";
import {orderKey as keyOf} from "../../../lib/order-groups";

export async function POST(req:Request){
 if(!sameOrigin(req))return response({error:"Invalid request origin."},403);
 try{
  if(!(await isOwner(req))&&!(await getStaff(req)))return response({error:"Factory login required."},403);
  let body:{orderKey?:unknown};
  try{body=await req.json() as {orderKey?:unknown}}catch{return response({error:"Invalid request."},400)}
  const orderKey=typeof body.orderKey==="string"?body.orderKey.trim():"";
  if(!orderKey||orderKey.length>300)return response({error:"Choose an order."},400);
  const {state}=await getState();
  if(!state.orders.some(o=>keyOf(o)===orderKey))return response({error:"Order not found."},404);
  return response({token:await statusToken(orderKey)});
 }catch{return response({error:"Unable to create status link. Try again."},503)}
}
