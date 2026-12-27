import {response,getState,saveState,isOwner} from "../../../lib/state-server";
import {accounts,sameOrigin} from "../../../lib/distributor-auth";
import {emptyPrimaryDiscounts,validatePrimaryDiscounts} from "../../../lib/primary-discounts";

export async function GET(req:Request){
 if(!await isOwner(req))return response({error:"Admin access only."},403);
 try{
  const [{state},distributors]=await Promise.all([getState(),accounts()]);
  return response({settings:state.primaryDiscounts||emptyPrimaryDiscounts(),products:state.products.map(({code,name,pack,dealerRate,colors})=>({code,name,pack,dealerRate,colors,stockByColor:Object.fromEntries(colors.map((color:string)=>[color,state.stock.filter(s=>s.code===code&&s.color===color).reduce((sum,s)=>sum+s.pcs,0)]))})),distributors:distributors.map(({id,firm,status})=>({id,firm,status}))});
 }catch{return response({error:"Unable to load discount master."},503)}
}

export async function POST(req:Request){
 if(!sameOrigin(req))return response({error:"Invalid request origin."},403);
 if(!await isOwner(req))return response({error:"Admin access only."},403);
 try{
  const raw=await req.text();if(raw.length>300000)return response({error:"Request too large."},413);
  const body=JSON.parse(raw),{state,revision}=await getState(),previous=state.primaryDiscounts||emptyPrimaryDiscounts();
  if(body.version!==previous.version)return response({error:"Discount master changed on another device. Reload it before editing."},409);
  const rows=await accounts(),settings=validatePrimaryDiscounts(body.settings,state.products.map(p=>({code:p.code,colors:p.colors})),rows.map(a=>a.id),previous);
  // Only the new configuration field is updated; orders and master records are untouched.
  state.primaryDiscounts=settings;
  if(!await saveState(state,revision))return response({error:"Operations data changed. Please try saving again."},409);
  return response({settings});
 }catch(e){return response({error:e instanceof Error?e.message:"Unable to save discount master."},400);}
}
