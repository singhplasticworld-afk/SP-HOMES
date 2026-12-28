import type {Entry,State} from "./operations";
import type {DispatchPlan} from "./dispatch-plans";

export function editableDispatchLines(state:State,plan:DispatchPlan):Entry[]{return plan.lines.map(l=>{const current=state.products.find(p=>p.code===l.code)?.pack,whole=l.pack>0&&l.pcs%l.pack===0&&l.pack===current;return {...l,key:l.id,qty:whole?String(l.pcs/l.pack):"",unit:"BDL",...(!whole?{legacyPcs:l.pcs}:{})};});}

export function dispatchDraftPayload(state:State,draft:Entry){
 const output:Entry[]=[],codes=new Set<string>();
 for(const row of draft.lines||[])codes.add(String(row.code||""));
 for(const code of codes){
  const product=state.products.find(p=>p.code===code);if(!product)return {lines:output,error:`Product ${code||"without a SKU"} is unavailable. Remove it or choose another.`};
  let count=0;
  for(const row of draft.lines.filter((r:Entry)=>r.code===code)){
   const raw=String(row.qty??"").trim();
   if(!raw){if(row.legacyPcs)return {lines:output,error:`${code} · ${row.color}: ${row.legacyPcs} PCS is not a whole BDL. Enter a whole BDL quantity or 0 to remove.`};continue;}
   if(raw==="0")continue;
   if(!product.colors.includes(row.color)||!/^[1-9]\d*$/.test(raw)||!Number.isSafeInteger(Number(raw))||Number(raw)*product.pack>1e9)return {lines:output,error:`Enter a positive whole BDL quantity for an available colour of ${code}.`};
   output.push({code,color:row.color,qty:Number(raw),unit:"BDL",rack:row.rack||""});count++;
  }
  if(!count)return {lines:output,error:`Enter BDL for at least one colour of ${code}, or remove the product.`};
 }
 if(!output.length)return {lines:output,error:"Add at least one product colour in whole BDL."};
 if(output.length>100)return {lines:output,error:"Maximum 100 product-colour lines per dispatch plan."};
 return {lines:output,error:""};
}