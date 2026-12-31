import {priceLine} from "./pricing";
import type {Entry,State} from "./operations";
import {pricingVersion,DISCOUNT_ENGINE_VERSION} from "./discount-v2";
import {pricePrimaryV2} from "./discount-v2-pricing";

// Cutover gate for NEW primary orders only. Historic line snapshots are never repriced.
export const NEW_PRIMARY_SALES_DISCOUNTS_ENABLED=false;
export const NEW_PRIMARY_PRICE_VERSION="PRIMARY_UNDISCOUNTED_V1";

export type PrimaryQuoteInput={code:string;color:string;pcs:number;pack:number;rate:number};

export function quoteNewPrimaryOrder(lines:PrimaryQuoteInput[]){
 return lines.map(line=>{
  if(!Number.isSafeInteger(line.pcs)||line.pcs<1||!Number.isSafeInteger(line.pack)||line.pack<1||line.pcs%line.pack)throw Error("Enter whole BDL with current master packing.");
  return {...line,...priceLine(line.rate,line.pcs)};
 });
}
export type NewPrimaryQuoteLine=ReturnType<typeof quoteNewPrimaryOrder>[number];

function rejectDiscontinuedFields(action:Entry){
 const discontinued=(value:unknown)=>!!value&&typeof value==="object"&&!Array.isArray(value)&&Object.keys(value).some(key=>/discount|freightPercent|cashPercent|specialOffer|promotionPercent/i.test(key));
 if(discontinued(action)||Array.isArray(action.lines)&&action.lines.some(discontinued))throw Error("Old discount fields are no longer accepted for new orders. Refresh and confirm the current undiscounted price.");
}

export function priceNewPrimaryOrder(state:State,created:Entry[],action:Entry,distributorId=""){
 const current=pricingVersion(state);
 if(action.pricingVersion!==current)throw Error("Order pricing changed. Refresh the order form and confirm the current price.");
 rejectDiscontinuedFields(action);
 if(current===DISCOUNT_ENGINE_VERSION){pricePrimaryV2(state,created,distributorId,new Intl.DateTimeFormat("en-CA",{timeZone:"Asia/Kolkata",year:"numeric",month:"2-digit",day:"2-digit"}).format(new Date()));return;}
 for(const order of created){
  const product=state.products.find(p=>p.code===order.code);
  if(!product||!product.colors.includes(order.color)||!Number.isSafeInteger(order.pcs)||order.pcs<1||product.pack!==order.packedAt||!product.dealerRate)throw Error("Product, colour, rate or packing changed. Refresh and confirm the current master price.");
  Object.assign(order,priceLine(product.dealerRate,order.pcs),{pricingVersion:NEW_PRIMARY_PRICE_VERSION});
  delete order.discount;
 }
}