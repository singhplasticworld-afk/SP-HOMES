import {allocateSalesOrderRef} from "../../../lib/sales-order-number";
import {apply,type Entry} from "../../../lib/operations";
import {productPhotos} from "../../../lib/product-photos";
import {response,getState,saveState,isOwner} from "../../../lib/state-server";
import {distributor,sameOrigin,activeAccount} from "../../../lib/distributor-auth";
export async function GET(req:Request){
 const account=await distributor(req);
 if(!account&&!(await isOwner(req)))return response({error:"Please log in with your SP HOMES distributor ID."},401);
 try{const {state}=await getState();const own=account?state.orders.filter(x=>x.submitter==="distributor:"+account.id):[];const history=Array.from(new Set(own.map(x=>x.ref))).map(ref=>{const items=own.filter(x=>x.ref===ref);return {ref,date:items[0].date,bdl:items.reduce((s,x)=>s+x.pcs/x.packedAt,0),grossPaise:items.reduce((s,x)=>s+(x.grossPaise||0),0),lines:items.length}});return response({history,products:state.products.map(({code,name,category,pack,colors,dealerRate})=>({code,name,category,pack,colors,dealerRate,...productPhotos[code]}))})}
 catch{return response({error:"Unable to load product list."},503)}
}
export async function POST(req:Request){
 if(!sameOrigin(req))return response({error:"Invalid request origin."},403);
 const account=await distributor(req);
 if(!account&&!(await isOwner(req)))return response({error:"Please log in with your SP HOMES distributor ID."},401);
 try{
  const a=await req.json() as Entry;
  if(account&&a.distributorId&&a.distributorId!==account.id)throw Error("Orders must use your own distributor account.");
  const selected=account||(a.distributorId?await activeAccount(String(a.distributorId)):null);
  if(a.distributorId&&!selected)throw Error("Distributor is no longer active. Select an active distributor.");
  const party=selected?.firm||String(a.party||"").trim(),contact=selected?.contact||String(a.contact||"").trim(),city=selected?.city||String(a.city||"").trim(),remarks=String(a.remarks||"").trim();
  if(!party||!contact||!city||party.length>150||contact.length>50||city.length>150||remarks.length>500)throw Error("Enter firm name, contact and city.");
  if(!Array.isArray(a.lines)||a.lines.length<1||a.lines.length>100)throw Error("Add 1–100 order items.");
  const idempotency=String(a.requestId||"");
  if(!/^[0-9a-f-]{36}$/i.test(idempotency))throw Error("Invalid order request.");
  const submitter=selected?"distributor:"+selected.id:(req.headers.get("oai-authenticated-user-id")||"admin:sphomes_admin");
  const {state,revision}=await getState();
  const existing=state.orders.filter(x=>x.requestId===idempotency&&x.submitter===submitter);
  if(existing.length)return response({ref:existing[0].ref,lines:existing.map(x=>({code:x.code,color:x.color,bdl:x.pcs/x.packedAt,pcs:x.pcs,pack:x.packedAt,rate:x.rate,basicRate:x.basicRate,gstRate:x.gstRate,basicPaise:x.basicPaise,taxPaise:x.taxPaise,grossPaise:x.grossPaise})),date:existing[0].date});
  const date=new Intl.DateTimeFormat("en-CA",{timeZone:"Asia/Kolkata",year:"numeric",month:"2-digit",day:"2-digit"}).format(new Date());
  const ref=allocateSalesOrderRef(state);
  const keys=new Set<string>();const confirmed:Entry[]=[];const orderId=crypto.randomUUID();
  for(const line of a.lines){
   const p=state.products.find(p=>p.code===line.code);
   const qty=Number(line.qty);
   if(!p||!p.colors.includes(line.color)||!Number.isSafeInteger(qty)||qty<1||qty>100000)throw Error("Select valid product, colour and BDL quantity for every item.");
   if(!p.dealerRate||Number(line.dealerRate)!==p.dealerRate||Number(line.pack)!==p.pack)throw Error("Dealer rate or packing changed. Refresh the form and confirm the current rate.");
   const key=p.code+"|"+line.color;if(keys.has(key))throw Error("Duplicate product and colour. Combine quantities into one line.");keys.add(key);
   apply(state,{type:"order",unit:"BDL",code:p.code,color:line.color,qty,ref,date,party,contact,city,remarks,orderId});
   Object.assign(state.orders[0],{requestId:idempotency,submitter,source:"Distributor"});
   const o=state.orders[0];confirmed.push({code:p.code,color:line.color,bdl:qty,pcs:qty*p.pack,pack:p.pack,rate:o.rate,basicRate:o.basicRate,gstRate:o.gstRate,basicPaise:o.basicPaise,taxPaise:o.taxPaise,grossPaise:o.grossPaise});
  }
  if(!await saveState(state,revision))return response({error:"Order data changed. Please submit again."},409);
  return response({ref,date,lines:confirmed});
 }catch(e){return response({error:e instanceof Error?e.message:"Unable to submit order"},400)}
}
