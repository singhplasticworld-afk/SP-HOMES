import type {Entry,State} from "./operations";
export type MinimumRow={code:string,color:string,pack:number,min:number,stock:number,shortage:number,overall?:boolean};
const whole=(value:unknown)=>{const n=Number(value);return Number.isSafeInteger(n)&&n>=0?n:0};
export function legacyMinimumBdl(pcs:unknown,pack:number){return pack>0?Math.ceil(whole(pcs)/pack):0}
export function colorMinimumBdl(p:Entry|undefined,color:string):number{
 if(!p)return 0;
 return p.minByColorBdl!==undefined?whole(p.minByColorBdl[color]):legacyMinimumBdl(p.minByColor?.[color],p.pack);
}
export function overallMinimumBdl(p:Entry|undefined):number{return p?(p.minBdl===undefined?legacyMinimumBdl(p.min,p.pack):whole(p.minBdl)):0}
export function colorMinimum(p:Entry|undefined,color:string):number{return p?colorMinimumBdl(p,color)*p.pack:0}
export function overallMinimum(p:Entry|undefined):number{return p?overallMinimumBdl(p)*p.pack:0}
export function minimumText(pcs:number,pack:number){return pcs>0&&pack>0?Math.ceil(pcs/pack).toLocaleString("en-IN")+" BDL ("+pcs.toLocaleString("en-IN")+" PCS)":"Not set"}
export function minimumRows(s:Pick<State,"products"|"stock">):MinimumRow[]{
 const byCode=new Map<string,number>(),byColor=new Map<string,number>();
 for(const e of s.stock){
  const qty=Number(e.pcs)||0,key=JSON.stringify([e.code,e.color]);
  byCode.set(e.code,(byCode.get(e.code)||0)+qty);
  byColor.set(key,(byColor.get(key)||0)+qty);
 }
 return s.products.flatMap(p=>{
  const rows:MinimumRow[]=p.colors.map((color:string)=>{
   const min=colorMinimum(p,color),stock=byColor.get(JSON.stringify([p.code,color]))||0;
   return {code:p.code,color,pack:p.pack,min,stock,shortage:Math.max(0,min-stock)};
  });
  const min=overallMinimum(p);
  if(min>0){
   const stock=byCode.get(p.code)||0;
   rows.push({code:p.code,color:"All colours",pack:p.pack,min,stock,shortage:Math.max(0,min-stock),overall:true});
  }
  return rows;
 });
}
