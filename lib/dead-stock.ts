export type DeadStockRule={code:string;color:string;percent:number;enabled:boolean};
export type DiscountProduct={code:string;colors?:string[]};

export function validateDeadStockRules(raw:unknown,products:DiscountProduct[]):DeadStockRule[]{
 if(!Array.isArray(raw)||raw.length>2000)throw Error("Enter a valid list of up to 2,000 dead-stock offers.");
 const seen=new Set<string>();
 return raw.map(value=>{
  if(!value||typeof value!=="object"||Array.isArray(value))throw Error("Invalid dead-stock offer.");
  const {code,color,percent,enabled}=value;
  const product=products.find(p=>p.code===code);
  if(typeof code!=="string"||!product)throw Error("Select a valid product for the dead-stock offer.");
  if(typeof color!=="string"||!product.colors?.includes(color))throw Error("Select an applicable colour for "+code+".");
  const key=JSON.stringify([code,color]);
  if(seen.has(key))throw Error("Only one dead-stock offer is allowed for "+code+" · "+color+".");
  seen.add(key);
  const rate=Number(percent);
  if(!["number","string"].includes(typeof percent)||!Number.isFinite(rate)||rate<=0||rate>100||Math.abs(rate*100-Math.round(rate*100))>1e-6)throw Error("Extra discount must be greater than 0 and at most 100%, with up to 2 decimal places.");
  if(typeof enabled!=="boolean")throw Error("Choose whether the dead-stock offer is active.");
  return {code,color,percent:rate,enabled};
 });
}