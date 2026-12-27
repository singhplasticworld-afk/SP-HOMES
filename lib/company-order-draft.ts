import {priceSecondary,type CompanyProduct} from "./company-sales";
export type CompanyOrderGroup={id:string;code:string;discount:string;quantities:Record<string,string>};
export const newCompanyOrderGroup=():CompanyOrderGroup=>({id:crypto.randomUUID(),code:"",discount:"0",quantities:{}});
export type CompanyOrderLine={code:string;color:string;pcs:number;discount:number};
const ZERO={totalPaise:0,basicPaise:0,gstPaise:0,discountPaise:0};

export function companyOrderDraft(groups:CompanyOrderGroup[],products:CompanyProduct[],orderDiscount:string,cap:number){
 const lines:CompanyOrderLine[]=[];
 const totals={...ZERO};let error="";
 const codes=new Set<string>();
 if(!orderDiscount.trim())error="Enter the whole-order discount (0 if none).";
 for(const g of groups){
  const p=products.find(x=>x.code===g.code);
  if(!p?.dealerRate){error ||= "Select a product with a valid dealer price.";continue;}
  if(codes.has(g.code))error ||= "Select each product only once.";
  codes.add(g.code);
  if(!g.discount.trim())error ||= "Enter the item discount (0 if none).";
  const start=lines.length;
  for(const [color,raw] of Object.entries(g.quantities)){
   if(!raw.trim()||Number(raw)===0)continue;
   const pcs=Number(raw);
   if(!p.colors.includes(color)||!Number.isSafeInteger(pcs)||pcs<1||pcs>100000){
    error ||= "Enter whole PCS quantities from 1 to 100,000 for available colours.";continue;
   }
   const line={code:g.code,color,pcs,discount:Number(g.discount)};
   lines.push(line);
   try{
    const a=priceSecondary(p.dealerRate,pcs,line.discount,Number(orderDiscount),cap);
    for(const key of Object.keys(ZERO) as (keyof typeof ZERO)[])totals[key]+=a[key];
   }catch(e){error ||= (e as Error).message;}
  }
  if(lines.length===start)error ||= "Enter at least one colour quantity for each product.";
 }
 if(!lines.length)error ||= "Add at least one product and colour quantity.";
 if(lines.length>100)error ||= "Maximum 100 product-colour lines per order.";
 if(totals.totalPaise>100000000000)error ||= "Order amount too large.";
 return {lines,totals,error};
}
export function commitCompanyOrderItem(groups:CompanyOrderGroup[],entry:CompanyOrderGroup,products:CompanyProduct[],orderDiscount:string,cap:number){
 const current=companyOrderDraft([entry],products,orderDiscount,cap);
 if(current.error)return {groups,error:current.error};
 if(groups.some(g=>g.id!==entry.id&&g.code===entry.code))return {groups,error:"Select each product only once."};
 const next=groups.some(g=>g.id===entry.id)?groups.map(g=>g.id===entry.id?entry:g):[...groups,entry];
 // The final order still undergoes full validation, including every discount.
 if(next.reduce((n,g)=>n+Object.values(g.quantities).filter(q=>Number(q)>0).length,0)>100)return {groups,error:"Maximum 100 product-colour lines per order."};
 return {groups:next,error:""};
}
export function groupsFromRepeat(items:{code:string;color:string;pcs:number}[]){
 const mapped=new Map<string,CompanyOrderGroup>();
 for(const l of items){const g=mapped.get(l.code)||{...newCompanyOrderGroup(),code:l.code};g.quantities[l.color]=String(l.pcs);mapped.set(l.code,g)}
 return [...mapped.values()];
}
