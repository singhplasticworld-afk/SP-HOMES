import type {Entry,State} from "./operations";
import {colorMinimum} from "./stock-minimums";
import {fixedMix,innerStandard} from "./inner-packing";
export const MIXED_COLOR="Mixed Color";
export type Recipe=Record<string,number>;
export function perBundleRecipe(p:Entry):Recipe|null{const std=innerStandard(p as any);return std?Object.fromEntries(fixedMix(std,1).map(r=>[r.color,r.pcs])):null}
export function validRecipe(pack:number,colors:string[],recipe:Recipe){const nonzero=Object.entries(recipe).filter(([,v])=>v!==0);return nonzero.length>=2&&nonzero.every(([c,v])=>c!==MIXED_COLOR&&colors.includes(c)&&Number.isSafeInteger(v)&&v>0)&&nonzero.reduce((n,[,v])=>n+v,0)===pack}
export function mixedCapacity(p:Entry,balances:Recipe,recipe:Recipe){return p.colors.includes(MIXED_COLOR)&&validRecipe(p.pack,p.colors,recipe)?Math.min(...Object.entries(recipe).filter(([,v])=>v>0).map(([c,v])=>Math.floor((balances[c]||0)/v))):0}
export function packingDemand(state:Pick<State,"stock"|"orders">,p:Entry,color:string){const finished=state.stock.filter(r=>r.code===p.code&&r.color===color).reduce((n,r)=>n+r.pcs,0),pending=state.orders.filter(r=>r.code===p.code&&r.color===color).reduce((n,r)=>n+Math.max(0,r.remaining||0),0),minimum=colorMinimum(p,color);return {finished,pending,minimum,needed:Math.ceil(Math.max(0,pending+minimum-finished)/p.pack)}}
export function demandMixed(state:Pick<State,"stock"|"orders">,p:Entry,balances:Recipe,recipe:Recipe){const reserved:Recipe={};for(const c of p.colors)if(c!==MIXED_COLOR){const single=packingDemand(state,p,c).needed;reserved[c]=Math.max(0,(balances[c]||0)-single*p.pack)}const mixedNeed=Math.max(0,packingDemand(state,p,MIXED_COLOR).needed-Math.floor((balances[MIXED_COLOR]||0)/p.pack));return Math.min(mixedNeed,mixedCapacity(p,reserved,recipe))}
export function calculatePlan(p:Entry,balances:Recipe,recipe:Recipe,mixedBdl:number,singles:Recipe={}){
 const maxMixed=mixedCapacity(p,balances,recipe);const mixed=Math.max(0,Math.min(maxMixed,Number.isSafeInteger(mixedBdl)?mixedBdl:0));
 const rows=(p.colors as string[]).map(color=>{const available=balances[color]||0,mixPcs=color===MIXED_COLOR?0:(recipe[color]||0)*mixed;const max=Math.max(0,Math.floor((available-mixPcs)/p.pack));const desired=singles[color];const bdl=desired===undefined?max:Math.min(max,Math.max(0,Number.isSafeInteger(desired)?desired:0));return {color,available,mixPcs,max,bdl,remaining:available-mixPcs-bdl*p.pack}})
 const singleBdl=rows.filter(r=>r.color!==MIXED_COLOR).reduce((n,r)=>n+r.bdl,0),existingMixedBdl=rows.find(r=>r.color===MIXED_COLOR)?.bdl||0;
 return {maxMixed,mixed,rows,singleBdl,existingMixedBdl,totalBdl:mixed+singleBdl+existingMixedBdl,leftover:rows.reduce((n,r)=>n+r.remaining,0)};
}
