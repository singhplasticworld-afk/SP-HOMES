// Primary distributor order pricing only. No accounting, receipts or secondary-sales changes.
import {priceLine} from "./pricing";
import type {Entry} from "./operations";
import {validateDeadStockRules,type DeadStockRule,type DiscountProduct} from "./dead-stock";

export type ItemDiscountRule={minPcs:number;percent:number};
export type QuantityRule={code:string;minBdl:number;percent:number};
export type PrimaryDiscountSettings={version:number;enabled:boolean;distributorPercent:number;freightPercent:number;cashPercent:number;items:Record<string,ItemDiscountRule>;quantityRules?:QuantityRule[];overrides:Record<string,number>;deadStock?:DeadStockRule[];updatedAt?:number};
export type PrimaryDiscountPolicy=Omit<PrimaryDiscountSettings,"overrides"|"updatedAt">;
export type DiscountChoices={destinationState:string;directTruck:boolean;advancePayment:boolean};
export type PricingInput={code:string;color:string;pcs:number;rate:number;pack?:number};
export type PrimaryDiscountBreakdown={version:number;skuPcs:number;minPcs:number;distributorPercent:number;itemPercent:number;quantityPercent?:number;quantityDiscountPaise?:number;deadStockPercent?:number;deadStockDiscountPaise?:number;freightPercent:number;cashPercent:number;originalBasicPaise:number;distributorDiscountPaise:number;itemDiscountPaise:number;freightDiscountPaise:number;cashDiscountPaise:number;choices:DiscountChoices};
export const emptyPrimaryDiscounts=():PrimaryDiscountSettings=>({version:0,enabled:false,distributorPercent:0,freightPercent:0,cashPercent:0,items:{},quantityRules:[],overrides:{},deadStock:[]});
export const emptyDiscountChoices=():DiscountChoices=>({destinationState:"",directTruck:false,advancePayment:false});
export const shippingStates=["Andaman and Nicobar Islands","Andhra Pradesh","Arunachal Pradesh","Assam","Bihar","Chandigarh","Chhattisgarh","Dadra and Nagar Haveli and Daman and Diu","Delhi","Goa","Gujarat","Haryana","Himachal Pradesh","Jammu and Kashmir","Jharkhand","Karnataka","Kerala","Ladakh","Lakshadweep","Madhya Pradesh","Maharashtra","Manipur","Meghalaya","Mizoram","Nagaland","Odisha","Puducherry","Punjab","Rajasthan","Sikkim","Tamil Nadu","Telangana","Tripura","Uttar Pradesh","Uttarakhand","West Bengal"] as const;

function check(ok:unknown,msg:string):asserts ok{if(!ok)throw Error(msg)}
function percent(value:unknown,label:string){
 check((typeof value==="number"||typeof value==="string")&&String(value).trim()!=="","Enter "+label+" (0 to 100%).");
 const n=Number(value);check(Number.isFinite(n)&&n>=0&&n<=100&&Math.abs(n*100-Math.round(n*100))<1e-6,label+" must be 0–100% with up to 2 decimal places.");return n;
}
function record(v:unknown,label:string):Record<string,any>{check(v&&typeof v==="object"&&!Array.isArray(v),"Invalid "+label+".");return v as Record<string,any>}
export function validatePrimaryDiscounts(raw:unknown,products:DiscountProduct[],distributorIds:string[],previous:PrimaryDiscountSettings){
 const a=record(raw,"discount master"),items=record(a.items,"item rules"),overrides=record(a.overrides,"distributor rules");
 check(typeof a.enabled==="boolean","Select whether the discount scheme is enabled.");
 const codes=new Set(products.map(p=>p.code)),ids=new Set(distributorIds);
 const itemRows=Object.entries(items).map(([code,value])=>{
  check(codes.has(code),"Unknown product code: "+code);
  const rule=record(value,"item rule"),minPcs=Number(rule.minPcs);
  check(Number.isSafeInteger(minPcs)&&minPcs>=1&&minPcs<=100000000,"Enter a whole minimum PCS quantity for "+code+".");
  return [code,{minPcs,percent:percent(rule.percent,"Item discount for "+code)}] as const;
 });
 const distributorRows=Object.entries(overrides).map(([id,value])=>{
  check(ids.has(id),"Unknown distributor.");
  return [id,percent(value,"Distributor discount")] as const;
 });
 const rawQuantity=a.quantityRules===undefined?(previous.quantityRules||[]):a.quantityRules;
 check(Array.isArray(rawQuantity)&&rawQuantity.length<=100,"Enter up to 100 SKU quantity slabs.");
 const seen=new Set<string>();const quantityRules:QuantityRule[]=rawQuantity.map((value:unknown)=>{
  const r=record(value,"quantity slab"),code=String(r.code||""),minBdl=Number(r.minBdl);
  check(codes.has(code),"Choose a valid SKU for each quantity slab.");
  check(Number.isSafeInteger(minBdl)&&minBdl>=1&&minBdl<=100000,"Quantity threshold must be 1–100,000 whole BDL.");
  const key=JSON.stringify([code,minBdl]);check(!seen.has(key),"Two quantity slabs for the same SKU cannot begin at the same BDL count.");seen.add(key);
  return {code,minBdl,percent:percent(r.percent,"Quantity discount for "+code)};
 });
 // Older clients must not silently erase colour offers they cannot display.
 const deadStock=validateDeadStockRules(a.deadStock===undefined?(previous.deadStock||[]):a.deadStock,products);
 const settings:PrimaryDiscountSettings={version:previous.version+1,enabled:a.enabled,distributorPercent:percent(a.distributorPercent,"Default distributor discount"),freightPercent:percent(a.freightPercent,"Freight discount"),cashPercent:percent(a.cashPercent,"Cash discount"),items:Object.fromEntries(itemRows),quantityRules,overrides:Object.fromEntries(distributorRows),deadStock,updatedAt:Date.now()};
 return settings;
}
export function primaryPolicy(settings:PrimaryDiscountSettings|undefined,distributorId?:string|null):PrimaryDiscountPolicy{
 const s=settings||emptyPrimaryDiscounts();
 // Manual parties are not authenticated distributor accounts and never receive scheme benefits.
 const enabled=!!distributorId&&s.enabled;
 return {version:s.version,enabled,distributorPercent:enabled?(Object.hasOwn(s.overrides,distributorId!)?s.overrides[distributorId!]:s.distributorPercent):0,freightPercent:enabled?s.freightPercent:0,cashPercent:enabled?s.cashPercent:0,items:enabled?s.items:{},quantityRules:enabled?s.quantityRules||[]:[],deadStock:enabled?(s.deadStock||[]).filter(r=>r.enabled):[]};
}
export function parseDiscountChoices(raw:unknown,policy:PrimaryDiscountPolicy):DiscountChoices{
 if(!policy.enabled)return emptyDiscountChoices();
 if(raw===undefined||raw===null)return emptyDiscountChoices();
 const a=record(raw,"discount choices");
 check(typeof a.directTruck==="boolean"&&typeof a.advancePayment==="boolean","Invalid discount confirmation.");
 const destinationState=typeof a.destinationState==="string"?a.destinationState:"";
 check(!destinationState||shippingStates.includes(destinationState as typeof shippingStates[number]),"Select a valid destination state.");
 if(a.directTruck)check(policy.freightPercent>0&&destinationState&&destinationState!=="Gujarat","Freight discount requires an out-of-state destination and a full truck load direct from the factory.");
 if(a.advancePayment)check(policy.cashPercent>0,"Advance-payment discount is not enabled.");
 return {destinationState,directTruck:a.directTruck,advancePayment:a.advancePayment};
}
export function verifyDiscountVersion(policy:PrimaryDiscountPolicy,version:unknown){
 if(policy.enabled)check(typeof version==="number"&&version===policy.version,"Discount rules have changed. Refresh the order and review current prices.");
 // A previously enabled quote must not be silently replaced by the undiscounted price.
 if(!policy.enabled&&typeof version==="number"&&version!==policy.version)throw Error("Discount rules have changed. Refresh the order and review current prices.");
}
export function quotePrimaryOrder(lines:PricingInput[],policy:PrimaryDiscountPolicy,choices:DiscountChoices){
 const sku=new Map<string,number>(),skuBdl=new Map<string,number>();
 for(const l of lines){check(Number.isSafeInteger(l.pcs)&&l.pcs>0,"Enter valid PCS.");sku.set(l.code,(sku.get(l.code)||0)+l.pcs);if(l.pack){check(Number.isSafeInteger(l.pack)&&l.pack>0&&l.pcs%l.pack===0,"Quantity discount needs whole bundles.");skuBdl.set(l.code,(skuBdl.get(l.code)||0)+l.pcs/l.pack);}}
 return lines.map(l=>{
  const original=priceLine(l.rate,l.pcs);
  if(!policy.enabled)return {...l,...original,discount:undefined as PrimaryDiscountBreakdown|undefined};
  const skuPcs=sku.get(l.code)!,rule=Object.hasOwn(policy.items,l.code)?policy.items[l.code]:undefined;
  const distributorPercent=policy.distributorPercent,itemPercent=rule&&skuPcs>=rule.minPcs?rule.percent:0;
  const deadStockPercent=policy.deadStock?.find(r=>r.enabled&&r.code===l.code&&r.color===l.color)?.percent||0;
  const quantityPercent=l.pack?[...(policy.quantityRules||[])].filter(r=>r.code===l.code&&r.minBdl<=(skuBdl.get(l.code)||0)).sort((a,b)=>b.minBdl-a.minBdl)[0]?.percent||0:0;
  const freightPercent=choices.directTruck&&choices.destinationState&&choices.destinationState!=="Gujarat"&&shippingStates.includes(choices.destinationState as typeof shippingStates[number])?policy.freightPercent:0;
  const cashPercent=choices.advancePayment?policy.cashPercent:0;
  // Use full precision during each sequential step. Round line totals to paise,
  // using the same GST-inclusive dealer-price / residual-GST convention as the app.
  const afterDistributor=original.grossPaise*(1-distributorPercent/100);
  const afterItem=afterDistributor*(1-itemPercent/100);
  const afterDeadStock=afterItem*(1-deadStockPercent/100);
  const afterQuantity=afterDeadStock*(1-quantityPercent/100);
  const afterFreight=afterQuantity*(1-freightPercent/100);
  const afterCash=afterFreight*(1-cashPercent/100);
  const b0=original.basicPaise,b1=Math.round(afterDistributor/1.18),b2=Math.round(afterItem/1.18),bd=Math.round(afterDeadStock/1.18),bq=Math.round(afterQuantity/1.18),b3=Math.round(afterFreight/1.18),basicPaise=Math.round(afterCash/1.18),grossPaise=Math.round(afterCash),taxPaise=grossPaise-basicPaise;
  const discount:PrimaryDiscountBreakdown={version:policy.version,skuPcs,minPcs:rule?.minPcs||0,distributorPercent,itemPercent,deadStockPercent,quantityPercent,freightPercent,cashPercent,originalBasicPaise:b0,distributorDiscountPaise:b0-b1,itemDiscountPaise:b1-b2,deadStockDiscountPaise:b2-bd,quantityDiscountPaise:bd-bq,freightDiscountPaise:bq-b3,cashDiscountPaise:b3-basicPaise,choices:{...choices}};
  return {...l,rate:original.rate,basicRate:afterCash/1.18/100/l.pcs,gstRate:original.gstRate,basicPaise,taxPaise,grossPaise,discount};
 });
}
export type QuoteLine=ReturnType<typeof quotePrimaryOrder>[number];
export function primaryTotals(lines:{basicPaise?:number;taxPaise?:number;grossPaise?:number;discount?:PrimaryDiscountBreakdown}[]){
 return lines.reduce<{originalBasicPaise:number;distributorDiscountPaise:number;itemDiscountPaise:number;deadStockDiscountPaise:number;quantityDiscountPaise:number;freightDiscountPaise:number;cashDiscountPaise:number;basicPaise:number;taxPaise:number;grossPaise:number}>((a,l)=>{const d=l.discount;return {originalBasicPaise:a.originalBasicPaise+(d?.originalBasicPaise??l.basicPaise??0),distributorDiscountPaise:a.distributorDiscountPaise+(d?.distributorDiscountPaise||0),itemDiscountPaise:a.itemDiscountPaise+(d?.itemDiscountPaise||0),deadStockDiscountPaise:a.deadStockDiscountPaise+(d?.deadStockDiscountPaise||0),quantityDiscountPaise:a.quantityDiscountPaise+(d?.quantityDiscountPaise||0),freightDiscountPaise:a.freightDiscountPaise+(d?.freightDiscountPaise||0),cashDiscountPaise:a.cashDiscountPaise+(d?.cashDiscountPaise||0),basicPaise:a.basicPaise+(l.basicPaise||0),taxPaise:a.taxPaise+(l.taxPaise||0),grossPaise:a.grossPaise+(l.grossPaise||0)}},{originalBasicPaise:0,distributorDiscountPaise:0,itemDiscountPaise:0,deadStockDiscountPaise:0,quantityDiscountPaise:0,freightDiscountPaise:0,cashDiscountPaise:0,basicPaise:0,taxPaise:0,grossPaise:0});
}
// Called only for freshly created order lines; never recalculate historical orders.
export function priceNewPrimaryOrder(orders:Entry[],policy:PrimaryDiscountPolicy,rawChoices:unknown,version:unknown){
 verifyDiscountVersion(policy,version);
 if(!policy.enabled)return;
 const choices=parseDiscountChoices(rawChoices,policy);
 const quoted=quotePrimaryOrder(orders.map(o=>({code:o.code,color:o.color,pcs:o.pcs,rate:o.rate,pack:o.packedAt})),policy,choices);
 quoted.forEach((q,i)=>{const o=orders[i];Object.assign(o,{rate:q.rate,basicRate:q.basicRate,gstRate:q.gstRate,basicPaise:q.basicPaise,taxPaise:q.taxPaise,grossPaise:q.grossPaise,discount:q.discount});});
}
