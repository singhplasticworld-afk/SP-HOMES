export type DraftProduct = {code:string;name:string;pack:number;colors:string[];dealerRate?:number;photo?:string;photoNote?:string};
export type DraftGroup = {id:string;code:string;quantities:Record<string,string>};
export type DraftLine = {code:string;color:string;qty:string};
export const blankOrderGroup = ():DraftGroup => ({id:crypto.randomUUID(),code:"",quantities:{}});
export function orderDraft(groups:DraftGroup[],products:DraftProduct[]){
 const lines:DraftLine[]=[];let error="";const codes=new Set<string>();
 for(const g of groups){
  const p=products.find(p=>p.code===g.code);
  if(!p){error ||= "Select a product for every item.";continue;}
  if(codes.has(p.code))error ||= "Select each product only once.";
  codes.add(p.code);
  let count=0;
  for(const [color,raw] of Object.entries(g.quantities)){
   if(!raw.trim()||Number(raw)===0)continue;
   const q=Number(raw);
   if(!p.colors.includes(color)||!Number.isSafeInteger(q)||q<1||q>100000){error ||= "Enter whole BDL quantities from 1 to 100,000.";continue;}
   count++;
   lines.push({code:p.code,color,qty:String(q)});
  }
  if(!count)error ||= "Enter BDL for at least one colour of every selected product.";
  if(!p.dealerRate||p.dealerRate<=0)error ||= "Dealer rate is not configured for "+p.code+".";
 }
 if(!lines.length)error ||= "Add at least one colour quantity.";
 if(lines.length>100)error ||= "Maximum 100 product-colour lines per order.";
 return {lines,error};
}

// Commit a distributor draft only after all selected colours and quantities pass the
// existing order validation. Edits replace the original group, never duplicate it.
export function commitDistributorItem(groups:DraftGroup[],entry:DraftGroup,products:DraftProduct[]){
 const next=groups.some(g=>g.id===entry.id)?groups.map(g=>g.id===entry.id?entry:g):[...groups,entry];
 const {error}=orderDraft(next,products);
 return {groups:error?groups:next,error};
}
