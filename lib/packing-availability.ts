import {innerStandard,fixedMixCapacity,canAdjustInner} from "./inner-packing";
import {MIXED,type Entry} from "./operations";
export function packingAvailability(products:Entry[],loose:Entry[]){
 return products.flatMap(p=>{
  const availableColors=[...new Set<string>([...p.colors,...loose.filter(x=>x.code===p.code&&x.pcs>0).map(x=>x.color)])];
  const balances=Object.fromEntries(availableColors.map(c=>[c,loose.filter(x=>x.code===p.code&&x.color===c).reduce((n,x)=>n+Math.max(0,Number(x.pcs)||0),0)])) as Record<string,number>;
  const total=Object.values(balances).reduce((n,v)=>n+v,0);
  if(!total)return [];
  const individual=(p.colors as string[]).filter(c=>c!==MIXED&&balances[c]>0);
  const individualTotal=individual.reduce((n,c)=>n+balances[c],0);
  const std=innerStandard(p as any);
  const mixBdl=std?fixedMixCapacity(std,balances):Math.floor(individualTotal/p.pack);
  const adjustable=!!std&&canAdjustInner(std,balances);
  const canCombine=p.colors.includes(MIXED)&&individual.length>=2&&(mixBdl>=1||adjustable);
  const existing=(balances[MIXED]||0)>0;
  return [{code:p.code,total,balances,individual,individualTotal,canCombine,existing,mixBdl,adjustable,colors:availableColors.filter(c=>balances[c]>0||c===MIXED&&canCombine)}];
 });
}
