import type {Entry,State} from "./operations";
import {innerStandard} from "./inner-packing";
export const MATERIAL_TYPES=["Plastic Liner","Corrugated Box","Plastic Raffia Bag","Corrugated Sheet"] as const;
export type MaterialType=typeof MATERIAL_TYPES[number];
export type Material={code:string,name:string,type:MaterialType,spec:string,size?:string,supplier:string,weightG:number,onHand:number|null};
export type MaterialLine={materialCode:string,stage:"inner"|"master",qty:number};
export const materialAllowed=(type:string,stage:string)=>stage==="inner"?["Plastic Liner","Corrugated Box"].includes(type):stage==="master"?["Plastic Raffia Bag","Corrugated Sheet","Corrugated Box"].includes(type):false;
export function validateMaterial(raw:Entry):Material{
 const str=(v:unknown)=>String(v??"").trim();
 const code=str(raw.code).toUpperCase(),name=str(raw.name),type=str(raw.type) as MaterialType,spec=str(raw.spec),size=str(raw.size),supplier=str(raw.supplier),weightG=Number(raw.weightG||0),onHand=raw.onHand===""||raw.onHand==null?null:Number(raw.onHand);
 if(!/^[A-Z0-9][A-Z0-9_.-]{0,39}$/.test(code)||!name||name.length>150||!MATERIAL_TYPES.includes(type)||(!size&&!spec)||size.length>150||spec.length>250||supplier.length>150)throw Error("Enter valid material code, name, type and size/specification.");
 if(!Number.isFinite(weightG)||weightG<0||weightG>100000||onHand!==null&&(!Number.isSafeInteger(onHand)||onHand<0||onHand>1e9))throw Error("Enter valid weight and available stock in PCS.");
 return {code,name,type,spec,...(size?{size}:{}),supplier,weightG,onHand};
}
export function validateMaterialLines(product:Entry,materials:Material[],input:unknown):MaterialLine[]{
 if(!Array.isArray(input)||input.length>50)throw Error("Enter up to 50 material lines.");
 const seen=new Set<string>();
 return input.map(l=>{
  const materialCode=String(l.materialCode||""),stage=l.stage,qty=Number(l.qty),m=materials.find(x=>x.code===materialCode);
  if(!m||!materialAllowed(m.type,stage)||!Number.isSafeInteger(qty)||qty<1||qty>10000)throw Error("Select valid material and whole quantity per inner/master.");
  if(stage==="inner"&&!innerStandard(product as any))throw Error("Set Inner Packing Standard before adding inner material.");
  const key=materialCode+"|"+stage;if(seen.has(key))throw Error("Same material appears twice at the same stage.");seen.add(key);
  return {materialCode,stage,qty};
 });
}
export function materialUsage(product:Entry,bdl:number,materials:Material[]){
 if(!Number.isSafeInteger(bdl)||bdl<0||bdl>1e7)throw Error("Enter valid planned BDL.");
 const lines=validateMaterialLines(product,materials,product.materialLines||[]),std=innerStandard(product as any);
 return lines.map(l=>{const m=materials.find(x=>x.code===l.materialCode)!;const pcs=l.qty*bdl*(l.stage==="inner"?std!.innersPerBdl:1);return {...m,stage:l.stage,perPack:l.qty,pcs}});
}
export function materialRequirements(products:Entry[],materials:Material[],plan:Record<string,number>){
 const map=new Map<string,{material:Material,required:number,products:Set<string>}>(),missing:string[]=[];
 for(const p of products){const bdl=Number(plan[p.code]||0);if(!bdl)continue;
  if(!p.materialLines?.length){missing.push(p.code);continue}
  for(const row of materialUsage(p,bdl,materials)){const g=map.get(row.code)||{material:materials.find(m=>m.code===row.code)!,required:0,products:new Set<string>()};g.required+=row.pcs;g.products.add(p.code);map.set(row.code,g)}
 }
 return {missing,rows:[...map.values()].map(x=>({...x.material,required:x.required,products:[...x.products],purchase:x.material.onHand===null?null:Math.max(0,x.required-x.material.onHand),requiredKg:x.material.weightG?x.required*x.material.weightG/1000:null})).sort((a,b)=>a.code.localeCompare(b.code))};
}
export function pendingMaterialPlan(s:State){const totals:Record<string,number>={};for(const o of s.orders)if(o.remaining>0)totals[o.code]=(totals[o.code]||0)+o.remaining;return Object.fromEntries(s.products.filter(p=>totals[p.code]>0).map(p=>[p.code,Math.ceil(totals[p.code]/p.pack)]))}

export const materialSize=(m:Pick<Material,"size"|"spec">|Entry)=>String(m.size||m.spec||"Not recorded");
export const materialKey=(m:{code:string,stage:string})=>m.code+"|"+m.stage;
export function packingMaterialUsage(product:Entry,pcs:number,materials:Material[],actual:Record<string,unknown>={}){
 const lines=validateMaterialLines(product,materials,product.materialLines||[]);
 const complete=Number.isSafeInteger(pcs/product.pack)&&pcs>0;
 const standard=complete&&lines.length?materialUsage(product,pcs/product.pack,materials):[];
 const keys=new Set(lines.map(l=>l.materialCode+"|"+l.stage));
 if(!actual||typeof actual!=="object"||Array.isArray(actual)||Object.keys(actual).some(k=>!keys.has(k)))throw Error("Invalid packing material usage.");
 return lines.map(l=>{
  const m=materials.find(m=>m.code===l.materialCode)!,key=l.materialCode+"|"+l.stage,raw=actual[key],expected=standard.find(r=>materialKey(r)===key)?.pcs??null;
  const entered=raw!==undefined&&raw!==null&&raw!=="";
  const count=entered?Number(raw):expected;
  if(entered&&(count===null||!Number.isSafeInteger(count)||count<0||count>1e9))throw Error("Material used quantity must be a non-negative whole number.");
  return {code:m.code,name:m.name,type:m.type,size:materialSize(m),spec:m.spec,stage:l.stage,pcs:count,standardPcs:expected,basis:entered?"Actual entry":expected!==null?"Standard":"Not recorded"};
 });
}
export function packingConsumptionReport(state:State,from:string,to:string,productCode="",materialType=""){
 const products=new Map(state.products.map(p=>[p.code,p.name])),logs=state.logs.filter(l=>l.type==="Packing"&&(!from||l.date>=from)&&(!to||l.date<=to)&&(!productCode||l.code===productCode));
 const rows=logs.flatMap(l=>(Array.isArray(l.materialUsage)?l.materialUsage:[]).filter((m:Entry)=>!materialType||m.type===materialType).map((m:Entry)=>({date:l.date,logId:l.id,productCode:l.code,productName:products.get(l.code)||l.code,color:l.color,packedPcs:l.pcs,code:m.code,name:m.name,type:m.type,size:materialSize(m),spec:m.spec,stage:m.stage,pcs:m.pcs===null||m.pcs===undefined?null:Number(m.pcs),standardPcs:m.standardPcs??null,basis:m.basis||"Standard (older entry)"})));
 const grouped=new Map<string,{code:string,name:string,type:string,size:string,spec:string,stage:string,pcs:number,unknown:number,standard:number,actual:number,products:Set<string>}>();
 for(const r of rows){const key=JSON.stringify([r.code,r.type,r.size,r.spec,r.stage]);const g=grouped.get(key)||{code:r.code,name:r.name,type:r.type,size:r.size,spec:r.spec,stage:r.stage,pcs:0,unknown:0,standard:0,actual:0,products:new Set<string>()};if(r.pcs===null)g.unknown++;else{g.pcs+=r.pcs;if(r.basis==="Actual entry")g.actual+=r.pcs;else g.standard+=r.pcs;}g.products.add(r.productCode);grouped.set(key,g);}
 return {rows,summary:[...grouped.values()].sort((a,b)=>a.type.localeCompare(b.type)||a.code.localeCompare(b.code)||a.size.localeCompare(b.size)),missing:logs.filter(l=>!l.materialUsage?.length).length,unknown:rows.filter(r=>r.pcs===null).length,entryCount:logs.length};
}
