import {response,getState,isOwner} from "../../../../lib/state-server";
import {distributor,sameOrigin,activeAccount} from "../../../../lib/distributor-auth";
import {engineActive,indiaDate,registeredState,emptyDiscountConfig} from "../../../../lib/discount-v2";
import {quoteV2,freightQuote,publicV2,primaryDiscountGate} from "../../../../lib/discount-v2-pricing";
import {quoteNewPrimaryOrder} from "../../../../lib/new-primary-pricing";
import {savedOrderPayable} from "../../../../lib/commercial-documents";

export async function POST(req:Request){
 if(!sameOrigin(req))return response({error:"Invalid request origin."},403);
 const owner=await isOwner(req),account=owner?null:await distributor(req);
 if(!owner&&!account)return response({error:"Sign in to see your applicable prices."},403);
 try{
  const a=await req.json() as Record<string,unknown>,{state}=await getState(),id=account?.id||String(a.distributorId||"");
  const selected=id?await activeAccount(id):null;if(id&&!selected)throw Error("Distributor is unavailable.");
  if(owner&&!selected&&a.mode!=="manual-order")throw Error("Select an active distributor before calculating Primary Sales discounts.");
  if(account&&a.distributorId&&a.distributorId!==account.id)throw Error("You can view only your own prices.");
  if(!Array.isArray(a.lines)||a.lines.length>100)throw Error("Select up to 100 order lines.");
  const date=owner&&typeof a.date==="string"?a.date:indiaDate();if(!/^\d{4}-\d{2}-\d{2}$/.test(date)||Number.isNaN(Date.parse(date+"T00:00:00Z"))||new Date(date+"T00:00:00Z").toISOString().slice(0,10)!==date)throw Error("Invalid simulation date.");
  const inputs=a.lines.map((x:Record<string,unknown>)=>{const p=state.products.find(p=>p.code===x.code),pcs=Number(x.pcs);if(!p||!p.colors.includes(x.color)||!p.dealerRate||!Number.isSafeInteger(pcs)||pcs<=0||pcs>100000000||pcs%p.pack)throw Error("Select an available SKU, colour and whole BDL quantity.");return {code:p.code,color:String(x.color),pcs,pack:p.pack,rate:p.dealerRate};});
  if(owner&&!selected&&a.mode==="manual-order"){
   if(engineActive(state))throw Error("Choose a mapped distributor before booking an order with active Primary discounts.");
   const normal=quoteNewPrimaryOrder(inputs),grossPaise=normal.reduce((n,l)=>n+l.grossPaise,0);
   return response({active:false,mode:"manual-order",date,pricingGate:{active:false,blocked:false,types:[],reason:"Manual customer has no linked Distributor Master account; Primary rules do not apply."},lines:normal,totals:{basicPaise:normal.reduce((n,l)=>n+l.basicPaise,0),taxPaise:normal.reduce((n,l)=>n+l.taxPaise,0),grossPaise,payablePaise:savedOrderPayable(grossPaise)}});
  }
  const gate=primaryDiscountGate(state,inputs,id,date),pricingGate={active:gate.active,blocked:gate.blocked,types:gate.types,reason:gate.reason};
  // Simulation can test configured future rules; transactions themselves remain gated.
  if(!owner&&!engineActive(state)){const normal=quoteNewPrimaryOrder(inputs),lines=normal.map(l=>({...l,discountV2:{originalBasicPaise:l.basicPaise,dd:0,ddPaise:0,sid:0,sidPaise:0,sku:0,skuPaise:0,qd:0,qdPaise:0,qualifyingBdl:l.pcs/l.pack,beforeQdPaise:l.basicPaise,afterQdPaise:l.basicPaise}})),grossPaise=lines.reduce((n,l)=>n+l.grossPaise,0),totals={basicPaise:lines.reduce((n,l)=>n+l.basicPaise,0),taxPaise:lines.reduce((n,l)=>n+l.taxPaise,0),grossPaise,payablePaise:savedOrderPayable(grossPaise)};return response({active:false,mode:"order",date,pricingGate,lines,totals});}
  const quoted=gate.quoted,mode=a.mode==="dispatch"?"dispatch":"order";
  const rows=quoted.map((q,i)=>({order:{...q,id:String(i),pcs:q.pcs,remaining:q.pcs,pricingVersion:"PRIMARY_DISCOUNTS_V2",discountV2:q.discountV2,gstRate:q.gstRate},pcs:q.pcs}));
  const shipTo=owner&&typeof a.deliveryState==="string"?a.deliveryState:"",freight=mode==="dispatch"&&owner?freightQuote({...state,discountV2:{...emptyDiscountConfig(),...state.discountV2,enabled:true,activationAt:"2000-01-01T00:00:00Z"}},rows,id,shipTo,selected?.city||"",typeof a.applyFreight==="boolean"?a.applyFreight:undefined,"Simulator",a.loadMode==="full"||a.loadMode==="part"?a.loadMode:"all",date):null;
  const lines=owner?quoted:quoted.map(q=>({code:q.code,color:q.color,pcs:q.pcs,pack:q.pack,rate:q.rate,basicRate:q.basicRate,basicPaise:q.basicPaise,taxPaise:q.taxPaise,grossPaise:q.grossPaise,discountV2:publicV2(q.discountV2),nextSlab:q.nextSlab}));
  const grossPaise=quoted.reduce((n,l)=>n+l.grossPaise,0);
  return response({active:engineActive(state),mode,date,pricingGate,distributor:owner?selected?.firm||"":undefined,registeredState:owner?registeredState(selected?.city||""):undefined,lines,freight,totals:{basicPaise:quoted.reduce((n,l)=>n+l.basicPaise,0),taxPaise:quoted.reduce((n,l)=>n+l.taxPaise,0),grossPaise,payablePaise:savedOrderPayable(grossPaise)}});
 }catch(e){return response({error:e instanceof Error?e.message:"Unable to calculate discount."},400)}
}