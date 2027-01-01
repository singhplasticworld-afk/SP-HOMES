import {allocateSalesOrderRef} from "../../../lib/sales-order-number";
import {apply,type Entry} from "../../../lib/operations";
import {productPhoto} from "../../../lib/product-photo-source";
import {response,getState,saveState,isOwner} from "../../../lib/state-server";
import {distributor,sameOrigin,activeAccount,publicOrderAccount} from "../../../lib/distributor-auth";
import {primaryTotals} from "../../../lib/primary-discounts";
import {priceNewPrimaryOrder} from "../../../lib/new-primary-pricing";
import {pricingVersion,DISCOUNT_ENGINE_VERSION} from "../../../lib/discount-v2";
import {publicV2,primaryDiscountGate} from "../../../lib/discount-v2-pricing";
import {linkedCompany} from "../../../lib/primary-workflow-server";
import {registerOrder,existingWorkflow,orderRows,event,now} from "../../../lib/primary-workflow-model";
import {validPackingLots,validateCart,cartSignature,opaqueCartSignature,quoteCart,CartStalePricingError} from "../../../lib/primary-sales-cart";
import {orderKey} from "../../../lib/order-groups";
import {GST_RATE} from "../../../lib/pricing";
import {discountConfig,ruleActive,registeredState} from "../../../lib/discount-v2";

const receiptLine=(x:Entry)=>({code:x.code,color:x.color,batchRef:x.batchRef||"",bdl:x.pcs/x.packedAt,pcs:x.pcs,pack:x.packedAt,rate:x.rate,basicRate:x.basicRate,gstRate:x.gstRate,basicPaise:x.basicPaise,taxPaise:x.taxPaise,grossPaise:x.grossPaise,...(x.discount?{discount:x.discount}:{}),...(x.pricingVersion===DISCOUNT_ENGINE_VERSION&&x.discountV2?{discountV2:publicV2(x.discountV2)}:{})});
const receipt=(orders:Entry[])=>({requestId:orders[0].requestId||"",key:orderKey(orders[0]),ref:orders[0].ref,date:orders[0].date,party:orders[0].party,city:orders[0].city,address:orders[0].address||"",gstin:orders[0].gstin||"",status:orders[0].workflowStatus||"Requires reconciliation",lines:orders.map(receiptLine)});
const requestKey=(value:unknown)=>typeof value==="string"&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value);
class OrderInputError extends Error{constructor(message:string,public readonly code="INVALID_ORDER"){super(message);this.name="OrderInputError"}}
function invalid(message:string,code="INVALID_ORDER"):never{throw new OrderInputError(message,code)}
function sameSavedLines(saved:Entry[],lines:Entry["lines"],remarks:string){
 if(!Array.isArray(lines)||saved.length!==lines.length||saved.some(row=>String(row.remarks||"")!==remarks))return false;
 const key=(code:unknown,color:unknown,batch:unknown,pcs:unknown,pack:unknown)=>JSON.stringify([code,color,batch||"",pcs,pack]);
 const previous=saved.map(x=>key(x.code,x.color,x.batchRef,x.pcs,x.packedAt)).sort();
 const next=lines.map(x=>key(x.code,x.color,x.batchRef,Number(x.qty)*Number(x.pack),Number(x.pack))).sort();
 return previous.every((item,i)=>item===next[i]);
}
export async function GET(req:Request){
 const account=await distributor(req);
 if(!account&&!(await isOwner(req)))return response({error:"Please log in with your SP HOMES distributor ID."},401);
 try{
  const {state}=await getState(),query=new URL(req.url).searchParams,selectedId=query.get("distributorId");
  if(account&&selectedId&&selectedId!==account.id)return response({error:"You can view only your own orders."},403);
  const selected=account?await activeAccount(account.id):selectedId?await activeAccount(selectedId):null;
  if((account||selectedId)&&!selected)return response({error:"Distributor is no longer active."},400);
  if(query.has("requestId")){
   const key=query.get("requestId");if(!requestKey(key))return response({error:"Invalid order request."},400);
   const submitter=selected?"distributor:"+selected.id:(req.headers.get("oai-authenticated-user-id")||"admin:sphomes_admin");
   const saved=state.orders.filter(x=>x.requestId===key&&x.submitter===submitter);
   return response({receipt:saved.length?receipt(saved.reverse()):null});
  }
  const own=account?state.orders.filter(x=>x.submitter==="distributor:"+account.id):[];
  const history=Array.from(new Set(own.map(x=>x.ref))).map(ref=>{
   const items=own.filter(x=>x.ref===ref),t=primaryTotals(items);
   return {ref,date:items[0].date,bdl:items.reduce((s,x)=>s+x.pcs/x.packedAt,0),grossPaise:t.grossPaise,lines:items.length,...(items.some(x=>x.discount)?{discountPaise:t.distributorDiscountPaise+t.itemDiscountPaise+t.deadStockDiscountPaise+t.quantityDiscountPaise+t.freightDiscountPaise+t.cashDiscountPaise}:{})};
  });
  const today=new Intl.DateTimeFormat("en-CA",{timeZone:"Asia/Kolkata",year:"numeric",month:"2-digit",day:"2-digit"}).format(new Date()),dd=selected?discountConfig(state).rules.filter(r=>r.type==="DD"&&ruleActive(r,today)&&(!r.distributorId||r.distributorId===selected.id)).sort((a,b)=>Number(b.distributorId===selected.id)-Number(a.distributorId===selected.id))[0]:undefined;
  return response({history,distributorDetails:selected?{...publicOrderAccount(selected),state:registeredState(selected.city)||registeredState(selected.address)}:null,pricingVersion:pricingVersion(state),distributorDiscount:dd?{percent:dd.percent,name:dd.name,source:dd.distributorId?"Distributor override":"Standard",active:pricingVersion(state)===DISCOUNT_ENGINE_VERSION}:null,products:state.products.map(({code,name,category,pack,colors,dealerRate,photoId,size})=>({code,name,category,pack,colors,dealerRate,size:size||"",gstRate:GST_RATE,basicRate:dealerRate?dealerRate/(1+GST_RATE/100):null,...productPhoto({code,photoId})})),...(!account?{packingLots:validPackingLots(state)}:{})});
 }catch(e){console.error("[distributor-order] catalogue read failed",e);return response({error:"Unable to load product list."},503)}
}
export async function POST(req:Request){
 if(!sameOrigin(req))return response({error:"Invalid request origin."},403);
 const account=await distributor(req);
 if(!account&&!(await isOwner(req)))return response({error:"Please log in with your SP HOMES distributor ID."},401);
 try{
  const raw=await req.json() as unknown;
  if(!raw||typeof raw!=="object"||Array.isArray(raw))invalid("Please review your order and try again.");
  const a=raw as Entry;
  if(account&&a.distributorId&&a.distributorId!==account.id)invalid("Orders must use your own distributor account.");
  const selected=account?await activeAccount(account.id):a.distributorId?await activeAccount(String(a.distributorId)):null;
  if((account||a.distributorId)&&!selected)invalid("Distributor is no longer active. Select an active distributor.");
  const party=selected?selected.firm:String(a.party||"").trim(),contact=selected?selected.contact:String(a.contact||"").trim(),city=selected?selected.city:String(a.city||"").trim(),remarks=String(a.remarks||"").trim();
  if(!party||(!selected&&(!contact||!city))||party.length>150||contact.length>50||city.length>150||remarks.length>500)invalid(selected?"Invalid distributor details. Contact Admin.":"Enter firm name, contact and city.");
  if(!Array.isArray(a.lines)||a.lines.length<1||a.lines.length>100)invalid("Add 1–100 order items.");
  const idempotency=String(a.requestId||"");
  if(!requestKey(idempotency))invalid("Invalid order request.");
  const submitter=selected?"distributor:"+selected.id:(req.headers.get("oai-authenticated-user-id")||"admin:sphomes_admin");
  const {state,revision}=await getState();
  const existing=state.orders.filter(x=>x.requestId===idempotency&&x.submitter===submitter);
  // Retries retain the original recorded discounts even after an Admin master change.
  // State stores order lines newest-first; preserve the initial receipt order
  // on retries without recalculating any of the saved prices or discounts.
  if(existing.length){if(!sameSavedLines(existing,a.lines,remarks))return response({error:"This attempt already saved an order with different items. Check My Orders before starting a new order."},409);const saved=existingWorkflow(state).orders[orderKey(existing[0])];return response({...receipt(existing.reverse()),version:saved?.version,signature:saved?.cartQuoteSignature})}
  const date=new Intl.DateTimeFormat("en-CA",{timeZone:"Asia/Kolkata",year:"numeric",month:"2-digit",day:"2-digit"}).format(new Date());
  const ref=allocateSalesOrderRef(state);
  const keys=new Set<string>();const created:Entry[]=[];const orderId=crypto.randomUUID(),lots=!account?validPackingLots(state):[];
  for(const line of a.lines){
   const p=state.products.find(p=>p.code===line.code);
   const qty=Number(line.qty);
   if(!p||!p.colors.includes(line.color)||!Number.isSafeInteger(qty)||qty<1||qty>100000)invalid("Select valid product, colour and BDL quantity for every item.");
   if(!p.dealerRate||Number(line.dealerRate)!==p.dealerRate||Number(line.pack)!==p.pack)invalid("Dealer rate or packing changed. Refresh the form and confirm the current rate.","STALE_PRICING");
   const batchRef=line.batchRef===undefined||line.batchRef===""?"":String(line.batchRef);
   if(batchRef&&(!selected||!!account||!lots.some(l=>l.id===batchRef&&l.code===p.code&&l.color===line.color&&qty*p.pack<=l.pcs)))invalid("Choose a saved Packing lot with sufficient PCS for this SKU and colour, or leave batch unassigned.");
   const key=JSON.stringify([p.code,line.color,batchRef]);if(keys.has(key))invalid("Duplicate SKU, colour and batch. Combine quantities into one line.");keys.add(key);
   apply(state,{type:"order",unit:"BDL",code:p.code,color:line.color,qty,ref,date,party,contact,city,...(selected?{address:selected.address,gstin:selected.gstin}:{}),remarks,orderId});
   Object.assign(state.orders[0],{requestId:idempotency,submitter,source:account?"Distributor":"Admin",...(batchRef?{batchRef}:{})});
   created.push(state.orders[0]);
  }
  try{priceNewPrimaryOrder(state,created,a,selected?.id||"")}catch(e){if(e instanceof Error&&/^(Order pricing changed|Old discount fields|Product, colour, rate|Product master changed|New discount engine is not active|Order amount exceeds supported limits)/.test(e.message))invalid(e.message,/changed|not active/.test(e.message)?"STALE_PRICING":"INVALID_ORDER");throw e}
  if(selected){const gate=primaryDiscountGate(state,created.map(l=>({code:l.code,color:l.color,pcs:l.pcs,pack:l.packedAt,rate:l.rate})),selected.id,date);if(gate.blocked)invalid(gate.reason,"DISCOUNT_NOT_ACTIVE")}
  if(selected){if(a.draft!==undefined&&typeof a.draft!=="boolean")invalid("Choose Save draft or Submit order.");const signature=cartSignature(state,created,selected.id);if(a.expectedQuote&&a.expectedQuote!==(account?await opaqueCartSignature(signature):signature))invalid("Pricing changed while this cart was open. Review the revised totals and confirm again.","STALE_PRICING");const managed=registerOrder(state,created,{distributorId:selected.id,company:await linkedCompany(selected.id),source:account?"Distributor":"Admin",creator:account?submitter:(req.headers.get("oai-authenticated-user-id")||"admin:sphomes_admin"),status:a.draft?"Draft":"Submitted",priority:typeof a.priority==="string"?a.priority.slice(0,40):"Normal",committedDate:typeof a.committedDate==="string"?a.committedDate.slice(0,10):""});if(!account&&a.expectedQuote)managed.cartQuoteSignature=signature;}
  if(!await saveState(state,revision))return response({error:"Order data changed. Please submit again."},409);
  return response({...receipt(created),version:selected?existingWorkflow(state).orders[orderKey(created[0])]?.version:undefined,signature:selected?existingWorkflow(state).orders[orderKey(created[0])]?.cartQuoteSignature:undefined});
 }catch(e){
  console.error("[distributor-order] submission failed",{name:e instanceof Error?e.name:typeof e,message:e instanceof Error?e.message:"Unknown error",stack:e instanceof Error?e.stack:undefined});
  return response({error:e instanceof OrderInputError?e.message:"The order could not be processed. Your items have not been cleared; please try again.",...(e instanceof OrderInputError?{code:e.code}:{})},e instanceof OrderInputError?400:500);
 }
}
export async function PATCH(req:Request){
 if(!sameOrigin(req))return response({error:"Invalid request origin."},403);
 if(!await isOwner(req))return response({error:"Admin access is required to edit an Admin draft."},403);
 try{
  const raw=await req.json() as Record<string,unknown>;
  if(!raw||typeof raw!=="object"||Array.isArray(raw))return response({error:"Review the current Admin draft."},400);
  const key=typeof raw.key==="string"?raw.key:"",{state,revision}=await getState(),managed=existingWorkflow(state).orders[key];
  if(!managed||managed.source!=="Admin"||managed.status!=="Draft")return response({error:"Only an unsubmitted Admin draft can be edited."},409);
  if(managed.version!==raw.expectedVersion)return response({error:"This draft was changed elsewhere. Reload before saving."},409);
  const old=orderRows(state,key),original=old[0],account=await activeAccount(managed.distributorId);
  if(!account||!original||!requestKey(original.requestId))return response({error:"The draft's active account or original request is unavailable."},409);
  if(raw.distributorId!==account.id||raw.requestId!==original.requestId)return response({error:"Changing this draft's account or request identity is not allowed."},409);
  if(existingWorkflow(state).reservations.some(r=>old.some(l=>l.id===r.orderLineId))||existingWorkflow(state).notes.some(n=>n.orderKeys.includes(key)))return response({error:"Draft is linked to stock or a DN; edit is not allowed."},409);
  if(await linkedCompany(account.id)!==managed.company)return response({error:"The distributor's Tally company mapping changed. Review it before revising this draft."},409);
  const inputs=validateCart(state,raw.lines),quote=quoteCart(state,account,inputs),expected=typeof raw.expectedQuote==="string"?raw.expectedQuote:"";
  if(quote.pricingGate.blocked)return response({error:quote.pricingGate.reason,code:"DISCOUNT_NOT_ACTIVE"},409);
  if(!expected||quote.signature!==expected)return response({error:"Pricing changed. Review the new cart totals and confirm before saving.",code:"STALE_PRICING"},409);
  const remarks=String(raw.remarks||"").trim(),priority=String(raw.priority||"Normal").slice(0,40),committedDate=String(raw.committedDate||"").slice(0,10);
  if(remarks.length>500||committedDate&&!/^\d{4}-\d\d-\d\d$/.test(committedDate))return response({error:"Review the remarks or committed date."},400);
  const actor=req.headers.get("oai-authenticated-user-id")||"admin:sphomes_admin";
  for(const l of quote.entries)Object.assign(l,{ref:original.ref,date:original.date,orderId:original.orderId,party:account.firm,contact:account.contact,city:account.city,address:account.address,gstin:account.gstin,remarks,requestId:original.requestId,submitter:original.submitter,source:"Admin",createdBy:actor,distributorId:account.id,workflowVersion:1,workflowStatus:"Draft"});
  state.orders=[...quote.entries.slice().reverse(),...state.orders.filter(l=>orderKey(l)!==key)];
  managed.priority=priority;managed.committedDate=committedDate;managed.updatedAt=now();managed.version++;managed.cartQuoteSignature=cartSignature(state,quote.entries,account.id);
  event(existingWorkflow(state),actor,"Admin","Draft revised",[key],undefined,"Admin updated the unsubmitted cart",`${old.length} prior lines · ${quote.entries.length} current lines; previous audit retained`);
  if(!await saveState(state,revision))return response({error:"Order data changed. Reload the draft before trying again."},409);
  return response({...receipt(quote.entries),version:managed.version,signature:managed.cartQuoteSignature,revision:revision+1});
 }catch(e){const message=e instanceof Error?e.message:"Unable to save this draft.";return response({error:message,...(e instanceof CartStalePricingError?{code:"STALE_PRICING"}:{})},/cart|batch|Master|colour|BDL|lot|pack|pricing|quantity|draft|distributor/i.test(message)?400:503)}
}
