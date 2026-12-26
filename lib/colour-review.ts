import type {State} from "./operations";
import {validateInnerStandard} from "./inner-packing";
import {validateBom} from "./production-planning";
export type ColourReview={innerStandards:{code:string,unavailableColours:string[]}[],assemblyBoms:{code:string,message:string}[],pendingOrders:{code:string,color:string}[]};
export function colourReview(state:Pick<State,"products"|"components"|"orders">):ColourReview{
 const innerStandards:ColourReview["innerStandards"]=[],assemblyBoms:ColourReview["assemblyBoms"]=[],pendingOrders:ColourReview["pendingOrders"]=[];
 for(const p of state.products){
  if(p.innerStandard)try{validateInnerStandard(p.pack,p.colors,p.innerStandard)}catch{innerStandards.push({code:p.code,unavailableColours:Object.keys(p.innerStandard.mix||{}).filter(c=>!p.colors.includes(c))});}
  if(p.assemblyBom?.length)try{validateBom(state as State,p,p.assemblyBom)}catch(e){assemblyBoms.push({code:p.code,message:e instanceof Error?e.message:"Review assembly BOM."});}
 }
 for(const o of state.orders)if(o.remaining>0&&!state.products.find(p=>p.code===o.code)?.colors.includes(o.color)&&!pendingOrders.some(x=>x.code===o.code&&x.color===o.color))pendingOrders.push({code:o.code,color:o.color});
 return {innerStandards,assemblyBoms,pendingOrders};
}
