import type {Entry,State} from "./operations";
import {priceLine,GST_RATE} from "./pricing";
import {discountConfig,engineActive,ruleActive,registeredState,DISCOUNT_ENGINE_VERSION,type DiscountRule} from "./discount-v2";
import {shippingStates} from "./primary-discounts";

const SCALE=BigInt(100000000);
const round=(n:bigint)=>Number((n+SCALE/BigInt(2))/SCALE);
const step=(n:bigint,percent:number)=>n*BigInt(10000-Math.round(percent*100))/BigInt(10000);
const paise=(n:bigint)=>{const v=round(n);if(!Number.isSafeInteger(v))throw Error("Order amount exceeds supported limits.");return v};
const valid=(value:unknown,label:string)=>{if(typeof value!=="number"||!Number.isSafeInteger(value)||value<0)throw Error(`Saved ${label} needs review.`);return value};
const chosen=(rules:DiscountRule[],type:DiscountRule["type"],target:(r:DiscountRule)=>boolean,date:string)=>rules.find(r=>r.type===type&&ruleActive(r,date)&&target(r));
export type V2Snapshot={version:typeof DISCOUNT_ENGINE_VERSION;at:string;priceSource:"Item Master dealerRate (GST inclusive)";originalRate:number;originalBasicPaise:number;pack:number;code:string;color:string;productId:string;photoId?:string|null;defaultDD:number;overrideDD:number|null;dd:number;ddPaise:number;sid:number;sidPaise:number;sku:number;skuPaise:number;qd:number;qdPaise:number;qualifyingBdl:number;qdRuleId:string;beforeQdPaise:number;afterQdPaise:number;rules:{type:string;id:string;name:string;version:number}[];taxPaise:number;roundOffPaise:number};
export type PublicV2Snapshot=Pick<V2Snapshot,"originalBasicPaise"|"dd"|"ddPaise"|"sid"|"sidPaise"|"sku"|"skuPaise"|"qd"|"qdPaise"|"qualifyingBdl"|"beforeQdPaise"|"afterQdPaise">;
export const publicV2=(d:V2Snapshot):PublicV2Snapshot=>({originalBasicPaise:d.originalBasicPaise,dd:d.dd,ddPaise:d.ddPaise,sid:d.sid,sidPaise:d.sidPaise,sku:d.sku,skuPaise:d.skuPaise,qd:d.qd,qdPaise:d.qdPaise,qualifyingBdl:d.qualifyingBdl,beforeQdPaise:d.beforeQdPaise,afterQdPaise:d.afterQdPaise});
export type QuoteInput={code:string;color:string;pcs:number;pack:number;rate:number};
// Owner simulations and transactions share quoteV2; a disabled engine must never
// turn an otherwise eligible saved rule into an unexplained zero-priced order.
export function primaryDiscountGate(state:State,inputs:QuoteInput[],distributorId:string,date:string){
 const active=engineActive(state),quoted=inputs.length&&distributorId?quoteV2(state,inputs,distributorId,date):[],types=[...new Set(quoted.flatMap(q=>[q.discountV2.dd>0?"DD":null,q.discountV2.sid>0?"SID":null,q.discountV2.sku>0?"SKU":null,q.discountV2.qd>0?"QD":null].filter((x):x is string=>!!x)))],blocked=!active&&types.length>0;
 return {active,blocked,types,reason:blocked?`Saved Primary ${types.join(" / ")} rules qualify, but Primary discount activation is off. This Sales Order cannot be saved with zero discounts. Activate only through the existing verified backup and Tally approval process.`:active?"Current Primary discounts are applied by the saved server rules.":"No active order-level Primary discount qualifies for these lines; zero discounts are genuine under the current rules.",quoted};
}
export function quoteV2(state:State,inputs:QuoteInput[],distributorId:string,date:string){
 const config=discountConfig(state),rules=distributorId?config.rules:[],qty=new Map<string,number>();
 for(const l of inputs){if(!Number.isSafeInteger(l.pcs)||l.pcs<=0||!Number.isSafeInteger(l.pack)||l.pack<=0||l.pcs%l.pack)throw Error("Enter whole BDL quantities.");qty.set(l.code,(qty.get(l.code)||0)+l.pcs/l.pack);}
 return inputs.map(l=>{
  const original=priceLine(l.rate,l.pcs),base=BigInt(original.grossPaise)*SCALE*BigInt(100)/BigInt(100+GST_RATE);
  const defaultRule=chosen(rules,"DD",r=>!r.distributorId,date),override=distributorId?chosen(rules,"DD",r=>r.distributorId===distributorId,date):undefined;
  const sid=chosen(rules,"SID",r=>r.code===l.code,date),sku=chosen(rules,"SKU",r=>r.code===l.code&&r.color===l.color,date);
  const slabs=rules.filter(r=>r.type==="QD"&&r.code===l.code&&ruleActive(r,date)&&((r.thresholdType===">="?(qty.get(l.code)||0)>=r.threshold:(qty.get(l.code)||0)>r.threshold))).sort((a,b)=>(b.threshold+(b.thresholdType===">"?1:0))-(a.threshold+(a.thresholdType===">"?1:0)));
  const qd=slabs[0],d=override?.percent??defaultRule?.percent??0,a=step(base,d),b=step(a,sid?.percent||0),c=step(b,sku?.percent||0),e=step(c,qd?.percent||0);
  const basicPaise=paise(e),grossPaise=paise(e*BigInt(100+GST_RATE)/BigInt(100)),taxPaise=grossPaise-basicPaise;
  const selected=[override||defaultRule,sid,sku,qd].filter((r):r is DiscountRule=>!!r);
  const product=state.products.find(p=>p.code===l.code),discount:V2Snapshot={version:DISCOUNT_ENGINE_VERSION,at:new Date().toISOString(),priceSource:"Item Master dealerRate (GST inclusive)",originalRate:l.rate,originalBasicPaise:original.basicPaise,pack:l.pack,code:l.code,color:l.color,productId:product?.id||l.code,photoId:product?.photoId,defaultDD:defaultRule?.percent||0,overrideDD:override?.percent??null,dd:d,ddPaise:original.basicPaise-paise(a),sid:sid?.percent||0,sidPaise:paise(a)-paise(b),sku:sku?.percent||0,skuPaise:paise(b)-paise(c),qd:qd?.percent||0,qdPaise:paise(c)-basicPaise,qualifyingBdl:qty.get(l.code)||0,qdRuleId:qd?.id||"",beforeQdPaise:paise(c),afterQdPaise:basicPaise,rules:selected.map(r=>({type:r.type,id:r.id,name:r.name,version:r.version})),taxPaise,roundOffPaise:Math.round(grossPaise/100)*100-grossPaise};
  const next=rules.filter(r=>r.type==="QD"&&r.code===l.code&&ruleActive(r,date)&&r.threshold+(r.thresholdType===">"?1:0)>discount.qualifyingBdl).sort((a,b)=>a.threshold-b.threshold)[0];
  return {...l,rate:l.rate,basicRate:Number(e)/Number(SCALE)/l.pcs/100,gstRate:GST_RATE,basicPaise,taxPaise,grossPaise,discountV2:discount,nextSlab:next?{addBdl:Math.max(0,next.threshold+(next.thresholdType===">"?1:0)-discount.qualifyingBdl),percent:next.percent}:null};
 });
}
export function pricePrimaryV2(state:State,created:Entry[],distributorId:string,date:string){
 if(!engineActive(state))throw Error("New discount engine is not active.");
 const inputs=created.map(o=>{const p=state.products.find(p=>p.code===o.code);if(!p||!p.dealerRate||p.pack!==o.packedAt||!p.colors.includes(o.color))throw Error("Product master changed. Refresh the order.");return {code:o.code,color:o.color,pcs:o.pcs,pack:p.pack,rate:p.dealerRate};});
 const quote=quoteV2(state,inputs,distributorId,date);
 quote.forEach((q,i)=>{const o=created[i];Object.assign(o,{rate:q.rate,basicRate:q.basicRate,gstRate:q.gstRate,basicPaise:q.basicPaise,taxPaise:q.taxPaise,grossPaise:q.grossPaise,discountV2:q.discountV2,pricingVersion:DISCOUNT_ENGINE_VERSION});delete o.discount;});
 return quote;
}
export type FreightSnapshot={version:typeof DISCOUNT_ENGINE_VERSION;at:string;transactionDate:string;deliveryState:string;stateSource:"ship-to"|"registered"|"unavailable";registeredState:string;stateDefault:number|null;distributorOverride:number|null;ruleId:string;ruleName:string;ruleVersion:number;ruleSource:"distributor"|"state"|"none";eligible:boolean;reason:string;applied:boolean;percent:number;eligiblePaise:number;discountPaise:number;taxablePaise:number;taxPaise:number;grossPaise:number;byOrderLine:Record<string,{pcs:number;remainingPcs:number;basicPaise:number;freightPaise:number;taxPaise:number}>;actor:string};
export function freightQuote(state:State,rows:{order:Entry;pcs:number}[],distributorId:string,shipToState:string,registeredCity:string,choice:boolean|undefined,actor:string,mode:"all"|"full"|"part"="all",atDate=indiaTodayNow()):FreightSnapshot{
 const c=discountConfig(state),today=registeredState(registeredCity),ship=shipToState.trim(),deliveryState=ship||today;
 if(ship&&!shippingStates.includes(ship as typeof shippingStates[number]))throw Error("Choose a valid Ship To state.");
 const sources={stateSource:(ship?"ship-to":today?"registered":"unavailable") as FreightSnapshot["stateSource"],registeredState:today,deliveryState};
 const rules=c.rules,actual=ship||today,stateRule=actual?chosen(rules,"FD",r=>r.state===actual,atDate):undefined,override=distributorId?chosen(rules,"FD",r=>r.distributorId===distributorId,atDate):undefined,rule=override||stateRule;
 const grouped=new Map<string,{order:Entry;pcs:number}>();for(const row of rows){const old=grouped.get(row.order.id);if(old)old.pcs+=row.pcs;else grouped.set(row.order.id,{...row});}
 const lineValues=[...grouped.values()].map(({order,pcs})=>{const total=valid(order.pcs,"order quantity"),prior=state.dispatch.filter(r=>r.orderLineId===order.id).reduce((n,r)=>n+valid(r.pcs,"previous dispatch quantity"),0);if(!total||prior+pcs>total)throw Error("Dispatch exceeds the confirmed order quantity.");const amount=order.pricingVersion===DISCOUNT_ENGINE_VERSION&&order.discountV2?valid(order.discountV2.afterQdPaise,"QD amount"):0;return {order,pcs,basicPaise:Math.round(amount*(prior+pcs)/total)-Math.round(amount*prior/total)};});
 const eligiblePaise=lineValues.reduce((n,v)=>n+v.basicPaise,0);const f=c.freight;let reason="";
 if(!rows.length||rows.some(r=>r.order.pricingVersion!==DISCOUNT_ENGINE_VERSION||!r.order.discountV2))reason="Only linked new-engine order lines are eligible.";
 else if(!distributorId)reason="An active distributor is required for freight discount.";
 else if(!rule)reason=actual?"No active freight rule for this distributor or delivery state.":"Delivery state is unavailable.";
 else if(f.start&&atDate<f.start)reason="Freight eligibility starts on "+f.start+".";
 else if(!f.noExpiry&&f.end&&atDate>f.end)reason="Freight eligibility expired on "+f.end+".";
 else if(f.mode!=="all"&&mode!==f.mode)reason=`Requires ${f.mode} load.`;
 else if(f.outOfState&&(!today||!actual||today===actual))reason="Requires a verified out-of-state delivery.";
 else if(eligiblePaise<f.minimumValuePaise)reason="Below configured minimum dispatch value.";
 else if(f.distributorIds.length&&!f.distributorIds.includes(distributorId))reason="Distributor is not eligible for freight.";
 else if(f.states.length&&!f.states.includes(actual))reason="Delivery state is not eligible for freight.";
 else if(f.minimumWeightKg>0){const kg=rows.reduce((sum,{order,pcs})=>sum+pcs*Number(state.products.find(p=>p.code===order.code)?.stdWeightG||0)/1000,0);if(kg<f.minimumWeightKg)reason="Below minimum dispatch weight or product weights are unavailable.";}
 const eligible=!reason,applied=eligible&&(choice??f.automatic),percent=applied?rule!.percent:0,discountPaise=Math.round(eligiblePaise*percent/100),byOrderLine:FreightSnapshot["byOrderLine"]={};
 let running=0,distributed=0;lineValues.forEach(v=>{running+=v.basicPaise;const cumulative=eligiblePaise?Number((BigInt(discountPaise)*BigInt(running)+BigInt(eligiblePaise)/BigInt(2))/BigInt(eligiblePaise)):0,freightPaise=cumulative-distributed;distributed=cumulative;const basicPaise=v.basicPaise-freightPaise,gst=v.order.gstRate===0?0:Number(v.order.gstRate||GST_RATE),taxPaise=Math.round(basicPaise*gst/100);byOrderLine[v.order.id]={pcs:v.pcs,remainingPcs:Number(v.order.remaining||0)-v.pcs,basicPaise:v.basicPaise,freightPaise,taxPaise};});
 const taxablePaise=eligiblePaise-discountPaise,taxPaise=Object.values(byOrderLine).reduce((sum,v)=>sum+v.taxPaise,0);
 return {version:DISCOUNT_ENGINE_VERSION,at:new Date().toISOString(),transactionDate:atDate,...sources,stateDefault:stateRule?.percent??null,distributorOverride:override?.percent??null,ruleId:rule?.id||"",ruleName:rule?.name||"",ruleVersion:rule?.version||0,ruleSource:override?"distributor":stateRule?"state":"none",eligible,reason:reason||(!applied?"Freight discount declined by authorised dispatcher.":"Eligible freight rule applied automatically."),applied,percent,eligiblePaise,discountPaise,taxablePaise,taxPaise,grossPaise:taxablePaise+taxPaise,byOrderLine,actor};
}
function indiaTodayNow(){return new Intl.DateTimeFormat("en-CA",{timeZone:"Asia/Kolkata",year:"numeric",month:"2-digit",day:"2-digit"}).format(new Date());}