import type {DraftGroup} from "./order-draft";
import type {SfaProduct} from "./sfa";
export type SecondaryGroup=DraftGroup&{rate:string};
export const newSecondaryGroup=():SecondaryGroup=>({id:crypto.randomUUID(),code:"",quantities:{},rate:""});
export function secondaryOrderDraft(groups:SecondaryGroup[],products:SfaProduct[]){
 const lines:{code:string;color:string;bdl:number;rate:string;pack:number}[]=[],codes=new Set<string>();let error="",total=0;
 for(const g of groups){
  const p=products.find(p=>p.code===g.code);if(!p){error||="Select a valid product.";continue;}
  if(codes.has(g.code))error||="Select each product only once.";codes.add(g.code);
  const rate=Number(g.rate),paise=Math.round(rate*100);
  if(!g.rate.trim()||!Number.isFinite(rate)||rate<=0||rate>1000000||Math.abs(rate*100-paise)>0.000001)error||="Enter a positive agreed retailer rate with up to two decimals.";
  const before=lines.length;
  for(const [color,raw] of Object.entries(g.quantities)){
   if(!raw.trim()||Number(raw)===0)continue;const bdl=Number(raw);
   if(!p.colors.includes(color)||!Number.isSafeInteger(bdl)||bdl<1||bdl>100000){error||="Enter whole BDL quantities from 1 to 100,000 for available colours.";continue;}
   lines.push({code:g.code,color,bdl,rate:g.rate,pack:p.pack});total+=paise*bdl*p.pack;
  }
  if(lines.length===before)error||="Enter BDL for at least one colour of each product.";
 }
 if(!lines.length)error||="Add at least one product and colour quantity.";
 if(lines.length>100)error||="Maximum 100 product-colour lines per order.";
 if(!Number.isSafeInteger(total)||total>100000000000)error||="Order amount is too large.";
 return {lines,total,error};
}
export function commitSecondaryItem(groups:SecondaryGroup[],entry:SecondaryGroup,products:SfaProduct[]){
 const next=groups.some(g=>g.id===entry.id)?groups.map(g=>g.id===entry.id?entry:g):[...groups,entry];
 const {error}=secondaryOrderDraft(next,products);return {groups:error?groups:next,error};
}